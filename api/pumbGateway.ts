import crypto from 'node:crypto';

export type PumbTerminalStatus =
  | 'CREATED'
  | 'AWAITING_PAYMENT'
  | 'CAPTURED'
  | 'FAILED'
  | 'CANCELLED'
  | 'EXPIRED';

export type PumbCallbackOutcome = 'APPROVED' | 'DECLINED' | 'CANCELLED' | 'EXPIRED';

export interface PumbCallbackLogEntry {
  receivedAtIso: string;
  signatureValid: boolean;
  timestampHeader: string;
  signatureHeader: string;
  httpStatus: number;
  outcome: string;
  detail: string;
  rawPayload: Record<string, unknown>;
}

export interface PumbPaymentIntent {
  intentId: string;
  invoiceId: string;
  terminalId: string;
  terminalSessionId: string;
  outlet: string;
  amountUah: number;
  amountMinor: number;
  currency: 'UAH';
  status: PumbTerminalStatus;
  mode: 'TEST';
  expectedOutcome: PumbCallbackOutcome;
  receiptRef?: string;
  rrn?: string;
  authCode?: string;
  maskedPan?: string;
  declineCode?: string;
  declineMessage?: string;
  createdAtIso: string;
  expiresAtIso: string;
  settledAtIso?: string;
  invoiceSentLog: {
    endpoint: string;
    method: 'POST';
    ackStatus: number;
    sentAtIso: string;
    payload: Record<string, unknown>;
  };
  callbackLogs: PumbCallbackLogEntry[];
}

export interface PumbSignatureVerification {
  ok: boolean;
  reason?: string;
  timestampDeltaSeconds?: number;
}

export interface PumbCallbackResult {
  ok: boolean;
  httpStatus: number;
  idempotent?: boolean;
  errorCode?: string;
  message: string;
  verification: PumbSignatureVerification;
  intent?: PumbPaymentIntent;
}

export const DEFAULT_PUMB_TEST_SECRET = 'pinta-pumb-test-mode-secret';
const MAX_STORED_INTENTS = 200;
const REPLAY_WINDOW_SECONDS = 300;

export function resolvePumbWebhookSecret(override?: string): string {
  if (override && override.trim()) return override.trim();
  const fromPumb = process.env.PUMB_WEBHOOK_SECRET?.trim();
  if (fromPumb) return fromPumb;
  const fromGeneric = process.env.TERMINAL_WEBHOOK_SECRET?.trim();
  if (fromGeneric) return fromGeneric;
  return DEFAULT_PUMB_TEST_SECRET;
}

export function isPumbTestMode(): boolean {
  const mode = (process.env.PUMB_API_MODE ?? 'test').trim().toLowerCase();
  return mode !== 'production';
}

export function computePumbSignature(
  rawBody: string,
  timestampSec: number | string,
  secret?: string
): string {
  const key = resolvePumbWebhookSecret(secret);
  return crypto
    .createHmac('sha256', key)
    .update(`${String(timestampSec)}.${rawBody}`)
    .digest('hex');
}

export function verifyPumbSignature(
  rawBody: string,
  timestampHeader: string | undefined,
  signatureHeader: string | undefined,
  options?: { secret?: string; nowSec?: number; replayWindowSec?: number }
): PumbSignatureVerification {
  const tsRaw = typeof timestampHeader === 'string' ? timestampHeader.trim() : '';
  const sigRaw = typeof signatureHeader === 'string' ? signatureHeader.trim().toLowerCase() : '';

  if (!tsRaw || !sigRaw) {
    return { ok: false, reason: 'Відсутні обов’язкові заголовки X-Terminal-Timestamp або X-Terminal-Signature.' };
  }

  const tsNum = Number(tsRaw);
  if (!Number.isFinite(tsNum) || tsNum <= 0) {
    return { ok: false, reason: 'Некоректний формат X-Terminal-Timestamp.' };
  }

  const nowSec = options?.nowSec ?? Math.floor(Date.now() / 1000);
  const maxWindow = options?.replayWindowSec ?? REPLAY_WINDOW_SECONDS;
  const delta = Math.abs(nowSec - tsNum);
  if (delta > maxWindow) {
    return {
      ok: false,
      timestampDeltaSeconds: delta,
      reason: `Прострочений timestamp (${delta} с > ${maxWindow} с). Можлива replay-атака.`,
    };
  }

  const expectedHex = computePumbSignature(rawBody, tsRaw, options?.secret).toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(sigRaw)) {
    return { ok: false, timestampDeltaSeconds: delta, reason: 'Некоректний hex-формат HMAC-SHA256 підпису.' };
  }

  const providedBuf = Buffer.from(sigRaw, 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return {
      ok: false,
      timestampDeltaSeconds: delta,
      reason: 'Невідповідність HMAC-SHA256 підпису X-Terminal-Signature.',
    };
  }

  return { ok: true, timestampDeltaSeconds: delta };
}

export class PumbGatewayStore {
  private intentsById = new Map<string, PumbPaymentIntent>();
  private intentIdByInvoice = new Map<string, string>();
  private intentOrder: string[] = [];
  private sequence = 1000;

  createTestInvoice(input: {
    amountUah: number;
    terminalId?: string;
    outlet?: string;
    receiptRef?: string;
    expectedOutcome?: PumbCallbackOutcome;
    invoiceId?: string;
    nowMs?: number;
  }): PumbPaymentIntent {
    const amountUah = Math.round(Number(input.amountUah) * 100) / 100;
    if (!Number.isFinite(amountUah) || amountUah <= 0 || amountUah > 1_000_000) {
      throw new Error('Сума інвойсу для термінала ПУМБ має бути більшою за 0 грн.');
    }

    this.sequence += 1;
    const nowMs = input.nowMs ?? Date.now();
    const createdAtIso = new Date(nowMs).toISOString();
    const expiresAtIso = new Date(nowMs + 90_000).toISOString();
    const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
    const intentId = `PUMB-INT-${this.sequence}-${rand}`;
    const invoiceId = (input.invoiceId?.trim() || `PUMB-INV-${this.sequence}`).slice(0, 64);
    const terminalId = (input.terminalId?.trim() || 'PUMB-POS-01').slice(0, 48);
    const terminalSessionId = `TERM-SESS-${this.sequence}-${rand}`;
    const outlet = (input.outlet?.trim() || 'Точка «Центр»').slice(0, 80);
    const amountMinor = Math.round(amountUah * 100);
    const expectedOutcome: PumbCallbackOutcome = input.expectedOutcome ?? 'APPROVED';

    const invoicePayload = {
      merchantTerminalId: terminalId,
      invoiceId,
      intentId,
      terminalSessionId,
      amountMinor,
      currency: 'UAH',
      outlet,
      receiptRef: input.receiptRef ?? null,
      callbackUrl: '/api/payments/pumb/callback',
      mode: 'TEST',
    };

    const intent: PumbPaymentIntent = {
      intentId,
      invoiceId,
      terminalId,
      terminalSessionId,
      outlet,
      amountUah,
      amountMinor,
      currency: 'UAH',
      status: 'AWAITING_PAYMENT',
      mode: 'TEST',
      expectedOutcome,
      receiptRef: input.receiptRef,
      createdAtIso,
      expiresAtIso,
      invoiceSentLog: {
        endpoint: 'https://api-test.pumb.ua/pos/v1/invoices',
        method: 'POST',
        ackStatus: 202,
        sentAtIso: createdAtIso,
        payload: invoicePayload,
      },
      callbackLogs: [],
    };

    this.intentsById.set(intentId, intent);
    this.intentIdByInvoice.set(invoiceId, intentId);
    this.intentOrder.unshift(intentId);

    if (this.intentOrder.length > MAX_STORED_INTENTS) {
      const removedId = this.intentOrder.pop();
      if (removedId) {
        const old = this.intentsById.get(removedId);
        if (old) this.intentIdByInvoice.delete(old.invoiceId);
        this.intentsById.delete(removedId);
      }
    }

    return this.cloneIntent(intent);
  }

  getIntent(intentIdOrInvoiceId: string): PumbPaymentIntent | null {
    const clean = intentIdOrInvoiceId.trim();
    const direct = this.intentsById.get(clean);
    if (direct) return this.cloneIntent(direct);
    const mappedId = this.intentIdByInvoice.get(clean);
    if (mappedId) {
      const found = this.intentsById.get(mappedId);
      if (found) return this.cloneIntent(found);
    }
    return null;
  }

  buildSignedCallback(
    intentIdOrInvoiceId: string,
    options?: {
      outcome?: PumbCallbackOutcome;
      amountMinor?: number;
      tamperSignature?: boolean;
      secret?: string;
      nowSec?: number;
    }
  ): {
    payload: Record<string, unknown>;
    rawBody: string;
    timestampHeader: string;
    signatureHeader: string;
  } {
    const intent = this.getIntent(intentIdOrInvoiceId);
    if (!intent) {
      throw new Error(`Інвойс або Intent ${intentIdOrInvoiceId} не знайдено.`);
    }

    const outcome: PumbCallbackOutcome = options?.outcome ?? intent.expectedOutcome ?? 'APPROVED';
    const nowSec = options?.nowSec ?? Math.floor(Date.now() / 1000);
    const tsHeader = String(nowSec);
    const amountMinor = options?.amountMinor ?? intent.amountMinor;

    const payload: Record<string, unknown> = {
      intentId: intent.intentId,
      invoiceId: intent.invoiceId,
      terminalId: intent.terminalId,
      terminalSessionId: intent.terminalSessionId,
      status: outcome,
      amountMinor,
      currency: 'UAH',
      occurredAt: new Date(nowSec * 1000).toISOString(),
    };

    if (outcome === 'APPROVED') {
      payload.rrn = `000${(this.sequence * 37) % 900000 + 100000}`;
      payload.authCode = `PUMB-${(this.sequence * 19) % 900000 + 100000}`;
      payload.maskedPan = '4149********8824';
    } else if (outcome === 'DECLINED') {
      payload.declineCode = 'ERR_51_INSUFFICIENT_FUNDS';
      payload.declineMessage = 'Відхилено банком-емітентом: недостатньо коштів на картці (Тест ПУМБ)';
      payload.maskedPan = '4149********4491';
    } else if (outcome === 'CANCELLED') {
      payload.declineCode = 'USER_CANCELLED';
      payload.declineMessage = 'Оплату скасовано на екрані термінала ПУМБ';
    } else {
      payload.declineCode = 'TERMINAL_TIMEOUT';
      payload.declineMessage = 'Минув час очікування безконтактної картки на терміналі';
    }

    const rawBody = JSON.stringify(payload);
    let signatureHeader = computePumbSignature(rawBody, tsHeader, options?.secret);
    if (options?.tamperSignature) {
      signatureHeader = `${signatureHeader.slice(0, -4)}dead`;
    }

    return {
      payload,
      rawBody,
      timestampHeader: tsHeader,
      signatureHeader,
    };
  }

  receiveCallback(input: {
    rawBody: string;
    payload: Record<string, unknown>;
    timestampHeader?: string;
    signatureHeader?: string;
    secret?: string;
    nowSec?: number;
  }): PumbCallbackResult {
    const verification = verifyPumbSignature(
      input.rawBody,
      input.timestampHeader,
      input.signatureHeader,
      { secret: input.secret, nowSec: input.nowSec }
    );

    const rawIntentId = typeof input.payload.intentId === 'string' ? input.payload.intentId.trim() : '';
    const rawInvoiceId = typeof input.payload.invoiceId === 'string' ? input.payload.invoiceId.trim() : '';
    const targetId =
      (rawIntentId && this.intentsById.has(rawIntentId) ? rawIntentId : undefined) ??
      (rawInvoiceId ? this.intentIdByInvoice.get(rawInvoiceId) : undefined);

    const intent = targetId ? this.intentsById.get(targetId) : undefined;
    const nowIso = new Date((input.nowSec ?? Math.floor(Date.now() / 1000)) * 1000).toISOString();

    if (!verification.ok) {
      if (intent) {
        intent.callbackLogs.unshift({
          receivedAtIso: nowIso,
          signatureValid: false,
          timestampHeader: input.timestampHeader ?? '',
          signatureHeader: input.signatureHeader ?? '',
          httpStatus: 401,
          outcome: 'REJECTED_SIGNATURE',
          detail: verification.reason ?? 'Помилка перевірки підпису.',
          rawPayload: input.payload,
        });
      }
      return {
        ok: false,
        httpStatus: 401,
        errorCode: 'INVALID_TERMINAL_SIGNATURE',
        message: verification.reason ?? 'Недійсний HMAC-SHA256 підпис callback-запиту.',
        verification,
        intent: intent ? this.cloneIntent(intent) : undefined,
      };
    }

    if (!intent) {
      return {
        ok: false,
        httpStatus: 404,
        errorCode: 'INTENT_NOT_FOUND',
        message: `Платіжний намір (${rawIntentId || rawInvoiceId || 'N/A'}) не знайдено.`,
        verification,
      };
    }

    const rawStatus = typeof input.payload.status === 'string' ? input.payload.status.trim().toUpperCase() : '';
    if (!['APPROVED', 'DECLINED', 'CANCELLED', 'EXPIRED'].includes(rawStatus)) {
      return {
        ok: false,
        httpStatus: 400,
        errorCode: 'INVALID_CALLBACK_STATUS',
        message: `Невідомий статус callback від термінала: ${rawStatus || 'EMPTY'}.`,
        verification,
        intent: this.cloneIntent(intent),
      };
    }
    const outcome = rawStatus as PumbCallbackOutcome;

    if (intent.status !== 'AWAITING_PAYMENT') {
      intent.callbackLogs.unshift({
        receivedAtIso: nowIso,
        signatureValid: true,
        timestampHeader: input.timestampHeader ?? '',
        signatureHeader: input.signatureHeader ?? '',
        httpStatus: 200,
        outcome: `IDEMPOTENT_${intent.status}`,
        detail: `Повторний callback (${outcome}) проігноровано ідемпотентно; фінальний статус вже ${intent.status}.`,
        rawPayload: input.payload,
      });
      return {
        ok: true,
        httpStatus: 200,
        idempotent: true,
        message: `Callback прийнято ідемпотентно (статус уже ${intent.status}).`,
        verification,
        intent: this.cloneIntent(intent),
      };
    }

    const payloadCurrency =
      typeof input.payload.currency === 'string' ? input.payload.currency.trim().toUpperCase() : 'UAH';
    const payloadAmountMinor = Number(input.payload.amountMinor);
    if (
      payloadCurrency !== intent.currency ||
      !Number.isFinite(payloadAmountMinor) ||
      Math.trunc(payloadAmountMinor) !== intent.amountMinor
    ) {
      const detail = `Невідповідність суми/валюти callback (${payloadAmountMinor} ${payloadCurrency}) до інвойсу (${intent.amountMinor} ${intent.currency}).`;
      intent.callbackLogs.unshift({
        receivedAtIso: nowIso,
        signatureValid: true,
        timestampHeader: input.timestampHeader ?? '',
        signatureHeader: input.signatureHeader ?? '',
        httpStatus: 422,
        outcome: 'AMOUNT_MISMATCH',
        detail,
        rawPayload: input.payload,
      });
      return {
        ok: false,
        httpStatus: 422,
        errorCode: 'AMOUNT_MISMATCH',
        message: detail,
        verification,
        intent: this.cloneIntent(intent),
      };
    }

    intent.settledAtIso = nowIso;
    if (outcome === 'APPROVED') {
      intent.status = 'CAPTURED';
      intent.rrn = typeof input.payload.rrn === 'string' ? input.payload.rrn : `000${this.sequence}12`;
      intent.authCode =
        typeof input.payload.authCode === 'string' ? input.payload.authCode : `PUMB-${this.sequence}99`;
      intent.maskedPan =
        typeof input.payload.maskedPan === 'string' ? input.payload.maskedPan : '4149********8824';
    } else {
      intent.status = outcome === 'CANCELLED' ? 'CANCELLED' : outcome === 'EXPIRED' ? 'EXPIRED' : 'FAILED';
      intent.declineCode =
        typeof input.payload.declineCode === 'string' ? input.payload.declineCode : 'ERR_51_INSUFFICIENT_FUNDS';
      intent.declineMessage =
        typeof input.payload.declineMessage === 'string'
          ? input.payload.declineMessage
          : 'Відхилено платіжним шлюзом ПУМБ';
      intent.maskedPan =
        typeof input.payload.maskedPan === 'string' ? input.payload.maskedPan : '4149********4491';
    }

    const detail =
      outcome === 'APPROVED'
        ? `Інвойс ${intent.invoiceId} оплачено (${intent.amountUah.toFixed(2)} грн), RRN ${intent.rrn}, код ${intent.authCode}.`
        : `Інвойс ${intent.invoiceId} переведено в ${intent.status} (${intent.declineCode ?? outcome}).`;

    intent.callbackLogs.unshift({
      receivedAtIso: nowIso,
      signatureValid: true,
      timestampHeader: input.timestampHeader ?? '',
      signatureHeader: input.signatureHeader ?? '',
      httpStatus: 200,
      outcome,
      detail,
      rawPayload: input.payload,
    });

    return {
      ok: true,
      httpStatus: 200,
      idempotent: false,
      message: detail,
      verification,
      intent: this.cloneIntent(intent),
    };
  }

  getSummary(limit = 30): {
    mode: 'TEST' | 'PRODUCTION';
    intents: PumbPaymentIntent[];
    stats: {
      totalIntents: number;
      awaitingCount: number;
      capturedCount: number;
      failedCount: number;
      callbacksVerifiedCount: number;
      signaturesRejectedCount: number;
    };
  } {
    const intents = this.intentOrder
      .slice(0, Math.min(Math.max(limit, 1), 100))
      .map((id) => this.intentsById.get(id))
      .filter((x): x is PumbPaymentIntent => Boolean(x))
      .map((x) => this.cloneIntent(x));

    let awaitingCount = 0;
    let capturedCount = 0;
    let failedCount = 0;
    let callbacksVerifiedCount = 0;
    let signaturesRejectedCount = 0;

    for (const id of this.intentOrder) {
      const intent = this.intentsById.get(id);
      if (!intent) continue;
      if (intent.status === 'AWAITING_PAYMENT') awaitingCount += 1;
      else if (intent.status === 'CAPTURED') capturedCount += 1;
      else if (intent.status === 'FAILED' || intent.status === 'CANCELLED' || intent.status === 'EXPIRED') {
        failedCount += 1;
      }
      for (const log of intent.callbackLogs) {
        if (log.signatureValid) callbacksVerifiedCount += 1;
        else signaturesRejectedCount += 1;
      }
    }

    return {
      mode: isPumbTestMode() ? 'TEST' : 'PRODUCTION',
      intents,
      stats: {
        totalIntents: this.intentOrder.length,
        awaitingCount,
        capturedCount,
        failedCount,
        callbacksVerifiedCount,
        signaturesRejectedCount,
      },
    };
  }

  private cloneIntent(intent: PumbPaymentIntent): PumbPaymentIntent {
    return {
      ...intent,
      invoiceSentLog: {
        ...intent.invoiceSentLog,
        payload: { ...intent.invoiceSentLog.payload },
      },
      callbackLogs: intent.callbackLogs.map((l) => ({
        ...l,
        rawPayload: { ...l.rawPayload },
      })),
    };
  }
}

export const sharedPumbGateway = new PumbGatewayStore();
