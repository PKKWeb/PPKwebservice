import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { useLocale } from '../contexts/LocaleContext';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { t } = useLocale();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        data-testid="pwa-install-btn"
        onClick={() => void install()}
        className={
          compact
            ? 'h-8 px-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap'
            : 'h-9 px-4 rounded-full bg-[#004B9B] hover:bg-[#063B7A] text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap'
        }
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{t('pwa.installApp')}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          data-testid="pwa-install-ios-btn"
          onClick={() => setShowIOSGuide(true)}
          className={
            compact
              ? 'h-8 px-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap'
              : 'h-9 px-4 rounded-full bg-white dark:bg-white/12 border border-black/10 dark:border-white/15 text-[#12141A] dark:text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 whitespace-nowrap'
          }
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
          <span>{t('pwa.installIos')}</span>
        </button>

        {showIOSGuide &&
          createPortal(
            <div
              className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
              onClick={() => setShowIOSGuide(false)}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="glass-card w-full max-w-sm rounded-[24px] p-6 space-y-3 shadow-2xl"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[17px] font-bold text-[#12141A] dark:text-white">
                    {t('pwa.iosTitle')}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowIOSGuide(false)}
                    aria-label={t('pwa.close')}
                    className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#8A91A3] hover:text-[#12141A] dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <ol className="space-y-2 text-[13px] text-[#5D6475] dark:text-[#B8C5D9] list-decimal list-inside">
                  <li>{t('pwa.iosStep1')}</li>
                  <li>{t('pwa.iosStep2')}</li>
                </ol>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="w-full h-9 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12.5px] font-semibold cursor-pointer hover:opacity-90"
                >
                  {t('pwa.close')}
                </button>
              </div>
            </div>,
            document.body
          )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { t } = useLocale();

  if (isOnline) return null;

  return (
    <div
      role="status"
      data-testid="pwa-offline-banner"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-full bg-[#B45309] dark:bg-[#D97706] px-3.5 py-2 text-[12px] font-semibold text-white shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>{t('pwa.offlineBanner')}</span>
    </div>
  );
};
