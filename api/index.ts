import express from 'express';
import dotenv from 'dotenv';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import {
  AppSecurityError,
  createAuthRouter,
  DEFAULT_JSON_BODY_LIMIT,
  DEFAULT_MAX_BYTES,
  EmployeeAuthService,
  enforceMaxPayloadBytes,
  formatRedactedServerLog,
  prototypePollutionGuard,
  requireAuthSession,
  requireJsonContentType,
  safeErrorMiddleware,
  sanitizeAssistantReply,
  securityHeadersMiddleware,
  validateConversationHistory,
  validateOriginAndCsrf,
  validateStrictObject,
  type AuthenticatedRequest,
  type ChatHistoryEntry,
} from '../security/index.ts';
import {
  getCatalogPostgresSummary,
  loadCatalogRowsFromCsv,
  queryCatalogProductsFromPostgres,
  resolveDatabaseUrl,
  uploadCatalogToPostgres,
} from '../db/uploadCatalog.ts';
import {
  ensureErpSchema,
  getAssistantEnvironmentContext,
  getErpLedgerSnapshot,
  markAllExportedTo1C,
  recordActivityLog,
  recordSaleAndTransaction,
  resetErpOperationalData,
} from '../db/erpDb.ts';
import { summarizeCatalogCategories } from '../db/catalogParser.ts';
import { resolvePosOutletForUser } from '../src/utils/businessLogic.ts';
import { createSimSalesRouter } from './simsales.ts';
import {
  createTeamChatRouter,
  sharedTeamChatService,
  type TeamChatService,
} from './teamChat.ts';
import {
  createTelegramRouter,
  sharedTelegramMtprotoService,
  type TelegramMtprotoService,
} from './telegramMtproto.ts';
import {
  clearRejectedGeminiKeysForTest,
  getAiClient,
  isGeminiAuthFailure,
  isGeminiAuthRejected,
  isUsableGeminiApiKey,
  markGeminiAuthRejected,
  resolveApiKey,
} from './geminiConfig.ts';

dotenv.config();

export {
  clearRejectedGeminiKeysForTest,
  getAiClient,
  isGeminiAuthFailure,
  isGeminiAuthRejected,
  isUsableGeminiApiKey,
  markGeminiAuthRejected,
  resolveApiKey,
};

// Status handler (safe public health indicator, never exposes keys or internals)
export const statusHandler = (_req: express.Request, res: express.Response) => {
  const apiKey = resolveApiKey();
  const hasKey = Boolean(apiKey && isUsableGeminiApiKey(apiKey));
  res.json({
    ok: true,
    hasApiKey: hasKey,
    model: 'gemini-4-hydrogen',
  });
};

interface WorkspaceMetricsInput {
  ordersCount: number;
  leadsCount: number;
  tasksOpenCount: number;
  lowStockCount: number;
  productsCount: number;
  clientsCount: number;
  localReceiptsCount: number;
  localReceiptsTotalUah: number;
}

function validateWorkspaceContext(raw: unknown): WorkspaceMetricsInput {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AppSecurityError(400, 'INVALID_WORKSPACE_CONTEXT', 'Контекст робочого простору має бути об’єктом.');
  }
  const obj = raw as Record<string, unknown>;
  const readNum = (k: keyof WorkspaceMetricsInput): number => {
    const v = obj[k];
    if (v === undefined) return 0;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1_000_000_000) {
      throw new AppSecurityError(400, 'INVALID_WORKSPACE_METRIC', `Некоректне числове поле ${String(k)}.`);
    }
    return v;
  };
  return {
    ordersCount: Math.trunc(readNum('ordersCount')),
    leadsCount: Math.trunc(readNum('leadsCount')),
    tasksOpenCount: Math.trunc(readNum('tasksOpenCount')),
    lowStockCount: Math.trunc(readNum('lowStockCount')),
    productsCount: Math.trunc(readNum('productsCount')),
    clientsCount: Math.trunc(readNum('clientsCount')),
    localReceiptsCount: Math.trunc(readNum('localReceiptsCount')),
    localReceiptsTotalUah: Math.round(readNum('localReceiptsTotalUah') * 100) / 100,
  };
}

interface ValidatedPosSaleItem {
  productIdOrCode: string;
  name: string;
  unit: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

function validatePosSaleItems(raw: unknown): ValidatedPosSaleItem[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 60) {
    throw new AppSecurityError(400, 'INVALID_POS_ITEMS', 'Чек має містити від 1 до 60 товарних позицій.');
  }
  return raw.map((entry, idx) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new AppSecurityError(400, 'INVALID_POS_ITEM', `Позиція #${idx + 1} має бути об’єктом.`);
    }
    const item = entry as Record<string, unknown>;
    const productIdOrCode = typeof item.productIdOrCode === 'string' ? item.productIdOrCode.trim() : '';
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    const unit = typeof item.unit === 'string' ? item.unit.trim() : 'шт';
    const unitPrice = Number(item.unitPrice);
    const quantity = Number(item.quantity);
    if (
      !productIdOrCode ||
      !name ||
      !Number.isFinite(unitPrice) ||
      unitPrice < 0 ||
      !Number.isFinite(quantity) ||
      quantity <= 0
    ) {
      throw new AppSecurityError(400, 'INVALID_POS_ITEM', `Некоректні дані товарної позиції #${idx + 1}.`);
    }
    const lineTotal = Math.round(unitPrice * quantity * 100) / 100;
    return {
      productIdOrCode: productIdOrCode.slice(0, 64),
      name: name.slice(0, 200),
      unit: unit.slice(0, 20),
      unitPrice: Math.round(unitPrice * 100) / 100,
      quantity: Math.round(quantity * 1000) / 1000,
      lineTotal,
    };
  });
}

export interface CreateApiAppOptions {
  authService?: EmployeeAuthService;
  aiClientProvider?: () => GoogleGenAI | null;
  teamChatService?: TeamChatService;
  telegramService?: TelegramMtprotoService;
}

export function createApiApp(options: CreateApiAppOptions = {}): express.Express {
  const app = express();
  const authService = options.authService ?? new EmployeeAuthService();
  const provideAiClient = options.aiClientProvider ?? getAiClient;
  const teamChatService = options.teamChatService ?? sharedTeamChatService;
  const telegramService = options.telegramService ?? sharedTelegramMtprotoService;

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  const apiPrefixes = ['/api', '/ai', '/auth', '/assistant'];

  app.use(apiPrefixes, securityHeadersMiddleware);
  app.use(apiPrefixes, enforceMaxPayloadBytes(DEFAULT_MAX_BYTES));
  app.use(apiPrefixes, requireJsonContentType);
  app.use(apiPrefixes, (req, res, next) => {
    const cleanPath = (req.originalUrl || req.url).split('?')[0].replace(/\/+$/, '');
    if (
      cleanPath === '/api/payments/pumb/callback' ||
      cleanPath === '/api/payments/terminal/callback'
    ) {
      // Серверні webhook callback-и автентифікуються HMAC-SHA256 підписом (X-Terminal-Signature), не браузерним Origin/CSRF
      next();
      return;
    }
    validateOriginAndCsrf(req, res, next);
  });
  app.use(
    apiPrefixes,
    express.json({
      limit: DEFAULT_JSON_BODY_LIMIT,
      strict: true,
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    })
  );
  app.use(apiPrefixes, prototypePollutionGuard);

  // Маршрути автентифікації та сесії
  app.use(createAuthRouter(authService));

  // Маршрути внутрішнього корпоративного чату колективу
  app.use(createTeamChatRouter(authService, teamChatService));

  // Маршрути Telegram GramJS / MTProto (разовий логін + усі чати в реальному часі)
  app.use(createTelegramRouter(authService, telegramService));

  // Маршрути двоагентної симуляції продажів (/simsales) та тестового API термінала ПУМБ
  app.use(createSimSalesRouter(provideAiClient));

  // Публічний індикатор статусу ШІ
  app.get('/api/ai/status', statusHandler);
  app.get('/ai/status', statusHandler);

  // Живий контекст середовища ERP та PostgreSQL для ШІ-Асистента
  app.get('/api/assistant/context', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const session = req.authSession;
      if (!session) {
        throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
      }
      const employee = authService.getEmployeeById(session.employeeId);
      const classDef = authService.getClassDefinition(session.classId);
      if (!employee || !classDef.allowedScreens.includes('assistant')) {
        throw new AppSecurityError(
          403,
          'FORBIDDEN_MODULE',
          'Контекст асистента недоступний для вашого класу доступу.'
        );
      }

      const envContext = await getAssistantEnvironmentContext();
      return res.json({ ok: true, data: envContext });
    } catch (error) {
      if (error instanceof AppSecurityError) {
        next(error);
        return;
      }
      console.error(formatRedactedServerLog('assistant-context', error));
      next(
        new AppSecurityError(
          503,
          'ASSISTANT_CONTEXT_UNAVAILABLE',
          'Не вдалося прочитати живий контекст середовища PostgreSQL.'
        )
      );
    }
  });

  // Захищений ендпоінт ШІ-асистента з ін’єкцією реальних даних PostgreSQL + робочого стану
  const chatHandler = async (
    req: AuthenticatedRequest,
    res: express.Response,
    next: express.NextFunction
  ) => {
    try {
      const session = req.authSession;
      if (!session) {
        throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
      }

      const employee = authService.getEmployeeById(session.employeeId);
      const classDef = authService.getClassDefinition(session.classId);
      if (!employee || !classDef.allowedScreens.includes('assistant')) {
        throw new AppSecurityError(
          403,
          'FORBIDDEN_MODULE',
          'Розділ «Асистент» недоступний для вашого класу доступу.'
        );
      }

      const body = validateStrictObject<{
        prompt: string;
        mode?: 'fast' | 'normal' | 'smart';
        conversationHistory?: ChatHistoryEntry[];
        workspaceContext?: WorkspaceMetricsInput;
      }>(
        req.body,
        {
          prompt: { type: 'string', required: true, minLength: 1, maxLength: 2500 },
          mode: { type: 'enum', required: false, values: ['fast', 'normal', 'smart'] },
          conversationHistory: {
            type: 'custom',
            required: false,
            validate: validateConversationHistory,
          },
          workspaceContext: {
            type: 'custom',
            required: false,
            validate: validateWorkspaceContext,
          },
        },
        {
          forbiddenSpoofFields: [
            'userContext',
            'role',
            'classId',
            'employeeId',
            'isAdmin',
            'permissions',
            'outlet',
          ],
        }
      );

      const ai = provideAiClient();
      if (!ai) {
        throw new AppSecurityError(
          503,
          'GEMINI_API_KEY_MISSING',
          'Сервіс ШІ тимчасово не налаштований. Перевірте GEMINI_API_KEY у налаштуваннях середовища.'
        );
      }

      const roleName = classDef.shortName;
      const userName = employee.displayName;
      const outlet = employee.assignedOutlet || employee.primaryOutlet || 'Офіс · Усі точки';

      let envSnapshotText = 'База даних PostgreSQL наразі недоступна (нульові операційні дані).';
      try {
        const envCtx = await getAssistantEnvironmentContext();
        const outletsLine = envCtx.outlets
          .map((o) => `${o.name}: ${o.receiptsCount} чек., ${o.totalUah.toFixed(2)} грн`)
          .join(' | ');
        const receiptsLine =
          envCtx.recentReceipts.length > 0
            ? envCtx.recentReceipts
                .map(
                  (r) =>
                    `${r.receiptId} (${r.receiptNumber}, ${r.source}, ${r.outletName}, ${r.paymentMethod}): ${r.totalAmount.toFixed(2)} грн`
                )
                .join('; ')
            : 'немає зафіксованих чеків';
        const txLine =
          envCtx.recentTransactions.length > 0
            ? envCtx.recentTransactions
                .map(
                  (t) =>
                    `${t.transactionId} -> receiptId=${t.receiptId ?? 'NULL'} (${t.direction}/${t.terminalStatus}, ${t.paymentMethod}): ${t.amount.toFixed(2)} грн [${t.documentRef}]`
                )
                .join('; ')
            : 'немає транзакцій';
        const logsLine =
          envCtx.recentLogs.length > 0
            ? envCtx.recentLogs
                .slice(0, 8)
                .map((l) => `[${l.eventType}] ${l.summary}`)
                .join(' || ')
            : 'журнал подій порожній';

        envSnapshotText = `СТАН POSTGRESQL (${envCtx.databaseConnected ? 'ПІДКЛЮЧЕНО' : 'ОФЛАЙН'}, згенеровано ${envCtx.generatedAtIso}):
- Каталог catalog_products: усього ${envCtx.catalogTotalSkus} SKU, з них вагових за 50 г: ${envCtx.catalogWeighted50gCount}.
- Чеки (erp_receipts): ${envCtx.receiptsCount} шт на суму ${envCtx.receiptsTotalUah.toFixed(2)} грн (Готівка: ${envCtx.cashTotalUah.toFixed(2)} грн, Картка: ${envCtx.cardTotalUah.toFixed(2)} грн).
- Транзакції (erp_transactions): усього ${envCtx.transactionsCount} (успішних приходів: ${envCtx.approvedTransactionsCount}, відмов термінала DECLINED: ${envCtx.declinedTransactionsCount}).
- Розріз по точках: ${outletsLine}
- Останні чеки: ${receiptsLine}
- Останні транзакції: ${txLine}
- Останні логи: ${logsLine}`;
      } catch (ctxErr) {
        console.warn(formatRedactedServerLog('assistant-env-load', ctxErr));
      }

      const ws = body.workspaceContext;
      const wsSnapshotText = ws
        ? `\nПОТОЧНИЙ СТАН РОБОЧОГО ПРОСТОРУ ERP:\n- Замовлень: ${ws.ordersCount}, Лідів: ${ws.leadsCount}, Відкритих задач: ${ws.tasksOpenCount}, Товарів з низьким залишком: ${ws.lowStockCount}, Позицій у локальному прайсі: ${ws.productsCount}, Карток клієнтів: ${ws.clientsCount}, Локальних POS-чеків у сесії: ${ws.localReceiptsCount} (${ws.localReceiptsTotalUah.toFixed(2)} грн).`
        : '';

      let thinkingConfig: { thinkingLevel?: ThinkingLevel } | undefined = undefined;
      if (body.mode === 'fast') {
        thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      } else if (body.mode === 'smart') {
        thinkingConfig = { thinkingLevel: ThinkingLevel.HIGH };
      }

      const historyFormatted = (body.conversationHistory ?? [])
        .slice(-6)
        .map((m) => `${m.role === 'user' ? 'Користувач' : 'Асистент'}: ${m.text}`)
        .join('\n');

      const systemInstruction = `Ти — інтелектуальний бізнес-асистент та аналітик ERP-системи мережі розливного пива й снеків «Пивна Кают Компанія» (Одеса, Україна).
Поточний користувач: ${userName} (${roleName}), локація: ${outlet}.
Компанія оперує трьома роздрібними точками (Точка «Центр», Точка «Привоз», Точка «Таїрова»), Головним складом і ізольованим симулятором /simsales.
У системі запущено чистий операційний облік (без фіктивної історії): чеки (erp_receipts) та грошові транзакції (erp_transactions) зберігаються окремо та пов’язані зовнішнім ключем receipt_id.

${envSnapshotText}${wsSnapshotText}

СУВОРІ ПРАВИЛА ПРАВДИВОСТІ:
1. Використовуй ЛИШЕ факти, цифри, ID чеків, транзакцій та SKU з контексту вище.
2. КАТЕГОРИЧНО ЗАБОРОНЕНО вигадувати неіснуючий виторг, фіктивні замовлення, борги чи підсумки. Якщо чеків, транзакцій чи замовлень 0 — чесно вкажи «0» та поясни, що облік чекає на перші реальні операції або симуляції.
3. Відповідай виключно українською мовою. Якщо доречно показати структуровані дані з середовища — заповни "table", практичну рекомендацію — в "note", а текст для клієнта — в "clientQuote".`;

      const contents = `${historyFormatted ? `Історія діалогу:\n${historyFormatted}\n\n` : ''}Запит від ${roleName} ${userName}: ${body.prompt}`;

      const modelsToTry = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-3.8-flash'];
      let lastError: unknown = null;
      let response: { text?: string } | null = null;
      let usedModel = modelsToTry[0];

      for (const modelCandidate of modelsToTry) {
        try {
          response = await ai.models.generateContent({
            model: modelCandidate,
            contents,
            config: {
              systemInstruction,
              thinkingConfig,
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  text: {
                    type: Type.STRING,
                    description: 'Основна відповідь на запит користувача українською мовою на основі реальних даних',
                  },
                  table: {
                    type: Type.OBJECT,
                    properties: {
                      headers: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                        description: 'Заголовки колонок таблиці',
                      },
                      rows: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                        },
                        description: 'Рядки таблиці з реальними даними',
                      },
                    },
                  },
                  note: {
                    type: Type.STRING,
                    description: 'Коротка порада або висновок',
                  },
                  clientQuote: {
                    type: Type.STRING,
                    description: 'Готовий текст для клієнта, якщо доречно',
                  },
                },
                required: ['text'],
              },
            },
          });
          usedModel = modelCandidate;
          break;
        } catch (err) {
          lastError = err;
          if (isGeminiAuthFailure(err)) {
            markGeminiAuthRejected(resolveApiKey());
            break;
          }
          console.warn(formatRedactedServerLog(`gemini-fallback:${modelCandidate}`, err));
        }
      }

      if (!response) {
        throw lastError || new Error('AI_MODELS_UNAVAILABLE');
      }

      const rawText = (response.text ?? '').trim();
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = { text: rawText || 'Відповідь сформована.' };
      }

      const safeReply = sanitizeAssistantReply({ ...parsed, model: usedModel });

      return res.json({
        ok: true,
        data: {
          id: `am-${Date.now()}`,
          role: 'assistant',
          ...safeReply,
        },
      });
    } catch (error) {
      if (error instanceof AppSecurityError) {
        next(error);
        return;
      }

      console.error(formatRedactedServerLog('gemini-assistant', error));
      const errObj = error as { status?: number; message?: string } | null;
      let status = typeof errObj?.status === 'number' ? errObj.status : 500;
      const rawMessage = typeof errObj?.message === 'string' ? errObj.message : '';

      try {
        const parsed = JSON.parse(rawMessage) as { error?: { code?: number } };
        if (typeof parsed?.error?.code === 'number') {
          status = parsed.error.code;
        }
      } catch {
        // Ігноруємо не-JSON помилки
      }

      if (status === 401 || rawMessage.includes('API key not valid')) {
        next(
          new AppSecurityError(
            503,
            'GEMINI_CONFIG_ERROR',
            'Ключ доступу до Gemini AI недійсний або не налаштований на сервері.'
          )
        );
        return;
      }
      if (status === 429) {
        next(
          new AppSecurityError(
            429,
            'GEMINI_RATE_LIMIT',
            'Перевищено ліміт запитів Gemini AI. Будь ласка, зачекайте хвилину.'
          )
        );
        return;
      }
      if (status === 503) {
        next(
          new AppSecurityError(
            503,
            'GEMINI_SERVICE_UNAVAILABLE',
            'Сервери Gemini тимчасово перевантажені. Спробуйте ще раз через мить.'
          )
        );
        return;
      }

      next(
        new AppSecurityError(
          502,
          'GEMINI_API_ERROR',
          'Не вдалося отримати відповідь від сервісу ШІ. Спробуйте повторити запит.'
        )
      );
    }
  };

  app.post('/api/assistant/chat', requireAuthSession, chatHandler);
  app.post('/assistant/chat', requireAuthSession, chatHandler);

  // Окремий реєстр чеків, транзакцій та журналу подій ERP (PostgreSQL)
  app.get('/api/erp/state', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const session = req.authSession;
      if (!session) {
        throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
      }
      const dbReachable = Boolean(await ensureErpSchema());
      const snapshot = await getErpLedgerSnapshot({ limit: 200 });
      return res.json({
        ok: true,
        databaseConfigured: dbReachable,
        data: snapshot,
      });
    } catch (error) {
      if (error instanceof AppSecurityError) {
        next(error);
        return;
      }
      console.error(formatRedactedServerLog('erp-state', error));
      next(new AppSecurityError(503, 'ERP_DB_ERROR', 'Не вдалося прочитати журнал чеків та транзакцій.'));
    }
  });

  app.post('/api/erp/pos/sale', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const session = req.authSession;
      if (!session) {
        throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
      }
      const employee = authService.getEmployeeById(session.employeeId);
      const classDef = authService.getClassDefinition(session.classId);
      if (!employee || !classDef.allowedScreens.includes('pos')) {
        throw new AppSecurityError(
          403,
          'FORBIDDEN_MODULE',
          'Проведення чеків на касі недоступне для вашого класу доступу.'
        );
      }

      const body = validateStrictObject<{
        receiptId: string;
        receiptNumber: string;
        outlet: 'Точка «Центр»' | 'Точка «Таїрова»' | 'Точка «Привоз»';
        paymentMethod: 'Готівка' | 'Картка';
        items: ValidatedPosSaleItem[];
      }>(req.body, {
        receiptId: { type: 'string', required: true, minLength: 3, maxLength: 80 },
        receiptNumber: { type: 'string', required: true, minLength: 2, maxLength: 40 },
        outlet: {
          type: 'enum',
          required: true,
          values: ['Точка «Центр»', 'Точка «Таїрова»', 'Точка «Привоз»'],
        },
        paymentMethod: { type: 'enum', required: true, values: ['Готівка', 'Картка'] },
        items: { type: 'custom', required: true, validate: validatePosSaleItems },
      });

      const resolvedOutlet = resolvePosOutletForUser(employee, body.outlet);
      const totalAmount = Math.round(body.items.reduce((s, item) => s + item.lineTotal, 0) * 100) / 100;

      const recorded = await recordSaleAndTransaction({
        receiptId: body.receiptId,
        receiptNumber: body.receiptNumber,
        outlet: resolvedOutlet,
        employeeId: employee.employeeId,
        source: 'pos',
        paymentMethod: body.paymentMethod,
        totalAmount,
        items: body.items,
        counterparty: `Роздріб · ${resolvedOutlet}`,
        exportedTo1C: false,
      });

      return res.json({
        ok: true,
        persistedToDb: Boolean(recorded),
        data: recorded,
      });
    } catch (error) {
      if (error instanceof AppSecurityError) {
        next(error);
        return;
      }
      console.error(formatRedactedServerLog('erp-pos-sale', error));
      next(new AppSecurityError(503, 'ERP_POS_SAVE_ERROR', 'Не вдалося зберегти чек і транзакцію в БД.'));
    }
  });

  app.post('/api/erp/1c/export', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const session = req.authSession;
      if (!session) {
        throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
      }
      validateStrictObject<Record<string, never>>(req.body ?? {}, {});
      const result = await markAllExportedTo1C(session.employeeId);
      return res.json({ ok: true, data: result });
    } catch (error) {
      if (error instanceof AppSecurityError) {
        next(error);
        return;
      }
      console.error(formatRedactedServerLog('erp-1c-export', error));
      next(new AppSecurityError(503, 'ERP_EXPORT_ERROR', 'Не вдалося оновити статус експорту в БД.'));
    }
  });

  app.post('/api/erp/log', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const session = req.authSession;
      if (!session) {
        throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
      }
      const employee = authService.getEmployeeById(session.employeeId);
      const body = validateStrictObject<{
        eventType: string;
        summary: string;
        outlet?: string;
        receiptId?: string;
        transactionId?: string;
      }>(req.body, {
        eventType: { type: 'string', required: true, minLength: 2, maxLength: 60 },
        summary: { type: 'string', required: true, minLength: 2, maxLength: 500 },
        outlet: { type: 'string', required: false, minLength: 2, maxLength: 80 },
        receiptId: { type: 'string', required: false, minLength: 2, maxLength: 80 },
        transactionId: { type: 'string', required: false, minLength: 2, maxLength: 80 },
      });

      await recordActivityLog({
        actorType: 'employee',
        actorId: session.employeeId,
        employeeId: session.employeeId,
        outlet: body.outlet ?? employee?.assignedOutlet ?? employee?.primaryOutlet ?? 'office-all',
        eventType: body.eventType,
        summary: body.summary,
        receiptId: body.receiptId ?? null,
        transactionId: body.transactionId ?? null,
      });

      return res.json({ ok: true });
    } catch (error) {
      if (error instanceof AppSecurityError) {
        next(error);
        return;
      }
      console.error(formatRedactedServerLog('erp-log', error));
      return res.json({ ok: false });
    }
  });

  app.post('/api/erp/reset', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const session = req.authSession;
      if (!session) {
        throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
      }
      if (session.classId !== 'owner') {
        throw new AppSecurityError(
          403,
          'FORBIDDEN_ROLE',
          'Обнулення операційних даних і журналу БД доступне лише керівнику.'
        );
      }
      validateStrictObject<Record<string, never>>(req.body ?? {}, {});
      await resetErpOperationalData(session.employeeId);
      const snapshot = await getErpLedgerSnapshot({ limit: 50 });
      return res.json({ ok: true, data: snapshot });
    } catch (error) {
      if (error instanceof AppSecurityError) {
        next(error);
        return;
      }
      console.error(formatRedactedServerLog('erp-reset', error));
      next(new AppSecurityError(503, 'ERP_RESET_ERROR', 'Не вдалося обнулити операційні таблиці БД.'));
    }
  });

  // Статус каталогу PostgreSQL, читання та синхронізація (керівник)
  app.get('/api/catalog/status', async (_req, res) => {
    const dbUrl = resolveDatabaseUrl();
    const csvRows = loadCatalogRowsFromCsv();
    const csvCategoryCounts = summarizeCatalogCategories(csvRows);
    let postgresSummary: {
      totalRows: number;
      weighted50gCount: number;
      categoryCounts: Record<string, number>;
    } | null = null;
    let postgresReachable = false;

    if (dbUrl) {
      try {
        postgresSummary = await getCatalogPostgresSummary(dbUrl);
        postgresReachable = true;
      } catch (err) {
        console.warn(formatRedactedServerLog('catalog-status', err));
      }
    }

    res.json({
      ok: true,
      databaseConfigured: Boolean(dbUrl),
      postgresReachable,
      csvCatalogCount: csvRows.length,
      per50gItemsCount: csvRows.filter((r) => r.unit === '50 г').length,
      csvCategoryCounts,
      postgresSummary,
    });
  });

  app.get('/api/catalog/products', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const session = req.authSession;
      if (!session) {
        throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
      }
      const classDef = authService.getClassDefinition(session.classId);
      if (
        !classDef.allowedScreens.includes('pos') &&
        !classDef.allowedScreens.includes('products')
      ) {
        throw new AppSecurityError(403, 'FORBIDDEN_MODULE', 'Каталог товарів недоступний.');
      }

      const search = typeof req.query.search === 'string' ? req.query.search.slice(0, 120) : '';
      const category = typeof req.query.category === 'string' ? req.query.category.slice(0, 60) : '';
      const rawLimit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 1000;
      const rawOffset = typeof req.query.offset === 'string' ? Number(req.query.offset) : 0;
      const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 5000) : 1000;
      const offset = Number.isFinite(rawOffset) ? Math.max(Math.trunc(rawOffset), 0) : 0;

      if (resolveDatabaseUrl()) {
        const result = await queryCatalogProductsFromPostgres({ search, category, limit, offset });
        return res.json({
          ok: true,
          source: 'postgresql',
          returned: result.rows.length,
          ...result,
        });
      }

      const allCsvRows = loadCatalogRowsFromCsv();
      const categoryCounts = summarizeCatalogCategories(allCsvRows);
      let rows = allCsvRows;
      if (category) {
        rows = rows.filter((r) => r.category === category);
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        rows = rows.filter(
          (r) =>
            r.name.toLowerCase().includes(q) ||
            r.code.toLowerCase().includes(q) ||
            r.barcode.includes(q)
        );
      }
      const sliced = rows.slice(offset, offset + limit);
      return res.json({
        ok: true,
        source: 'csv-fallback',
        total: rows.length,
        returned: sliced.length,
        categoryCounts,
        rows: sliced,
      });
    } catch (error) {
      if (error instanceof AppSecurityError) {
        next(error);
        return;
      }
      console.error(formatRedactedServerLog('catalog-query', error));
      next(
        new AppSecurityError(
          503,
          'CATALOG_DB_ERROR',
          'Не вдалося завантажити каталог товарів із бази даних.'
        )
      );
    }
  });

  app.post('/api/catalog/upload', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const session = req.authSession;
      if (!session) {
        throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
      }
      if (session.classId !== 'owner') {
        throw new AppSecurityError(
          403,
          'FORBIDDEN_ROLE',
          'Синхронізація каталогу з PostgreSQL доступна лише керівнику.'
        );
      }

      validateStrictObject<Record<string, never>>(req.body ?? {}, {});

      const dbUrl = resolveDatabaseUrl();
      if (!dbUrl) {
        throw new AppSecurityError(
          503,
          'DATABASE_URL_MISSING',
          'Змінна DATABASE_URL ще не додана в середовище (.env). Додайте URL бази PostgreSQL для завантаження каталогу.'
        );
      }

      const rows = loadCatalogRowsFromCsv();
      const result = await uploadCatalogToPostgres(rows, dbUrl);
      return res.json({ ok: true, data: result });
    } catch (error) {
      if (error instanceof AppSecurityError) {
        next(error);
        return;
      }
      console.error(formatRedactedServerLog('catalog-upload', error));
      next(
        new AppSecurityError(
          502,
          'CATALOG_UPLOAD_FAILED',
          'Не вдалося завантажити каталог у PostgreSQL. Перевірте доступність сервера БД.'
        )
      );
    }
  });

  app.use(apiPrefixes, (_req, _res, next) => {
    next(new AppSecurityError(404, 'API_ROUTE_NOT_FOUND', 'Маршрут API не знайдено.'));
  });

  app.use(safeErrorMiddleware);
  return app;
}

const app = createApiApp();
export default app;
