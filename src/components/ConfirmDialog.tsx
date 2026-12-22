import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, ShieldAlert, ShieldCheck, X } from 'lucide-react';

export interface ConfirmDialogOptions {
  title: string;
  message: string;
  details?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning' | 'primary';
  irreversible?: boolean;
  requireAckCheckbox?: boolean;
  ackLabel?: string;
}

type ConfirmFn = (options: ConfirmDialogOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

export const useConfirm = (): ConfirmFn => {
  const ctx = useContext(ConfirmContext);
  if (!ctx) {
    // Fallback should never trigger inside <ConfirmProvider>, returns false (fail-closed!)
    return async () => false;
  }
  return ctx;
};

interface ActiveConfirmState {
  options: ConfirmDialogOptions;
  resolve: (value: boolean) => void;
}

export const ConfirmProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [active, setActive] = useState<ActiveConfirmState | null>(null);
  const [ackChecked, setAckChecked] = useState(false);
  const confirmBtnRef = useRef<HTMLButtonElement>(null);

  const settle = useCallback((result: boolean) => {
    setActive((prev) => {
      if (prev) prev.resolve(result);
      return null;
    });
    setAckChecked(false);
  }, []);

  const confirm = useCallback<ConfirmFn>((options) => {
    return new Promise<boolean>((resolve) => {
      setAckChecked(false);
      setActive((prev) => {
        if (prev) prev.resolve(false);
        return { options, resolve };
      });
    });
  }, []);

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        settle(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const focusTimer = window.setTimeout(() => {
      confirmBtnRef.current?.focus();
    }, 20);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(focusTimer);
    };
  }, [active, settle]);

  const tone = active?.options.tone ?? 'warning';
  const needsAck = Boolean(active?.options.requireAckCheckbox);
  const canSubmit = !needsAck || ackChecked;

  const iconBgClass =
    tone === 'danger'
      ? 'bg-[#FDE8E6] dark:bg-[#D93829]/25 text-[#D93829] dark:text-[#FF8C82]'
      : tone === 'warning'
      ? 'bg-[#FFF5D6] dark:bg-[#E5A924]/25 text-[#B45309] dark:text-[#FCD36A]'
      : 'bg-[#EAF2FF] dark:bg-[#004B9B]/30 text-[#004B9B] dark:text-[#7CD4F8]';

  const confirmBtnClass =
    tone === 'danger'
      ? 'bg-[#D93829] hover:bg-[#B8281C] text-white'
      : tone === 'warning'
      ? 'bg-[#B45309] hover:bg-[#92400E] text-white'
      : 'bg-[#004B9B] hover:bg-[#063B7A] text-white';

  const Icon =
    tone === 'danger' ? ShieldAlert : tone === 'warning' ? AlertTriangle : ShieldCheck;

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {active &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="erp-confirm-title"
            aria-describedby="erp-confirm-desc"
            data-testid="erp-confirm-dialog"
            className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/50 backdrop-blur-[3px]"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) settle(false);
            }}
          >
            <div className="w-full max-w-[440px] rounded-[24px] border border-[#DCE4EE] dark:border-white/15 bg-white dark:bg-[#14171D] shadow-2xl p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className={`w-10 h-10 rounded-[12px] inline-flex items-center justify-center shrink-0 ${iconBgClass}`}
                  >
                    <Icon className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <h2
                      id="erp-confirm-title"
                      className="text-[16px] font-bold text-[#12141A] dark:text-white leading-snug"
                    >
                      {active.options.title}
                    </h2>
                    {active.options.irreversible && (
                      <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FDE8E6] dark:bg-[#D93829]/25 text-[#A82419] dark:text-[#FF8C82] text-[10.5px] font-bold uppercase tracking-wide">
                        Неповоротна дія
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Закрити діалог підтвердження"
                  onClick={() => settle(false)}
                  className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#6C788C] hover:bg-[#F4F6F9] dark:hover:bg-white/10 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p
                id="erp-confirm-desc"
                className="text-[13.5px] leading-relaxed text-[#3E4554] dark:text-[#C5D2E6]"
              >
                {active.options.message}
              </p>

              {active.options.details && active.options.details.length > 0 && (
                <ul className="rounded-[14px] bg-[#F4F6F9] dark:bg-white/5 border border-[#E6EAE8] dark:border-white/10 px-3.5 py-2.5 space-y-1 text-[12px] text-[#344054] dark:text-[#D5DFEE] tabular-nums">
                  {active.options.details.map((line, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#8A91A3] shrink-0" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              )}

              {needsAck && (
                <label className="flex items-start gap-2.5 rounded-[12px] bg-[#FFF5D6]/60 dark:bg-[#E5A924]/15 border border-[#E5A924]/35 px-3 py-2.5 text-[12.5px] text-[#7A5400] dark:text-[#FCD36A] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    data-testid="erp-confirm-ack-checkbox"
                    checked={ackChecked}
                    onChange={(e) => setAckChecked(e.target.checked)}
                    className="mt-0.5 accent-[#D93829] w-4 h-4 shrink-0 cursor-pointer"
                  />
                  <span>
                    {active.options.ackLabel ||
                      'Я підтверджую, що розумію наслідки цієї неповоротної дії'}
                  </span>
                </label>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  data-testid="erp-confirm-cancel-btn"
                  onClick={() => settle(false)}
                  className="h-10 px-4 rounded-full border border-[#DCE4EE] dark:border-white/15 text-[13px] font-medium text-[#4B5263] dark:text-[#C5D2E6] hover:bg-[#F4F6F9] dark:hover:bg-white/10 cursor-pointer transition-colors"
                >
                  {active.options.cancelLabel || 'Скасувати'}
                </button>
                <button
                  ref={confirmBtnRef}
                  type="button"
                  data-testid="erp-confirm-accept-btn"
                  disabled={!canSubmit}
                  onClick={() => settle(true)}
                  className={`h-10 px-5 rounded-full text-[13px] font-semibold cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${confirmBtnClass}`}
                >
                  {active.options.confirmLabel || 'Підтвердити'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </ConfirmContext.Provider>
  );
};
