import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';
import type {
  VchasnoCashOpResult,
  VchasnoOutletConfig,
  VchasnoTerminalPayResult,
} from '../../types/crm';
import { formatCurrencyUk } from '../../utils/formatters';

export type VchasnoFlowStep =
  | 'terminal_pending'
  | 'terminal_declined'
  | 'fiscalizing'
  | 'fiscal_failed'
  | 'canceling_terminal';

export interface VchasnoPaymentFlowState {
  step: VchasnoFlowStep;
  cardAmount: number;
  cashAmount: number;
  totalAmount: number;
  mode: 'live' | 'emulator';
  terminalResult?: VchasnoTerminalPayResult | null;
  errorMessage?: string;
}

export const VchasnoPaymentProgressModal: React.FC<{
  state: VchasnoPaymentFlowState;
  onCancelWait: () => void;
  onRetryTerminal: () => void;
  onRetryFiscal: () => void;
  onCancelTerminalCharge: () => void;
  onClose: () => void;
}> = ({
  state,
  onCancelWait,
  onRetryTerminal,
  onRetryFiscal,
  onCancelTerminalCharge,
  onClose,
}) => {
  const step1Done =
    state.step === 'fiscalizing' ||
    state.step === 'fiscal_failed' ||
    state.step === 'canceling_terminal';
  const step1Failed = state.step === 'terminal_declined';
  const step2Active = state.step === 'fiscalizing';
  const step2Failed = state.step === 'fiscal_failed';

  return createPortal(
    <div className="fixed inset-0 z-[9995] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        data-testid="vchasno-payment-modal"
        className="w-full max-w-[460px] rounded-[24px] bg-white dark:bg-[#131F32] border border-black/10 dark:border-white/15 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-black/8 dark:border-white/10">
          <div className="min-w-0">
            <h3 className="text-[16px] font-bold text-[#12141A] dark:text-white">
              Оплата через Вчасно.Каса
            </h3>
            <div className="text-[12px] text-[#5D6475] dark:text-[#A8B7CE] font-mono tabular-nums">
              {state.mode === 'emulator' ? 'Тестова емуляція' : 'Реальний Device Manager'} · До сплати{' '}
              {formatCurrencyUk(state.totalAmount, 2)}
            </div>
          </div>
          {(step1Failed || step2Failed) && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрити"
              className="w-8 h-8 rounded-full hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4 text-[#5D6475] dark:text-[#B8C5D9]" />
            </button>
          )}
        </div>

        <div className="p-5 space-y-3.5">
          {/* Step 1: Bank POS Terminal */}
          <div
            className={`rounded-[16px] border p-3.5 flex items-start gap-3 ${
              step1Done
                ? 'border-[#16A34A]/30 bg-[#E9F7EF]/70 dark:bg-[#16A34A]/12'
                : step1Failed
                  ? 'border-[#D93829]/30 bg-[#FDE8E6]/75 dark:bg-[#D93829]/15'
                  : 'border-[#004B9B]/30 bg-[#EAF3FF]/70 dark:bg-[#004B9B]/18'
            }`}
          >
            <span className="mt-0.5 shrink-0">
              {step1Done ? (
                <CheckCircle2 className="w-5 h-5 text-[#16A34A]" />
              ) : step1Failed ? (
                <AlertTriangle className="w-5 h-5 text-[#D93829]" />
              ) : (
                <RefreshCw className="w-5 h-5 text-[#004B9B] dark:text-[#7CD4F8] animate-spin" />
              )}
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-[13.5px] font-bold text-[#12141A] dark:text-white inline-flex items-center gap-1.5">
                <CreditCard className="w-4 h-4" />
                Крок 1. Оплата на POS-терміналі
              </div>
              <div className="text-[12px] text-[#5D6475] dark:text-[#B8C5D9] font-mono tabular-nums">
                Сума карткою: {formatCurrencyUk(state.cardAmount, 2)}
                {state.cashAmount > 0 ? ` · Готівкою: ${formatCurrencyUk(state.cashAmount, 2)}` : ''}
              </div>
              {step1Done && state.terminalResult?.rrn && (
                <div className="text-[11.5px] font-mono tabular-nums text-[#15803D] dark:text-[#6EE091]">
                  Схвалено · RRN {state.terminalResult.rrn}
                  {state.terminalResult.authCode ? ` · Код ${state.terminalResult.authCode}` : ''}
                </div>
              )}
              {state.step === 'terminal_pending' && (
                <div className="text-[12px] text-[#004B9B] dark:text-[#7CD4F8]">
                  Прикладіть картку або смартфон до термінала…
                </div>
              )}
            </div>
          </div>

          {/* Step 2: Fiscalize in PRRO */}
          <div
            className={`rounded-[16px] border p-3.5 flex items-start gap-3 ${
              step2Failed
                ? 'border-[#D93829]/30 bg-[#FDE8E6]/75 dark:bg-[#D93829]/15'
                : step2Active
                  ? 'border-[#004B9B]/30 bg-[#EAF3FF]/70 dark:bg-[#004B9B]/18'
                  : 'border-black/8 dark:border-white/10 bg-black/3 dark:bg-white/5 opacity-70'
            }`}
          >
            <span className="mt-0.5 shrink-0">
              {step2Failed ? (
                <AlertTriangle className="w-5 h-5 text-[#D93829]" />
              ) : step2Active ? (
                <RefreshCw className="w-5 h-5 text-[#004B9B] dark:text-[#7CD4F8] animate-spin" />
              ) : (
                <FileCheck2 className="w-5 h-5 text-[#5D6475] dark:text-[#A8B7CE]" />
              )}
            </span>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-[13.5px] font-bold text-[#12141A] dark:text-white">
                Крок 2. Фіскалізація чека в ПРРО
              </div>
              <div className="text-[12px] text-[#5D6475] dark:text-[#B8C5D9]">
                {step2Active
                  ? 'Передаємо RRN і товарні позиції до Вчасно.Каса…'
                  : step2Failed
                    ? 'Кошти на терміналі списано, але чек не зареєстровано.'
                    : 'Очікує підтвердження від банківського термінала.'}
              </div>
            </div>
          </div>

          {state.errorMessage && (
            <div
              data-testid="vchasno-payment-error"
              className="rounded-[14px] bg-[#FDE8E6] dark:bg-[#D93829]/20 px-3.5 py-2.5 text-[12.5px] text-[#A82419] dark:text-[#FF8C82]"
            >
              {state.errorMessage}
            </div>
          )}

          {state.step === 'canceling_terminal' && (
            <div className="text-[12.5px] text-[#5D6475] dark:text-[#B8C5D9] inline-flex items-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin" />
              Скасовуємо транзакцію на терміналі…
            </div>
          )}
        </div>

        <div className="px-5 py-4 border-t border-black/8 dark:border-white/10 flex flex-wrap items-center justify-end gap-2">
          {state.step === 'terminal_pending' && (
            <button
              type="button"
              onClick={onCancelWait}
              className="h-10 px-4 rounded-full bg-black/6 dark:bg-white/10 text-[13px] font-semibold text-[#12141A] dark:text-white cursor-pointer"
            >
              Скасувати очікування
            </button>
          )}

          {step1Failed && (
            <>
              <button
                type="button"
                onClick={onClose}
                className="h-10 px-4 rounded-full bg-black/6 dark:bg-white/10 text-[13px] font-semibold text-[#12141A] dark:text-white cursor-pointer"
              >
                Повернутися до чека
              </button>
              <button
                type="button"
                onClick={onRetryTerminal}
                className="h-10 px-4 rounded-full bg-[#004B9B] hover:bg-[#063B7A] text-white text-[13px] font-semibold cursor-pointer"
              >
                Повторити оплату
              </button>
            </>
          )}

          {step2Failed && (
            <>
              <button
                type="button"
                onClick={onCancelTerminalCharge}
                className="h-10 px-4 rounded-full bg-[#FDE8E6] dark:bg-[#D93829]/25 text-[#A82419] dark:text-[#FF8C82] text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Скасувати на терміналі
              </button>
              <button
                type="button"
                data-testid="vchasno-retry-fiscal-btn"
                onClick={onRetryFiscal}
                className="h-10 px-4 rounded-full bg-[#004B9B] hover:bg-[#063B7A] text-white text-[13px] font-semibold cursor-pointer"
              >
                Повторити фіскалізацію
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export const VchasnoCashOpModal: React.FC<{
  cfg: VchasnoOutletConfig;
  cashierName: string;
  onExecute: (params: {
    operationType: 'cash_in' | 'cash_out';
    amountUah: number;
    comment: string;
  }) => Promise<VchasnoCashOpResult>;
  onClose: () => void;
}> = ({ cfg, cashierName, onExecute, onClose }) => {
  const [operationType, setOperationType] = useState<'cash_in' | 'cash_out'>('cash_in');
  const [amountInput, setAmountInput] = useState('');
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<VchasnoCashOpResult | null>(null);

  const parsedAmount = Number(amountInput.replace(',', '.')) || 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedAmount <= 0) return;
    setSubmitting(true);
    try {
      const res = await onExecute({
        operationType,
        amountUah: parsedAmount,
        comment: comment.trim(),
      });
      setResult(res);
      if (res.ok) {
        setAmountInput('');
        setComment('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9990] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        data-testid="vchasno-cash-op-modal"
        className="w-full max-w-[420px] rounded-[24px] bg-white dark:bg-[#131F32] border border-black/10 dark:border-white/15 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-black/8 dark:border-white/10">
          <div>
            <h3 className="text-[16px] font-bold text-[#12141A] dark:text-white">
              Службове внесення / видача
            </h3>
            <div className="text-[12px] text-[#5D6475] dark:text-[#A8B7CE]">
              {cfg.outlet} · {cfg.mode === 'emulator' ? 'Емуляція' : 'Device Manager'} · {cashierName}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити"
            className="w-8 h-8 rounded-full hover:bg-black/5 dark:hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4 text-[#5D6475] dark:text-[#B8C5D9]" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/5 dark:bg-white/8">
            <button
              type="button"
              onClick={() => setOperationType('cash_in')}
              className={`h-9 rounded-lg text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                operationType === 'cash_in'
                  ? 'bg-[#16A34A] text-white'
                  : 'text-[#5D6475] dark:text-[#B8C5D9]'
              }`}
            >
              <ArrowDownLeft className="w-4 h-4" />
              Внесення
            </button>
            <button
              type="button"
              onClick={() => setOperationType('cash_out')}
              className={`h-9 rounded-lg text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                operationType === 'cash_out'
                  ? 'bg-[#D93829] text-white'
                  : 'text-[#5D6475] dark:text-[#B8C5D9]'
              }`}
            >
              <ArrowUpRight className="w-4 h-4" />
              Видача
            </button>
          </div>

          <div className="space-y-1.5">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
              Сума, ₴
            </label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              required
              data-testid="vchasno-cash-op-amount"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="500.00"
              className="w-full h-11 px-3.5 rounded-[12px] bg-white dark:bg-[#0D1829] border border-black/15 dark:border-white/15 text-[16px] font-bold font-mono tabular-nums text-[#12141A] dark:text-white"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
              Коментар (необов’язково)
            </label>
            <input
              type="text"
              maxLength={120}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={operationType === 'cash_in' ? 'Розмін на початок зміни' : 'Інкасація виторгу'}
              className="w-full h-10 px-3.5 rounded-[12px] bg-white dark:bg-[#0D1829] border border-black/12 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white"
            />
          </div>

          {result && (
            <div
              className={`rounded-[14px] px-3.5 py-2.5 text-[12.5px] flex items-start gap-2 ${
                result.ok
                  ? 'bg-[#E9F7EF] dark:bg-[#16A34A]/15 text-[#15803D] dark:text-[#6EE091]'
                  : 'bg-[#FDE8E6] dark:bg-[#D93829]/20 text-[#A82419] dark:text-[#FF8C82]'
              }`}
            >
              {result.ok ? (
                <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
              )}
              <span>
                {result.ok
                  ? `${result.operationType === 'cash_in' ? 'Внесено' : 'Видано'} ${formatCurrencyUk(result.amountUah, 2)}${result.fiscalNumber ? ` · Фіск. №${result.fiscalNumber}` : ''}${
                      result.printWarning
                        ? ` · ⚠ ${result.printWarning}`
                        : result.printed
                          ? ' · надіслано на друк'
                          : ''
                    }`
                  : result.errorMessage}
              </span>
            </div>
          )}
        </div>

        <div className="px-5 py-4 border-t border-black/8 dark:border-white/10 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-full bg-black/5 dark:bg-white/10 text-[13px] font-semibold text-[#12141A] dark:text-white cursor-pointer"
          >
            Закрити
          </button>
          <button
            type="submit"
            disabled={submitting || parsedAmount <= 0}
            className="h-10 px-4 rounded-full bg-[#004B9B] hover:bg-[#063B7A] disabled:opacity-45 text-white text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {submitting && <RefreshCw className="w-4 h-4 animate-spin" />}
            Виконати операцію
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
};
