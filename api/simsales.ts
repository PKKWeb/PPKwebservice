import express from 'express';
import {
  closeSimTestRun,
  getSimsalesDbStatus,
  isValidSimShiftId,
  recordSimTransfer,
  recordSimZReport,
  rollbackSimsalesData,
} from '../db/simTestRun.ts';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import crypto from 'node:crypto';
import type { DocumentVaultService } from './documentVault.ts';
import { DEFAULT_FOP_ENTITY_CONFIG, SEED_TRADE_LOCATIONS } from '../src/data/fop3SeedData.ts';
import type { StoreTransfer, ZReportRecord } from '../src/types/crm.ts';
import {
  loadCatalogRowsFromCsv,
  queryCatalogProductsFromPostgres,
  resolveDatabaseUrl,
} from '../db/uploadCatalog.ts';
import {
  recordActivityLog,
  recordSaleAndTransaction,
  recordTerminalDeclineTransaction,
} from '../db/erpDb.ts';
import {
  AppSecurityError,
  formatRedactedServerLog,
  validateStrictObject,
} from '../security/index.ts';
import {
  applyCashierTools,
  DEFAULT_SIM_CATALOG,
  executeDeterministicSimTurn,
  type CashierToolCall,
  type SimCatalogItem,
  type SimPersonaCard,
  type SimPumbTrace,
  type SimShiftState,
  type SimTurnMessage,
} from '../src/simsales/simSalesEngine.ts';
import {
  isPumbTestMode,
  sharedPumbGateway,
  type PumbCallbackOutcome,
} from './pumbGateway.ts';
import {
  isGeminiAuthFailure,
  markGeminiAuthRejected,
  resolveApiKey,
} from './geminiConfig.ts';

function validateTestRun(runId: string) {
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(runId)) {
    throw new AppSecurityError(400, 'INVALID_TEST_RUN', 'Невірний ідентифікатор тестової зміни.');
  }
  if (!isPumbTestMode()) {
    throw new AppSecurityError(409, 'TEST_MODE_REQUIRED', 'Для перевірки потрібен тестовий режим ПУМБ.');
  }
}

function validateSimZReportPayload(raw: unknown): {
  shiftNumber: number;
  status: string;
  totalRevenue: number;
  cardRevenue: number;
  cashRevenue: number;
  receiptsCount: number;
  declinedCount: number;
  pumbCallbacksVerified: number;
} {
  return validateStrictObject<{
    shiftNumber: number;
    status: string;
    totalRevenue: number;
    cardRevenue: number;
    cashRevenue: number;
    receiptsCount: number;
    declinedCount: number;
    pumbCallbacksVerified: number;
  }>(raw, {
    shiftNumber: { type: 'number', required: true, min: 1, max: 100000, integer: true },
    status: { type: 'string', required: true, minLength: 1, maxLength: 32 },
    totalRevenue: { type: 'number', required: true, min: 0, max: 10_000_000 },
    cardRevenue: { type: 'number', required: true, min: 0, max: 10_000_000 },
    cashRevenue: { type: 'number', required: true, min: 0, max: 10_000_000 },
    receiptsCount: { type: 'number', required: true, min: 0, max: 100000, integer: true },
    declinedCount: { type: 'number', required: true, min: 0, max: 100000, integer: true },
    pumbCallbacksVerified: { type: 'number', required: true, min: 0, max: 100000, integer: true },
  });
}

function validateSimShiftIdList(raw: unknown): string[] {
  if (!Array.isArray(raw) || raw.length > 200) {
    throw new AppSecurityError(400, 'INVALID_SHIFT_IDS', 'Некоректний список ідентифікаторів змін симулятора.');
  }
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' || !isValidSimShiftId(item)) {
      throw new AppSecurityError(400, 'INVALID_SHIFT_ID', 'Заборонено відкат не-симуляторної зміни.');
    }
    out.push(item.trim());
  }
  return out;
}

function validateTranscriptArray(val: unknown): SimTurnMessage[] {
  if (!Array.isArray(val) || val.length > 24) {
    throw new AppSecurityError(
      400,
      'INVALID_TRANSCRIPT',
      'Історія діалогу візиту має містити не більше 24 реплік.'
    );
  }
  for (const entry of val) {
    if (
      !entry ||
      typeof entry !== 'object' ||
      Array.isArray(entry) ||
      (entry.speaker !== 'customer' && entry.speaker !== 'cashier' && entry.speaker !== 'system') ||
      typeof entry.text !== 'string' ||
      entry.text.length > 1500
    ) {
      throw new AppSecurityError(400, 'INVALID_TRANSCRIPT_ENTRY', 'Некоректний запис у діалозі симуляції.');
    }
  }
  return val as SimTurnMessage[];
}

function validateShiftState(val: unknown): SimShiftState {
  if (!val || typeof val !== 'object' || Array.isArray(val)) {
    throw new AppSecurityError(400, 'INVALID_SIM_STATE', 'Стан симуляції має бути об’єктом.');
  }
  const s = val as Partial<SimShiftState>;
  if (
    typeof s.clock !== 'string' ||
    !s.activePersona ||
    typeof s.activePersona.name !== 'string' ||
    !Array.isArray(s.catalog) ||
    s.catalog.length > 30 ||
    !Array.isArray(s.cart) ||
    s.cart.length > 25 ||
    !s.terminal ||
    typeof s.terminal.status !== 'string' ||
    !Array.isArray(s.shiftMemory) ||
    s.shiftMemory.length > 40 ||
    !Array.isArray(s.receipts) ||
    s.receipts.length > 200 ||
    !s.metrics ||
    typeof s.metrics.totalRevenue !== 'number'
  ) {
    throw new AppSecurityError(400, 'INVALID_SIM_STATE', 'Некоректна структура стану зміни симуляції.');
  }
  validateTranscriptArray(s.transcript ?? []);
  return val as SimShiftState;
}

async function callGeminiJson<T>(
  ai: GoogleGenAI,
  systemInstruction: string,
  contents: string,
  responseSchema: Record<string, unknown>,
  options?: { quietOnFallback?: boolean }
): Promise<T> {
  const models = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'];
  let lastErr: unknown = null;

  for (const model of models) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema,
        },
      });
      const raw = (response.text ?? '').trim();
      return JSON.parse(raw) as T;
    } catch (err) {
      lastErr = err;
      if (isGeminiAuthFailure(err)) {
        markGeminiAuthRejected(resolveApiKey());
        if (!options?.quietOnFallback) {
          console.warn(formatRedactedServerLog(`simsales-gemini:${model}`, err));
        }
        throw err;
      }
      if (!options?.quietOnFallback) {
        console.warn(formatRedactedServerLog(`simsales-gemini:${model}`, err));
      }
    }
  }

  throw lastErr ?? new Error('GEMINI_SIMULATION_FAILED');
}

export function createSimSalesRouter(
  provideAiClient: () => GoogleGenAI | null,
  documentVaultService?: DocumentVaultService
): express.Router {
  const router = express.Router();

  const simVaultActor = {
    employeeId: 'sim-cashier-kestrel',
    classId: 'cashier' as const,
    assignedOutlet: 'Точка «Центр»' as const,
    name: 'Касир-агент Kestrel (Simsales)',
  };

  const buildSimZReportRecord = (
    shiftId: string,
    z: ReturnType<typeof validateSimZReportPayload>
  ): ZReportRecord => {
    const loc = SEED_TRADE_LOCATIONS[0];
    const nowIso = new Date().toISOString();
    const shiftDateIso = nowIso.slice(0, 10);
    const totalSalesGross = Math.round(z.totalRevenue * 100) / 100;
    const payloadSha256 = crypto
      .createHash('sha256')
      .update(`${shiftId}|${z.shiftNumber}|${totalSalesGross}|${z.receiptsCount}`)
      .digest('hex');
    const retainDate = new Date(Date.now() + 1825 * 86400 * 1000).toISOString().slice(0, 10);
    return {
      id: `simz-${shiftId}`,
      outlet: loc.outletName,
      fopRnokpp: DEFAULT_FOP_ENTITY_CONFIG.rnokpp,
      katottgCode: loc.katottgCode,
      prroFiscalNumber: loc.prroFiscalNumber,
      fiscalZNumber: `SIMZ-${shiftDateIso.replace(/-/g, '')}-${String(z.shiftNumber).padStart(4, '0')}`,
      shiftDateIso,
      openedAtIso: `${shiftDateIso}T09:00:00.000Z`,
      closedAtIso: nowIso,
      closedByEmployeeId: simVaultActor.employeeId,
      closedByName: simVaultActor.name,
      receiptsCount: z.receiptsCount,
      returnsCount: 0,
      cashSalesGross: Math.round(z.cashRevenue * 100) / 100,
      cardTerminalGross: Math.round(z.cardRevenue * 100) / 100,
      totalSalesGross,
      returnsCashGross: 0,
      returnsCardGross: 0,
      totalReturnsGross: 0,
      exciseSalesGross: 0,
      exciseBaseAmount: 0,
      exciseTax5Amount: 0,
      nonExciseSalesGross: totalSalesGross,
      singleTaxIncomeBase: totalSalesGross,
      vatAmount: 0,
      serviceInCash: 0,
      serviceOutCash: 0,
      offlineModeUsed: false,
      offlineHoursInShift: 0,
      reconciliationStatus: z.cardRevenue === 0 ? 'reconciled' : 'pending',
      payloadSha256,
      retentionUntilIso: retainDate,
      immutable: true,
    };
  };

  router.get('/api/simsales/catalog', async (_req, res) => {
    let source: 'postgresql' | 'csv-fallback' | 'built-in' = 'built-in';
    let rows: ReturnType<typeof loadCatalogRowsFromCsv> = [];

    if (resolveDatabaseUrl()) {
      try {
        const dbRes = await queryCatalogProductsFromPostgres({ limit: 1000 });
        if (dbRes.rows.length > 0) {
          rows = dbRes.rows;
          source = 'postgresql';
        }
      } catch (err) {
        console.warn(formatRedactedServerLog('simsales-catalog-db', err));
      }
    }

    // public/ не входить до Git. Встановлений каталог PostgreSQL працює і без CSV.
    if (!rows.length) {
      try {
        rows = loadCatalogRowsFromCsv();
        if (rows.length) source = 'csv-fallback';
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
          console.warn(formatRedactedServerLog('simsales-catalog-csv', err));
        }
      }
    }

    const byCode = new Map(rows.map((r) => [r.code, r]));
    const simulationSkus: SimCatalogItem[] = DEFAULT_SIM_CATALOG.map((item) => {
      const real = byCode.get(item.code);
      if (!real) return { ...item };
      return {
        ...item,
        name: real.name,
        sourceName: real.name,
        unit: real.unit,
        price: real.price,
        packWeightGrams: real.packWeightGrams,
      };
    });

    res.json({
      ok: true,
      source,
      totalCatalogCount: rows.length || simulationSkus.length,
      per50gCount: (rows.length ? rows : simulationSkus).filter((r) => r.unit === '50 г').length,
      catalog: simulationSkus,
    });
  });

  // ---------------------------------------------------------------------------
  // ПУМБ Термінал API — Тестовий режим (інвойс + підписаний HMAC-SHA256 callback)
  // ---------------------------------------------------------------------------

  router.get('/api/payments/pumb/test/intents', (_req, res) => {
    const summary = sharedPumbGateway.getSummary(30);
    res.json({
      ok: true,
      testMode: isPumbTestMode(),
      endpoints: {
        createInvoice: 'POST /api/payments/pumb/test/invoice',
        webhookCallback: 'POST /api/payments/pumb/callback',
        simulateCallback: 'POST /api/payments/pumb/test/simulate-callback',
        listIntents: 'GET /api/payments/pumb/test/intents',
      },
      hmacSpec: {
        algorithm: 'HMAC-SHA256 (hex)',
        signedStringFormat: '${X-Terminal-Timestamp}.${rawBody}',
        headers: ['X-Terminal-Timestamp', 'X-Terminal-Signature'],
        replayWindowSeconds: 300,
      },
      ...summary,
    });
  });

  router.post('/api/payments/pumb/test/invoice', (req, res, next) => {
    try {
      const body = validateStrictObject<{
        amountUah: number;
        terminalId?: string;
        outlet?: string;
        receiptRef?: string;
        expectedOutcome?: PumbCallbackOutcome;
      }>(req.body, {
        amountUah: { type: 'number', required: true, min: 0.01, max: 1_000_000 },
        terminalId: { type: 'string', required: false, minLength: 2, maxLength: 48 },
        outlet: { type: 'string', required: false, minLength: 2, maxLength: 80 },
        receiptRef: { type: 'string', required: false, minLength: 1, maxLength: 64 },
        expectedOutcome: {
          type: 'enum',
          required: false,
          values: ['APPROVED', 'DECLINED', 'CANCELLED', 'EXPIRED'],
        },
      });

      const intent = sharedPumbGateway.createTestInvoice({
        amountUah: body.amountUah,
        terminalId: body.terminalId,
        outlet: body.outlet,
        receiptRef: body.receiptRef,
        expectedOutcome: body.expectedOutcome,
      });

      const signedSample = sharedPumbGateway.buildSignedCallback(intent.intentId, {
        outcome: body.expectedOutcome ?? 'APPROVED',
      });

      return res.status(202).json({
        ok: true,
        testMode: isPumbTestMode(),
        intent,
        sampleCallbackRequest: {
          url: '/api/payments/pumb/callback',
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Terminal-Timestamp': signedSample.timestampHeader,
            'X-Terminal-Signature': signedSample.signatureHeader,
          },
          rawBody: signedSample.rawBody,
          payload: signedSample.payload,
        },
      });
    } catch (error) {
      if (error instanceof AppSecurityError) {
        next(error);
        return;
      }
      next(
        new AppSecurityError(
          400,
          'PUMB_TEST_INVOICE_ERROR',
          error instanceof Error ? error.message : 'Не вдалося сформувати тестовий інвойс ПУМБ.'
        )
      );
    }
  });

  const handlePumbCallbackRequest = async (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    try {
      const payload = (
        req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {}
      ) as Record<string, unknown>;
      const rawBody =
        (req as express.Request & { rawBody?: string }).rawBody ?? JSON.stringify(payload);
      const tsHeader =
        typeof req.headers['x-terminal-timestamp'] === 'string'
          ? req.headers['x-terminal-timestamp']
          : undefined;
      const sigHeader =
        typeof req.headers['x-terminal-signature'] === 'string'
          ? req.headers['x-terminal-signature']
          : undefined;

      const result = sharedPumbGateway.receiveCallback({
        rawBody,
        payload,
        timestampHeader: tsHeader,
        signatureHeader: sigHeader,
      });

      if (result.ok && result.intent && !result.idempotent && resolveDatabaseUrl()) {
        try {
          if (result.intent.status === 'CAPTURED') {
            await recordActivityLog({
              actorType: 'pumb_terminal_webhook',
              actorId: result.intent.terminalId,
              eventType: 'PUMB_TEST_CALLBACK_CAPTURED',
              summary: `ПУМБ callback CAPTURED: ${result.intent.invoiceId} (${result.intent.amountUah.toFixed(2)} грн)`,
              outlet: result.intent.outlet,
              payload: {
                intentId: result.intent.intentId,
                rrn: result.intent.rrn,
                authCode: result.intent.authCode,
              },
            });
          } else {
            await recordTerminalDeclineTransaction({
              outlet: result.intent.outlet,
              invoiceId: result.intent.invoiceId,
              amount: result.intent.amountUah,
              counterparty: `Термінал ПУМБ (${result.intent.terminalId})`,
              reason: result.intent.declineCode ?? result.intent.status,
              source: 'simsales',
            });
          }
        } catch (dbErr) {
          console.warn(formatRedactedServerLog('pumb-callback-pg', dbErr));
        }
      }

      return res.status(result.httpStatus).json({
        ok: result.ok,
        received: result.ok,
        idempotent: Boolean(result.idempotent),
        errorCode: result.errorCode ?? null,
        message: result.message,
        verification: result.verification,
        intent: result.intent ?? null,
      });
    } catch (error) {
      next(error);
    }
  };

  router.post('/api/payments/pumb/callback', handlePumbCallbackRequest);
  router.post('/api/payments/terminal/callback', handlePumbCallbackRequest);

  router.post('/api/payments/pumb/test/simulate-callback', async (req, res, next) => {
    try {
      const body = validateStrictObject<{
        intentId: string;
        outcome?: PumbCallbackOutcome;
        tamperSignature?: boolean;
        overrideAmountMinor?: number;
      }>(req.body, {
        intentId: { type: 'string', required: true, minLength: 3, maxLength: 80 },
        outcome: {
          type: 'enum',
          required: false,
          values: ['APPROVED', 'DECLINED', 'CANCELLED', 'EXPIRED'],
        },
        tamperSignature: { type: 'boolean', required: false },
        overrideAmountMinor: { type: 'number', required: false, min: 1, max: 100_000_000 },
      });

      const existing = sharedPumbGateway.getIntent(body.intentId);
      if (!existing) {
        throw new AppSecurityError(
          404,
          'PUMB_INTENT_NOT_FOUND',
          `Платіжний інвойс ${body.intentId} не знайдено в тестовому журналі.`
        );
      }

      const signed = sharedPumbGateway.buildSignedCallback(existing.intentId, {
        outcome: body.outcome ?? existing.expectedOutcome,
        tamperSignature: body.tamperSignature,
        amountMinor: body.overrideAmountMinor,
      });

      const result = sharedPumbGateway.receiveCallback({
        rawBody: signed.rawBody,
        payload: signed.payload,
        timestampHeader: signed.timestampHeader,
        signatureHeader: signed.signatureHeader,
      });

      return res.status(result.httpStatus).json({
        ok: result.ok,
        received: result.ok,
        idempotent: Boolean(result.idempotent),
        errorCode: result.errorCode ?? null,
        message: result.message,
        sentHeaders: {
          'X-Terminal-Timestamp': signed.timestampHeader,
          'X-Terminal-Signature': signed.signatureHeader,
        },
        sentPayload: signed.payload,
        verification: result.verification,
        intent: result.intent ?? null,
      });
    } catch (error) {
      if (error instanceof AppSecurityError) {
        next(error);
        return;
      }
      next(error);
    }
  });

  // ---------------------------------------------------------------------------
  // Двоагентна симуляція (/simsales)
  // ---------------------------------------------------------------------------

  router.get('/api/simsales/db-status', async (_req, res, next) => {
    try {
      if (process.env.SIMSALES_TEST_DB === '0' || !resolveDatabaseUrl()) {
        return res.json({
          ok: true,
          connected: false,
          counts: {
            shifts: 0,
            receipts: 0,
            transactions: 0,
            transfers: 0,
            zReports: 0,
            activityLogs: 0,
          },
        });
      }
      const status = await getSimsalesDbStatus();
      return res.json({ ok: true, ...status });
    } catch (error) {
      console.warn(formatRedactedServerLog('simsales-db-status', error));
      return next(new AppSecurityError(503, 'DB_STATUS_FAILED', 'Не вдалося перевірити стан записів симулятора у БД.'));
    }
  });

  router.post('/api/simsales/shift/close', async (req, res, next) => {
    try {
      const body = validateStrictObject<{
        shiftId: string;
        zReport: ReturnType<typeof validateSimZReportPayload>;
      }>(req.body, {
        shiftId: { type: 'string', required: true, minLength: 10, maxLength: 64 },
        zReport: { type: 'custom', required: true, validate: validateSimZReportPayload },
      });
      if (!isValidSimShiftId(body.shiftId)) {
        throw new AppSecurityError(400, 'INVALID_SHIFT_ID', 'Невірний ідентифікатор зміни симулятора.');
      }
      if (process.env.SIMSALES_TEST_DB === '0' || !resolveDatabaseUrl()) {
        return res.json({ ok: true, persisted: false });
      }
      const saved = await recordSimZReport({
        ...body.zReport,
        zReportId: `simz-${body.shiftId}`,
        shiftId: body.shiftId,
      });
      let r2Archived = false;
      let r2Error: string | undefined;
      if (documentVaultService) {
        try {
          const zDoc = await documentVaultService.archiveZReport(
            buildSimZReportRecord(body.shiftId, body.zReport),
            simVaultActor,
            { source: 'simsales' }
          );
          const ws = documentVaultService.getLastR2WriteResult(zDoc.storageKey);
          r2Archived = ws.writtenToR2;
          r2Error = ws.error;
        } catch (vaultErr) {
          r2Error = vaultErr instanceof Error ? vaultErr.message : String(vaultErr);
          console.warn(formatRedactedServerLog('simsales-zreport-r2', vaultErr));
        }
      }
      return res.json({ ok: true, persisted: saved, r2Archived, r2Error });
    } catch (error) {
      if (error instanceof AppSecurityError) return next(error);
      console.warn(formatRedactedServerLog('simsales-shift-close', error));
      return next(new AppSecurityError(503, 'SHIFT_CLOSE_FAILED', 'Не вдалося зберегти Z-звіт симулятора в PostgreSQL.'));
    }
  });

  router.post('/api/simsales/rollback', async (req, res, next) => {
    try {
      const body = validateStrictObject<{
        mode?: 'run' | 'all_simsales';
        shiftIds?: string[];
        sinceIso?: string;
      }>(req.body ?? {}, {
        mode: { type: 'enum', required: false, values: ['run', 'all_simsales'] },
        shiftIds: { type: 'custom', required: false, validate: validateSimShiftIdList },
        sinceIso: { type: 'string', required: false, minLength: 10, maxLength: 40 },
      });
      if (body.sinceIso && Number.isNaN(Date.parse(body.sinceIso))) {
        throw new AppSecurityError(400, 'INVALID_SINCE_ISO', 'Невірний формат часу sinceIso.');
      }
      if (process.env.SIMSALES_TEST_DB === '0' || !resolveDatabaseUrl()) {
        return res.json({
          ok: true,
          connected: false,
          deleted: {
            shifts: 0,
            receipts: 0,
            transactions: 0,
            transfers: 0,
            zReports: 0,
            activityLogs: 0,
          },
        });
      }
      const deleted = await rollbackSimsalesData({
        mode: body.mode ?? (body.shiftIds?.length ? 'run' : 'all_simsales'),
        shiftIds: body.shiftIds,
        sinceIso: body.sinceIso,
      });
      const clearedRequests = documentVaultService?.clearSimsalesVerificationRequests() ?? 0;
      return res.json({ ok: true, connected: true, deleted, clearedRequests });
    } catch (error) {
      if (error instanceof AppSecurityError) return next(error);
      console.warn(formatRedactedServerLog('simsales-rollback', error));
      return next(new AppSecurityError(503, 'ROLLBACK_FAILED', 'Не вдалося відкотити дані симулятора у PostgreSQL.'));
    }
  });

  router.post('/api/simsales/test/close', async (req, res, next) => {
    try {
      const body = validateStrictObject<{
        testRunId: string;
        zReport?: ReturnType<typeof validateSimZReportPayload>;
      }>(req.body, {
        testRunId: { type: 'string', required: true, minLength: 36, maxLength: 36 },
        zReport: { type: 'custom', required: false, validate: validateSimZReportPayload },
      });
      validateTestRun(body.testRunId);
      if (process.env.SIMSALES_TEST_DB === '0' || !resolveDatabaseUrl()) {
        throw new AppSecurityError(409, 'TEST_DB_DISABLED', 'Тестова база вимкнена.');
      }
      const ledger = await closeSimTestRun(body.testRunId, body.zReport);
      let r2Archived = false;
      if (documentVaultService && body.zReport) {
        try {
          const zDoc = await documentVaultService.archiveZReport(
            buildSimZReportRecord(`sim-5m-${body.testRunId}`, body.zReport),
            simVaultActor,
            { source: 'simsales' }
          );
          r2Archived = documentVaultService.getLastR2WriteResult(zDoc.storageKey).writtenToR2;
        } catch (vaultErr) {
          console.warn(formatRedactedServerLog('simsales-test-zreport-r2', vaultErr));
        }
      }
      res.json({ ok: true, ledger, r2Archived });
    } catch (error) {
      if (error instanceof AppSecurityError) return next(error);
      console.warn(formatRedactedServerLog('simsales-test-close', error));
      next(new AppSecurityError(503, 'TEST_CLOSE_FAILED', 'Не вдалося закрити тестову зміну в PostgreSQL.'));
    }
  });

  router.post('/api/simsales/visit/turn', async (req, res, next) => {
    try {
      const body = validateStrictObject<{
        state: SimShiftState;
        customCustomerPrompt?: string;
        allowFallback?: boolean;
        testRunId?: string;
      }>(req.body, {
        state: {
          type: 'custom',
          required: true,
          validate: validateShiftState,
        },
        customCustomerPrompt: {
          type: 'string',
          required: false,
          minLength: 1,
          maxLength: 400,
        },
        testRunId: { type: 'string', minLength: 36, maxLength: 36 },
        allowFallback: {
          type: 'boolean',
          required: false,
        },
      });

      const runId = body.testRunId;
      if (runId) validateTestRun(runId);
      // Дозволяємо запис транзакцій, переміщень і Z-звітів у PostgreSQL, якщо БД підключена
      // (SIMSALES_TEST_DB=0 явно вимикає запис для автономних тестів у пам’яті).
      const persist = process.env.SIMSALES_TEST_DB !== '0' && Boolean(resolveDatabaseUrl());
      let currentState: SimShiftState = {
        ...body.state,
        visitStatus: 'in_progress',
      };
      const persona: SimPersonaCard = currentState.activePersona;
      const newTurns: SimTurnMessage[] = [];
      const ai = runId ? null : provideAiClient();
      const allowFallback = body.allowFallback !== false;

      let customerText = '';
      let cashierReply = '';
      let cashierThought = '';
      let rawToolCalls: CashierToolCall[] = [];
      let engineMode: 'gemini' | 'deterministic' = 'gemini';
      let fallbackReason: 'auth_unavailable' | 'rate_limit' | 'unavailable' | null = null;

      const tryGeminiTurn = async (): Promise<void> => {
        if (!ai) {
          throw new AppSecurityError(
            503,
            'GEMINI_API_KEY_MISSING',
            'Ключ Gemini API не налаштовано на сервері.'
          );
        }

        // 1. ЕФЕМЕРНИЙ АГЕНТ-ПОКУПЕЦЬ
        let nextCustomerText = body.customCustomerPrompt?.trim() ?? '';
        if (!nextCustomerText) {
          if (currentState.transcript.length === 0) {
            nextCustomerText = persona.openingLine;
          } else {
            const visitHistoryText = currentState.transcript
              .map((t) => `${t.speaker === 'customer' ? 'ПОКУПЕЦЬ' : 'КАСИР'}: ${t.text}`)
              .join('\n');

            const customerInstruction = `Ти граєш роль покупця «${persona.name}» (${persona.archetype}, настрій: ${persona.mood}) під час одного візиту в крамниці крафтового пива та снеків.
Твоя чітка мета візиту: ${persona.goalSummary}
Бюджет: ${persona.budgetUah} грн. Бажаний спосіб оплати: ${persona.paymentPreference === 'CARD' ? 'Картка' : 'Готівка'}.
Поточний статус платіжного термінала ПУМБ: ${currentState.terminal.status} (${currentState.terminal.message}).
Правила:
- Відповідай ВИКЛЮЧНО природною, лаконічною українською мовою (1-2 речення).
- Ти не маєш жодної пам’яті про попередніх покупців.
- Якщо касир вже відправив рахунок на термінал і отримав ВІДМОВУ (DECLINED), відреагуй згідно зі своєю метою (наприклад, зменш вагу до 50 г або перейди на готівку).
- Якщо касир озвучив вартість чи відповів на запитання, підтвердь покупку або попроси оплату карткою/готівкою.`;

            const customerReply = await callGeminiJson<{ message: string }>(
              ai,
              customerInstruction,
              `Поточний діалог візиту:\n${visitHistoryText}\n\nЗгенеруй наступну репліку покупця українською мовою:`,
              {
                type: Type.OBJECT,
                properties: {
                  message: {
                    type: Type.STRING,
                    description: 'Репліка покупця українською мовою (1-2 стислі речення)',
                  },
                },
                required: ['message'],
              },
              { quietOnFallback: allowFallback }
            );
            nextCustomerText = (customerReply.message || 'Добре, давайте оплачувати зараз.').trim();
          }
        }

        const tempTranscript: SimTurnMessage[] = [
          ...currentState.transcript,
          {
            id: 'preview-customer',
            speaker: 'customer',
            label: `Покупець · ${persona.name}`,
            text: nextCustomerText,
            timestamp: currentState.clock,
          },
        ];

        const catalogBrief = currentState.catalog
          .map(
            (item) =>
              `- ${item.code} | ${item.name} | категорія=${item.category} | одиниця=${item.unit} | ціна=${item.price.toFixed(2)} грн/${item.unit} | залишок=${item.stock} ${item.unit === '50 г' ? 'г' : 'шт'}`
          )
          .join('\n');

        const cartBrief =
          currentState.cart.length === 0
            ? 'Порожній'
            : currentState.cart
                .map(
                  (l) =>
                    `${l.code} (${l.name}): ${l.quantity} ${l.unit === '50 г' ? 'г' : 'шт'} = ${l.lineTotal.toFixed(2)} грн`
                )
                .join('; ');

        const transcriptBrief = tempTranscript
          .map((t) => `${t.speaker === 'customer' ? 'ПОКУПЕЦЬ' : 'КАСИР'}: ${t.text}`)
          .join('\n');

        const cashierInstruction = `Ти — постійний POS Агент-Касир «${currentState.cashierName}», який веде торгову зміну (${currentState.clock}).
Відповідай ВИКЛЮЧНО стислою, діловою українською мовою (максимум 2-3 речення).

ЖИВИЙ КАТАЛОГ (вагові снеки ЗАВЖДИ рахуються за 50 г):
${catalogBrief}

ПОСТІЙНА ПАМ’ЯТЬ ЗМІНИ:
${currentState.shiftMemory.slice(-6).join('\n')}

ПОТОЧНИЙ КОШИК: ${cartBrief}
ТЕРМІНАЛ ПУМБ: ${currentState.terminal.status} (${currentState.terminal.message})

ПРАВИЛА ІНСТРУМЕНТІВ:
1. НІКОЛИ не вигадуй SKU, ціни або ручні знижки.
2. Коли покупець просить товар або вагу, виклич "add_item" з точним кодом SKU та "quantityOrGrams".
3. Якщо товар має залишок 0 (наприклад PN-0021), виклич "check_stock", поясни відсутність і запропонуй альтернативу.
4. Коли покупець підтверджує оплату карткою, виклич "trigger_terminal" (або "complete_cash" для готівки).
5. Якщо покупець відмовляється від ціни каталогу й іде, виклич "walk_away".`;

        const cashierResponse = await callGeminiJson<{
          reply: string;
          thoughtNote: string;
          toolCalls: CashierToolCall[];
        }>(
          ai,
          cashierInstruction,
          `Стенограма візиту:\n${transcriptBrief}\n\nСформуй відповідь Касира українською та точні POS toolCalls:`,
          {
            type: Type.OBJECT,
            properties: {
              reply: { type: Type.STRING },
              thoughtNote: { type: Type.STRING },
              toolCalls: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    action: {
                      type: Type.STRING,
                      enum: [
                        'check_stock',
                        'add_item',
                        'remove_item',
                        'trigger_terminal',
                        'complete_cash',
                        'walk_away',
                      ],
                    },
                    code: { type: Type.STRING },
                    quantityOrGrams: { type: Type.NUMBER },
                  },
                  required: ['action'],
                },
              },
            },
            required: ['reply', 'thoughtNote', 'toolCalls'],
          },
          { quietOnFallback: allowFallback }
        );

        customerText = nextCustomerText;
        cashierReply = (cashierResponse.reply || 'Замовлення оновлено на POS-терміналі.').trim();
        cashierThought = (cashierResponse.thoughtNote || '').trim();
        rawToolCalls = Array.isArray(cashierResponse.toolCalls) ? cashierResponse.toolCalls : [];
      };

      try {
        if (runId) engineMode = 'deterministic';
        else await tryGeminiTurn();
      } catch (geminiErr) {
        if (!allowFallback) {
          if (geminiErr instanceof AppSecurityError) {
            throw geminiErr;
          }
          if (isGeminiAuthFailure(geminiErr)) {
            throw new AppSecurityError(
              503,
              'GEMINI_CONFIG_ERROR',
              'Ключ доступу до Gemini AI недійсний або не налаштований на сервері.'
            );
          }
          throw geminiErr;
        }

        const errObj = geminiErr as { status?: number; code?: string } | null;
        const isMissingKeyError =
          (geminiErr instanceof AppSecurityError &&
            geminiErr.publicCode === 'GEMINI_API_KEY_MISSING') ||
          errObj?.code === 'GEMINI_API_KEY_MISSING';
        if (isMissingKeyError || isGeminiAuthFailure(geminiErr)) {
          fallbackReason = 'auth_unavailable';
        } else if (errObj?.status === 429) {
          fallbackReason = 'rate_limit';
        } else {
          fallbackReason = 'unavailable';
        }

        engineMode = 'deterministic';
      }
      if (engineMode === 'deterministic') {
        const fallback = executeDeterministicSimTurn(currentState, body.customCustomerPrompt);
        customerText = fallback.customerText;
        cashierReply = fallback.cashierReply;
        cashierThought = `${fallback.thoughtNote} (локальний детермінований POS-рушій)`;
        rawToolCalls = fallback.toolCalls;
      }

      const customerTurn: SimTurnMessage = {
        id: `turn-c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        speaker: 'customer',
        label: `Покупець · ${persona.name}`,
        text: customerText,
        timestamp: currentState.clock,
      };
      currentState = {
        ...currentState,
        transcript: [...currentState.transcript, customerTurn],
      };
      newTurns.push(customerTurn);

      const prevReceiptsCount = currentState.receipts.length;
      const prevDeclinesCount = currentState.metrics.declinedAttempts;
      const applied = applyCashierTools(currentState, rawToolCalls, { runId });
      currentState = applied.nextState;

      // Якщо був виклик термінала ПУМБ (успіх або відмова) — фіксуємо реальний тестовий інвойс та підписаний callback у pumbGateway
      let pumbTrace: SimPumbTrace | null = null;
      const didTriggerTerminal = rawToolCalls.some((c) => c.action === 'trigger_terminal');
      const cardReceiptCreated =
        currentState.receipts.length > prevReceiptsCount &&
        currentState.receipts[0]?.paymentMethod === 'CARD';
      const cardDeclined = currentState.metrics.declinedAttempts > prevDeclinesCount;

      if (didTriggerTerminal && (cardReceiptCreated || cardDeclined)) {
        const amountUah = cardReceiptCreated
          ? currentState.receipts[0].total
          : currentState.terminal.amount;
        const invoiceId = cardReceiptCreated
          ? currentState.receipts[0].invoiceId ?? `PUMB-INV-${Date.now()}`
          : currentState.terminal.invoiceId ?? `PUMB-DEC-${Date.now()}`;
        const outcome: PumbCallbackOutcome = cardReceiptCreated ? 'APPROVED' : 'DECLINED';

        if (amountUah > 0) {
          const pumbIntent = sharedPumbGateway.createTestInvoice({
            amountUah,
            terminalId: 'PUMB-POS-01',
            outlet: 'Симулятор /simsales',
            receiptRef: cardReceiptCreated ? currentState.receipts[0].receiptNumber : undefined,
            expectedOutcome: outcome,
            invoiceId,
          });
          const signed = sharedPumbGateway.buildSignedCallback(pumbIntent.intentId, { outcome });
          const cbResult = sharedPumbGateway.receiveCallback({
            rawBody: signed.rawBody,
            payload: signed.payload,
            timestampHeader: signed.timestampHeader,
            signatureHeader: signed.signatureHeader,
          });
          pumbTrace = {
            intentId: pumbIntent.intentId,
            invoiceId: pumbIntent.invoiceId,
            terminalId: pumbIntent.terminalId,
            amountUah: pumbIntent.amountUah,
            status: cardReceiptCreated ? 'CAPTURED' : 'FAILED',
            callbackVerified: cbResult.verification.ok,
            authCode: cbResult.intent?.authCode,
            declineCode: cbResult.intent?.declineCode,
            clock: currentState.clock,
          };
          if (runId) {
            const expected = cardReceiptCreated ? 'CAPTURED' : 'FAILED';
            if (!cbResult.ok || !cbResult.verification.ok || cbResult.intent?.status !== expected) {
              throw new AppSecurityError(502, 'TEST_CALLBACK_FAILED', 'ПУМБ не підтвердив результат оплати.');
            }
            if (cardReceiptCreated) {
              currentState.receipts[0].authCode = pumbTrace.authCode;
              currentState.terminal.authCode = pumbTrace.authCode ?? null;
            }
          }
          currentState = {
            ...currentState,
            pumbTraces: [pumbTrace, ...(currentState.pumbTraces ?? [])].slice(0, 120),
          };
        }
      }

      if (persist) {
        const shiftId = runId ? `sim-5m-${runId}` : `shift-simsales-${currentState.shiftNumber ?? 1}`;
        try {
          if (currentState.receipts.length > prevReceiptsCount) {
            const newReceipt = currentState.receipts[0];
            const dbId = `SIMREC-${Date.now().toString(36).toUpperCase()}-${Math.random()
              .toString(36)
              .slice(2, 6)
              .toUpperCase()}`;
            const recorded = await recordSaleAndTransaction({
              receiptId: dbId,
              receiptNumber: newReceipt.receiptNumber,
              shiftId,
              outlet: 'sim-cyberdeck',
              employeeId: 'sim-cashier-kestrel',
              source: 'simsales',
              paymentMethod: newReceipt.paymentMethod === 'CARD' ? 'Картка' : 'Готівка',
              totalAmount: newReceipt.total,
              invoiceId: newReceipt.invoiceId ?? null,
              authCode: newReceipt.authCode ?? null,
              counterparty: `Симулятор · ${persona.name} (${persona.archetype})`,
              exportedTo1C: false,
              items: (newReceipt.lines ?? []).map((l) => ({
                productIdOrCode: l.code,
                name: l.name,
                unit: l.unit,
                unitPrice: l.unitPrice,
                quantity: l.quantity,
                lineTotal: l.lineTotal,
              })),
              logSummary: `Симулятор: чек ${newReceipt.receiptNumber} (${newReceipt.paymentMethod === 'CARD' ? 'Картка' : 'Готівка'}) на ${newReceipt.total.toFixed(2)} грн — ${persona.name}`,
              logPayload: {
                archetype: persona.archetype,
                snacks50gGrams: newReceipt.snacks50gGrams,
                pumbIntentId: pumbTrace?.intentId ?? null,
              },
            });
            if (runId && !recorded) throw new Error('TEST_RECEIPT_NOT_SAVED');
            if (recorded) {
              currentState = {
                ...currentState,
                receipts: currentState.receipts.map((r, idx) =>
                  idx === 0
                    ? {
                        ...r,
                        dbReceiptId: recorded.receiptId,
                        transactionId: recorded.transactionId,
                      }
                    : r
                ),
              };
            }
            if (documentVaultService) {
              await documentVaultService
                .archiveSaleReceipt(
                  {
                    receiptId: dbId,
                    receiptNumber: newReceipt.receiptNumber,
                    outlet: 'Точка «Центр»',
                    fopRnokpp: DEFAULT_FOP_ENTITY_CONFIG.rnokpp,
                    paymentMethod: newReceipt.paymentMethod === 'CARD' ? 'Картка' : 'Готівка',
                    totalAmount: newReceipt.total,
                    invoiceId: newReceipt.invoiceId ?? null,
                    authCode: newReceipt.authCode ?? null,
                    counterparty: `Симулятор · ${persona.name} (${persona.archetype})`,
                    source: 'simsales',
                    items: (newReceipt.lines ?? []).map((l) => ({
                      code: l.code,
                      name: l.name,
                      unit: l.unit,
                      unitPrice: l.unitPrice,
                      quantity: l.quantity,
                      lineTotal: l.lineTotal,
                    })),
                  },
                  simVaultActor
                )
                .catch((vaultErr) => {
                  console.warn(formatRedactedServerLog('simsales-sale-r2', vaultErr));
                });
            }
          } else if (currentState.metrics.declinedAttempts > prevDeclinesCount) {
            const decline = await recordTerminalDeclineTransaction({
              outlet: 'sim-cyberdeck',
              employeeId: 'sim-cashier-kestrel',
              shiftId,
              invoiceId: currentState.terminal.invoiceId ?? `INV-DEC-${Date.now()}`,
              amount: currentState.terminal.amount,
              counterparty: `Симулятор · ${persona.name}`,
              reason: currentState.terminal.authCode ?? 'ERR_51_INSUFFICIENT_FUNDS',
              source: 'simsales',
            });
            if (runId && !decline) throw new Error('TEST_DECLINE_NOT_SAVED');
          } else if (applied.logs.length > 0) {
            await recordActivityLog({
              actorType: 'agent_cashier',
              actorId: 'sim-cashier-kestrel',
              eventType: 'SIM_TURN_STEP',
              summary: `Симулятор (${persona.name}): ${applied.logs.map((l) => l.tool).join(', ')}`,
              outlet: 'sim-cyberdeck',
              employeeId: 'sim-cashier-kestrel',
              shiftId,
              payload: { personaId: persona.id, logs: applied.logs },
            });
          }

          // Автоматична фіксація переміщення зі складу у БД при нестачі / низькому залишку товару
          const outOfStockLog = applied.logs.find((l) => l.tool === 'CHECK_STOCK' && !l.ok);
          const lowStockItems = currentState.catalog.filter((item) => {
            const threshold = item.unit === '50 г' ? 100 : 5;
            const soldInReceipt =
              currentState.receipts.length > prevReceiptsCount &&
              (currentState.receipts[0].lines ?? []).some((line) => line.code === item.code);
            return soldInReceipt && item.stock <= threshold;
          });
          if (outOfStockLog || lowStockItems.length > 0) {
            const trItems =
              lowStockItems.length > 0
                ? lowStockItems.map((item) => ({
                    code: item.code,
                    name: item.name,
                    unit: item.unit === '50 г' ? ('50 г' as const) : ('шт' as const),
                    quantity: item.unit === '50 г' ? 500 : 12,
                  }))
                : [
                    {
                      code: 'PN-0021',
                      name: 'Поповнення за перевіркою залишків',
                      unit: 'шт' as const,
                      quantity: 12,
                    },
                  ];
            const totalUnits = trItems
              .filter((i) => i.unit === 'шт')
              .reduce((acc, i) => acc + i.quantity, 0);
            const totalGrams = trItems
              .filter((i) => i.unit === '50 г')
              .reduce((acc, i) => acc + i.quantity, 0);
            const trSuffix = `${currentState.metrics.visitsCompleted}-${Date.now().toString(36).slice(-4).toUpperCase()}`;
            const transferId = `SIMTR-${shiftId}-${trSuffix}`;
            const transferNumber = `SIM-TR-${currentState.shiftNumber ?? 1}-${currentState.metrics.visitsCompleted + 1}`;
            await recordSimTransfer({
              transferId,
              shiftId,
              transferNumber,
              fromOutlet: 'Головний склад',
              toOutlet: 'sim-cyberdeck',
              stage: 'requested',
              reason: outOfStockLog
                ? `Авто-поповнення після нестачі (${persona.name})`
                : `Авто-поповнення низького залишку (${lowStockItems.map((i) => i.code).join(', ')})`,
              items: trItems,
              totalUnits,
              totalGrams,
            });
            if (documentVaultService) {
              const simTransfer: StoreTransfer = {
                id: transferId,
                number: transferNumber,
                date: new Date().toISOString().slice(0, 10),
                isoDate: new Date().toISOString().slice(0, 10),
                fromOutlet: 'Точка «Таїрова»',
                toOutlet: 'Точка «Центр»',
                stage: 'requested',
                requestedBy: simVaultActor.name,
                courier: 'Симулятор (авто)',
                note: 'Головний склад → sim-cyberdeck',
                items: trItems.map((i, idx) => ({
                  id: `${transferId}-${idx + 1}`,
                  productId: i.code,
                  productName: i.name,
                  qty: i.quantity,
                  unit: i.unit,
                })),
              };
              await documentVaultService
                .archiveTransferWaybill(simTransfer, DEFAULT_FOP_ENTITY_CONFIG.rnokpp, simVaultActor, {
                  source: 'simsales',
                })
                .catch((vaultErr) => {
                  console.warn(formatRedactedServerLog('simsales-transfer-r2', vaultErr));
                });
            }
          }
        } catch (dbErr) {
          console.warn(formatRedactedServerLog('simsales-pg-persist', dbErr));
          if (runId) {
            throw new AppSecurityError(503, 'TEST_DB_WRITE_FAILED', 'Не вдалося зберегти крок тестової зміни в PostgreSQL.');
          }
        }
      }

      const cashierTurn: SimTurnMessage = {
        id: `turn-k-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        speaker: 'cashier',
        label: currentState.cashierName,
        text: cashierReply,
        timestamp: currentState.clock,
        thoughtNote: cashierThought || undefined,
        toolLogs: applied.logs,
      };

      currentState = {
        ...currentState,
        transcript: [...currentState.transcript, cashierTurn],
      };
      newTurns.push(cashierTurn);

      return res.json({
        ok: true,
        engineMode,
        testStorage: runId ? (persist ? 'postgresql' : 'memory') : undefined,
        fallbackReason,
        pumbTrace,
        newTurns,
        nextState: currentState,
      });
    } catch (error) {
      if (error instanceof AppSecurityError) {
        next(error);
        return;
      }

      console.error(formatRedactedServerLog('simsales-turn', error));
      next(
        new AppSecurityError(
          502,
          'SIMULATION_AGENT_ERROR',
          'Не вдалося виконати крок агентів симуляції. Повторіть спробу.'
        )
      );
    }
  });

  return router;
}
