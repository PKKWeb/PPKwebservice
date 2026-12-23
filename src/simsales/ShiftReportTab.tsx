import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  FileText,
  History,
  Play,
  RotateCcw,
} from 'lucide-react';
import {
  buildShiftReport,
  formatDurationClock,
  type SimShiftReport,
  type SimShiftState,
} from './simSalesEngine.ts';

interface ShiftReportTabProps {
  currentState: SimShiftState;
  archivedReports: SimShiftReport[];
  onCloseShiftOnly: () => void;
  onStartNextShift: () => void;
  onRollback?: () => void;
  showRollback?: boolean;
  rollingBack?: boolean;
}

export const ShiftReportTab: React.FC<ShiftReportTabProps> = ({
  currentState,
  archivedReports,
  onCloseShiftOnly,
  onStartNextShift,
  onRollback,
  showRollback = false,
  rollingBack = false,
}) => {
  const liveReport = useMemo(() => buildShiftReport(currentState), [currentState]);
  const allReports = useMemo(
    () => [liveReport, ...archivedReports.filter((r) => r.shiftId !== liveReport.shiftId)],
    [liveReport, archivedReports]
  );

  const [selectedShiftId, setSelectedShiftId] = useState<string>(liveReport.shiftId);
  const selectedReport =
    allReports.find((r) => r.shiftId === selectedShiftId) ?? liveReport;

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(selectedReport, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${selectedReport.shiftId.toLowerCase()}-zvit.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Верхній блок вибору зміни та дії «Почати наступну зміну» */}
      <div className="ph-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
              Підсумок торгової зміни · Z-звіт
            </p>
            <h2 className="ph-heading-md mt-1 text-2xl">
              Зміна №{selectedReport.shiftNumber} ({selectedReport.startClock} – {selectedReport.endClock})
            </h2>
            <p className="mt-1 text-sm text-[var(--ph-muted)]">
              {selectedReport.cashierName} · Статус:{' '}
              <span className="font-semibold text-[var(--ph-ink)]">
                {selectedReport.status === 'closed' ? 'Закрита (Z-звіт сформовано)' : 'Активна (X-звіт онлайн)'}
              </span>{' '}
              · Тривалість симуляції:{' '}
              <span className="ph-mono tabular-nums font-semibold">
                {selectedReport.testRun
                  ? `${formatDurationClock(selectedReport.testRun.elapsedSeconds)} / 05:00`
                  : `${formatDurationClock(selectedReport.elapsedSimSeconds)} / 15:00`}
              </span>
            </p>
            {selectedReport.testRun && (
              <p className="mt-2 text-sm font-semibold" role="status">
                {selectedReport.testRun.status === 'passed' ? 'Перевірку пройдено' :
                  selectedReport.testRun.status === 'running' ? 'Перевірка триває' :
                  `Неповний прогін. ${selectedReport.testRun.message}`}
                {' · '}{selectedReport.metrics.visitsCompleted} візитів
                {' · '}{selectedReport.testRun.storage === 'postgresql' ? 'Тестова PostgreSQL' :
                  selectedReport.testRun.storage === 'memory' ? 'У пам’яті браузера' : 'Сховище не підтверджене'}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleDownloadJson}
              className="ph-btn-secondary inline-flex items-center gap-2 px-3.5 py-2.5 text-sm whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              Експорт JSON
            </button>
            {selectedReport.shiftId === liveReport.shiftId && liveReport.status === 'active' && (
              <button
                type="button"
                disabled={currentState.testRun?.status === 'running'}
                onClick={onCloseShiftOnly}
                className="ph-btn-secondary inline-flex items-center gap-2 px-3.5 py-2.5 text-sm whitespace-nowrap"
              >
                <FileText className="h-4 w-4" />
                Закрити поточну зміну
              </button>
            )}
            <button
              type="button"
              disabled={currentState.testRun?.status === 'running'}
              onClick={onStartNextShift}
              className="ph-btn-primary inline-flex items-center gap-2 px-4 py-2.5 text-sm whitespace-nowrap"
            >
              <Play className="h-4 w-4" />
              Почати наступну зміну
              <ArrowRight className="h-4 w-4" />
            </button>
            {showRollback && onRollback && (
              <button
                type="button"
                disabled={rollingBack}
                onClick={onRollback}
                className="ph-btn-secondary inline-flex items-center gap-2 px-3.5 py-2.5 text-sm whitespace-nowrap"
              >
                <RotateCcw className="h-4 w-4" />
                {rollingBack ? 'Відкат…' : 'Повернути до запуску бота'}
              </button>
            )}
          </div>
        </div>

        {allReports.length > 1 && (
          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[var(--ph-border)] pt-4">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
              <History className="h-3.5 w-3.5" />
              Історія змін:
            </span>
            {allReports.map((rep) => {
              const active = rep.shiftId === selectedReport.shiftId;
              return (
                <button
                  key={rep.shiftId}
                  type="button"
                  onClick={() => setSelectedShiftId(rep.shiftId)}
                  className={
                    active
                      ? 'ph-btn-primary px-3 py-1.5 text-xs whitespace-nowrap'
                      : 'ph-btn-secondary px-3 py-1.5 text-xs whitespace-nowrap'
                  }
                >
                  Зміна №{rep.shiftNumber} · {rep.metrics.totalRevenue.toFixed(0)} грн{' '}
                  {rep.status === 'closed' ? '(Закрита)' : '(Поточна)'}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Ключові фінансові та операційні показники зміни */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="ph-card p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
            Загальний виторг
          </div>
          <div className="ph-heading-md tabular-nums mt-2 text-3xl">
            {selectedReport.metrics.totalRevenue.toFixed(2)} грн
          </div>
          <div className="mt-1.5 text-xs text-[var(--ph-muted)]">
            Середній чек: <span className="ph-mono tabular-nums font-semibold">{selectedReport.averageCheckUah.toFixed(2)} грн</span>
          </div>
        </div>

        <div className="ph-card p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
            Картка (ПУМБ) vs Готівка
          </div>
          <div className="ph-heading-md tabular-nums mt-2 text-2xl">
            {selectedReport.metrics.cardRevenue.toFixed(2)} / {selectedReport.metrics.cashRevenue.toFixed(2)}
          </div>
          <div className="mt-1.5 text-xs text-[var(--ph-muted)]">
            Схвалено транзакцій: <span className="ph-mono tabular-nums font-semibold">{selectedReport.approvalRatePct}%</span>
          </div>
        </div>

        <div className="ph-card p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
            Чеки та термінал ПУМБ
          </div>
          <div className="ph-heading-md tabular-nums mt-2 text-3xl">
            {selectedReport.metrics.receiptsApproved} чек.
          </div>
          <div className="mt-1.5 text-xs text-[var(--ph-muted)]">
            Відмов термінала: {selectedReport.metrics.declinedAttempts} · Підписаних callback-ів:{' '}
            {selectedReport.pumbCallbacksVerified}/{selectedReport.pumbCallbacksTotal}
          </div>
        </div>

        <div className="ph-card p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
            Обсяг продажів за день
          </div>
          <div className="ph-heading-md tabular-nums mt-2 text-3xl">
            {selectedReport.metrics.snacks50gGramsSold} г
          </div>
          <div className="mt-1.5 text-xs text-[var(--ph-muted)]">
            Вагові снеки (50 г) · Штучних позицій: {selectedReport.metrics.itemsUnitsSold} шт · Візитів:{' '}
            {selectedReport.metrics.visitsCompleted}
          </div>
        </div>
      </div>

      {/* Розбивка по SKU та сформовані чеки */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="ph-card p-6 lg:col-span-5">
          <h3 className="ph-heading-sm text-lg">Топ проданих позицій (SKU)</h3>
          <p className="mt-1 text-xs text-[var(--ph-subtle)]">
            Точний підсумок по списанню зі складу за зміну №{selectedReport.shiftNumber}
          </p>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--ph-border)] text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
                  <th className="py-2 pr-3">Товар</th>
                  <th className="py-2 pr-3 text-right">К-сть</th>
                  <th className="py-2 text-right">Сума</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ph-border)]">
                {selectedReport.topSkus.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-6 text-center text-sm text-[var(--ph-subtle)]">
                      У цій зміні ще немає проведених продажів.
                    </td>
                  </tr>
                ) : (
                  selectedReport.topSkus.map((sku) => (
                    <tr key={sku.code}>
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-[var(--ph-ink)]">{sku.name}</div>
                        <div className="ph-mono text-xs text-[var(--ph-subtle)]">{sku.code}</div>
                      </td>
                      <td className="ph-mono tabular-nums py-2.5 pr-3 text-right text-xs">
                        {sku.quantitySold} {sku.unit === '50 г' ? 'г' : 'шт'}
                      </td>
                      <td className="ph-mono tabular-nums py-2.5 text-right font-semibold">
                        {sku.revenueUah.toFixed(2)} грн
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="ph-card p-6 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="ph-heading-sm text-lg">Реєстр чеків та інвойсів ПУМБ у зміні</h3>
              <p className="mt-1 text-xs text-[var(--ph-subtle)]">
                Відображає кожен фіналізований чек і прив’язаний callback термінала
              </p>
            </div>
            <CheckCircle2 className="h-5 w-5 text-[var(--ph-primary)]" />
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--ph-border)] text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
                  <th className="py-2 pr-3">Чек / Час</th>
                  <th className="py-2 pr-3">Покупець</th>
                  <th className="py-2 pr-3">Позиції</th>
                  <th className="py-2 pr-3">Оплата</th>
                  <th className="py-2 text-right">Сума</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--ph-border)]">
                {selectedReport.receipts.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-sm text-[var(--ph-subtle)]">
                      Чеки ще не сформовані. Запустіть симуляцію дня або виконайте візит.
                    </td>
                  </tr>
                ) : (
                  selectedReport.receipts.map((r) => (
                    <tr key={`${r.receiptNumber}-${r.clock}`}>
                      <td className="ph-mono py-2.5 pr-3 text-xs">
                        <div className="font-semibold text-[var(--ph-ink)]" title={r.receiptNumber}>{r.receiptNumber.replace(/^.{36}-NC-/, 'NC-')}</div>
                        <div className="text-[var(--ph-subtle)]">{r.clock}</div>
                      </td>
                      <td className="py-2.5 pr-3 text-xs">
                        <div className="font-medium text-[var(--ph-ink)]">{r.customerName}</div>
                        <div className="text-[var(--ph-subtle)]">{r.archetype}</div>
                      </td>
                      <td className="py-2.5 pr-3 text-xs text-[var(--ph-muted)]">
                        {r.itemsSummary}
                      </td>
                      <td className="ph-mono py-2.5 pr-3 text-xs">
                        <div>{r.paymentMethod === 'CARD' ? 'Картка ПУМБ' : 'Готівка'}</div>
                        {r.invoiceId && (
                          <div className="text-[var(--ph-subtle)]" title={r.invoiceId}>{r.invoiceId.replace(/^.{36}-INV-/, 'INV-')}</div>
                        )}
                      </td>
                      <td className="ph-mono tabular-nums py-2.5 text-right font-semibold">
                        {r.total.toFixed(2)} грн
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
