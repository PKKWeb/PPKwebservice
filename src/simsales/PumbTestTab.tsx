import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  CreditCard,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  XCircle,
} from 'lucide-react';
import type {
  PumbCallbackOutcome,
  PumbPaymentIntent,
} from '../../api/pumbGateway.ts';

interface PumbIntentsSummaryResponse {
  ok: boolean;
  testMode: boolean;
  endpoints: {
    createInvoice: string;
    webhookCallback: string;
    simulateCallback: string;
    listIntents: string;
  };
  hmacSpec: {
    algorithm: string;
    signedStringFormat: string;
    headers: string[];
    replayWindowSeconds: number;
  };
  intents: PumbPaymentIntent[];
  stats: {
    totalIntents: number;
    awaitingCount: number;
    capturedCount: number;
    failedCount: number;
    callbacksVerifiedCount: number;
    signaturesRejectedCount: number;
  };
}

interface PumbTestTabProps {
  onStatusMessage?: (msg: string) => void;
}

export const PumbTestTab: React.FC<PumbTestTabProps> = ({ onStatusMessage }) => {
  const [amountInput, setAmountInput] = useState('257.88');
  const [terminalId, setTerminalId] = useState('PUMB-POS-01');
  const [outlet, setOutlet] = useState('Точка «Центр»');
  const [expectedOutcome, setExpectedOutcome] = useState<PumbCallbackOutcome>('APPROVED');

  const [loading, setLoading] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [summary, setSummary] = useState<PumbIntentsSummaryResponse | null>(null);
  const [activeIntent, setActiveIntent] = useState<PumbPaymentIntent | null>(null);
  const [lastSampleCallback, setLastSampleCallback] = useState<{
    headers: Record<string, string>;
    rawBody: string;
    payload: Record<string, unknown>;
  } | null>(null);
  const [lastVerificationAudit, setLastVerificationAudit] = useState<{
    ok: boolean;
    message: string;
    httpStatus: number;
    signatureValid: boolean;
    reason?: string;
    sentHeaders?: Record<string, string>;
  } | null>(null);
  const [copiedCurl, setCopiedCurl] = useState(false);

  const fetchIntents = useCallback(async () => {
    try {
      const res = await fetch('/api/payments/pumb/test/intents', {
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      if (!res.ok) return;
      const data = (await res.json()) as PumbIntentsSummaryResponse;
      if (data.ok) {
        setSummary(data);
        setActiveIntent((prev) => {
          if (!prev) return data.intents[0] ?? null;
          return data.intents.find((i) => i.intentId === prev.intentId) ?? data.intents[0] ?? prev;
        });
      }
    } catch {
      // Ignore background refresh failures
    }
  }, []);

  useEffect(() => {
    void fetchIntents();
  }, [fetchIntents]);

  const handleCreateInvoice = async (): Promise<PumbPaymentIntent | null> => {
    const parsedAmount = Number(amountInput.replace(',', '.'));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErrorBanner('Вкажіть коректну суму інвойсу в гривнях (> 0).');
      return null;
    }

    setLoading(true);
    setErrorBanner(null);
    setLastVerificationAudit(null);

    try {
      const res = await fetch('/api/payments/pumb/test/invoice', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          amountUah: parsedAmount,
          terminalId: terminalId.trim() || 'PUMB-POS-01',
          outlet,
          expectedOutcome,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.message || 'Не вдалося створити тестовий інвойс ПУМБ.');
      }
      const created = json.intent as PumbPaymentIntent;
      setActiveIntent(created);
      if (json.sampleCallbackRequest) {
        setLastSampleCallback({
          headers: json.sampleCallbackRequest.headers,
          rawBody: json.sampleCallbackRequest.rawBody,
          payload: json.sampleCallbackRequest.payload,
        });
      }
      await fetchIntents();
      onStatusMessage?.(`ПУМБ: інвойс ${created.invoiceId} (${created.amountUah.toFixed(2)} грн) надіслано.`);
      return created;
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Помилка створення інвойсу.');
      return null;
    } finally {
      setLoading(false);
    }
  };

  const handleSimulateCallback = async (
    targetIntent?: PumbPaymentIntent | null,
    options?: { outcome?: PumbCallbackOutcome; tamperSignature?: boolean }
  ) => {
    const intent = targetIntent ?? activeIntent;
    if (!intent) {
      setErrorBanner('Спочатку надішліть тестовий інвойс на термінал ПУМБ.');
      return;
    }

    setLoading(true);
    setErrorBanner(null);

    try {
      const res = await fetch('/api/payments/pumb/test/simulate-callback', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          intentId: intent.intentId,
          outcome: options?.outcome ?? expectedOutcome,
          tamperSignature: Boolean(options?.tamperSignature),
        }),
      });
      const json = await res.json();
      setLastVerificationAudit({
        ok: Boolean(json.ok),
        message: json.message || (res.ok ? 'Callback прийнято.' : 'Callback відхилено.'),
        httpStatus: res.status,
        signatureValid: Boolean(json.verification?.ok),
        reason: json.verification?.reason,
        sentHeaders: json.sentHeaders,
      });
      if (json.intent) {
        setActiveIntent(json.intent as PumbPaymentIntent);
      }
      await fetchIntents();
      onStatusMessage?.(
        json.ok
          ? `ПУМБ callback отримано та перевірено (${json.intent?.status ?? 'OK'}).`
          : `ПУМБ callback відхилено (${res.status}): ${json.message ?? ''}`
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Помилка виклику callback.');
    } finally {
      setLoading(false);
    }
  };

  const handleFullRoundTrip = async () => {
    const created = await handleCreateInvoice();
    if (created) {
      await handleSimulateCallback(created, { outcome: expectedOutcome });
    }
  };

  const sampleHeaders = lastSampleCallback?.headers ?? {
    'Content-Type': 'application/json',
    'X-Terminal-Timestamp': '<unix-seconds>',
    'X-Terminal-Signature': '<hmac-sha256-hex>',
  };
  const sampleBody =
    lastSampleCallback?.rawBody ??
    JSON.stringify({
      intentId: activeIntent?.intentId ?? 'PUMB-INT-1001',
      invoiceId: activeIntent?.invoiceId ?? 'PUMB-INV-1001',
      status: expectedOutcome,
      amountMinor: activeIntent?.amountMinor ?? 25788,
      currency: 'UAH',
    });

  const curlSnippet = `# 1. Створити інвойс у тестовому режимі ПУМБ та отримати готовий підписаний приклад callback
curl -s -X POST http://localhost:3000/api/payments/pumb/test/invoice \\
  -H "Content-Type: application/json" \\
  -H "X-Requested-With: XMLHttpRequest" \\
  -d '{"amountUah":257.88,"terminalId":"${terminalId}","outlet":"${outlet}","expectedOutcome":"${expectedOutcome}"}'

# 2. Надіслати підписаний webhook callback результату оплати (без браузерного Origin/CSRF)
curl -i -X POST http://localhost:3000/api/payments/pumb/callback \\
  -H "Content-Type: application/json" \\
  -H "X-Terminal-Timestamp: ${sampleHeaders['X-Terminal-Timestamp']}" \\
  -H "X-Terminal-Signature: ${sampleHeaders['X-Terminal-Signature']}" \\
  -d '${sampleBody}'`;

  const handleCopyCurl = async () => {
    try {
      await navigator.clipboard.writeText(curlSnippet);
      setCopiedCurl(true);
      setTimeout(() => setCopiedCurl(false), 1800);
    } catch {
      // Clipboard blocked in non-secure iframe
    }
  };

  const invoiceSentOk = Boolean(activeIntent?.invoiceSentLog);
  const callbackReceivedOk = (activeIntent?.callbackLogs.length ?? 0) > 0;
  const hmacVerifiedOk = Boolean(activeIntent?.callbackLogs.some((c) => c.signatureValid));
  const settledOk =
    activeIntent?.status === 'CAPTURED' ||
    activeIntent?.status === 'FAILED' ||
    activeIntent?.status === 'CANCELLED' ||
    activeIntent?.status === 'EXPIRED';

  return (
    <div className="space-y-6">
      <div className="ph-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
              ПУМБ Аквайринг · Тестовий режим (TEST)
            </p>
            <h2 className="ph-heading-md mt-1 text-2xl">
              Перевірка інтеграції термінала ПУМБ: інвойс та HMAC-SHA256 Callback
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--ph-muted)]">
              Крок 1 надсилає рахунок на тестовий шлюз ПУМБ і переводить платіжний намір у стан{' '}
              <span className="ph-mono font-semibold">AWAITING_PAYMENT</span>. Крок 2 приймає підписаний
              callback на <span className="ph-mono">POST /api/payments/pumb/callback</span>, перевіряє часове
              вікно, <span className="ph-mono">HMAC-SHA256</span> і звіряє суму в копійках.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchIntents()}
              className="ph-btn-secondary inline-flex items-center gap-2 px-3 py-2 text-sm whitespace-nowrap"
            >
              <RefreshCw className="h-4 w-4" />
              Оновити журнал
            </button>
          </div>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
              Сума інвойсу (грн)
            </label>
            <input
              type="text"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="ph-mono mt-1.5 w-full rounded-md border border-[var(--ph-border)] bg-[var(--ph-surface-raised)] px-3 py-2 text-sm text-[var(--ph-ink)]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
              ID термінала ПУМБ
            </label>
            <input
              type="text"
              value={terminalId}
              onChange={(e) => setTerminalId(e.target.value)}
              className="ph-mono mt-1.5 w-full rounded-md border border-[var(--ph-border)] bg-[var(--ph-surface-raised)] px-3 py-2 text-sm text-[var(--ph-ink)]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
              Торгова точка
            </label>
            <select
              value={outlet}
              onChange={(e) => setOutlet(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-[var(--ph-border)] bg-[var(--ph-surface-raised)] px-3 py-2 text-sm text-[var(--ph-ink)]"
            >
              <option value="Точка «Центр»">Точка «Центр»</option>
              <option value="Точка «Таїрова»">Точка «Таїрова»</option>
              <option value="Точка «Привоз»">Точка «Привоз»</option>
              <option value="Симулятор /simsales">Симулятор /simsales</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
              Результат Callback
            </label>
            <select
              value={expectedOutcome}
              onChange={(e) => setExpectedOutcome(e.target.value as PumbCallbackOutcome)}
              className="ph-mono mt-1.5 w-full rounded-md border border-[var(--ph-border)] bg-[var(--ph-surface-raised)] px-3 py-2 text-sm text-[var(--ph-ink)]"
            >
              <option value="APPROVED">APPROVED (Схвалено)</option>
              <option value="DECLINED">DECLINED (Відмова ERR_51)</option>
              <option value="CANCELLED">CANCELLED (Скасовано)</option>
              <option value="EXPIRED">EXPIRED (Таймаут)</option>
            </select>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleFullRoundTrip()}
            className="ph-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-sm whitespace-nowrap"
          >
            <CreditCard className="h-4 w-4" />
            Автотест: Інвойс + Callback
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleCreateInvoice()}
            className="ph-btn-secondary inline-flex items-center gap-2 px-3.5 py-2.5 text-sm whitespace-nowrap"
          >
            <Send className="h-4 w-4" />
            1. Надіслати інвойс
          </button>
          <button
            type="button"
            disabled={loading || !activeIntent}
            onClick={() => void handleSimulateCallback(activeIntent, { outcome: expectedOutcome })}
            className="ph-btn-secondary inline-flex items-center gap-2 px-3.5 py-2.5 text-sm whitespace-nowrap"
          >
            <ShieldCheck className="h-4 w-4" />
            2. Надіслати підписаний Callback
          </button>
          <button
            type="button"
            disabled={loading || !activeIntent}
            onClick={() =>
              void handleSimulateCallback(activeIntent, {
                outcome: expectedOutcome,
                tamperSignature: true,
              })
            }
            className="ph-btn-secondary inline-flex items-center gap-2 px-3.5 py-2.5 text-sm whitespace-nowrap"
          >
            <ShieldAlert className="h-4 w-4 text-[var(--ph-accent-coral)]" />
            Тест недійсного підпису (401)
          </button>
        </div>

        {errorBanner && (
          <div className="mt-4 rounded-md border border-[var(--ph-accent-coral)] bg-[var(--ph-surface-raised)] px-4 py-3 text-sm text-[var(--ph-ink)]">
            {errorBanner}
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Чекліст верифікації та поточний Intent */}
        <div className="ph-card p-6 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <h3 className="ph-heading-sm text-lg">Стан перевірки поточного інвойсу</h3>
            {activeIntent && (
              <span className="ph-mono text-xs font-semibold text-[var(--ph-subtle)]">
                {activeIntent.status}
              </span>
            )}
          </div>

          <div className="mt-4 grid gap-2.5">
            {[
              {
                label: '1. Інвойс відправлено на шлюз ПУМБ (HTTP 202 Accepted)',
                passed: invoiceSentOk,
                detail: activeIntent
                  ? `${activeIntent.invoiceId} · ${(activeIntent.amountMinor / 100).toFixed(2)} грн`
                  : 'Очікує створення інвойсу',
              },
              {
                label: '2. Webhook Callback отримано на /api/payments/pumb/callback',
                passed: callbackReceivedOk,
                detail: activeIntent?.callbackLogs[0]
                  ? `HTTP ${activeIntent.callbackLogs[0].httpStatus} · ${activeIntent.callbackLogs[0].outcome}`
                  : 'Очікує callback від шлюзу',
              },
              {
                label: '3. Підпис X-Terminal-Signature (HMAC-SHA256) валідний',
                passed: hmacVerifiedOk,
                detail: activeIntent?.callbackLogs[0]
                  ? activeIntent.callbackLogs[0].signatureValid
                    ? 'timingSafeEqual підтверджено'
                    : activeIntent.callbackLogs[0].detail
                  : 'Підпис ще не перевірявся',
              },
              {
                label: '4. Фінальний статус платежу зафіксовано (CAPTURED / FAILED)',
                passed: settledOk,
                detail: activeIntent?.authCode
                  ? `Auth: ${activeIntent.authCode} · RRN: ${activeIntent.rrn ?? '—'}`
                  : activeIntent?.declineCode
                  ? `Відмова: ${activeIntent.declineCode}`
                  : 'Очікує завершення',
              },
            ].map((step) => (
              <div
                key={step.label}
                className="ph-card-raised flex items-start justify-between gap-3 px-4 py-3"
              >
                <div className="flex items-start gap-2.5">
                  {step.passed ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ph-primary)]" />
                  ) : (
                    <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ph-subtle)]" />
                  )}
                  <div>
                    <div className="text-sm font-medium text-[var(--ph-ink)]">{step.label}</div>
                    <div className="ph-mono mt-0.5 text-xs text-[var(--ph-subtle)]">{step.detail}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {lastVerificationAudit && (
            <div className="ph-card-raised mt-4 p-4">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
                <span>Остання відповідь обробника Callback</span>
                <span className="ph-mono">HTTP {lastVerificationAudit.httpStatus}</span>
              </div>
              <p className="mt-1.5 text-sm font-medium text-[var(--ph-ink)]">
                {lastVerificationAudit.message}
              </p>
              {lastVerificationAudit.reason && (
                <p className="ph-mono mt-1 text-xs text-[var(--ph-accent-coral)]">
                  {lastVerificationAudit.reason}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Інспектор JSON та cURL-команди */}
        <div className="ph-card p-6 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Terminal className="h-4 w-4 text-[var(--ph-primary)]" />
              <h3 className="ph-heading-sm text-lg">Перевірка через cURL / Webhook</h3>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyCurl()}
              className="ph-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap"
            >
              <Copy className="h-3.5 w-3.5" />
              {copiedCurl ? 'Скопійовано' : 'Копіювати cURL'}
            </button>
          </div>

          <pre className="ph-mono ph-card-raised mt-4 overflow-x-auto p-3.5 text-xs leading-relaxed text-[var(--ph-ink)]">
            {curlSnippet}
          </pre>

          {activeIntent && (
            <div className="mt-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
                Останній payload інвойсу ({activeIntent.intentId})
              </p>
              <pre className="ph-mono ph-card-raised mt-1.5 max-h-48 overflow-auto p-3 text-xs leading-relaxed text-[var(--ph-muted)]">
                {JSON.stringify(activeIntent.invoiceSentLog.payload, null, 2)}
              </pre>
            </div>
          )}
        </div>
      </div>

      {/* Журнал інвойсів тестового шлюзу ПУМБ */}
      <div className="ph-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="ph-heading-sm text-lg">Журнал тестових інвойсів і callback-ів ПУМБ</h3>
            <p className="text-xs text-[var(--ph-subtle)]">
              Усього інвойсів: {summary?.stats.totalIntents ?? 0} · Підтверджено:{' '}
              {summary?.stats.capturedCount ?? 0} · Відхилено/скасовано:{' '}
              {summary?.stats.failedCount ?? 0} · Перевірених підписів:{' '}
              {summary?.stats.callbacksVerifiedCount ?? 0}
            </p>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--ph-border)] text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
                <th className="py-2.5 pr-4">Інвойс / Intent</th>
                <th className="py-2.5 pr-4">Термінал</th>
                <th className="py-2.5 pr-4">Точка</th>
                <th className="py-2.5 pr-4 text-right">Сума</th>
                <th className="py-2.5 pr-4">Статус</th>
                <th className="py-2.5 pr-4">Callback / Підпис</th>
                <th className="py-2.5 text-right">Дія</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ph-border)]">
              {(summary?.intents ?? []).length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-sm text-[var(--ph-subtle)]">
                    Тестових інвойсів ще немає. Натисніть «Автотест: Інвойс + Callback», щоб перевірити API.
                  </td>
                </tr>
              ) : (
                (summary?.intents ?? []).map((item) => (
                  <tr
                    key={item.intentId}
                    className={
                      activeIntent?.intentId === item.intentId ? 'bg-[var(--ph-surface-raised)]' : ''
                    }
                  >
                    <td className="ph-mono py-2.5 pr-4 text-xs">
                      <div className="font-semibold text-[var(--ph-ink)]">{item.invoiceId}</div>
                      <div className="text-[var(--ph-subtle)]">{item.intentId}</div>
                    </td>
                    <td className="ph-mono py-2.5 pr-4 text-xs">{item.terminalId}</td>
                    <td className="py-2.5 pr-4 text-xs">{item.outlet}</td>
                    <td className="ph-mono tabular-nums py-2.5 pr-4 text-right font-semibold">
                      {item.amountUah.toFixed(2)} грн
                    </td>
                    <td className="ph-mono py-2.5 pr-4 text-xs font-semibold">
                      <span
                        className={
                          item.status === 'CAPTURED'
                            ? 'text-[var(--ph-primary)]'
                            : item.status === 'AWAITING_PAYMENT'
                            ? 'text-[var(--ph-accent-purple)]'
                            : 'text-[var(--ph-accent-coral)]'
                        }
                      >
                        {item.status}
                      </span>
                    </td>
                    <td className="ph-mono py-2.5 pr-4 text-xs text-[var(--ph-subtle)]">
                      {item.callbackLogs[0]
                        ? `${item.callbackLogs[0].signatureValid ? 'HMAC OK' : 'HMAC FAIL'} · ${
                            item.authCode ?? item.declineCode ?? item.callbackLogs[0].outcome
                          }`
                        : 'Очікує callback'}
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => setActiveIntent(item)}
                        className="ph-btn-secondary px-2.5 py-1 text-xs whitespace-nowrap"
                      >
                        Інспектувати
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
