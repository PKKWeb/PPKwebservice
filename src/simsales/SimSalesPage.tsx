import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Send,
  ShoppingBag,
  SkipForward,
  Sun,
  UserCheck,
} from 'lucide-react';
import {
  calculateSimCartTotal,
  computeDayProgressPct,
  computeSimulatedClock,
  createInitialSimulationState,
  formatDurationClock,
  prepareNextCustomerVisit,
  SIM_DAY_DURATION_SECONDS,
  SIM_PERSONAS,
  startNextShift,
  type SimCatalogItem,
  type SimShiftReport,
  type SimShiftState,
  type SimTurnMessage,
} from './simSalesEngine.ts';
import { runFiveMinutes, VISITS } from './fiveMinuteRun.ts';
import { SIMSALES_PH_CSS } from './simSalesStyles.ts';
import { PumbTestTab } from './PumbTestTab.tsx';
import { ShiftReportTab } from './ShiftReportTab.tsx';
import { useConfirm } from '../components/ConfirmDialog.tsx';

type SimTabId = 'simulation' | 'pumb' | 'report';
type SpeedMultiplier = 1 | 10 | 30;

export const SimSalesPage: React.FC = () => {
  const confirm = useConfirm();
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [activeTab, setActiveTab] = useState<SimTabId>('simulation');

  const [baseCatalog, setBaseCatalog] = useState<SimCatalogItem[] | undefined>(undefined);
  const [catalogSource, setCatalogSource] = useState<'postgresql' | 'csv-fallback' | 'built-in'>('built-in');
  const [catalogStats, setCatalogStats] = useState<{ total: number; per50g: number }>({
    total: 0,
    per50g: 0,
  });

  const [shiftState, setShiftState] = useState<SimShiftState>(() =>
    createInitialSimulationState(undefined, 0, { shiftNumber: 1, startAtOpeningClock: true })
  );
  const [archivedReports, setArchivedReports] = useState<SimShiftReport[]>([]);

  const [autoRun, setAutoRun] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState<SpeedMultiplier>(1);
  const [busyTurn, setBusyTurn] = useState(false);
  const [engineBadge, setEngineBadge] = useState<'gemini' | 'deterministic'>('gemini');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [customInput, setCustomInput] = useState('');

  const stateRef = useRef(shiftState);
  stateRef.current = shiftState;
  const autoRunRef = useRef(autoRun);
  autoRunRef.current = autoRun;
  const speedRef = useRef(speedMultiplier);
  speedRef.current = speedMultiplier;
  const busyRef = useRef(busyTurn);
  busyRef.current = busyTurn;
  const testController = useRef<AbortController | null>(null);
  const testing = shiftState.testRun?.status === 'running';
  useEffect(() => () => {
    testController.current?.abort();
    testController.current = null;
  }, []);
  const tickCounterRef = useRef(0);
  const transcriptContainerRef = useRef<HTMLDivElement | null>(null);

  const [dbStatus, setDbStatus] = useState<{
    connected: boolean;
    counts: {
      shifts: number;
      receipts: number;
      transactions: number;
      transfers: number;
      zReports: number;
      activityLogs: number;
    };
  }>({
    connected: false,
    counts: { shifts: 0, receipts: 0, transactions: 0, transfers: 0, zReports: 0, activityLogs: 0 },
  });
  const [rollingBack, setRollingBack] = useState(false);
  const [hasPreRunSnapshot, setHasPreRunSnapshot] = useState(false);
  const preRunSnapshotRef = useRef<{
    shiftState: SimShiftState;
    archivedReports: SimShiftReport[];
    startedAtIso: string;
    trackedShiftIds: Set<string>;
  } | null>(null);

  const refreshDbStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/simsales/db-status', {
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      if (!res.ok) return;
      const json = await res.json();
      if (!json?.ok || !json.counts) return;
      setDbStatus({
        connected: Boolean(json.connected),
        counts: {
          shifts: Number(json.counts.shifts ?? 0),
          receipts: Number(json.counts.receipts ?? 0),
          transactions: Number(json.counts.transactions ?? 0),
          transfers: Number(json.counts.transfers ?? 0),
          zReports: Number(json.counts.zReports ?? 0),
          activityLogs: Number(json.counts.activityLogs ?? 0),
        },
      });
    } catch {
      // Ignore transient network errors
    }
  }, []);

  const ensurePreRunSnapshot = useCallback(() => {
    if (preRunSnapshotRef.current) return;
    preRunSnapshotRef.current = {
      shiftState: structuredClone(stateRef.current),
      archivedReports: structuredClone(archivedReports),
      startedAtIso: new Date().toISOString(),
      trackedShiftIds: new Set<string>(),
    };
    setHasPreRunSnapshot(true);
  }, [archivedReports]);

  const trackShiftId = useCallback((shiftId: string) => {
    if (preRunSnapshotRef.current && shiftId) {
      preRunSnapshotRef.current.trackedShiftIds.add(shiftId);
    }
  }, []);

  useEffect(() => {
    void refreshDbStatus();
  }, [refreshDbStatus]);

  // Ін’єкція PostHog стилів виключно для сторінки /simsales
  useEffect(() => {
    const styleId = 'pinta-simsales-ph-styles';
    if (!document.getElementById(styleId)) {
      const styleEl = document.createElement('style');
      styleEl.id = styleId;
      styleEl.textContent = SIMSALES_PH_CSS;
      document.head.appendChild(styleEl);
    }
    return () => {
      document.getElementById(styleId)?.remove();
    };
  }, []);

  // Завантаження живого каталогу (включно з цінами за 50 г)
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await fetch('/api/simsales/catalog', {
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
        });
        if (!res.ok) throw new Error();
        const json = await res.json();
        if (!mounted) return;
        if (!json.ok || !Array.isArray(json.catalog) || !json.catalog.length) throw new Error();

        const loadedCatalog = json.catalog as SimCatalogItem[];
        setBaseCatalog(loadedCatalog);
        setCatalogSource(json.source);
        setCatalogStats({
          total: Number(json.totalCatalogCount ?? loadedCatalog.length),
          per50g: Number(json.per50gCount ?? 0),
        });
        setShiftState((prev) => ({
          ...prev,
          catalog: loadedCatalog.map((item) => ({ ...item })),
        }));
      } catch {
        if (mounted) setErrorMsg('Каталог недоступний. Для контрольного прогону оновіть сторінку.');
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const el = transcriptContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [shiftState.transcript.length]);

  const handleSelectTab = (tab: SimTabId) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const executeServerTurn = useCallback(
    async (
      inputState: SimShiftState,
      customCustomerPrompt?: string
    ): Promise<SimShiftState | null> => {
      if (inputState.shiftStatus === 'closed') return null;

      setBusyTurn(true);
      busyRef.current = true;
      setErrorMsg(null);

      try {
        const res = await fetch('/api/simsales/visit/turn', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({
            state: inputState,
            customCustomerPrompt: customCustomerPrompt?.trim() || undefined,
            allowFallback: true,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.message || `Помилка симулятора (${res.status})`);
        }
        if (data.engineMode === 'deterministic' || data.engineMode === 'gemini') {
          setEngineBadge(data.engineMode);
        }

        const returned = data.nextState as SimShiftState;
        const latestElapsed = stateRef.current.elapsedSimSeconds ?? returned.elapsedSimSeconds ?? 0;
        const syncedState: SimShiftState = {
          ...returned,
          elapsedSimSeconds: latestElapsed,
          clock:
            latestElapsed > 0
              ? computeSimulatedClock(latestElapsed)
              : returned.clock,
        };
        stateRef.current = syncedState;
        setShiftState(syncedState);
        return syncedState;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Не вдалося виконати крок агентів.';
        setErrorMsg(msg);
        return null;
      } finally {
        setBusyTurn(false);
        busyRef.current = false;
      }
    },
    []
  );

  // Автоматичний таймер 15-хвилинного робочого дня (09:00 → 22:00 за 900 с на швидкості 1x)
  useEffect(() => {
    if (!autoRun) return;

    const timer = window.setInterval(() => {
      if (!autoRunRef.current) return;
      const cur = stateRef.current;
      if (cur.shiftStatus === 'closed') {
        setAutoRun(false);
        autoRunRef.current = false;
        return;
      }

      const prevElapsed = cur.elapsedSimSeconds ?? 0;
      const nextElapsed = Math.min(SIM_DAY_DURATION_SECONDS, prevElapsed + speedRef.current);
      const nextClock = computeSimulatedClock(nextElapsed);

      if (nextElapsed >= SIM_DAY_DURATION_SECONDS) {
        const closedState: SimShiftState = {
          ...cur,
          elapsedSimSeconds: SIM_DAY_DURATION_SECONDS,
          clock: '22:00',
          shiftStatus: 'closed',
          shiftMemory: [
            ...cur.shiftMemory,
            `[22:00] Торгову зміну №${cur.shiftNumber ?? 1} автоматично завершено. Підсумковий Z-звіт готовий у вкладці «Звіт».`,
          ].slice(-24),
        };
        stateRef.current = closedState;
        setShiftState(closedState);
        setAutoRun(false);
        autoRunRef.current = false;
        setStatusNotice(
          `Зміну №${cur.shiftNumber ?? 1} завершено о 22:00. Відкрийте вкладку «Звіт» для перегляду підсумків та запуску наступної зміни.`
        );
        return;
      }

      const clockedState: SimShiftState = {
        ...cur,
        elapsedSimSeconds: nextElapsed,
        clock: nextClock,
      };
      stateRef.current = clockedState;
      setShiftState(clockedState);

      tickCounterRef.current += 1;
      const turnCadenceTicks = speedRef.current === 1 ? 3 : 1;
      if (tickCounterRef.current % turnCadenceTicks !== 0 || busyRef.current) {
        return;
      }

      if (clockedState.visitStatus === 'completed') {
        const nextVisitState = prepareNextCustomerVisit(clockedState, undefined, {
          elapsedSimSeconds: nextElapsed,
          clockOverride: nextClock,
        });
        stateRef.current = nextVisitState;
        setShiftState(nextVisitState);
        return;
      }

      void executeServerTurn(clockedState);
    }, 1000);

    return () => {
      window.clearInterval(timer);
    };
  }, [autoRun, executeServerTurn]);

  const handleTestRun = async () => {
    if (!baseCatalog || testController.current || autoRunRef.current || busyRef.current) return;
    ensurePreRunSnapshot();
    const controller = new AbortController();
    testController.current = controller;
    setErrorMsg(null);
    setStatusNotice(null);
    setEngineBadge('deterministic');
    setActiveTab('simulation');
    const publish = (state: SimShiftState) => {
      if (testController.current !== controller) return;
      if (state.shiftId) trackShiftId(state.shiftId);
      stateRef.current = state;
      setShiftState(state);
    };
    try {
      const result = await runFiveMinutes(baseCatalog, shiftState.shiftNumber ?? 1, controller.signal, publish);
      if (testController.current !== controller) return;
      publish(result);
      await refreshDbStatus();
      setActiveTab('report');
    } catch {
      setErrorMsg('Не вдалося почати перевірку. Використовуйте HTTPS або localhost.');
    } finally {
      if (testController.current === controller) testController.current = null;
    }
  };

  const handleToggleAutoRun = () => {
    if (shiftState.shiftStatus === 'closed') {
      setActiveTab('report');
      return;
    }
    setErrorMsg(null);
    setAutoRun((prev) => {
      const next = !prev;
      autoRunRef.current = next;
      if (next) {
        ensurePreRunSnapshot();
        trackShiftId(`shift-simsales-${stateRef.current.shiftNumber ?? 1}`);
        tickCounterRef.current = 0;
        setStatusNotice(
          `Автосимуляція активна (${speedMultiplier}x · 09:00–22:00). Перший візит запускається автоматично.`
        );
        // Миттєвий перший крок при натисканні «Запустити зміну», щоб користувач одразу бачив рух
        const cur = stateRef.current;
        if (!busyRef.current) {
          if (cur.visitStatus === 'completed') {
            const nextV = prepareNextCustomerVisit(cur, undefined, {
              elapsedSimSeconds: cur.elapsedSimSeconds ?? 0,
            });
            stateRef.current = nextV;
            setShiftState(nextV);
          } else {
            void executeServerTurn(cur);
          }
        }
      } else {
        setStatusNotice('Автосимуляцію поставлено на паузу.');
      }
      return next;
    });
  };

  const handleManualStep = async () => {
    if (busyTurn || shiftState.shiftStatus === 'closed') return;
    ensurePreRunSnapshot();
    trackShiftId(`shift-simsales-${stateRef.current.shiftNumber ?? 1}`);
    if (shiftState.visitStatus === 'completed') {
      const nextV = prepareNextCustomerVisit(shiftState, undefined, {
        elapsedSimSeconds: shiftState.elapsedSimSeconds ?? 0,
      });
      stateRef.current = nextV;
      setShiftState(nextV);
      return;
    }
    await executeServerTurn(shiftState);
    void refreshDbStatus();
  };

  const handleSelectPersona = (idx: number) => {
    if (busyTurn || shiftState.shiftStatus === 'closed') return;
    const nextV = prepareNextCustomerVisit(shiftState, idx, {
      elapsedSimSeconds: shiftState.elapsedSimSeconds ?? 0,
      clockOverride: shiftState.clock,
    });
    stateRef.current = nextV;
    setShiftState(nextV);
    setErrorMsg(null);
  };

  const handleSendCustomPrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customInput.trim() || busyTurn || shiftState.shiftStatus === 'closed') return;
    ensurePreRunSnapshot();
    trackShiftId(`shift-simsales-${stateRef.current.shiftNumber ?? 1}`);
    const promptText = customInput.trim();
    setCustomInput('');
    await executeServerTurn(shiftState, promptText);
    void refreshDbStatus();
  };

  const handleCloseCurrentShift = async () => {
    if (testController.current) return;
    const currentNum = stateRef.current.shiftNumber ?? 1;
    const ok = await confirm({
      title: `Закрити зміну №${currentNum} і зафіксувати Z-звіт?`,
      message:
        'Поточна симуляційна зміна буде остаточно закрита о 22:00 без можливості додавати нові чеки.',
      confirmLabel: 'Закрити зміну (Z-звіт)',
      cancelLabel: 'Скасувати',
      tone: 'danger',
      irreversible: true,
      details: [`Зміна: №${currentNum}`, `Поточний час: ${stateRef.current.clock}`],
    });
    if (!ok) return;
    setAutoRun(false);
    autoRunRef.current = false;
    const closedState: SimShiftState = {
      ...stateRef.current,
      shiftStatus: 'closed',
      clock: '22:00',
      elapsedSimSeconds: SIM_DAY_DURATION_SECONDS,
      shiftMemory: [
        ...stateRef.current.shiftMemory,
        `[22:00] Зміну №${stateRef.current.shiftNumber ?? 1} закрито вручну. Z-звіт зафіксовано.`,
      ].slice(-24),
    };
    stateRef.current = closedState;
    setShiftState(closedState);
    setActiveTab('report');
    try {
      const shiftIdToClose = closedState.shiftId.startsWith('sim-5m-')
        ? closedState.shiftId
        : `shift-simsales-${closedState.shiftNumber ?? 1}`;
      await fetch('/api/simsales/shift/close', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          shiftId: shiftIdToClose,
          zReport: {
            shiftNumber: closedState.shiftNumber ?? 1,
            status: 'closed',
            totalRevenue: closedState.metrics.totalRevenue,
            cardRevenue: closedState.metrics.cardRevenue,
            cashRevenue: closedState.metrics.cashRevenue,
            receiptsCount: closedState.metrics.receiptsApproved,
            declinedCount: closedState.metrics.declinedAttempts,
            pumbCallbacksVerified: (closedState.pumbTraces ?? []).filter((t) => t.callbackVerified).length,
          },
        }),
      });
      await refreshDbStatus();
    } catch {
      // Keep UI closed state even if DB persistence is unavailable
    }
    setStatusNotice(`Зміну №${closedState.shiftNumber ?? 1} закрито. Z-звіт збережено.`);
  };

  const totalDbRecords =
    dbStatus.counts.receipts +
    dbStatus.counts.transactions +
    dbStatus.counts.transfers +
    dbStatus.counts.zReports +
    dbStatus.counts.shifts +
    dbStatus.counts.activityLogs;
  const canRollback = hasPreRunSnapshot || totalDbRecords > 0;

  const handleRollbackToPreRun = async () => {
    if (rollingBack) return;
    const ok = await confirm({
      title: 'Повернути все до стану до запуску бота?',
      message:
        'Буде зупинено бота та видалено записи симулятора з PostgreSQL (транзакції, чеки, переміщення, Z-звіти, журнал), а інтерфейс повернеться до стану до запуску. Реальні дані POS/ERP не чіпаються.',
      confirmLabel: 'Так, повернути все назад',
      cancelLabel: 'Скасувати',
      tone: 'danger',
      irreversible: true,
      details: [
        `Транзакції: ${dbStatus.counts.transactions}`,
        `Чеки: ${dbStatus.counts.receipts}`,
        `Переміщення: ${dbStatus.counts.transfers}`,
        `Z-звіти: ${dbStatus.counts.zReports}`,
        `Зміни: ${dbStatus.counts.shifts}`,
        `Записи журналу: ${dbStatus.counts.activityLogs}`,
      ],
    });
    if (!ok) return;

    setRollingBack(true);
    setErrorMsg(null);
    testController.current?.abort();
    testController.current = null;
    setAutoRun(false);
    autoRunRef.current = false;

    try {
      const snapshot = preRunSnapshotRef.current;
      const res = await fetch('/api/simsales/rollback', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          mode: 'all_simsales',
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.ok) {
        throw new Error(json?.message || 'Не вдалося виконати відкат у БД.');
      }

      if (snapshot) {
        stateRef.current = structuredClone(snapshot.shiftState);
        setShiftState(stateRef.current);
        setArchivedReports(structuredClone(snapshot.archivedReports));
      } else {
        const fresh = createInitialSimulationState(baseCatalog, 0, {
          shiftNumber: 1,
          startAtOpeningClock: true,
        });
        stateRef.current = fresh;
        setShiftState(fresh);
        setArchivedReports([]);
      }
      preRunSnapshotRef.current = null;
      setHasPreRunSnapshot(false);
      setActiveTab('simulation');
      await refreshDbStatus();

      const del = json.deleted ?? {};
      setStatusNotice(
        json.connected
          ? `Усе повернуто до стану до запуску бота. Видалено з БД — чеків: ${del.receipts ?? 0}, транзакцій: ${del.transactions ?? 0}, переміщень: ${del.transfers ?? 0}, Z-звітів: ${del.zReports ?? 0}, змін: ${del.shifts ?? 0}, журналу: ${del.activityLogs ?? 0}.`
          : 'Інтерфейс повернуто до стану до запуску бота (БД наразі не підключена).'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Помилка під час відкату даних симулятора.'
      );
    } finally {
      setRollingBack(false);
    }
  };

  const handleStartNextShift = async () => {
    if (testController.current) return;
    const currentNum = stateRef.current.shiftNumber ?? 1;
    const ok = await confirm({
      title: `Архівувати зміну №${currentNum} та відкрити №${currentNum + 1}?`,
      message:
        'Поточну зміну буде перенесено до історії звітів, а лічильники симуляції скинуто для нового дня (09:00).',
      confirmLabel: `Відкрити зміну №${currentNum + 1}`,
      cancelLabel: 'Скасувати',
      tone: 'warning',
    });
    if (!ok) return;
    setAutoRun(false);
    autoRunRef.current = false;
    const { nextState, archivedReports: nextArchived } = startNextShift(
      stateRef.current,
      archivedReports,
      baseCatalog
    );
    stateRef.current = nextState;
    setShiftState(nextState);
    setArchivedReports(nextArchived);
    setErrorMsg(null);
    setActiveTab('simulation');
    setStatusNotice(
      `Відкрито нову Зміну №${nextState.shiftNumber ?? 2} (09:00). Попередню зміну збережено у вкладці «Звіт».`
    );
  };

  const elapsedSeconds = shiftState.elapsedSimSeconds ?? 0;
  const dayProgressPct = computeDayProgressPct(elapsedSeconds, SIM_DAY_DURATION_SECONDS);
  const cartTotal = useMemo(() => calculateSimCartTotal(shiftState.cart), [shiftState.cart]);
  const shiftNumber = shiftState.shiftNumber ?? 1;
  const isShiftClosed = shiftState.shiftStatus === 'closed';

  return (
    <div className="simsales-ph-shell" data-theme={theme}>
      {/* 3-зонна шапка (PostHog стиль + anti-slop discipline) */}
      <header className="border-b border-[var(--ph-border)] bg-[var(--ph-surface)] md:sticky md:top-0 md:z-30">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          {/* Зона 1: Бренд та активна зміна */}
          <div className="flex items-center gap-3 whitespace-nowrap">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--ph-hairline)] bg-[var(--ph-primary)] font-extrabold text-[var(--ph-on-primary)]">
              П
            </div>
            <div>
              <div className="ph-heading-sm text-base leading-tight">Пінта POS Симулятор</div>
              <div className="ph-mono tabular-nums text-xs text-[var(--ph-subtle)]">
                Зміна №{shiftNumber} · {shiftState.clock} ·{' '}
                {isShiftClosed ? 'Закрита' : testing ? 'Перевірка' : autoRun ? 'Автоматично' : 'Очікування'}
              </div>
            </div>
          </div>

          {/* Зона 2: Вкладки та перехід у CRM */}
          <nav className="flex flex-wrap items-center gap-1.5" aria-label="Навігація симулятора">
            {(
              [
                { id: 'simulation', label: 'Симуляція дня' },
                { id: 'pumb', label: 'Термінал ПУМБ API' },
                { id: 'report', label: `Звіт (${archivedReports.length + 1})` },
              ] as Array<{ id: SimTabId; label: string }>
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleSelectTab(tab.id)}
                  className={
                    active
                      ? 'rounded-lg border border-[var(--ph-hairline)] bg-[var(--ph-primary)] px-3.5 py-2 text-sm font-semibold text-[var(--ph-on-primary)] whitespace-nowrap'
                      : 'rounded-lg border border-transparent px-3.5 py-2 text-sm font-medium text-[var(--ph-ink)] hover:bg-[var(--ph-surface-raised)] whitespace-nowrap'
                  }
                >
                  {tab.label}
                </button>
              );
            })}
            <a
              href="/"
              className="ml-2 text-sm font-semibold text-[var(--ph-link)] hover:underline whitespace-nowrap"
            >
              Повернутися в CRM
            </a>
          </nav>

          {/* Зона 3: Перемикач теми та головна дія */}
          <div className="flex flex-wrap items-center gap-2.5">
            {canRollback && (
              <button
                type="button"
                disabled={rollingBack}
                data-testid="simsales-rollback-btn"
                onClick={() => void handleRollbackToPreRun()}
                title="Зупинити бота та повернути все (транзакції, чеки, переміщення, Z-звіти, інтерфейс) до стану до запуску"
                className="ph-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-sm whitespace-nowrap"
              >
                <RotateCcw className="h-4 w-4" />
                {rollingBack ? 'Відкат…' : 'Повернути до запуску бота'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
              className="ph-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-sm whitespace-nowrap"
              aria-label="Перемкнути тему інтерфейсу"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
              {theme === 'light' ? 'Темна' : 'Світла'}
            </button>

            {testing ? (
              <button
                type="button"
                onClick={() => testController.current?.abort()}
                className="ph-btn-secondary px-4 py-2 text-sm whitespace-nowrap"
              >
                Зупинити перевірку
              </button>
            ) : isShiftClosed ? (
              <button
                type="button"
                onClick={handleStartNextShift}
                className="ph-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm whitespace-nowrap"
              >
                <Play className="h-4 w-4" />
                Почати наступну зміну
              </button>
            ) : (
              <button
                type="button"
                onClick={handleToggleAutoRun}
                className="ph-btn-primary inline-flex items-center gap-2 px-4 py-2 text-sm whitespace-nowrap"
              >
                {autoRun ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                {autoRun ? 'Пауза зміни' : 'Запустити зміну'}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] space-y-6 px-4 py-8 sm:px-6">
        {testing && (
          <div className="ph-card p-4 text-sm" role="status">
            Тестові оплати · {shiftState.testRun?.storage === 'postgresql' ? 'PostgreSQL (транзакції, переміщення, Z-звіти)' :
              shiftState.testRun?.storage === 'memory' ? 'У пам’яті браузера' : 'Підключення…'} ·
            {' '}Залиште вкладку активною. Після 36 візитів відкриється Z-звіт.
          </div>
        )}
        {dbStatus.connected && (
          <div
            data-testid="simsales-db-status"
            className="ph-card flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs"
          >
            <span className="ph-mono text-[var(--ph-muted)]">
              Записи бота у PostgreSQL: чеків {dbStatus.counts.receipts} · транзакцій {dbStatus.counts.transactions} · переміщень {dbStatus.counts.transfers} · Z-звітів {dbStatus.counts.zReports} · змін {dbStatus.counts.shifts}
            </span>
            {canRollback && (
              <button
                type="button"
                disabled={rollingBack}
                onClick={() => void handleRollbackToPreRun()}
                className="font-semibold text-[var(--ph-link)] hover:underline whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                Скинути записи бота
              </button>
            )}
          </div>
        )}
        {statusNotice && (
          <div className="ph-card flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
            <span className="font-medium text-[var(--ph-ink)]">{statusNotice}</span>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="text-xs font-semibold text-[var(--ph-link)] hover:underline whitespace-nowrap"
            >
              Приховати
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="ph-card border-[var(--ph-accent-coral)] px-4 py-3 text-sm text-[var(--ph-ink)]">
            {errorMsg}
          </div>
        )}

        {activeTab === 'pumb' ? (
          <PumbTestTab onStatusMessage={(m) => setStatusNotice(m)} />
        ) : activeTab === 'report' ? (
          <ShiftReportTab
            currentState={shiftState}
            archivedReports={archivedReports}
            onCloseShiftOnly={handleCloseCurrentShift}
            onStartNextShift={handleStartNextShift}
            showRollback={canRollback}
            rollingBack={rollingBack}
            onRollback={() => void handleRollbackToPreRun()}
          />
        ) : (
          <>
            {/* Панель 15-хвилинного автоматичного торгового дня */}
            <section className="ph-card p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
                    {shiftState.testRun ? 'Контрольна зміна · 5 хв' : 'Автоматична симуляція торгового дня'} · 09:00 – 22:00
                  </p>
                  <div className="mt-1 flex flex-wrap items-baseline gap-3">
                    <h1 className="ph-heading-lg tabular-nums text-3xl">
                      {shiftState.clock}
                    </h1>
                    <span className="ph-mono tabular-nums text-sm text-[var(--ph-muted)]">
                      {shiftState.testRun
                        ? `${formatDurationClock(shiftState.testRun.elapsedSeconds)} / 05:00 · ${shiftState.metrics.visitsCompleted}/${VISITS} візитів`
                        : `${formatDurationClock(elapsedSeconds)} / 15:00`} ({dayProgressPct}%)
                    </span>
                    <span className="ph-mono text-xs text-[var(--ph-subtle)]">
                      Каталог: {catalogStats.total} SKU ({catalogSource}) · Вагові 50 г: {catalogStats.per50g} · Рушій:{' '}
                      {engineBadge === 'gemini' ? 'Gemini AI' : 'Детермінований POS'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!isShiftClosed && !testing && (
                    <button
                      type="button"
                      disabled={
                        !baseCatalog ||
                        busyTurn ||
                        autoRun ||
                        elapsedSeconds > 0 ||
                        shiftState.visitStatus !== 'ready' ||
                        shiftState.metrics.visitsCompleted > 0
                      }
                      onClick={() => void handleTestRun()}
                      title="Лише для нової зміни. 36 візитів без Gemini та реальних оплат."
                      className="ph-btn-primary px-3 py-2 text-xs whitespace-nowrap disabled:opacity-50"
                    >
                      Перевірити касу · 5 хв
                    </button>
                  )}
                  {!testing && (
                    <div className="flex items-center rounded-lg border border-[var(--ph-border)] bg-[var(--ph-surface-raised)] p-0.5">
                      {([1, 10, 30] as SpeedMultiplier[]).map((spd) => (
                        <button
                          key={spd}
                          type="button"
                          onClick={() => setSpeedMultiplier(spd)}
                          className={
                            speedMultiplier === spd
                              ? 'rounded-md bg-[var(--ph-primary)] px-2.5 py-1 text-xs font-semibold text-[var(--ph-on-primary)] whitespace-nowrap'
                              : 'rounded-md px-2.5 py-1 text-xs font-medium text-[var(--ph-muted)] hover:text-[var(--ph-ink)] whitespace-nowrap'
                          }
                        >
                          {spd === 1 ? '1x · 15 хв' : spd === 10 ? '10x · 90 с' : '30x · 30 с'}
                        </button>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={testing || busyTurn || isShiftClosed}
                    onClick={() => void handleManualStep()}
                    className="ph-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs whitespace-nowrap"
                  >
                    <SkipForward className="h-3.5 w-3.5" />
                    {shiftState.visitStatus === 'completed' ? 'Наступний покупець' : 'Крок агентів'}
                  </button>

                  {!isShiftClosed ? (
                    <button
                      type="button"
                      disabled={testing}
                      onClick={handleCloseCurrentShift}
                      className="ph-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs whitespace-nowrap"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Завершити зміну → Звіт
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setActiveTab('report')}
                      className="ph-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs whitespace-nowrap"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Відкрити «Звіт»
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Прогрес-бар торгового дня */}
              <div className="mt-4">
                <div className="h-2.5 w-full overflow-hidden rounded-full border border-[var(--ph-border)] bg-[var(--ph-canvas)]">
                  <div
                    className="h-full bg-[var(--ph-primary)] transition-all duration-300"
                    style={{ width: `${dayProgressPct}%` }}
                  />
                </div>
                <div className="ph-mono mt-1.5 flex justify-between text-[11px] text-[var(--ph-subtle)]">
                  <span>09:00 Відкриття зміни</span>
                  <span>13:30 Обідній пік</span>
                  <span>18:00 Вечірній трафік</span>
                  <span>22:00 Закриття · Z-звіт</span>
                </div>
              </div>
            </section>

            {/* 4-колонковий KPI-блок */}
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="ph-card p-5">
                <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
                  Виторг зміни
                </div>
                <div className="ph-heading-md tabular-nums mt-2 text-3xl">
                  {shiftState.metrics.totalRevenue.toFixed(2)} грн
                </div>
                <div className="ph-mono tabular-nums mt-1.5 text-xs text-[var(--ph-muted)]">
                  Картка: {shiftState.metrics.cardRevenue.toFixed(2)} · Готівка:{' '}
                  {shiftState.metrics.cashRevenue.toFixed(2)}
                </div>
              </div>

              <div className="ph-card p-5">
                <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
                  Чеки та ПУМБ термінал
                </div>
                <div className="ph-heading-md tabular-nums mt-2 text-3xl">
                  {shiftState.metrics.receiptsApproved}
                </div>
                <div className="ph-mono tabular-nums mt-1.5 text-xs text-[var(--ph-muted)]">
                  Відмов: {shiftState.metrics.declinedAttempts} · Callback-ів ПУМБ:{' '}
                  {(shiftState.pumbTraces ?? []).length}
                </div>
              </div>

              <div className="ph-card p-5">
                <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
                  Вагові снеки (50 г) і шт
                </div>
                <div className="ph-heading-md tabular-nums mt-2 text-3xl">
                  {shiftState.metrics.snacks50gGramsSold} г
                </div>
                <div className="ph-mono tabular-nums mt-1.5 text-xs text-[var(--ph-muted)]">
                  Пляшкового / штучного: {shiftState.metrics.itemsUnitsSold} шт
                </div>
              </div>

              <div className="ph-card p-5">
                <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
                  Візити покупців
                </div>
                <div className="ph-heading-md tabular-nums mt-2 text-3xl">
                  {shiftState.metrics.visitsCompleted}
                </div>
                <div className="mt-1.5 truncate text-xs text-[var(--ph-muted)]">
                  Поточний: {shiftState.activePersona.name}
                </div>
              </div>
            </section>

            {/* 3-колонкова операційна панель */}
            <section className="grid gap-6 lg:grid-cols-12">
              {/* Колонка 1: Ефемерний Агент-Покупець */}
              <div className="space-y-4 lg:col-span-3">
                <div className="ph-card p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
                      Покупець (ефемерний)
                    </span>
                    <UserCheck className="h-4 w-4 text-[var(--ph-accent-purple)]" />
                  </div>
                  <h2 className="ph-heading-sm mt-2 text-xl">{shiftState.activePersona.name}</h2>
                  <p className="text-xs font-medium text-[var(--ph-subtle)]">
                    {shiftState.activePersona.archetype} · {shiftState.activePersona.mood}
                  </p>

                  <div className="ph-card-raised mt-4 space-y-2 p-3 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[var(--ph-subtle)]">Бюджет</span>
                      <span className="ph-mono tabular-nums font-semibold">
                        {shiftState.activePersona.budgetUah} грн
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--ph-subtle)]">Бажана оплата</span>
                      <span className="ph-mono font-semibold">
                        {shiftState.activePersona.paymentPreference === 'CARD' ? 'Картка ПУМБ' : 'Готівка'}
                      </span>
                    </div>
                  </div>

                  <p className="mt-3 text-xs leading-relaxed text-[var(--ph-muted)]">
                    {shiftState.activePersona.goalSummary}
                  </p>
                </div>

                <div className="ph-card p-5">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
                    Сценарії дня (ручний вибір)
                  </div>
                  <div className="mt-3 space-y-1.5">
                    {SIM_PERSONAS.map((p, idx) => {
                      const active = p.id === shiftState.activePersona.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          disabled={testing || busyTurn || isShiftClosed}
                          onClick={() => handleSelectPersona(idx)}
                          className={`w-full rounded-md border px-3 py-2 text-left text-xs transition-colors ${
                            active
                              ? 'border-[var(--ph-hairline)] bg-[var(--ph-surface-raised)] font-semibold text-[var(--ph-ink)]'
                              : 'border-transparent hover:border-[var(--ph-border)] hover:bg-[var(--ph-surface-raised)] text-[var(--ph-muted)]'
                          }`}
                        >
                          <div>{p.name}</div>
                          <div className="text-[11px] text-[var(--ph-subtle)]">{p.archetype}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Колонка 2: Діалог двох агентів */}
              <div className="ph-card flex flex-col p-5 lg:col-span-5">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--ph-border)] pb-3">
                  <div>
                    <h2 className="ph-heading-sm text-lg">Живий діалог візиту</h2>
                    <p className="text-xs text-[var(--ph-subtle)]">
                      Покупець ізольований від попередніх клієнтів · Касир тримає пам’ять зміни
                    </p>
                  </div>
                  <Clock className="h-4 w-4 text-[var(--ph-subtle)]" />
                </div>

                <div
                  ref={transcriptContainerRef}
                  className="mt-4 flex-1 space-y-3 overflow-y-auto pr-1"
                  style={{ maxHeight: '460px' }}
                >
                  {shiftState.transcript.length === 0 ? (
                    <div className="space-y-3">
                      <div className="ph-card-raised p-4 text-sm text-[var(--ph-muted)]">
                        Очікується початок діалогу для{' '}
                        <span className="font-semibold text-[var(--ph-ink)]">
                          {shiftState.activePersona.name}
                        </span>
                        . Натисніть «Запустити зміну» для автоматичної 15-хвилинної симуляції або «Крок агентів».
                      </div>
                      {shiftState.shiftMemory.length > 0 && (
                        <div className="rounded-md border border-[var(--ph-border)] p-3.5">
                          <div className="text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
                            Постійна пам’ять касира за зміну
                          </div>
                          <ul className="ph-mono mt-2 space-y-1.5 text-xs text-[var(--ph-muted)]">
                            {shiftState.shiftMemory.slice(-5).map((entry, idx) => (
                              <li key={`mem-${idx}`}>{entry}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  ) : (
                    shiftState.transcript.map((msg: SimTurnMessage) => (
                      <div
                        key={msg.id}
                        className={
                          msg.speaker === 'cashier'
                            ? 'ph-card-raised p-3.5'
                            : 'rounded-md border border-[var(--ph-border)] bg-[var(--ph-surface)] p-3.5'
                        }
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[var(--ph-ink)]">{msg.label}</span>
                          <span className="ph-mono tabular-nums text-[var(--ph-subtle)]">
                            {msg.timestamp}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm leading-relaxed text-[var(--ph-body)]">
                          {msg.text}
                        </p>
                        {msg.thoughtNote && (
                          <p className="mt-1.5 text-xs text-[var(--ph-subtle)]">
                            Логіка POS: {msg.thoughtNote}
                          </p>
                        )}
                        {msg.toolLogs && msg.toolLogs.length > 0 && (
                          <div className="mt-2 space-y-1 border-t border-[var(--ph-border)] pt-2">
                            {msg.toolLogs.map((log, i) => (
                              <div
                                key={`${msg.id}-log-${i}`}
                                className="ph-mono text-[11px] text-[var(--ph-muted)]"
                              >
                                <span className="font-semibold text-[var(--ph-ink)]">[{log.tool}]</span>{' '}
                                {log.detail}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <form
                  onSubmit={(e) => void handleSendCustomPrompt(e)}
                  className="mt-4 flex items-center gap-2 border-t border-[var(--ph-border)] pt-3"
                >
                  <input
                    type="text"
                    value={customInput}
                    disabled={testing || busyTurn || isShiftClosed}
                    onChange={(e) => setCustomInput(e.target.value)}
                    placeholder="Своя репліка за покупця (наприклад: додай 100 г кальмарів і карткою)…"
                    className="flex-1 rounded-lg border border-[var(--ph-border)] bg-[var(--ph-surface-raised)] px-3 py-2 text-sm text-[var(--ph-ink)]"
                  />
                  <button
                    type="submit"
                    disabled={testing || busyTurn || isShiftClosed || !customInput.trim()}
                    className="ph-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-sm whitespace-nowrap"
                  >
                    <Send className="h-4 w-4" />
                    Надіслати
                  </button>
                </form>
              </div>

              {/* Колонка 3: Термінал ПУМБ, POS-кошик і Пам’ять/Залишки */}
              <div className="space-y-4 lg:col-span-4">
                {/* Термінал ПУМБ */}
                <div className="ph-card p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
                      Термінал ПУМБ (Тестовий шлюз)
                    </span>
                    <CreditCard className="h-4 w-4 text-[var(--ph-primary)]" />
                  </div>
                  <div className="ph-mono mt-2 text-sm font-bold text-[var(--ph-ink)]">
                    {shiftState.terminal.status}
                    {shiftState.terminal.invoiceId ? ` · ${shiftState.terminal.invoiceId}` : ''}
                  </div>
                  <p className="mt-1 text-xs text-[var(--ph-muted)]">
                    {shiftState.terminal.message}
                  </p>
                  {shiftState.terminal.amount > 0 && (
                    <div className="ph-mono tabular-nums mt-2 text-xs text-[var(--ph-subtle)]">
                      Сума: {shiftState.terminal.amount.toFixed(2)} грн ·{' '}
                      {shiftState.terminal.authCode ?? 'Очікування'}
                    </div>
                  )}
                </div>

                {/* Поточний кошик */}
                <div className="ph-card p-5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <ShoppingBag className="h-4 w-4 text-[var(--ph-primary)]" />
                      <h3 className="ph-heading-sm text-base">Поточний POS-кошик</h3>
                    </div>
                    <span className="ph-mono tabular-nums text-sm font-bold">
                      {cartTotal.toFixed(2)} грн
                    </span>
                  </div>

                  <div className="mt-3 space-y-2">
                    {shiftState.cart.length === 0 ? (
                      <div className="text-xs text-[var(--ph-subtle)]">Кошик порожній</div>
                    ) : (
                      shiftState.cart.map((line) => (
                        <div
                          key={line.code}
                          className="ph-card-raised flex items-center justify-between gap-2 px-3 py-2 text-xs"
                        >
                          <div>
                            <div className="font-medium text-[var(--ph-ink)]">{line.name}</div>
                            <div className="ph-mono text-[11px] text-[var(--ph-subtle)]">
                              {line.quantity} {line.unit === '50 г' ? 'г' : 'шт'} ×{' '}
                              {line.unitPrice.toFixed(2)} / {line.unit}
                            </div>
                          </div>
                          <div className="ph-mono tabular-nums font-semibold">
                            {line.lineTotal.toFixed(2)} грн
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Залишки складу (вибірка) */}
                <div className="ph-card p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="ph-heading-sm text-base">Ключові залишки каталогу</h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('report')}
                      className="text-xs font-semibold text-[var(--ph-link)] hover:underline whitespace-nowrap"
                    >
                      Увесь звіт
                    </button>
                  </div>
                  <div className="mt-3 max-h-44 space-y-1.5 overflow-y-auto pr-1">
                    {shiftState.catalog.slice(0, 8).map((item) => (
                      <div
                        key={item.code}
                        className="flex items-center justify-between text-xs"
                      >
                        <span className="truncate pr-2 text-[var(--ph-muted)]">
                          <span className="ph-mono font-semibold text-[var(--ph-ink)]">
                            {item.code}
                          </span>{' '}
                          {item.name.split('(')[0].trim()}
                        </span>
                        <span
                          className={`ph-mono tabular-nums shrink-0 font-semibold ${
                            item.stock === 0 ? 'text-[var(--ph-accent-coral)]' : 'text-[var(--ph-ink)]'
                          }`}
                        >
                          {item.stock} {item.unit === '50 г' ? 'г' : 'шт'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* Нижній реєстр останніх чеків зміни */}
            <section className="ph-card p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[var(--ph-primary)]" />
                  <h2 className="ph-heading-sm text-lg">
                    Останні чеки Зміни №{shiftNumber}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={handleStartNextShift}
                  className="ph-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Закрити й почати наступну зміну
                </button>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--ph-border)] text-xs font-semibold uppercase tracking-wider text-[var(--ph-subtle)]">
                      <th className="py-2 pr-4">Чек / Час</th>
                      <th className="py-2 pr-4">Покупець</th>
                      <th className="py-2 pr-4">Товари</th>
                      <th className="py-2 pr-4">Метод / Інвойс ПУМБ</th>
                      <th className="py-2 text-right">Сума</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--ph-border)]">
                    {shiftState.receipts.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-sm text-[var(--ph-subtle)]">
                          Чеки з’являться одразу після першої завершеної покупки у зміні.
                        </td>
                      </tr>
                    ) : (
                      shiftState.receipts.slice(0, 10).map((rec) => (
                        <tr key={`${rec.receiptNumber}-${rec.clock}`}>
                          <td className="ph-mono py-2.5 pr-4 text-xs">
                            <span className="font-semibold text-[var(--ph-ink)]">
                              {rec.receiptNumber}
                            </span>{' '}
                            · {rec.clock}
                          </td>
                          <td className="py-2.5 pr-4 text-xs font-medium">{rec.customerName}</td>
                          <td className="py-2.5 pr-4 text-xs text-[var(--ph-muted)]">
                            {rec.itemsSummary}
                          </td>
                          <td className="ph-mono py-2.5 pr-4 text-xs text-[var(--ph-subtle)]">
                            {rec.paymentMethod === 'CARD'
                              ? `Картка ПУМБ (${rec.invoiceId ?? 'OK'})`
                              : 'Готівка'}
                          </td>
                          <td className="ph-mono tabular-nums py-2.5 text-right font-semibold">
                            {rec.total.toFixed(2)} грн
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
};
