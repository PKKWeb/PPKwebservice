import express from 'express';
import dotenv from 'dotenv';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import { attachOperations } from '../db/operations/routes.ts';
import { createDocsLibRouter } from './docslib.ts';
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
  deleteDiscountCardInDb,
  deleteDiscountOutletInDb,
  deleteDiscountRuleInDb,
  ensureErpSchema,
  getAssistantEnvironmentContext,
  getErpLedgerSnapshot,
  loadDiscountStateFromDb,
  markAllExportedTo1C,
  recordActivityLog,
  recordSaleAndTransaction,
  resetErpOperationalData,
  upsertDiscountCardInDb,
  upsertDiscountOutletInDb,
  upsertDiscountRuleInDb,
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
import { DocumentVaultService } from './documentVault.ts';
import {
  clearRejectedGeminiKeysForTest,
  getAiClient,
  isGeminiAuthFailure,
  isGeminiAuthRejected,
  isUsableGeminiApiKey,
  markGeminiAuthRejected,
  resolveApiKey,
} from './geminiConfig.ts';
import {
  DEFAULT_FOP_ENTITY_CONFIG,
  SEED_BEER_TECH_LOSS_ACTS,
  SEED_FORM496_DOCS,
  SEED_PAYROLL_MONTHS,
  SEED_TRADE_LOCATIONS,
  SEED_Z_REPORTS,
} from '../src/data/fop3SeedData.ts';
import {
  addDaysToIso,
  computeDeterministicPayloadHash,
  FOP3_2026_CONSTANTS,
  reconcileZReportWithBank,
  round2,
} from '../src/utils/fop3Accounting.ts';
import {
  SEED_MONTHLY_SALES_PLANS,
  SEED_SHIFT_CASH_RECORDS,
} from '../src/data/payrollSeedData.ts';
import {
  computeMonthlyOutletActuals,
  formatMonthIsoLabel,
  getDefaultSalaryConfigForClass,
  normalizeSalaryConfig,
} from '../src/utils/payrollLogic.ts';
import {
  canAccessVaultCategory,
  canAccessVaultDocument,
  resolveVaultLocationId,
  sanitizeStorageSegment,
} from '../src/utils/documentVaultLogic.ts';
import { cloneSeedDiscountState } from '../src/data/discountSeedData.ts';
import {
  canManageDiscounts,
  isDiscountRuleActiveOnDate,
  lookupDiscountCard,
  normalizeCardToken,
  PRODUCT_CATEGORIES_LIST,
} from '../src/utils/discountLogic.ts';
import type {
  BeerTechLossAct,
  DiscountCardRecord,
  DiscountIdentificationMode,
  DiscountOutletConfig,
  DiscountSystemState,
  EmployeeClassId,
  EmployeeSalaryConfig,
  EmployeeShiftCashRecord,
  FopEntityConfig,
  FopTaxSystem,
  MonthlySalesPlan,
  OutletDiscountRule,
  ProductCategory,
  RetailOutlet,
  StoreTransfer,
  UserProfile,
  VaultDocCategory,
  VaultLocationId,
  VaultVerificationStatus,
  ZReportRecord,
} from '../src/types/crm.ts';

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
  documentVaultService?: DocumentVaultService;
}

export function createApiApp(options: CreateApiAppOptions = {}): express.Express {
  const app = express();
  const authService = options.authService ?? new EmployeeAuthService();
  const provideAiClient = options.aiClientProvider ?? getAiClient;
  const teamChatService = options.teamChatService ?? sharedTeamChatService;
  const telegramService = options.telegramService ?? sharedTelegramMtprotoService;
  const documentVaultService =
    options.documentVaultService ??
    new DocumentVaultService({ aiClientProvider: provideAiClient });

  // In-memory server-authoritative FOP-3 WORM ledger, legal config, and staff payroll state (per app instance)
  let serverFopConfig: FopEntityConfig = { ...DEFAULT_FOP_ENTITY_CONFIG };
  const serverZReports: ZReportRecord[] = SEED_Z_REPORTS.map((z) => ({ ...z }));
  const serverTechLossActs: BeerTechLossAct[] = SEED_BEER_TECH_LOSS_ACTS.map((a) => ({ ...a }));
  const serverMonthlyPlans: MonthlySalesPlan[] = SEED_MONTHLY_SALES_PLANS.map((p) => ({
    ...p,
    outletTargetsUah: { ...p.outletTargetsUah },
  }));
  const serverShiftCashRecords: EmployeeShiftCashRecord[] = SEED_SHIFT_CASH_RECORDS.map((s) => ({
    ...s,
  }));
  const serverDiscounts: DiscountSystemState = cloneSeedDiscountState();
  let discountsHydratedFromDb = false;

  const ensureDiscountsHydrated = async (): Promise<void> => {
    if (discountsHydratedFromDb) return;
    discountsHydratedFromDb = true;
    try {
      const dbState = await loadDiscountStateFromDb();
      if (dbState && dbState.outlets.length > 0) {
        serverDiscounts.outlets.splice(0, serverDiscounts.outlets.length, ...dbState.outlets);
        serverDiscounts.rules.splice(0, serverDiscounts.rules.length, ...dbState.rules);
        serverDiscounts.cards.splice(0, serverDiscounts.cards.length, ...dbState.cards);
      }
    } catch (err) {
      console.warn(formatRedactedServerLog('discounts-db-hydrate', err));
    }
  };

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  const apiPrefixes = ['/api', '/ai', '/auth', '/assistant'];
  const VAULT_UPLOAD_MAX_JSON_BYTES = 35 * 1024 * 1024;
  const defaultSizeGuard = enforceMaxPayloadBytes(DEFAULT_MAX_BYTES);
  const vaultUploadSizeGuard = enforceMaxPayloadBytes(VAULT_UPLOAD_MAX_JSON_BYTES);
  const defaultJsonParser = express.json({
    limit: DEFAULT_JSON_BODY_LIMIT,
    strict: true,
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: string }).rawBody = buf.toString('utf8');
    },
  });
  const vaultUploadJsonParser = express.json({
    limit: '35mb',
    strict: true,
  });

  app.use(apiPrefixes, securityHeadersMiddleware);
  app.use(apiPrefixes, (req, res, next) => {
    const cleanPath = (req.originalUrl || req.url).split('?')[0].replace(/\/+$/, '');
    if (cleanPath === '/api/vault/upload' && req.method.toUpperCase() === 'POST') {
      vaultUploadSizeGuard(req, res, next);
      return;
    }
    defaultSizeGuard(req, res, next);
  });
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
  app.use(apiPrefixes, (req, res, next) => {
    const cleanPath = (req.originalUrl || req.url).split('?')[0].replace(/\/+$/, '');
    if (cleanPath === '/api/vault/upload' && req.method.toUpperCase() === 'POST') {
      vaultUploadJsonParser(req, res, next);
      return;
    }
    defaultJsonParser(req, res, next);
  });
  app.use(apiPrefixes, prototypePollutionGuard);

  // Маршрути автентифікації та сесії
  app.use(createAuthRouter(authService));

  // Маршрути внутрішнього корпоративного чату колективу
  app.use(createTeamChatRouter(authService, teamChatService));

  // Маршрути Telegram GramJS / MTProto (разовий логін + усі чати в реальному часі)
  app.use(createTelegramRouter(authService, telegramService));

  // Маршрути двоагентної симуляції продажів (/simsales) та тестового API термінала ПУМБ
  app.use(createSimSalesRouter(provideAiClient, documentVaultService));

  // Приватна інтерактивна документація (/api/docs/*) із серверною авторизацією та ACL
  app.use(createDocsLibRouter(authService));
  attachOperations(app, authService, documentVaultService);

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
        paymentMethod: 'Готівка' | 'Картка' | 'Комбінована';
        items: ValidatedPosSaleItem[];
        discountCardNumber?: string;
        discountTotalUah?: number;
      }>(req.body, {
        receiptId: { type: 'string', required: true, minLength: 3, maxLength: 80 },
        receiptNumber: { type: 'string', required: true, minLength: 2, maxLength: 40 },
        outlet: {
          type: 'enum',
          required: true,
          values: ['Точка «Центр»', 'Точка «Таїрова»', 'Точка «Привоз»'],
        },
        paymentMethod: {
          type: 'enum',
          required: true,
          values: ['Готівка', 'Картка', 'Комбінована'],
        },
        items: { type: 'custom', required: true, validate: validatePosSaleItems },
        discountCardNumber: { type: 'string', required: false, minLength: 1, maxLength: 60 },
        discountTotalUah: { type: 'number', required: false, min: 0, max: 10_000_000 },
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
        logPayload: body.discountCardNumber
          ? {
              discountCardNumber: body.discountCardNumber,
              discountTotalUah: round2(body.discountTotalUah ?? 0),
            }
          : undefined,
      });

      let r2Archived = false;
      let r2Error: string | undefined;
      let vaultDocumentId: string | undefined;
      try {
        const archivedSale = await documentVaultService.archiveSaleReceipt(
          {
            receiptId: body.receiptId,
            receiptNumber: body.receiptNumber,
            outlet: resolvedOutlet,
            fopRnokpp: serverFopConfig.rnokpp,
            paymentMethod: body.paymentMethod,
            totalAmount,
            counterparty: `Роздріб · ${resolvedOutlet}`,
            source: 'pos',
            items: body.items.map((it) => ({
              code: it.productIdOrCode,
              name: it.name,
              unit: it.unit,
              unitPrice: it.unitPrice,
              quantity: it.quantity,
              lineTotal: it.lineTotal,
            })),
          },
          {
            employeeId: employee.employeeId,
            classId: employee.classId,
            assignedOutlet: employee.assignedOutlet,
            name: employee.fullName,
          }
        );
        r2Archived = archivedSale.r2Written;
        r2Error = archivedSale.r2Error;
        vaultDocumentId = archivedSale.doc.id;
      } catch (vaultErr) {
        r2Error = vaultErr instanceof Error ? vaultErr.message : 'Помилка запису чеку у R2';
        console.warn(formatRedactedServerLog('vault-pos-sale-autoarchive', vaultErr));
      }

      return res.json({
        ok: true,
        persistedToDb: Boolean(recorded),
        r2Archived,
        r2Error,
        vaultDocumentId,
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

  // =========================================================================
  // FOP Group 3 (2026) Compliance Routes: WORM Z-Reports, IBAN Recon, Config
  // =========================================================================
  app.get('/api/erp/fop3/state', requireAuthSession, (req: AuthenticatedRequest, res, next) => {
    try {
      const session = req.authSession;
      if (!session) {
        throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
      }
      const allowedClasses = new Set(['owner', 'manager', 'accountant', 'cashier']);
      if (!allowedClasses.has(session.classId)) {
        throw new AppSecurityError(403, 'FORBIDDEN_ROLE', 'Доступ до реєстру ФОП-3 обмежено.');
      }
      return res.json({
        ok: true,
        data: {
          fopConfig: serverFopConfig,
          zReports: serverZReports,
          locations: SEED_TRADE_LOCATIONS,
          payrolls: SEED_PAYROLL_MONTHS,
          form496Docs: SEED_FORM496_DOCS,
          techLossActs: serverTechLossActs,
        },
      });
    } catch (error) {
      next(error);
    }
  });

  app.put('/api/erp/fop3/config', requireAuthSession, (req: AuthenticatedRequest, res, next) => {
    try {
      const session = req.authSession;
      if (!session) {
        throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
      }
      if (session.classId !== 'owner') {
        throw new AppSecurityError(
          403,
          'FORBIDDEN_ROLE',
          'Зміна податкової конфігурації ФОП 3-ї групи доступна виключно Власнику.'
        );
      }
      const body = validateStrictObject<{
        taxSystem?: FopTaxSystem;
        esvExempt?: boolean;
        acquiringFeeDefaultPct?: number;
        priorYearToDateIncomeUah?: number;
      }>(req.body, {
        taxSystem: {
          type: 'enum',
          required: false,
          values: ['SINGLE_TAX_3_5_NO_VAT', 'SINGLE_TAX_3_3_WITH_VAT'],
        },
        esvExempt: { type: 'boolean', required: false },
        acquiringFeeDefaultPct: { type: 'number', required: false, min: 0, max: 6 },
        priorYearToDateIncomeUah: { type: 'number', required: false, min: 0, max: 25_000_000 },
      });

      const nextTaxSystem = body.taxSystem ?? serverFopConfig.taxSystem;
      const isVat = nextTaxSystem === 'SINGLE_TAX_3_3_WITH_VAT';
      const actor = authService.getEmployeeById(session.employeeId);
      serverFopConfig = {
        ...serverFopConfig,
        taxSystem: nextTaxSystem,
        vatRate: isVat ? 20 : 0,
        singleTaxRate: isVat ? 3 : 5,
        esvExempt: body.esvExempt ?? serverFopConfig.esvExempt,
        acquiringFeeDefaultPct:
          body.acquiringFeeDefaultPct !== undefined
            ? round2(body.acquiringFeeDefaultPct)
            : serverFopConfig.acquiringFeeDefaultPct,
        priorYearToDateIncomeUah:
          body.priorYearToDateIncomeUah !== undefined
            ? round2(body.priorYearToDateIncomeUah)
            : serverFopConfig.priorYearToDateIncomeUah,
        updatedAtIso: new Date().toISOString(),
        updatedBy: actor?.fullName ?? session.employeeId,
      };
      return res.json({ ok: true, data: serverFopConfig });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/erp/z-reports', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const session = req.authSession;
      if (!session) {
        throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
      }
      if (!['owner', 'manager', 'cashier'].includes(session.classId)) {
        throw new AppSecurityError(
          403,
          'FORBIDDEN_ROLE',
          'Закриття зміни та формування Z-звіту доступне лише Касиру, Керівнику або Власнику.'
        );
      }

      const employee = authService.getEmployeeById(session.employeeId);
      if (!employee) {
        throw new AppSecurityError(401, 'UNAUTHORIZED', 'Профіль співробітника не знайдено.');
      }

      const body = validateStrictObject<{
        outlet: RetailOutlet;
        shiftDateIso: string;
        receiptsCount: number;
        returnsCount?: number;
        cashSalesGross: number;
        cardTerminalGross: number;
        returnsCashGross?: number;
        returnsCardGross?: number;
        exciseSalesGross: number;
        exciseTax5Amount: number;
        nonExciseSalesGross: number;
        singleTaxIncomeBase: number;
        vatAmount?: number;
        serviceInCash?: number;
        serviceOutCash?: number;
        offlineHoursInShift?: number;
      }>(req.body, {
        outlet: {
          type: 'enum',
          required: true,
          values: ['Точка «Центр»', 'Точка «Таїрова»', 'Точка «Привоз»'],
        },
        shiftDateIso: { type: 'string', required: true, minLength: 10, maxLength: 10 },
        receiptsCount: { type: 'number', required: true, min: 0, max: 10_000 },
        returnsCount: { type: 'number', required: false, min: 0, max: 1_000 },
        cashSalesGross: { type: 'number', required: true, min: 0, max: 10_000_000 },
        cardTerminalGross: { type: 'number', required: true, min: 0, max: 10_000_000 },
        returnsCashGross: { type: 'number', required: false, min: 0, max: 10_000_000 },
        returnsCardGross: { type: 'number', required: false, min: 0, max: 10_000_000 },
        exciseSalesGross: { type: 'number', required: true, min: 0, max: 10_000_000 },
        exciseTax5Amount: { type: 'number', required: true, min: 0, max: 1_000_000 },
        nonExciseSalesGross: { type: 'number', required: true, min: 0, max: 10_000_000 },
        singleTaxIncomeBase: { type: 'number', required: true, min: 0, max: 10_000_000 },
        vatAmount: { type: 'number', required: false, min: 0, max: 5_000_000 },
        serviceInCash: { type: 'number', required: false, min: 0, max: 1_000_000 },
        serviceOutCash: { type: 'number', required: false, min: 0, max: 1_000_000 },
        offlineHoursInShift: { type: 'number', required: false, min: 0, max: 36 },
      });

      const resolvedOutlet = resolvePosOutletForUser(employee, body.outlet);
      const loc =
        SEED_TRADE_LOCATIONS.find((l) => l.outletName === resolvedOutlet) ??
        SEED_TRADE_LOCATIONS[0];
      const nowIso = new Date().toISOString();
      const seq = serverZReports.length + 143;
      const fiscalZNumber = `Z-${body.shiftDateIso.replace(/-/g, '')}-${String(seq).padStart(4, '0')}`;
      const totalSalesGross = round2(body.cashSalesGross + body.cardTerminalGross);
      const totalReturnsGross = round2((body.returnsCashGross ?? 0) + (body.returnsCardGross ?? 0));
      const exciseBaseAmount = round2(Math.max(0, body.exciseSalesGross - body.exciseTax5Amount));

      const corePayload = {
        fiscalZNumber,
        prroFiscalNumber: loc.prroFiscalNumber,
        fopRnokpp: serverFopConfig.rnokpp,
        katottgCode: loc.katottgCode,
        shiftDateIso: body.shiftDateIso,
        totalSalesGross,
        totalReturnsGross,
        exciseTax5Amount: round2(body.exciseTax5Amount),
        singleTaxIncomeBase: round2(body.singleTaxIncomeBase),
        closedAtIso: nowIso,
      };

      const record: ZReportRecord = {
        id: `zrep-${Date.now()}-${seq}`,
        outlet: resolvedOutlet,
        fopRnokpp: serverFopConfig.rnokpp,
        katottgCode: loc.katottgCode,
        prroFiscalNumber: loc.prroFiscalNumber,
        fiscalZNumber,
        shiftDateIso: body.shiftDateIso,
        openedAtIso: `${body.shiftDateIso}T09:00:00.000Z`,
        closedAtIso: nowIso,
        closedByEmployeeId: employee.employeeId,
        closedByName: employee.fullName,
        receiptsCount: Math.trunc(body.receiptsCount),
        returnsCount: Math.trunc(body.returnsCount ?? 0),
        cashSalesGross: round2(body.cashSalesGross),
        cardTerminalGross: round2(body.cardTerminalGross),
        totalSalesGross,
        returnsCashGross: round2(body.returnsCashGross ?? 0),
        returnsCardGross: round2(body.returnsCardGross ?? 0),
        totalReturnsGross,
        exciseSalesGross: round2(body.exciseSalesGross),
        exciseBaseAmount,
        exciseTax5Amount: round2(body.exciseTax5Amount),
        nonExciseSalesGross: round2(body.nonExciseSalesGross),
        singleTaxIncomeBase: round2(body.singleTaxIncomeBase),
        vatAmount: round2(body.vatAmount ?? 0),
        serviceInCash: round2(body.serviceInCash ?? 2000),
        serviceOutCash: round2(body.serviceOutCash ?? 0),
        offlineModeUsed: (body.offlineHoursInShift ?? 0) > 0,
        offlineHoursInShift: round2(body.offlineHoursInShift ?? 0),
        reconciliationStatus: body.cardTerminalGross === 0 ? 'reconciled' : 'pending',
        bankNetCreditedAmount: body.cardTerminalGross === 0 ? 0 : undefined,
        acquiringFeeAmount: body.cardTerminalGross === 0 ? 0 : undefined,
        reconciliationDiffUah: body.cardTerminalGross === 0 ? 0 : undefined,
        payloadSha256: computeDeterministicPayloadHash(corePayload),
        retentionUntilIso: addDaysToIso(
          body.shiftDateIso,
          FOP3_2026_CONSTANTS.WORM_RETENTION_DAYS
        ),
        immutable: true,
      };

      serverZReports.unshift(record);
      let r2Archived = false;
      let r2Error: string | undefined;
      let vaultDocumentId: string | undefined;
      try {
        const archivedZ = await documentVaultService.archiveZReport(record, {
          employeeId: employee.employeeId,
          classId: employee.classId,
          assignedOutlet: employee.assignedOutlet,
          name: employee.fullName,
        });
        const ws = documentVaultService.getLastR2WriteResult(archivedZ.storageKey);
        r2Archived = ws.writtenToR2;
        r2Error = ws.error;
        vaultDocumentId = archivedZ.id;
      } catch (err) {
        r2Error = err instanceof Error ? err.message : 'Помилка запису Z-звіту у R2';
        console.warn(formatRedactedServerLog('vault-zreport-autoarchive', err));
      }
      return res.status(201).json({
        ok: true,
        data: record,
        r2Archived,
        r2Error,
        vaultDocumentId,
      });
    } catch (error) {
      next(error);
    }
  });

  app.post(
    '/api/erp/z-reports/:id/reconcile',
    requireAuthSession,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const session = req.authSession;
        if (!session) {
          throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
        }
        if (session.classId !== 'accountant' && session.classId !== 'owner') {
          throw new AppSecurityError(
            403,
            'FORBIDDEN_ROLE',
            '3-стороння звірка Z-звіту з банківською випискою IBAN доступна лише Бухгалтеру або Власнику.'
          );
        }
        const zId = String(req.params.id ?? '').trim();
        const idx = serverZReports.findIndex((z) => z.id === zId);
        if (idx === -1) {
          throw new AppSecurityError(404, 'Z_REPORT_NOT_FOUND', 'Z-звіт не знайдено.');
        }

        const body = validateStrictObject<{
          bankNetCreditedAmount: number;
          acquiringFeeAmount: number;
          bankStatementDateIso: string;
        }>(req.body, {
          bankNetCreditedAmount: { type: 'number', required: true, min: 0, max: 10_000_000 },
          acquiringFeeAmount: { type: 'number', required: true, min: 0, max: 1_000_000 },
          bankStatementDateIso: { type: 'string', required: true, minLength: 10, maxLength: 10 },
        });

        const actor = authService.getEmployeeById(session.employeeId);
        const updated = reconcileZReportWithBank(serverZReports[idx], {
          bankNetCreditedAmount: body.bankNetCreditedAmount,
          acquiringFeeAmount: body.acquiringFeeAmount,
          bankStatementDateIso: body.bankStatementDateIso,
          reconciledBy: actor?.fullName ?? session.employeeId,
        });
        serverZReports[idx] = updated;
        return res.json({ ok: true, data: updated });
      } catch (error) {
        next(error);
      }
    }
  );

  // WORM immutability guard: deleting fiscal Z-reports is strictly forbidden even for Owner (1,825 days retention)
  app.delete(
    '/api/erp/z-reports/:id',
    requireAuthSession,
    (_req: AuthenticatedRequest, _res, next) => {
      next(
        new AppSecurityError(
          403,
          'IMMUTABLE_FISCAL_RECORD',
          'Видалення фіскального Z-звіту ЗАБОРОНЕНО (WORM-захист, обов’язкове зберігання 1 825 днів за ст. 44 ПКУ та Законом про РРО).'
        )
      );
    }
  );

  app.post(
    '/api/erp/tech-loss/:id/approve',
    requireAuthSession,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const session = req.authSession;
        if (!session) {
          throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
        }
        if (session.classId !== 'owner' && session.classId !== 'manager') {
          throw new AppSecurityError(
            403,
            'FORBIDDEN_ROLE',
            'Погодження актів технологічних втрат доступне лише Керівнику (≤ 3%) або Власнику (> 3%).'
          );
        }
        const actId = String(req.params.id ?? '').trim();
        const idx = serverTechLossActs.findIndex((a) => a.id === actId);
        if (idx === -1) {
          throw new AppSecurityError(404, 'TECH_LOSS_NOT_FOUND', 'Акт технологічних втрат не знайдено.');
        }
        const target = serverTechLossActs[idx];
        if (
          target.lossPct > FOP3_2026_CONSTANTS.BEER_TECH_LOSS_NORM_MAX_PCT &&
          session.classId !== 'owner'
        ) {
          throw new AppSecurityError(
            403,
            'OWNER_APPROVAL_REQUIRED',
            `Втрати ${target.lossPct}% перевищують норму 3,0%. Погодження доступне виключно Власнику.`
          );
        }
        const actor = authService.getEmployeeById(session.employeeId);
        const cls = authService.getClassDefinition(session.classId);
        serverTechLossActs[idx] = {
          ...target,
          status: 'APPROVED',
          approvedBy: `${actor?.fullName ?? session.employeeId} (${cls.shortName})`,
        };
        return res.json({ ok: true, data: serverTechLossActs[idx] });
      } catch (error) {
        next(error);
      }
    }
  );

  // =========================================================================
  // Staff Directory, Individual Salary Config & Monthly Sales Plan Routes
  // =========================================================================
  const RETAIL_OUTLETS_LIST: RetailOutlet[] = [
    'Точка «Центр»',
    'Точка «Таїрова»',
    'Точка «Привоз»',
  ];

  const EMPLOYEE_CLASS_LIST: EmployeeClassId[] = [
    'owner',
    'manager',
    'warehouse_keeper',
    'cashier',
    'accountant',
  ];

  const parseSalaryConfigInput = (
    raw: unknown,
    classId: EmployeeClassId,
    assignedOutlet?: RetailOutlet
  ): EmployeeSalaryConfig => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return getDefaultSalaryConfigForClass(classId);
    }
    const obj = raw as Record<string, unknown>;
    const baseRateUah = Number(obj.baseRateUah);
    const planBonusRateUah = Number(obj.planBonusRateUah);
    const shiftCommissionPct =
      obj.shiftCommissionPct === undefined ? 5 : Number(obj.shiftCommissionPct);
    const planScope = obj.planScope === 'outlet' ? 'outlet' : obj.planScope === 'network' ? 'network' : undefined;

    if (
      !Number.isFinite(baseRateUah) ||
      baseRateUah < 0 ||
      baseRateUah > 500_000 ||
      !Number.isFinite(planBonusRateUah) ||
      planBonusRateUah < 0 ||
      planBonusRateUah > 500_000 ||
      !Number.isFinite(shiftCommissionPct) ||
      shiftCommissionPct < 0 ||
      shiftCommissionPct > 50
    ) {
      throw new AppSecurityError(
        400,
        'INVALID_SALARY_CONFIG',
        'Некоректні параметри ставки або відсотка від кас.'
      );
    }
    if (planBonusRateUah < baseRateUah) {
      throw new AppSecurityError(
        400,
        'INVALID_PLAN_BONUS_RATE',
        'Перерахована ставка при виконанні плану не може бути нижчою за базову ставку.'
      );
    }

    return normalizeSalaryConfig({
      classId,
      assignedOutlet,
      salaryConfig: {
        baseRateUah,
        planBonusRateUah,
        shiftCommissionPct,
        planScope: planScope ?? (classId === 'cashier' ? 'outlet' : 'network'),
      },
    });
  };

  const buildInitialsFromName = (fullName: string): string => {
    const parts = fullName
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (parts.length === 0) return 'СП';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
  };

  // Owner & Manager ONLY: full staff roster, monthly plans, and shift cash ledger
  app.get('/api/erp/staff/state', requireAuthSession, (req: AuthenticatedRequest, res, next) => {
    try {
      const session = req.authSession;
      if (!session) {
        throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
      }
      if (session.classId !== 'owner' && session.classId !== 'manager') {
        throw new AppSecurityError(
          403,
          'FORBIDDEN_ROLE',
          'Розділ «Персонал» і розрахунок зарплат колективу доступні лише Керівнику або Власнику.'
        );
      }
      return res.json({
        ok: true,
        data: {
          employees: authService.listEmployees(),
          monthlyPlans: serverMonthlyPlans.map((p) => ({
            ...p,
            outletTargetsUah: { ...p.outletTargetsUah },
          })),
          shiftRecords: serverShiftCashRecords.map((s) => ({ ...s })),
        },
      });
    } catch (error) {
      next(error);
    }
  });

  // Any authenticated employee: strictly OWN salary config, OWN shifts, monthly plans, and aggregated outlet actuals (no coworker salaries)
  app.get('/api/erp/payroll/my', requireAuthSession, (req: AuthenticatedRequest, res, next) => {
    try {
      const session = req.authSession;
      if (!session) {
        throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
      }
      const employee = authService.getEmployeeById(session.employeeId);
      if (!employee) {
        throw new AppSecurityError(404, 'EMPLOYEE_NOT_FOUND', 'Профіль співробітника не знайдено.');
      }
      const ownShifts = serverShiftCashRecords
        .filter((s) => s.employeeId === employee.employeeId)
        .map((s) => ({ ...s }));

      const monthSet = new Set<string>(serverMonthlyPlans.map((p) => p.monthIso));
      for (const s of serverShiftCashRecords) {
        monthSet.add(s.shiftDateIso.slice(0, 7));
      }
      const outletActualsByMonth: Record<string, Record<RetailOutlet, number>> = {};
      for (const mIso of monthSet) {
        const summary = computeMonthlyOutletActuals({
          monthIso: mIso,
          shiftRecords: serverShiftCashRecords,
          zReports: serverZReports,
          posReceipts: [],
        });
        outletActualsByMonth[mIso] = summary.outletActualsUah;
      }

      return res.json({
        ok: true,
        data: {
          employee,
          monthlyPlans: serverMonthlyPlans.map((p) => ({
            ...p,
            outletTargetsUah: { ...p.outletTargetsUah },
          })),
          shiftRecords: ownShifts,
          outletActualsByMonth,
        },
      });
    } catch (error) {
      next(error);
    }
  });

  // Owner & Manager ONLY: add a new employee with individual salary & plan bonus rates
  app.post(
    '/api/erp/staff/employees',
    requireAuthSession,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const session = req.authSession;
        if (!session) {
          throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
        }
        if (session.classId !== 'owner' && session.classId !== 'manager') {
          throw new AppSecurityError(
            403,
            'FORBIDDEN_ROLE',
            'Додавання нових працівників доступне лише Керівнику або Власнику.'
          );
        }

        const body = validateStrictObject<{
          fullName: string;
          displayName?: string;
          classId: EmployeeClassId;
          position: string;
          department?: string;
          email: string;
          phone: string;
          telegram?: string;
          primaryOutlet: string;
          assignedOutlet?: RetailOutlet;
          workSchedule?: string;
          city?: string;
          salaryConfig?: EmployeeSalaryConfig;
        }>(req.body, {
          fullName: { type: 'string', required: true, minLength: 3, maxLength: 120 },
          displayName: { type: 'string', required: false, minLength: 2, maxLength: 60 },
          classId: { type: 'enum', required: true, values: EMPLOYEE_CLASS_LIST },
          position: { type: 'string', required: true, minLength: 2, maxLength: 100 },
          department: { type: 'string', required: false, minLength: 2, maxLength: 100 },
          email: { type: 'string', required: true, minLength: 5, maxLength: 120 },
          phone: { type: 'string', required: true, minLength: 6, maxLength: 40 },
          telegram: { type: 'string', required: false, minLength: 2, maxLength: 60 },
          primaryOutlet: { type: 'string', required: true, minLength: 2, maxLength: 100 },
          assignedOutlet: { type: 'enum', required: false, values: RETAIL_OUTLETS_LIST },
          workSchedule: { type: 'string', required: false, minLength: 2, maxLength: 80 },
          city: { type: 'string', required: false, minLength: 2, maxLength: 60 },
          salaryConfig: {
            type: 'custom',
            required: false,
            validate: (raw) => raw,
          },
        });

        if (session.classId === 'manager' && body.classId === 'owner') {
          throw new AppSecurityError(
            403,
            'ROLE_ELEVATION_FORBIDDEN',
            'Керівник не може створювати профілі класу «Власник».'
          );
        }

        const resolvedAssignedOutlet: RetailOutlet | undefined =
          body.classId === 'cashier'
            ? body.assignedOutlet ??
              (RETAIL_OUTLETS_LIST.includes(body.primaryOutlet as RetailOutlet)
                ? (body.primaryOutlet as RetailOutlet)
                : 'Точка «Центр»')
            : body.assignedOutlet;

        const actor = authService.getEmployeeById(session.employeeId);
        const salaryConfig: EmployeeSalaryConfig = {
          ...parseSalaryConfigInput(body.salaryConfig, body.classId, resolvedAssignedOutlet),
          updatedAtIso: new Date().toISOString(),
          updatedBy: actor?.fullName ?? session.employeeId,
        };
        const existingList = authService.listEmployees();
        const nextNum =
          existingList.reduce((max, e) => {
            const m = /^emp-(\d+)$/.exec(e.employeeId);
            return m ? Math.max(max, Number(m[1])) : max;
          }, existingList.length) + 1;

        const cleanFullName = body.fullName.trim();
        const cleanDisplayName =
          (body.displayName && body.displayName.trim()) ||
          cleanFullName.split(/\s+/)[0] ||
          cleanFullName;
        const cleanTelegram =
          body.telegram && body.telegram.trim()
            ? body.telegram.trim().startsWith('@')
              ? body.telegram.trim()
              : `@${body.telegram.trim()}`
            : `@emp_${nextNum}`;

        const clsDef = authService.getClassDefinition(body.classId);
        const todayIso = new Date().toISOString().slice(0, 10);
        const [yy, mm, dd] = todayIso.split('-');
        const hireDateUk = `${dd}.${mm}.${yy}`;

        const newProfile: UserProfile = {
          employeeId: `emp-${nextNum}`,
          classId: body.classId,
          displayName: cleanDisplayName,
          fullName: cleanFullName,
          initial: buildInitialsFromName(cleanDisplayName).slice(0, 1) || 'С',
          position: body.position.trim(),
          department: body.department?.trim() || clsDef.name,
          accessLevel: clsDef.shortName,
          email: body.email.trim().toLowerCase(),
          phone: body.phone.trim(),
          telegram: cleanTelegram,
          telegramThreadId: `chat-emp-${nextNum}`,
          city: body.city?.trim() || 'Одеса',
          birthDate: '01.01.1995',
          hireDate: hireDateUk,
          workSchedule: body.workSchedule?.trim() || 'Змінний · 09:00–21:00',
          primaryOutlet: resolvedAssignedOutlet ?? body.primaryOutlet.trim(),
          assignedOutlet: resolvedAssignedOutlet,
          shiftStatus: 'На зміні',
          telegramAlerts: true,
          salaryConfig,
        };

        const created = authService.createEmployee(newProfile);
        return res.status(201).json({ ok: true, data: created });
      } catch (error) {
        next(error);
      }
    }
  );

  // Owner & Manager ONLY: edit employee profile & individual salary/recalculation config
  app.put(
    '/api/erp/staff/employees/:id',
    requireAuthSession,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const session = req.authSession;
        if (!session) {
          throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
        }
        if (session.classId !== 'owner' && session.classId !== 'manager') {
          throw new AppSecurityError(
            403,
            'FORBIDDEN_ROLE',
            'Редагування профілів та ставок працівників доступне лише Керівнику або Власнику.'
          );
        }

        const targetId = String(req.params.id ?? '').trim();
        const existing = authService.getEmployeeById(targetId);
        if (!existing) {
          throw new AppSecurityError(404, 'EMPLOYEE_NOT_FOUND', 'Співробітника не знайдено.');
        }

        if (session.classId === 'manager' && existing.classId === 'owner') {
          throw new AppSecurityError(
            403,
            'ROLE_ELEVATION_FORBIDDEN',
            'Керівник не може редагувати профіль або ставку Власника.'
          );
        }

        const body = validateStrictObject<{
          fullName?: string;
          displayName?: string;
          classId?: EmployeeClassId;
          position?: string;
          department?: string;
          email?: string;
          phone?: string;
          telegram?: string;
          primaryOutlet?: string;
          assignedOutlet?: RetailOutlet | null;
          workSchedule?: string;
          shiftStatus?: 'На зміні' | 'У виїзді' | 'Поза офісом';
          salaryConfig?: EmployeeSalaryConfig;
        }>(req.body, {
          fullName: { type: 'string', required: false, minLength: 3, maxLength: 120 },
          displayName: { type: 'string', required: false, minLength: 2, maxLength: 60 },
          classId: { type: 'enum', required: false, values: EMPLOYEE_CLASS_LIST },
          position: { type: 'string', required: false, minLength: 2, maxLength: 100 },
          department: { type: 'string', required: false, minLength: 2, maxLength: 100 },
          email: { type: 'string', required: false, minLength: 5, maxLength: 120 },
          phone: { type: 'string', required: false, minLength: 6, maxLength: 40 },
          telegram: { type: 'string', required: false, minLength: 2, maxLength: 60 },
          primaryOutlet: { type: 'string', required: false, minLength: 2, maxLength: 100 },
          assignedOutlet: {
            type: 'custom',
            required: false,
            validate: (v) => {
              if (v === null || v === undefined || v === '') return null;
              if (typeof v === 'string' && RETAIL_OUTLETS_LIST.includes(v as RetailOutlet)) {
                return v as RetailOutlet;
              }
              throw new AppSecurityError(400, 'INVALID_OUTLET', 'Некоректна торгова точка.');
            },
          },
          workSchedule: { type: 'string', required: false, minLength: 2, maxLength: 80 },
          shiftStatus: {
            type: 'enum',
            required: false,
            values: ['На зміні', 'У виїзді', 'Поза офісом'],
          },
          salaryConfig: {
            type: 'custom',
            required: false,
            validate: (raw) => raw,
          },
        });

        const nextClassId = body.classId ?? existing.classId;
        if (session.classId === 'manager' && nextClassId === 'owner') {
          throw new AppSecurityError(
            403,
            'ROLE_ELEVATION_FORBIDDEN',
            'Керівник не може підвищувати співробітника до класу «Власник».'
          );
        }

        const nextAssignedOutlet: RetailOutlet | undefined =
          body.assignedOutlet === null
            ? undefined
            : body.assignedOutlet ?? existing.assignedOutlet;

        const actor = authService.getEmployeeById(session.employeeId);
        const nextFullName = body.fullName?.trim() || existing.fullName;
        const nextDisplayName = body.displayName?.trim() || existing.displayName;
        const nextSalaryConfig: EmployeeSalaryConfig = body.salaryConfig
          ? {
              ...parseSalaryConfigInput(body.salaryConfig, nextClassId, nextAssignedOutlet),
              updatedAtIso: new Date().toISOString(),
              updatedBy: actor?.fullName ?? session.employeeId,
            }
          : existing.salaryConfig;
        const clsDef = authService.getClassDefinition(nextClassId);

        const updated = authService.updateEmployee(targetId, {
          fullName: nextFullName,
          displayName: nextDisplayName,
          initial: buildInitialsFromName(nextDisplayName).slice(0, 1) || existing.initial,
          classId: nextClassId,
          accessLevel: clsDef.shortName,
          position: body.position?.trim() || existing.position,
          department: body.department?.trim() || existing.department,
          email: body.email?.trim().toLowerCase() || existing.email,
          phone: body.phone?.trim() || existing.phone,
          telegram: body.telegram?.trim() || existing.telegram,
          primaryOutlet:
            nextClassId === 'cashier' && nextAssignedOutlet
              ? nextAssignedOutlet
              : body.primaryOutlet?.trim() || existing.primaryOutlet,
          assignedOutlet: nextAssignedOutlet,
          workSchedule: body.workSchedule?.trim() || existing.workSchedule,
          shiftStatus: body.shiftStatus ?? existing.shiftStatus,
          salaryConfig: nextSalaryConfig,
        });

        return res.json({ ok: true, data: updated });
      } catch (error) {
        next(error);
      }
    }
  );

  // Owner & Manager ONLY: set or update monthly sales plan (triggers automatic rate recalculation)
  app.put(
    '/api/erp/staff/plans/:monthIso',
    requireAuthSession,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const session = req.authSession;
        if (!session) {
          throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
        }
        if (session.classId !== 'owner' && session.classId !== 'manager') {
          throw new AppSecurityError(
            403,
            'FORBIDDEN_ROLE',
            'Встановлення місячного плану продажів доступне лише Керівнику або Власнику.'
          );
        }

        const monthIso = String(req.params.monthIso ?? '').trim();
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthIso)) {
          throw new AppSecurityError(
            400,
            'INVALID_MONTH_FORMAT',
            'Формат місяця має бути YYYY-MM (наприклад, 2026-12).'
          );
        }

        const body = validateStrictObject<{
          outletTargetsUah: Record<RetailOutlet, number>;
          networkTargetCashUah?: number;
          note?: string;
        }>(req.body, {
          outletTargetsUah: {
            type: 'custom',
            required: true,
            validate: (raw) => {
              if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
                throw new AppSecurityError(
                  400,
                  'INVALID_OUTLET_TARGETS',
                  'Планові показники по точках мають бути об’єктом.'
                );
              }
              const obj = raw as Record<string, unknown>;
              const result: Record<RetailOutlet, number> = {
                'Точка «Центр»': 0,
                'Точка «Таїрова»': 0,
                'Точка «Привоз»': 0,
              };
              for (const outlet of RETAIL_OUTLETS_LIST) {
                const n = Number(obj[outlet]);
                if (!Number.isFinite(n) || n < 0 || n > 50_000_000) {
                  throw new AppSecurityError(
                    400,
                    'INVALID_OUTLET_TARGET',
                    `Некоректна планова сума для ${outlet}.`
                  );
                }
                result[outlet] = round2(n);
              }
              return result;
            },
          },
          networkTargetCashUah: { type: 'number', required: false, min: 0, max: 100_000_000 },
          note: { type: 'string', required: false, minLength: 0, maxLength: 300 },
        });

        const summedOutlets = round2(
          body.outletTargetsUah['Точка «Центр»'] +
            body.outletTargetsUah['Точка «Таїрова»'] +
            body.outletTargetsUah['Точка «Привоз»']
        );
        const networkTarget =
          body.networkTargetCashUah !== undefined
            ? round2(body.networkTargetCashUah)
            : summedOutlets;

        const actor = authService.getEmployeeById(session.employeeId);
        const labels = formatMonthIsoLabel(monthIso);
        const nextPlan: MonthlySalesPlan = {
          monthIso,
          monthLabel: labels.monthLabel,
          shortLabel: labels.shortLabel,
          networkTargetCashUah: networkTarget,
          outletTargetsUah: body.outletTargetsUah,
          note: body.note?.trim() || undefined,
          updatedAtIso: new Date().toISOString(),
          updatedBy: actor?.fullName ?? session.employeeId,
        };

        const idx = serverMonthlyPlans.findIndex((p) => p.monthIso === monthIso);
        if (idx >= 0) {
          serverMonthlyPlans[idx] = nextPlan;
        } else {
          serverMonthlyPlans.push(nextPlan);
          serverMonthlyPlans.sort((a, b) => a.monthIso.localeCompare(b.monthIso));
        }

        return res.json({ ok: true, data: nextPlan });
      } catch (error) {
        next(error);
      }
    }
  );

  // Owner & Manager ONLY: add a worked shift cash record for an employee
  app.post(
    '/api/erp/staff/shifts',
    requireAuthSession,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const session = req.authSession;
        if (!session) {
          throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
        }
        if (session.classId !== 'owner' && session.classId !== 'manager') {
          throw new AppSecurityError(
            403,
            'FORBIDDEN_ROLE',
            'Додавання відпрацьованих змін доступне лише Керівнику або Власнику.'
          );
        }

        const body = validateStrictObject<{
          employeeId: string;
          shiftDateIso: string;
          outlet: RetailOutlet | 'Головний склад' | 'Офіс · Усі точки';
          cashRegisterTotalUah: number;
          receiptsCount: number;
          note?: string;
        }>(req.body, {
          employeeId: { type: 'string', required: true, minLength: 2, maxLength: 40 },
          shiftDateIso: { type: 'string', required: true, minLength: 10, maxLength: 10 },
          outlet: {
            type: 'enum',
            required: true,
            values: [...RETAIL_OUTLETS_LIST, 'Головний склад', 'Офіс · Усі точки'],
          },
          cashRegisterTotalUah: { type: 'number', required: true, min: 0, max: 10_000_000 },
          receiptsCount: { type: 'number', required: true, min: 0, max: 10_000 },
          note: { type: 'string', required: false, minLength: 0, maxLength: 200 },
        });

        if (!/^\d{4}-\d{2}-\d{2}$/.test(body.shiftDateIso)) {
          throw new AppSecurityError(400, 'INVALID_DATE', 'Некоректна дата зміни (YYYY-MM-DD).');
        }
        const emp = authService.getEmployeeById(body.employeeId);
        if (!emp) {
          throw new AppSecurityError(404, 'EMPLOYEE_NOT_FOUND', 'Співробітника не знайдено.');
        }

        const record: EmployeeShiftCashRecord = {
          id: `sh-${Date.now()}-${serverShiftCashRecords.length + 1}`,
          employeeId: emp.employeeId,
          monthIso: body.shiftDateIso.slice(0, 7),
          shiftDateIso: body.shiftDateIso,
          outlet: body.outlet,
          cashRegisterTotalUah: round2(body.cashRegisterTotalUah),
          receiptsCount: Math.trunc(body.receiptsCount),
          source: 'manual',
          note: body.note?.trim() || undefined,
        };
        serverShiftCashRecords.push(record);
        return res.status(201).json({ ok: true, data: record });
      } catch (error) {
        next(error);
      }
    }
  );

  // =========================================================================
  // Discount System Routes (Configuration strictly restricted to Owner & Manager)
  // =========================================================================
  const DISCOUNT_ID_MODES: DiscountIdentificationMode[] = ['card', 'barcode', 'phone'];

  const requireDiscountManager = (session: AuthenticatedRequest['authSession']) => {
    if (!session) {
      throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
    }
    if (!canManageDiscounts(session.classId)) {
      throw new AppSecurityError(
        403,
        'FORBIDDEN_ROLE',
        'Налаштування точок, умов та розміру дисконтів доступне виключно Керівнику або Власнику.'
      );
    }
    return session;
  };

  app.get(
    '/api/erp/discounts',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const session = req.authSession;
        if (!session) {
          throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
        }
        if (
          !canManageDiscounts(session.classId) &&
          session.classId !== 'cashier'
        ) {
          throw new AppSecurityError(
            403,
            'FORBIDDEN_ROLE',
            'Доступ до дисконтної системи обмежено для вашого класу доступу.'
          );
        }

        await ensureDiscountsHydrated();
        if (canManageDiscounts(session.classId)) {
          return res.json({ ok: true, data: serverDiscounts });
        }

        const emp = authService.getEmployeeById(session.employeeId);
        const ownOutlet = emp?.assignedOutlet ?? emp?.primaryOutlet;
        const scopedOutlets = serverDiscounts.outlets.filter(
          (o) => !ownOutlet || o.outletName === ownOutlet
        );
        const scopedRules = serverDiscounts.rules.filter(
          (r) => r.enabled && (!ownOutlet || r.outletName === ownOutlet)
        );
        const activeCards = serverDiscounts.cards.filter((c) => c.active);
        return res.json({
          ok: true,
          data: {
            outlets: scopedOutlets,
            rules: scopedRules,
            cards: activeCards,
          },
        });
      } catch (error) {
        next(error);
      }
    }
  );

  app.post(
    '/api/erp/discounts/lookup',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const session = req.authSession;
        if (!session) {
          throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
        }
        if (!canManageDiscounts(session.classId) && session.classId !== 'cashier') {
          throw new AppSecurityError(403, 'FORBIDDEN_ROLE', 'Перевірка дисконту недоступна для вашої ролі.');
        }

        await ensureDiscountsHydrated();
        const body = validateStrictObject<{ query: string; outlet?: string }>(req.body, {
          query: { type: 'string', required: true, minLength: 1, maxLength: 80 },
          outlet: { type: 'string', required: false, minLength: 1, maxLength: 100 },
        });

        const emp = authService.getEmployeeById(session.employeeId);
        const targetOutlet =
          session.classId === 'cashier' && emp?.assignedOutlet
            ? emp.assignedOutlet
            : body.outlet?.trim() || emp?.assignedOutlet || 'Точка «Центр»';

        const lookup = lookupDiscountCard(serverDiscounts.cards, body.query);
        const outletCfg = serverDiscounts.outlets.find(
          (o) => o.outletName.toLowerCase() === targetOutlet.toLowerCase()
        );
        const todayIso = new Date().toISOString().slice(0, 10);
        const applicableRules =
          lookup.card && outletCfg?.enabled
            ? serverDiscounts.rules.filter(
                (r) =>
                  (r.outletId === outletCfg.id || r.outletName === outletCfg.outletName) &&
                  isDiscountRuleActiveOnDate(r, todayIso) &&
                  (!lookup.matchedBy || r.identificationModes.includes(lookup.matchedBy))
              )
            : [];

        return res.json({
          ok: true,
          data: {
            ...lookup,
            outletName: targetOutlet,
            outletEnabled: Boolean(outletCfg?.enabled),
            applicableRules,
          },
        });
      } catch (error) {
        next(error);
      }
    }
  );

  // Owner & Manager ONLY: Add outlet to discount list («Додати точку»)
  app.post(
    '/api/erp/discounts/outlets',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const session = requireDiscountManager(req.authSession);
        await ensureDiscountsHydrated();

        const body = validateStrictObject<{
          outletName: string;
          address?: string;
          enabled?: boolean;
        }>(req.body, {
          outletName: { type: 'string', required: true, minLength: 2, maxLength: 100 },
          address: { type: 'string', required: false, minLength: 0, maxLength: 180 },
          enabled: { type: 'boolean', required: false },
        });

        const cleanName = body.outletName.trim();
        const duplicate = serverDiscounts.outlets.some(
          (o) => o.outletName.trim().toLowerCase() === cleanName.toLowerCase()
        );
        if (duplicate) {
          throw new AppSecurityError(
            409,
            'DISCOUNT_OUTLET_EXISTS',
            `Точка «${cleanName}» уже додана до дисконтної програми.`
          );
        }

        const actor = authService.getEmployeeById(session.employeeId);
        const created: DiscountOutletConfig = {
          id: `disc-outlet-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          outletName: cleanName,
          address: body.address?.trim() || undefined,
          enabled: body.enabled ?? true,
          createdAtIso: new Date().toISOString(),
          createdBy: actor?.fullName ?? session.employeeId,
        };
        serverDiscounts.outlets.push(created);
        await upsertDiscountOutletInDb(created).catch(() => {});
        await recordActivityLog({
          actorType: 'employee',
          actorId: session.employeeId,
          employeeId: session.employeeId,
          eventType: 'DISCOUNT_OUTLET_ADDED',
          summary: `Додано точку «${created.outletName}» до дисконтної програми (${actor?.fullName ?? session.employeeId})`,
        }).catch(() => {});

        return res.status(201).json({ ok: true, data: created });
      } catch (error) {
        next(error);
      }
    }
  );

  // Owner & Manager ONLY: Toggle/edit discount outlet
  app.patch(
    '/api/erp/discounts/outlets/:id',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        requireDiscountManager(req.authSession);
        await ensureDiscountsHydrated();

        const outletId = String(req.params.id ?? '').trim();
        const idx = serverDiscounts.outlets.findIndex((o) => o.id === outletId);
        if (idx === -1) {
          throw new AppSecurityError(404, 'DISCOUNT_OUTLET_NOT_FOUND', 'Точку в дисконтній системі не знайдено.');
        }

        const body = validateStrictObject<{
          outletName?: string;
          address?: string;
          enabled?: boolean;
        }>(req.body, {
          outletName: { type: 'string', required: false, minLength: 2, maxLength: 100 },
          address: { type: 'string', required: false, minLength: 0, maxLength: 180 },
          enabled: { type: 'boolean', required: false },
        });

        const prev = serverDiscounts.outlets[idx];
        const nextOutlet: DiscountOutletConfig = {
          ...prev,
          outletName: body.outletName?.trim() || prev.outletName,
          address: body.address !== undefined ? body.address.trim() || undefined : prev.address,
          enabled: body.enabled ?? prev.enabled,
        };
        serverDiscounts.outlets[idx] = nextOutlet;

        if (nextOutlet.outletName !== prev.outletName) {
          for (let i = 0; i < serverDiscounts.rules.length; i += 1) {
            if (serverDiscounts.rules[i].outletId === outletId) {
              serverDiscounts.rules[i] = {
                ...serverDiscounts.rules[i],
                outletName: nextOutlet.outletName,
              };
              await upsertDiscountRuleInDb(serverDiscounts.rules[i]).catch(() => {});
            }
          }
        }
        await upsertDiscountOutletInDb(nextOutlet).catch(() => {});
        return res.json({ ok: true, data: nextOutlet });
      } catch (error) {
        next(error);
      }
    }
  );

  // Owner & Manager ONLY: Remove outlet from discount list
  app.delete(
    '/api/erp/discounts/outlets/:id',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const session = requireDiscountManager(req.authSession);
        await ensureDiscountsHydrated();

        const outletId = String(req.params.id ?? '').trim();
        const idx = serverDiscounts.outlets.findIndex((o) => o.id === outletId);
        if (idx === -1) {
          throw new AppSecurityError(404, 'DISCOUNT_OUTLET_NOT_FOUND', 'Точку в дисконтній системі не знайдено.');
        }

        const [removed] = serverDiscounts.outlets.splice(idx, 1);
        for (let i = serverDiscounts.rules.length - 1; i >= 0; i -= 1) {
          if (serverDiscounts.rules[i].outletId === outletId) {
            serverDiscounts.rules.splice(i, 1);
          }
        }
        await deleteDiscountOutletInDb(outletId).catch(() => {});
        await recordActivityLog({
          actorType: 'employee',
          actorId: session.employeeId,
          employeeId: session.employeeId,
          eventType: 'DISCOUNT_OUTLET_REMOVED',
          summary: `Видалено точку «${removed.outletName}» зі списку точок з дисконтами`,
        }).catch(() => {});
        return res.json({ ok: true, data: { id: outletId } });
      } catch (error) {
        next(error);
      }
    }
  );

  // Owner & Manager ONLY: Add category discount rule to an outlet («Додати дисконт на точку»)
  app.post(
    '/api/erp/discounts/rules',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const session = requireDiscountManager(req.authSession);
        await ensureDiscountsHydrated();

        const body = validateStrictObject<{
          outletId: string;
          title: string;
          discountPercent: number;
          categories: ProductCategory[];
          identificationModes?: DiscountIdentificationMode[];
          minReceiptAmountUah?: number;
          validFromIso?: string;
          validToIso?: string;
          conditionsText?: string;
          enabled?: boolean;
        }>(req.body, {
          outletId: { type: 'string', required: true, minLength: 2, maxLength: 80 },
          title: { type: 'string', required: true, minLength: 2, maxLength: 140 },
          discountPercent: { type: 'number', required: true, min: 1, max: 99 },
          categories: {
            type: 'custom',
            required: true,
            validate: (raw) => {
              if (!Array.isArray(raw) || raw.length === 0) {
                throw new AppSecurityError(
                  400,
                  'INVALID_DISCOUNT_CATEGORIES',
                  'Оберіть хоча б одну категорію товарів для знижки.'
                );
              }
              const valid = Array.from(
                new Set(
                  raw.filter(
                    (c): c is ProductCategory =>
                      typeof c === 'string' &&
                      PRODUCT_CATEGORIES_LIST.includes(c as ProductCategory)
                  )
                )
              );
              if (valid.length === 0) {
                throw new AppSecurityError(
                  400,
                  'INVALID_DISCOUNT_CATEGORIES',
                  'Некоректні категорії товарів.'
                );
              }
              return valid;
            },
          },
          identificationModes: {
            type: 'custom',
            required: false,
            validate: (raw) => {
              if (!Array.isArray(raw) || raw.length === 0) {
                return ['card', 'barcode', 'phone'] as DiscountIdentificationMode[];
              }
              const valid = Array.from(
                new Set(
                  raw.filter(
                    (m): m is DiscountIdentificationMode =>
                      typeof m === 'string' &&
                      DISCOUNT_ID_MODES.includes(m as DiscountIdentificationMode)
                  )
                )
              );
              if (valid.length === 0) {
                throw new AppSecurityError(
                  400,
                  'INVALID_IDENTIFICATION_MODES',
                  'Оберіть спосіб ідентифікації (картка, штрихкод або телефон).'
                );
              }
              return valid;
            },
          },
          minReceiptAmountUah: { type: 'number', required: false, min: 0, max: 1_000_000 },
          validFromIso: { type: 'string', required: false, minLength: 0, maxLength: 10 },
          validToIso: { type: 'string', required: false, minLength: 0, maxLength: 10 },
          conditionsText: { type: 'string', required: false, minLength: 0, maxLength: 300 },
          enabled: { type: 'boolean', required: false },
        });

        const outlet = serverDiscounts.outlets.find((o) => o.id === body.outletId);
        if (!outlet) {
          throw new AppSecurityError(
            404,
            'DISCOUNT_OUTLET_NOT_FOUND',
            'Вибрану торгову точку не знайдено в дисконтній програмі.'
          );
        }

        const fromIso = body.validFromIso?.trim() || undefined;
        const toIso = body.validToIso?.trim() || undefined;
        if (fromIso && !/^\d{4}-\d{2}-\d{2}$/.test(fromIso)) {
          throw new AppSecurityError(400, 'INVALID_DATE', 'Некоректна дата початку дії (YYYY-MM-DD).');
        }
        if (toIso && !/^\d{4}-\d{2}-\d{2}$/.test(toIso)) {
          throw new AppSecurityError(400, 'INVALID_DATE', 'Некоректна дата завершення дії (YYYY-MM-DD).');
        }

        const actor = authService.getEmployeeById(session.employeeId);
        const rule: OutletDiscountRule = {
          id: `drule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          outletId: outlet.id,
          outletName: outlet.outletName,
          title: body.title.trim(),
          discountPercent: Math.round(body.discountPercent),
          categories: body.categories,
          identificationModes: body.identificationModes ?? ['card', 'barcode', 'phone'],
          minReceiptAmountUah: round2(body.minReceiptAmountUah ?? 0),
          validFromIso: fromIso,
          validToIso: toIso,
          conditionsText: body.conditionsText?.trim() || undefined,
          enabled: body.enabled ?? true,
          createdBy: actor?.fullName ?? session.employeeId,
          updatedAtIso: new Date().toISOString(),
        };

        serverDiscounts.rules.unshift(rule);
        await upsertDiscountRuleInDb(rule).catch(() => {});
        await recordActivityLog({
          actorType: 'employee',
          actorId: session.employeeId,
          employeeId: session.employeeId,
          eventType: 'DISCOUNT_RULE_CREATED',
          summary: `Додано дисконт ${rule.discountPercent}% (${rule.categories.join(', ')}) на ${rule.outletName}`,
        }).catch(() => {});

        return res.status(201).json({ ok: true, data: rule });
      } catch (error) {
        next(error);
      }
    }
  );

  // Owner & Manager ONLY: Update or toggle discount rule
  app.patch(
    '/api/erp/discounts/rules/:id',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        requireDiscountManager(req.authSession);
        await ensureDiscountsHydrated();

        const ruleId = String(req.params.id ?? '').trim();
        const idx = serverDiscounts.rules.findIndex((r) => r.id === ruleId);
        if (idx === -1) {
          throw new AppSecurityError(404, 'DISCOUNT_RULE_NOT_FOUND', 'Правило дисконту не знайдено.');
        }

        const body = validateStrictObject<{
          title?: string;
          discountPercent?: number;
          categories?: ProductCategory[];
          identificationModes?: DiscountIdentificationMode[];
          minReceiptAmountUah?: number;
          validFromIso?: string | null;
          validToIso?: string | null;
          conditionsText?: string;
          enabled?: boolean;
        }>(req.body, {
          title: { type: 'string', required: false, minLength: 2, maxLength: 140 },
          discountPercent: { type: 'number', required: false, min: 1, max: 99 },
          categories: {
            type: 'custom',
            required: false,
            validate: (raw) => {
              if (!Array.isArray(raw) || raw.length === 0) {
                throw new AppSecurityError(400, 'INVALID_DISCOUNT_CATEGORIES', 'Оберіть хоча б одну категорію.');
              }
              return raw.filter(
                (c): c is ProductCategory =>
                  typeof c === 'string' && PRODUCT_CATEGORIES_LIST.includes(c as ProductCategory)
              );
            },
          },
          identificationModes: {
            type: 'custom',
            required: false,
            validate: (raw) => {
              if (!Array.isArray(raw) || raw.length === 0) {
                throw new AppSecurityError(400, 'INVALID_IDENTIFICATION_MODES', 'Оберіть спосіб ідентифікації.');
              }
              return raw.filter(
                (m): m is DiscountIdentificationMode =>
                  typeof m === 'string' && DISCOUNT_ID_MODES.includes(m as DiscountIdentificationMode)
              );
            },
          },
          minReceiptAmountUah: { type: 'number', required: false, min: 0, max: 1_000_000 },
          validFromIso: { type: 'custom', required: false, validate: (v) => (typeof v === 'string' ? v : null) },
          validToIso: { type: 'custom', required: false, validate: (v) => (typeof v === 'string' ? v : null) },
          conditionsText: { type: 'string', required: false, minLength: 0, maxLength: 300 },
          enabled: { type: 'boolean', required: false },
        });

        const prev = serverDiscounts.rules[idx];
        const updated: OutletDiscountRule = {
          ...prev,
          title: body.title?.trim() || prev.title,
          discountPercent:
            body.discountPercent !== undefined ? Math.round(body.discountPercent) : prev.discountPercent,
          categories:
            body.categories && body.categories.length > 0 ? body.categories : prev.categories,
          identificationModes:
            body.identificationModes && body.identificationModes.length > 0
              ? body.identificationModes
              : prev.identificationModes,
          minReceiptAmountUah:
            body.minReceiptAmountUah !== undefined
              ? round2(body.minReceiptAmountUah)
              : prev.minReceiptAmountUah,
          validFromIso:
            body.validFromIso === null ? undefined : body.validFromIso?.trim() || prev.validFromIso,
          validToIso:
            body.validToIso === null ? undefined : body.validToIso?.trim() || prev.validToIso,
          conditionsText:
            body.conditionsText !== undefined
              ? body.conditionsText.trim() || undefined
              : prev.conditionsText,
          enabled: body.enabled ?? prev.enabled,
          updatedAtIso: new Date().toISOString(),
        };

        serverDiscounts.rules[idx] = updated;
        await upsertDiscountRuleInDb(updated).catch(() => {});
        return res.json({ ok: true, data: updated });
      } catch (error) {
        next(error);
      }
    }
  );

  // Owner & Manager ONLY: Delete discount rule («Видалити дисконт»)
  app.delete(
    '/api/erp/discounts/rules/:id',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const session = requireDiscountManager(req.authSession);
        await ensureDiscountsHydrated();

        const ruleId = String(req.params.id ?? '').trim();
        const idx = serverDiscounts.rules.findIndex((r) => r.id === ruleId);
        if (idx === -1) {
          throw new AppSecurityError(404, 'DISCOUNT_RULE_NOT_FOUND', 'Дисконт не знайдено.');
        }

        const [removed] = serverDiscounts.rules.splice(idx, 1);
        await deleteDiscountRuleInDb(ruleId).catch(() => {});
        await recordActivityLog({
          actorType: 'employee',
          actorId: session.employeeId,
          employeeId: session.employeeId,
          eventType: 'DISCOUNT_RULE_DELETED',
          summary: `Видалено дисконт «${removed.title}» (${removed.discountPercent}%) з ${removed.outletName}`,
        }).catch(() => {});

        return res.json({ ok: true, data: { id: ruleId } });
      } catch (error) {
        next(error);
      }
    }
  );

  // Owner & Manager ONLY: Register / update / delete discount cards & barcodes
  app.post(
    '/api/erp/discounts/cards',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        requireDiscountManager(req.authSession);
        await ensureDiscountsHydrated();

        const body = validateStrictObject<{
          holderName: string;
          phone: string;
          cardNumber: string;
          barcode: string;
          tierLabel?: string;
          preferredOutlet?: string;
        }>(req.body, {
          holderName: { type: 'string', required: true, minLength: 2, maxLength: 120 },
          phone: { type: 'string', required: true, minLength: 7, maxLength: 40 },
          cardNumber: { type: 'string', required: true, minLength: 2, maxLength: 40 },
          barcode: { type: 'string', required: true, minLength: 6, maxLength: 40 },
          tierLabel: { type: 'string', required: false, minLength: 2, maxLength: 60 },
          preferredOutlet: { type: 'string', required: false, minLength: 0, maxLength: 100 },
        });

        const cleanCardNum = body.cardNumber.trim();
        const cleanBarcode = body.barcode.replace(/\D+/g, '');
        if (cleanBarcode.length < 6) {
          throw new AppSecurityError(
            400,
            'INVALID_BARCODE',
            'Штрихкод дисконтної картки має містити щонайменше 6 цифр.'
          );
        }

        const dup = serverDiscounts.cards.some(
          (c) =>
            normalizeCardToken(c.cardNumber) === normalizeCardToken(cleanCardNum) ||
            c.barcode.replace(/\D+/g, '') === cleanBarcode
        );
        if (dup) {
          throw new AppSecurityError(
            409,
            'DISCOUNT_CARD_EXISTS',
            'Картка з таким номером або штрихкодом уже зареєстрована.'
          );
        }

        const card: DiscountCardRecord = {
          id: `dcard-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          holderName: body.holderName.trim(),
          phone: body.phone.trim(),
          cardNumber: cleanCardNum,
          barcode: cleanBarcode,
          tierLabel: body.tierLabel?.trim() || 'Постійний гість',
          preferredOutlet: body.preferredOutlet?.trim() || undefined,
          active: true,
          issuedAtIso: new Date().toISOString().slice(0, 10),
        };
        serverDiscounts.cards.unshift(card);
        await upsertDiscountCardInDb(card).catch(() => {});
        return res.status(201).json({ ok: true, data: card });
      } catch (error) {
        next(error);
      }
    }
  );

  app.patch(
    '/api/erp/discounts/cards/:id',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        requireDiscountManager(req.authSession);
        await ensureDiscountsHydrated();

        const cardId = String(req.params.id ?? '').trim();
        const idx = serverDiscounts.cards.findIndex((c) => c.id === cardId);
        if (idx === -1) {
          throw new AppSecurityError(404, 'DISCOUNT_CARD_NOT_FOUND', 'Дисконтну картку не знайдено.');
        }
        const body = validateStrictObject<{ active?: boolean; tierLabel?: string }>(req.body, {
          active: { type: 'boolean', required: false },
          tierLabel: { type: 'string', required: false, minLength: 2, maxLength: 60 },
        });
        const updated: DiscountCardRecord = {
          ...serverDiscounts.cards[idx],
          active: body.active ?? serverDiscounts.cards[idx].active,
          tierLabel: body.tierLabel?.trim() || serverDiscounts.cards[idx].tierLabel,
        };
        serverDiscounts.cards[idx] = updated;
        await upsertDiscountCardInDb(updated).catch(() => {});
        return res.json({ ok: true, data: updated });
      } catch (error) {
        next(error);
      }
    }
  );

  app.delete(
    '/api/erp/discounts/cards/:id',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        requireDiscountManager(req.authSession);
        await ensureDiscountsHydrated();

        const cardId = String(req.params.id ?? '').trim();
        const idx = serverDiscounts.cards.findIndex((c) => c.id === cardId);
        if (idx === -1) {
          throw new AppSecurityError(404, 'DISCOUNT_CARD_NOT_FOUND', 'Дисконтну картку не знайдено.');
        }
        serverDiscounts.cards.splice(idx, 1);
        await deleteDiscountCardInDb(cardId).catch(() => {});
        return res.json({ ok: true, data: { id: cardId } });
      } catch (error) {
        next(error);
      }
    }
  );

  // =========================================================================
  // Company Document Vault (Cloudflare R2 WORM + PostgreSQL Catalog + Stage 2 Prep)
  // =========================================================================
  const VAULT_CATEGORIES: VaultDocCategory[] = [
    'license',
    'z_report',
    'tax_report',
    'primary_496',
    'transfer',
    'bank',
    'hr',
    'operational',
  ];
  const VAULT_LOCATIONS: VaultLocationId[] = ['office', 'warehouse', 'center', 'tairova', 'privoz'];

  const resolveVaultActor = (session: NonNullable<AuthenticatedRequest['authSession']>) => {
    const emp = authService.getEmployeeById(session.employeeId);
    return {
      employeeId: session.employeeId,
      classId: session.classId,
      assignedOutlet: emp?.assignedOutlet,
      name: emp?.fullName ?? session.employeeId,
    };
  };

  app.get('/api/vault/status', requireAuthSession, async (_req: AuthenticatedRequest, res, next) => {
    try {
      const status = await documentVaultService.getStatus();
      return res.json({ ok: true, data: status });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/vault/sync-r2', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const session = req.authSession;
      if (!session) {
        throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
      }
      if (session.classId !== 'owner' && session.classId !== 'accountant') {
        throw new AppSecurityError(
          403,
          'FORBIDDEN_ROLE',
          'Синхронізація файлів із Cloudflare R2 доступна Власнику або Бухгалтеру.'
        );
      }
      const actor = resolveVaultActor(session);
      const syncResult = await documentVaultService.syncMissingDocumentsToR2(actor);
      return res.json({ ok: true, data: syncResult });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/vault/ensure-bucket', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const session = req.authSession;
      if (!session) {
        throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
      }
      if (session.classId !== 'owner' && session.classId !== 'accountant') {
        throw new AppSecurityError(
          403,
          'FORBIDDEN_ROLE',
          'Створення та збирання R2-бакета доступне лише Власнику або Бухгалтеру.'
        );
      }
      const actor = resolveVaultActor(session);
      const result = await documentVaultService.ensureBucketsAndScaffold(actor);
      return res.json({ ok: true, data: result });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/vault/verification-requests', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const session = req.authSession;
      if (!session) {
        throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
      }
      const actor = resolveVaultActor(session);
      const rawStatus = typeof req.query.status === 'string' ? req.query.status : 'all';
      const statusFilter =
        rawStatus === 'pending' || rawStatus === 'approved' || rawStatus === 'rejected'
          ? rawStatus
          : 'all';
      const result = await documentVaultService.listVerificationRequests(actor, statusFilter);
      return res.json({ ok: true, data: result.requests, pendingCount: result.pendingCount });
    } catch (error) {
      next(error);
    }
  });

  app.post(
    '/api/vault/documents/:id/request-verification',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const session = req.authSession;
        if (!session) {
          throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
        }
        const actor = resolveVaultActor(session);
        const docId = String(req.params.id ?? '').trim();
        const body = validateStrictObject<{ note?: string }>(req.body ?? {}, {
          note: { type: 'string', required: false, minLength: 1, maxLength: 300 },
        });
        const created = await documentVaultService.createVerificationRequest({
          documentId: docId,
          actor,
          note: body.note,
          ipAddress: req.ip,
        });
        return res.status(201).json({ ok: true, data: created });
      } catch (error) {
        next(error);
      }
    }
  );

  app.post(
    '/api/vault/verification-requests/:id/resolve',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const session = req.authSession;
        if (!session) {
          throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
        }
        if (session.classId !== 'owner') {
          throw new AppSecurityError(
            403,
            'OWNER_APPROVAL_REQUIRED',
            'Затверджувати або відхиляти запити на верифікацію може лише Власник.'
          );
        }
        const actor = resolveVaultActor(session);
        const requestId = String(req.params.id ?? '').trim();
        const body = validateStrictObject<{ decision: 'approved' | 'rejected'; note?: string }>(
          req.body,
          {
            decision: { type: 'enum', required: true, values: ['approved', 'rejected'] },
            note: { type: 'string', required: false, minLength: 1, maxLength: 300 },
          }
        );
        const resolved = await documentVaultService.resolveVerificationRequest({
          requestId,
          decision: body.decision,
          actor,
          note: body.note,
          ipAddress: req.ip,
        });
        return res.json({ ok: true, data: resolved });
      } catch (error) {
        next(error);
      }
    }
  );

  app.get('/api/vault/folders', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const session = req.authSession;
      if (!session) {
        throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
      }
      const actor = resolveVaultActor(session);
      const folders = await documentVaultService.listFolders(actor);
      return res.json({ ok: true, data: folders });
    } catch (error) {
      next(error);
    }
  });

  app.get(
    '/api/vault/folders/manifest',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const session = req.authSession;
        if (!session) {
          throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
        }
        const actor = resolveVaultActor(session);
        const prefix = typeof req.query.prefix === 'string' ? req.query.prefix.trim() : '';
        if (!prefix || !/^[0-9a-z_]+$/.test(prefix)) {
          throw new AppSecurityError(400, 'INVALID_FOLDER_PREFIX', 'Некоректний префікс папки.');
        }
        const exported = await documentVaultService.exportFolderManifest(actor, prefix);
        if (!exported) {
          throw new AppSecurityError(
            404,
            'FOLDER_NOT_FOUND',
            'Папку не знайдено або у вас недостатньо прав доступу.'
          );
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${exported.fileName}"`
        );
        return res.status(200).send(exported.content);
      } catch (error) {
        next(error);
      }
    }
  );

  app.get('/api/vault/documents', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const session = req.authSession;
      if (!session) {
        throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
      }
      const actor = resolveVaultActor(session);
      const rawCat = typeof req.query.category === 'string' ? req.query.category.trim() : '';
      const rawLoc = typeof req.query.locationId === 'string' ? req.query.locationId.trim() : '';
      const search = typeof req.query.search === 'string' ? req.query.search.slice(0, 120) : '';
      const edrpou = typeof req.query.edrpou === 'string' ? req.query.edrpou.slice(0, 20) : '';
      const fromIso =
        typeof req.query.fromIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.fromIso)
          ? req.query.fromIso
          : undefined;
      const toIso =
        typeof req.query.toIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.toIso)
          ? req.query.toIso
          : undefined;

      const category = VAULT_CATEGORIES.includes(rawCat as VaultDocCategory)
        ? (rawCat as VaultDocCategory)
        : undefined;
      const locationId = VAULT_LOCATIONS.includes(rawLoc as VaultLocationId)
        ? (rawLoc as VaultLocationId)
        : undefined;

      const docs = await documentVaultService.listDocuments(actor, {
        category,
        locationId,
        search,
        edrpou,
        fromIso,
        toIso,
      });
      return res.json({ ok: true, data: docs });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/vault/upload', requireAuthSession, async (req: AuthenticatedRequest, res, next) => {
    try {
      const session = req.authSession;
      if (!session) {
        throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
      }
      const actor = resolveVaultActor(session);

      const body = validateStrictObject<{
        docCategory: VaultDocCategory;
        docSubtype: string;
        title: string;
        documentNumber?: string;
        documentDateIso: string;
        locationId?: VaultLocationId;
        counterpartyName?: string;
        counterpartyEdrpou?: string;
        amountUah?: number;
        fileName: string;
        mimeType: string;
        fileBase64: string;
        tags?: string[];
        runOcr?: boolean;
      }>(req.body, {
        docCategory: { type: 'enum', required: true, values: VAULT_CATEGORIES },
        docSubtype: { type: 'string', required: true, minLength: 2, maxLength: 60 },
        title: { type: 'string', required: true, minLength: 2, maxLength: 220 },
        documentNumber: { type: 'string', required: false, minLength: 0, maxLength: 60 },
        documentDateIso: { type: 'string', required: true, minLength: 10, maxLength: 10 },
        locationId: { type: 'enum', required: false, values: VAULT_LOCATIONS },
        counterpartyName: { type: 'string', required: false, minLength: 0, maxLength: 160 },
        counterpartyEdrpou: { type: 'string', required: false, minLength: 0, maxLength: 12 },
        amountUah: { type: 'number', required: false, min: 0, max: 100_000_000 },
        fileName: { type: 'string', required: true, minLength: 3, maxLength: 180 },
        mimeType: { type: 'string', required: true, minLength: 3, maxLength: 120 },
        fileBase64: { type: 'string', required: true, minLength: 4, maxLength: 34_500_000 },
        tags: {
          type: 'custom',
          required: false,
          validate: (v) =>
            Array.isArray(v)
              ? v
                  .filter((item): item is string => typeof item === 'string')
                  .map((s) => s.trim().slice(0, 40))
                  .slice(0, 12)
              : [],
        },
        runOcr: { type: 'boolean', required: false },
      });

      if (!/^\d{4}-\d{2}-\d{2}$/.test(body.documentDateIso)) {
        throw new AppSecurityError(400, 'INVALID_DATE', 'Некоректний формат дати (YYYY-MM-DD).');
      }
      if (!canAccessVaultCategory(actor, body.docCategory, 'upload')) {
        throw new AppSecurityError(
          403,
          'FORBIDDEN_VAULT_CATEGORY',
          'Ваш клас доступу не має права завантажувати документи у цю категорію архіву.'
        );
      }

      const resolvedLocationId: VaultLocationId =
        actor.classId === 'cashier'
          ? resolveVaultLocationId(actor.assignedOutlet)
          : actor.classId === 'warehouse_keeper'
          ? 'warehouse'
          : body.locationId ?? 'office';

      const created = await documentVaultService.uploadDocument({
        actor,
        docCategory: body.docCategory,
        docSubtype: body.docSubtype,
        title: body.title,
        documentNumber: body.documentNumber,
        documentDateIso: body.documentDateIso,
        fopRnokpp: serverFopConfig.rnokpp,
        locationId: resolvedLocationId,
        counterpartyName: body.counterpartyName,
        counterpartyEdrpou: body.counterpartyEdrpou,
        amountUah: body.amountUah,
        fileName: body.fileName,
        mimeType: body.mimeType,
        fileBase64: body.fileBase64,
        tags: body.tags,
        runOcr: body.runOcr,
        ipAddress: req.ip,
      });
      return res.status(201).json({ ok: true, data: created });
    } catch (error) {
      if (error instanceof AppSecurityError) {
        next(error);
        return;
      }
      next(
        new AppSecurityError(
          400,
          'VAULT_UPLOAD_REJECTED',
          error instanceof Error ? error.message : 'Не вдалося зберегти документ в архіві.'
        )
      );
    }
  });

  app.post(
    '/api/vault/presign-upload',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const session = req.authSession;
        if (!session) {
          throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
        }
        const actor = resolveVaultActor(session);
        const body = validateStrictObject<{
          docCategory: VaultDocCategory;
          docSubtype: string;
          title: string;
          documentNumber?: string;
          documentDateIso: string;
          locationId?: VaultLocationId;
          fileName: string;
          mimeType: string;
          sizeBytes: number;
        }>(req.body, {
          docCategory: { type: 'enum', required: true, values: VAULT_CATEGORIES },
          docSubtype: { type: 'string', required: true, minLength: 2, maxLength: 60 },
          title: { type: 'string', required: true, minLength: 2, maxLength: 220 },
          documentNumber: { type: 'string', required: false, minLength: 0, maxLength: 60 },
          documentDateIso: { type: 'string', required: true, minLength: 10, maxLength: 10 },
          locationId: { type: 'enum', required: false, values: VAULT_LOCATIONS },
          fileName: { type: 'string', required: true, minLength: 3, maxLength: 180 },
          mimeType: { type: 'string', required: true, minLength: 3, maxLength: 120 },
          sizeBytes: { type: 'number', required: true, min: 1, max: 25 * 1024 * 1024 },
        });

        if (!canAccessVaultCategory(actor, body.docCategory, 'upload')) {
          throw new AppSecurityError(
            403,
            'FORBIDDEN_VAULT_CATEGORY',
            'Ваш клас доступу не має права завантажувати документи у цю категорію.'
          );
        }

        const resolvedLocationId: VaultLocationId =
          actor.classId === 'cashier'
            ? resolveVaultLocationId(actor.assignedOutlet)
            : actor.classId === 'warehouse_keeper'
            ? 'warehouse'
            : body.locationId ?? 'office';

        const result = await documentVaultService.createPresignedUpload({
          actor,
          docCategory: body.docCategory,
          docSubtype: body.docSubtype,
          title: body.title,
          documentNumber: body.documentNumber,
          documentDateIso: body.documentDateIso,
          fopRnokpp: serverFopConfig.rnokpp,
          locationId: resolvedLocationId,
          fileName: body.fileName,
          mimeType: body.mimeType,
          sizeBytes: body.sizeBytes,
        });
        return res.status(201).json({ ok: true, data: result });
      } catch (error) {
        if (error instanceof AppSecurityError) {
          next(error);
          return;
        }
        next(
          new AppSecurityError(
            400,
            'PRESIGN_UPLOAD_FAILED',
            error instanceof Error ? error.message : 'Помилка підготовки завантаження.'
          )
        );
      }
    }
  );

  app.post(
    '/api/vault/documents/:id/confirm-upload',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const session = req.authSession;
        if (!session) {
          throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
        }
        const actor = resolveVaultActor(session);
        const doc = await documentVaultService.confirmPresignedUpload(
          String(req.params.id ?? '').trim(),
          actor
        );
        return res.json({ ok: true, data: doc });
      } catch (error) {
        next(error);
      }
    }
  );

  app.post(
    '/api/vault/documents/:id/presign-download',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const session = req.authSession;
        if (!session) {
          throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
        }
        const actor = resolveVaultActor(session);
        const docId = String(req.params.id ?? '').trim();
        const doc = await documentVaultService.getDocumentByIdAsync(docId);
        if (!doc) {
          throw new AppSecurityError(404, 'DOCUMENT_NOT_FOUND', 'Документ не знайдено в каталозі.');
        }
        if (!canAccessVaultDocument(actor, doc, 'read')) {
          throw new AppSecurityError(
            403,
            'FORBIDDEN_VAULT_ACCESS',
            'У вас немає доступу до цього документа за матрицею RBAC.'
          );
        }

        const body = validateStrictObject<{ ttlSeconds?: number }>(req.body ?? {}, {
          ttlSeconds: { type: 'number', required: false, min: 60, max: 300 },
        });
        const presigned = await documentVaultService.createPresignedDownload({
          documentId: docId,
          actor,
          ttlSeconds: body.ttlSeconds,
          ipAddress: req.ip,
        });
        return res.json({ ok: true, data: presigned });
      } catch (error) {
        next(error);
      }
    }
  );

  app.get('/api/vault/objects/:token', async (req, res, next) => {
    try {
      const token = String(req.params.token ?? '').trim();
      const obj = await documentVaultService.resolveSignedObjectBytes(token);
      if (!obj) {
        throw new AppSecurityError(
          403,
          'INVALID_OR_EXPIRED_PRESIGNED_URL',
          'Одноразове підписане посилання недійсне або строк його дії (60–300с) вичерпано.'
        );
      }
      const safeFileName = sanitizeStorageSegment(obj.fileName, 'document.bin');
      res.setHeader('Content-Type', obj.mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      return res.send(obj.buffer);
    } catch (error) {
      next(error);
    }
  });

  app.post(
    '/api/vault/documents/:id/verify',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const session = req.authSession;
        if (!session) {
          throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
        }
        const actor = resolveVaultActor(session);
        const docId = String(req.params.id ?? '').trim();
        const doc = await documentVaultService.getDocumentByIdAsync(docId);
        if (!doc) {
          throw new AppSecurityError(404, 'DOCUMENT_NOT_FOUND', 'Документ не знайдено.');
        }
        if (!canAccessVaultDocument(actor, doc, 'verify')) {
          throw new AppSecurityError(
            403,
            'FORBIDDEN_VAULT_VERIFY',
            'Верифікувати документи цієї категорії може лише Бухгалтер або Власник.'
          );
        }

        const body = validateStrictObject<{ status: VaultVerificationStatus }>(req.body, {
          status: {
            type: 'enum',
            required: true,
            values: ['verified_by_accountant', 'approved_by_owner', 'rejected'],
          },
        });
        if (body.status === 'approved_by_owner' && session.classId !== 'owner') {
          throw new AppSecurityError(
            403,
            'OWNER_APPROVAL_REQUIRED',
            'Фінальне затвердження «Затверджено Власником» доступне лише Власнику.'
          );
        }

        const updated = await documentVaultService.verifyDocument({
          documentId: docId,
          status: body.status,
          actor,
          ipAddress: req.ip,
        });
        return res.json({ ok: true, data: updated });
      } catch (error) {
        next(error);
      }
    }
  );

  app.post(
    '/api/vault/documents/:id/ocr',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const session = req.authSession;
        if (!session) {
          throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
        }
        const actor = resolveVaultActor(session);
        const docId = String(req.params.id ?? '').trim();
        const doc = await documentVaultService.getDocumentByIdAsync(docId);
        if (!doc) {
          throw new AppSecurityError(404, 'DOCUMENT_NOT_FOUND', 'Документ не знайдено.');
        }
        if (!canAccessVaultDocument(actor, doc, 'ocr') && session.classId !== 'owner') {
          throw new AppSecurityError(
            403,
            'FORBIDDEN_VAULT_OCR',
            'Запуск OCR-розпізнавання доступний Бухгалтеру, Керівнику або Власнику.'
          );
        }
        const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
          applyMetadata?: unknown;
        };
        const applyMetadata = body.applyMetadata === true;
        const updated = await documentVaultService.runOcrExtraction(docId, actor, req.ip, {
          applyMetadata,
        });
        return res.json({ ok: true, data: updated });
      } catch (error) {
        next(error);
      }
    }
  );

  app.post(
    '/api/vault/documents/:id/ocr/apply',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const session = req.authSession;
        if (!session) {
          throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
        }
        const actor = resolveVaultActor(session);
        const docId = String(req.params.id ?? '').trim();
        const doc = await documentVaultService.getDocumentByIdAsync(docId);
        if (!doc) {
          throw new AppSecurityError(404, 'DOCUMENT_NOT_FOUND', 'Документ не знайдено.');
        }
        if (!canAccessVaultDocument(actor, doc, 'ocr') && session.classId !== 'owner') {
          throw new AppSecurityError(
            403,
            'FORBIDDEN_VAULT_OCR',
            'Застосування OCR-реквізитів доступне Бухгалтеру, Керівнику або Власнику.'
          );
        }
        const updated = await documentVaultService.applyOcrMetadataToDocument(docId, actor, req.ip);
        return res.json({ ok: true, data: updated });
      } catch (error) {
        next(error);
      }
    }
  );

  app.get(
    '/api/vault/documents/:id/audit',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const session = req.authSession;
        if (!session) {
          throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
        }
        const actor = resolveVaultActor(session);
        const docId = String(req.params.id ?? '').trim();
        const doc = await documentVaultService.getDocumentByIdAsync(docId);
        if (!doc) {
          throw new AppSecurityError(404, 'DOCUMENT_NOT_FOUND', 'Документ не знайдено.');
        }
        if (!canAccessVaultDocument(actor, doc, 'read')) {
          throw new AppSecurityError(
            403,
            'FORBIDDEN_VAULT_ACCESS',
            'Недостатньо прав для перегляду аудит-логу документа.'
          );
        }
        const logs = await documentVaultService.getAuditLogsForDocument(docId, actor);
        return res.json({ ok: true, data: logs });
      } catch (error) {
        next(error);
      }
    }
  );

  // Strict WORM protection: Compliance/Governance locked documents can NEVER be deleted, even by Owner
  app.delete(
    '/api/vault/documents/:id',
    requireAuthSession,
    async (req: AuthenticatedRequest, _res, next) => {
      try {
        const doc = await documentVaultService.getDocumentByIdAsync(
          String(req.params.id ?? '').trim()
        );
        if (!doc) {
          next(new AppSecurityError(404, 'DOCUMENT_NOT_FOUND', 'Документ не знайдено.'));
          return;
        }
        if (doc.isWormLocked) {
          next(
            new AppSecurityError(
              403,
              'WORM_IMMUTABLE_RETENTION',
              `Документ захищений режимом WORM (${doc.wormLockMode}) на R2 до ${doc.retentionUntilIso}. Видалення суворо заборонено.`
            )
          );
          return;
        }
        next(
          new AppSecurityError(
            403,
            'VAULT_ARCHIVE_ONLY',
            'Файли електронного архіву зберігаються у режимі постійного журналу; ручне видалення вимкнено.'
          )
        );
      } catch (error) {
        next(error);
      }
    }
  );

  // Stage-2 Prep: 10-second DPS Inspection Bundle (ZIP with manifest + licenses + 496 + transfers + Z-reports)
  app.post(
    '/api/vault/dps-bundle',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const session = req.authSession;
        if (!session) {
          throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
        }
        if (
          session.classId !== 'owner' &&
          session.classId !== 'accountant' &&
          session.classId !== 'cashier'
        ) {
          throw new AppSecurityError(
            403,
            'FORBIDDEN_ROLE',
            'Формування пакета перевірки ДПС доступне Касиру (по своїй точці), Бухгалтеру або Власнику.'
          );
        }
        const actor = resolveVaultActor(session);
        const body = validateStrictObject<{
          locationId: VaultLocationId;
          fromIso: string;
          toIso: string;
        }>(req.body, {
          locationId: { type: 'enum', required: true, values: ['center', 'tairova', 'privoz'] },
          fromIso: { type: 'string', required: true, minLength: 10, maxLength: 10 },
          toIso: { type: 'string', required: true, minLength: 10, maxLength: 10 },
        });
        if (!/^\d{4}-\d{2}-\d{2}$/.test(body.fromIso) || !/^\d{4}-\d{2}-\d{2}$/.test(body.toIso)) {
          throw new AppSecurityError(400, 'INVALID_DATE_RANGE', 'Некоректний період дат (YYYY-MM-DD).');
        }
        if (actor.classId === 'cashier') {
          const ownLocationId = resolveVaultLocationId(actor.assignedOutlet);
          if (body.locationId !== ownLocationId) {
            throw new AppSecurityError(
              403,
              'FORBIDDEN_OUTLET_SCOPE',
              'Касир може формувати пакет перевірки ДПС лише для своєї торгової точки.'
            );
          }
        }

        const bundle = await documentVaultService.buildDpsInspectBundle({
          actor,
          locationId: body.locationId,
          fromIso: body.fromIso,
          toIso: body.toIso,
          ipAddress: req.ip,
        });
        return res.json({ ok: true, data: bundle });
      } catch (error) {
        next(error);
      }
    }
  );

  // Auto-archival endpoint for Store Transfers (called automatically when transfer hits 'in_transit' or 'received')
  app.post(
    '/api/erp/transfers/archive',
    requireAuthSession,
    async (req: AuthenticatedRequest, res, next) => {
      try {
        const session = req.authSession;
        if (!session) {
          throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
        }
        const actor = resolveVaultActor(session);
        const body = validateStrictObject<{ transfer: StoreTransfer }>(req.body, {
          transfer: {
            type: 'custom',
            required: true,
            validate: (v) => {
              if (!v || typeof v !== 'object' || Array.isArray(v)) {
                throw new AppSecurityError(400, 'INVALID_TRANSFER', 'Некоректні дані переміщення.');
              }
              const obj = v as Record<string, unknown>;
              if (
                typeof obj.id !== 'string' ||
                typeof obj.number !== 'string' ||
                !Array.isArray(obj.items)
              ) {
                throw new AppSecurityError(400, 'INVALID_TRANSFER', 'Відсутні обов’язкові поля переміщення.');
              }
              return v as StoreTransfer;
            },
          },
        });

        const archived = await documentVaultService.archiveTransferWaybill(
          body.transfer,
          serverFopConfig.rnokpp,
          actor
        );
        return res.status(201).json({ ok: true, data: archived });
      } catch (error) {
        next(error);
      }
    }
  );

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

      let dbFallbackNotice: string | undefined;
      if (resolveDatabaseUrl()) {
        try {
          const result = await queryCatalogProductsFromPostgres({ search, category, limit, offset });
          return res.json({
            ok: true,
            source: 'postgresql',
            returned: result.rows.length,
            ...result,
          });
        } catch (dbError) {
          console.warn(formatRedactedServerLog('catalog-query-fallback', dbError));
          dbFallbackNotice =
            'БД PostgreSQL тимчасово недоступна — показано резервний каталог із файлу.';
        }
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
        ...(dbFallbackNotice ? { notice: dbFallbackNotice } : {}),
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

  const notificationPrefsByEmployee = new Map<string, Record<string, unknown>>();
  const HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

  app.get(
    '/api/erp/preferences/notifications',
    requireAuthSession,
    (req: AuthenticatedRequest, res) => {
      const session = req.authSession;
      if (!session) {
        return res.status(401).json({ ok: false, message: 'Потрібна авторизація співробітника.' });
      }
      const saved = notificationPrefsByEmployee.get(session.employeeId) ?? null;
      return res.json({ ok: true, data: saved });
    }
  );

  app.put(
    '/api/erp/preferences/notifications',
    requireAuthSession,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const session = req.authSession;
        if (!session) {
          throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
        }
        const body = validateStrictObject<{
          browserPushEnabled: boolean;
          soundEnabled: boolean;
          soundVolume: number;
          quietHoursEnabled: boolean;
          quietStart: string;
          quietEnd: string;
          notifyNewOrder: boolean;
          notifyChatMessage: boolean;
          notifySystemError: boolean;
          notifyDailyReport: boolean;
          syncTelegramStock: boolean;
          offlineReceiptCache: boolean;
        }>(req.body, {
          browserPushEnabled: { type: 'boolean', required: true },
          soundEnabled: { type: 'boolean', required: true },
          soundVolume: { type: 'number', required: true, min: 0, max: 100 },
          quietHoursEnabled: { type: 'boolean', required: true },
          quietStart: { type: 'string', required: true, minLength: 5, maxLength: 5 },
          quietEnd: { type: 'string', required: true, minLength: 5, maxLength: 5 },
          notifyNewOrder: { type: 'boolean', required: true },
          notifyChatMessage: { type: 'boolean', required: true },
          notifySystemError: { type: 'boolean', required: true },
          notifyDailyReport: { type: 'boolean', required: true },
          syncTelegramStock: { type: 'boolean', required: true },
          offlineReceiptCache: { type: 'boolean', required: true },
        });
        if (!HHMM_REGEX.test(body.quietStart) || !HHMM_REGEX.test(body.quietEnd)) {
          throw new AppSecurityError(
            400,
            'INVALID_QUIET_HOURS',
            'Вкажіть коректний час тихих годин у форматі HH:MM (наприклад, 20:00 та 08:00).'
          );
        }
        const normalized = {
          ...body,
          soundVolume: Math.round(body.soundVolume),
          updatedAtIso: new Date().toISOString(),
        };
        notificationPrefsByEmployee.set(session.employeeId, normalized);
        return res.json({ ok: true, data: normalized });
      } catch (error) {
        next(error);
      }
    }
  );

  const localePrefsByEmployee = new Map<string, 'uk' | 'en'>();

  app.get(
    '/api/erp/preferences/locale',
    requireAuthSession,
    (req: AuthenticatedRequest, res) => {
      const session = req.authSession;
      if (!session) {
        return res.status(401).json({ ok: false, message: 'Потрібна авторизація співробітника.' });
      }
      const saved = localePrefsByEmployee.get(session.employeeId) ?? null;
      return res.json({ ok: true, data: saved ? { locale: saved } : null });
    }
  );

  app.put(
    '/api/erp/preferences/locale',
    requireAuthSession,
    (req: AuthenticatedRequest, res, next) => {
      try {
        const session = req.authSession;
        if (!session) {
          throw new AppSecurityError(401, 'UNAUTHORIZED', 'Потрібна авторизація співробітника.');
        }
        const body = validateStrictObject<{ locale: 'uk' | 'en' }>(req.body, {
          locale: { type: 'enum', required: true, values: ['uk', 'en'] },
        });
        localePrefsByEmployee.set(session.employeeId, body.locale);
        return res.json({ ok: true, data: { locale: body.locale } });
      } catch (error) {
        next(error);
      }
    }
  );

  app.use(apiPrefixes, (_req, _res, next) => {
    next(new AppSecurityError(404, 'API_ROUTE_NOT_FOUND', 'Маршрут API не знайдено.'));
  });

  app.use(safeErrorMiddleware);
  return app;
}

const app = createApiApp();
export default app;
