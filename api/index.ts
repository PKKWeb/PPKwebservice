import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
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
import { summarizeCatalogCategories } from '../db/catalogParser.ts';
import { createSimSalesRouter } from './simsales.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Helper to resolve a valid Gemini API key from environment or local env files
export const resolveApiKey = (): string | null => {
  const envKey = process.env.GEMINI_API_KEY?.trim();
  if (envKey && !envKey.startsWith('__AISTUDIO_SECRET_')) {
    return envKey;
  }

  const rootDir = path.resolve(__dirname, '..');
  const candidateFiles = [
    path.join(rootDir, '.env'),
    path.join(rootDir, '.env.local'),
    path.join(rootDir, '.env.example'),
    path.join(__dirname, '.env'),
    path.join(__dirname, '.env.local'),
    path.join(__dirname, '.env.example'),
  ];

  for (const filePath of candidateFiles) {
    try {
      if (fs.existsSync(filePath)) {
        const fileContent = fs.readFileSync(filePath, 'utf8');
        const match = fileContent.match(/GEMINI_API_KEY=["']?([^"'\r\n]+)["']?/);
        if (match && match[1]) {
          const val = match[1].trim();
          if (val && !val.startsWith('__AISTUDIO_SECRET_')) {
            process.env.GEMINI_API_KEY = val;
            return val;
          }
        }
      }
    } catch {
      // Ignore read errors
    }
  }

  return envKey && !envKey.startsWith('__AISTUDIO_SECRET_') ? envKey : null;
};

// Server-side Gemini AI client instance
export const getAiClient = () => {
  const apiKey = resolveApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
};

// Status handler (safe public health indicator, never exposes keys or internals)
export const statusHandler = (_req: express.Request, res: express.Response) => {
  const apiKey = resolveApiKey();
  const hasKey = Boolean(apiKey && !apiKey.startsWith('__AISTUDIO_SECRET_'));
  res.json({
    ok: true,
    hasApiKey: hasKey,
    model: 'gemini-4-hydrogen',
  });
};

export interface CreateApiAppOptions {
  authService?: EmployeeAuthService;
  aiClientProvider?: () => GoogleGenAI | null;
}

export function createApiApp(options: CreateApiAppOptions = {}): express.Express {
  const app = express();
  const authService = options.authService ?? new EmployeeAuthService();
  const provideAiClient = options.aiClientProvider ?? getAiClient;

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  const apiPrefixes = ['/api', '/ai', '/auth', '/assistant'];

  app.use(apiPrefixes, securityHeadersMiddleware);
  app.use(apiPrefixes, enforceMaxPayloadBytes(DEFAULT_MAX_BYTES));
  app.use(apiPrefixes, requireJsonContentType);
  app.use(apiPrefixes, validateOriginAndCsrf);
  app.use(apiPrefixes, express.json({ limit: DEFAULT_JSON_BODY_LIMIT, strict: true }));
  app.use(apiPrefixes, prototypePollutionGuard);

  // Authentication & session endpoints
  app.use(createAuthRouter(authService));

  // Two-Agent Sales Simulation endpoints (used exclusively on /simsales route)
  app.use(createSimSalesRouter(provideAiClient));

  // AI status endpoint
  app.get('/api/ai/status', statusHandler);
  app.get('/ai/status', statusHandler);

  // Protected AI assistant endpoint: identity & role come exclusively from verified session cookie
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
      const outlet = employee.assignedOutlet || employee.primaryOutlet || 'Одеса · Усі точки';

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

      const systemInstruction = `Ти — інтелектуальний бізнес-асистент та аналітик CRM-системи мережі розливного пива «Пивна Кают Компанія» (Одеса, Україна).
Поточний користувач: ${userName} (${roleName}), локація: ${outlet}.
Компанія оперує трьома роздрібними точками (Точка «Центр», Точка «Привоз», Точка «Таїрова») та Центральним складом (Холодна зона А).
Категорії товарів: розливне пиво (світле, темне, нефільтроване, крафт, сидр, квас) у ПЕТ-пляшках (1л, 1.5л, 2л) та кегах (30л, 50л), снеки (вобла, сухарики, арахіс, кальмари).
Відповідай виключно українською мовою. Будь конкретним, діловим, доброзичливим та орієнтованим на користь для бізнесу.
Якщо доречно навести порівняльні дані, залишки або фінансові розрахунки — обов'язково заповни об'єкт "table" з headers та rows (рядки масиву стрічок).
Якщо є дієва порада або наступний практичний крок — вкажи "note".
Якщо користувач запитує текст для клієнта (наприклад, SMS/Telegram-повідомлення) — вкажи "clientQuote".`;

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
                    description: 'Основна відповідь на запит користувача українською мовою',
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
                        description: 'Рядки таблиці з даними',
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
        // Ignore non-JSON error strings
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

  // Catalog PostgreSQL status, read, and owner-only sync endpoints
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
