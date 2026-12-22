import React from 'react';
import { RefreshCw, AlertTriangle } from 'lucide-react';

export const ScreenFallback: React.FC = () => (
  <div
    role="status"
    aria-label="Завантаження розділу"
    data-testid="lazy-screen-fallback"
    className="space-y-4 py-2 animate-pulse"
  >
    <div className="h-10 w-64 max-w-[70%] rounded-[14px] bg-black/8 dark:bg-white/10" />
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      <div className="glass-card rounded-[24px] h-28 bg-white/60 dark:bg-white/6" />
      <div className="glass-card rounded-[24px] h-28 bg-white/60 dark:bg-white/6" />
      <div className="glass-card rounded-[24px] h-28 bg-white/60 dark:bg-white/6" />
    </div>
    <div className="glass-card rounded-[24px] h-64 bg-white/60 dark:bg-white/6" />
  </div>
);

interface ChunkErrorBoundaryState {
  hasError: boolean;
}

export class ChunkErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ChunkErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ChunkErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          data-testid="chunk-error-fallback"
          className="glass-card rounded-[24px] p-6 max-w-[520px] mx-auto my-8 space-y-3 text-center"
        >
          <div className="w-11 h-11 rounded-full bg-[#FEE2E2] dark:bg-[#7F1D1D]/40 text-[#D93829] dark:text-[#FCA5A5] inline-flex items-center justify-center mx-auto">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <h2 className="text-[18px] font-bold text-[#12141A] dark:text-white">
            Не вдалося завантажити модуль екрану
          </h2>
          <p className="text-[13px] text-[#5D6475] dark:text-[#B8C5D9]">
            Ймовірно, застосунок щойно оновився. Оновіть сторінку, щоб отримати актуальні файли.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="h-9 px-4 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Оновити сторінку
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
