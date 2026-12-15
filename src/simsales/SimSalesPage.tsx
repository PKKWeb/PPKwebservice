import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  CreditCard,
  Database,
  DollarSign,
  Github,
  Globe,
  Menu,
  Moon,
  Play,
  RefreshCw,
  Scale,
  Send,
  ShieldCheck,
  Sparkles,
  Sun,
  Terminal,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  calculateSimCartTotal,
  createInitialSimulationState,
  prepareNextCustomerVisit,
  SIM_PERSONAS,
  type SimCatalogItem,
  type SimShiftState,
} from './simSalesEngine';

const CYBERDECK_HEAD_CSS = `
:root {
  --primary: #000;
}

.cyberdeck-shell {
  --cd-bg: #050607;
  --cd-surface: #090e0b;
  --cd-surface-2: #0f1a13;
  --cd-text: #d6ffe2;
  --cd-muted: #7ac992;
  --cd-primary: #33ff66;
  --cd-tertiary: #1d3a24;
  --cd-sec-1: #2b8f4b;
  --cd-sec-2: #1d5c33;
  --cd-mint: #aaffcc;
  --cd-danger: #ff4d6d;
  --cd-neu-dark: rgba(0, 0, 0, 0.85);
  --cd-neu-light: rgba(51, 255, 102, 0.08);
  font-family: 'Courier New', Courier, monospace;
  background-color: var(--cd-bg);
  color: var(--cd-text);
  min-height: 100vh;
  position: relative;
  overflow-x: hidden;
  transition: background-color 260ms ease, color 260ms ease;
}

.cyberdeck-shell.cyberdeck-light {
  --cd-bg: #ebf7ef;
  --cd-surface: #f5fcf7;
  --cd-surface-2: #dff2e5;
  --cd-text: #06210f;
  --cd-muted: #1d5c33;
  --cd-primary: #12803a;
  --cd-tertiary: #b7e6c6;
  --cd-sec-1: #1d5c33;
  --cd-sec-2: #2b8f4b;
  --cd-mint: #083d1b;
  --cd-danger: #be123c;
  --cd-neu-dark: rgba(13, 66, 32, 0.16);
  --cd-neu-light: rgba(255, 255, 255, 0.92);
}

.cyberdeck-grid-bg {
  background-image:
    linear-gradient(to right, rgba(51, 255, 102, 0.06) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(51, 255, 102, 0.06) 1px, transparent 1px);
  background-size: 36px 36px;
}

.cyberdeck-light .cyberdeck-grid-bg {
  background-image:
    linear-gradient(to right, rgba(29, 92, 51, 0.08) 1px, transparent 1px),
    linear-gradient(to bottom, rgba(29, 92, 51, 0.08) 1px, transparent 1px);
}

.cd-neu-card {
  background: linear-gradient(145deg, var(--cd-surface-2), var(--cd-surface));
  border: 1px solid rgba(51, 255, 102, 0.28);
  box-shadow:
    8px 8px 18px var(--cd-neu-dark),
    -4px -4px 12px var(--cd-neu-light),
    0 0 24px rgba(51, 255, 102, 0.08);
  transition: transform 220ms ease, box-shadow 220ms ease, border-color 220ms ease;
}

.cd-neu-card:hover {
  border-color: var(--cd-primary);
  box-shadow:
    10px 10px 22px var(--cd-neu-dark),
    -4px -4px 14px var(--cd-neu-light),
    0 0 30px rgba(51, 255, 102, 0.18);
}

.cd-neu-inset {
  background: var(--cd-bg);
  border: 1px solid rgba(51, 255, 102, 0.22);
  box-shadow: inset 4px 4px 10px var(--cd-neu-dark), inset -2px -2px 8px var(--cd-neu-light);
}

.cd-glow-text {
  text-shadow: 0 0 12px rgba(51, 255, 102, 0.55);
}

.cyberdeck-light .cd-glow-text {
  text-shadow: 0 0 8px rgba(18, 128, 58, 0.22);
}

.cd-btn-primary {
  background: linear-gradient(135deg, #33ff66 0%, #2b8f4b 100%);
  color: #050607;
  border: 1px solid #aaffcc;
  box-shadow: 0 0 18px rgba(51, 255, 102, 0.42);
  transition: all 200ms ease;
  cursor: pointer;
}

.cd-btn-primary:hover:not(:disabled) {
  transform: translateY(-2px);
  box-shadow: 0 0 28px rgba(51, 255, 102, 0.72);
}

.cd-btn-primary:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.cd-btn-ghost {
  background: rgba(29, 58, 36, 0.42);
  color: var(--cd-primary);
  border: 1px solid rgba(51, 255, 102, 0.45);
  transition: all 200ms ease;
  cursor: pointer;
}

.cyberdeck-light .cd-btn-ghost {
  background: rgba(29, 92, 51, 0.1);
}

.cd-btn-ghost:hover:not(:disabled) {
  background: rgba(51, 255, 102, 0.16);
  border-color: var(--cd-primary);
  transform: translateY(-1px);
  box-shadow: 0 0 16px rgba(51, 255, 102, 0.28);
}

.cd-btn-ghost:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

@keyframes cdScanline {
  0% { transform: translateY(-100%); }
  100% { transform: translateY(100vh); }
}

@keyframes cdCubeSpin {
  0% { transform: rotateX(-20deg) rotateY(0deg); }
  50% { transform: rotateX(22deg) rotateY(180deg); }
  100% { transform: rotateX(-20deg) rotateY(360deg); }
}

@keyframes cdRadarOrbit {
  0% { transform: rotate(0deg) scale(1); opacity: 0.55; }
  50% { transform: rotate(180deg) scale(1.06); opacity: 0.9; }
  100% { transform: rotate(360deg) scale(1); opacity: 0.55; }
}

@keyframes cdPulseGlow {
  0%, 100% { box-shadow: 0 0 14px rgba(51, 255, 102, 0.35); }
  50% { box-shadow: 0 0 28px rgba(51, 255, 102, 0.78); }
}

@keyframes cdBlink {
  0%, 49% { opacity: 1; }
  50%, 100% { opacity: 0; }
}

.cd-scanline-bar {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 4px;
  background: linear-gradient(90deg, transparent, rgba(51, 255, 102, 0.35), transparent);
  pointer-events: none;
  z-index: 40;
  animation: cdScanline 7s linear infinite;
}

.cd-holo-stage {
  perspective: 900px;
}

.cd-holo-cube {
  width: 132px;
  height: 132px;
  position: relative;
  transform-style: preserve-3d;
  animation: cdCubeSpin 12s linear infinite;
}

.cd-holo-face {
  position: absolute;
  inset: 0;
  border: 2px solid #33ff66;
  background: linear-gradient(135deg, rgba(29, 58, 36, 0.55), rgba(5, 6, 7, 0.72));
  box-shadow: inset 0 0 18px rgba(51, 255, 102, 0.25), 0 0 14px rgba(51, 255, 102, 0.22);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  letter-spacing: 0.14em;
  color: #aaffcc;
}

.cd-holo-front  { transform: translateZ(66px); }
.cd-holo-back   { transform: rotateY(180deg) translateZ(66px); }
.cd-holo-right  { transform: rotateY(90deg) translateZ(66px); }
.cd-holo-left   { transform: rotateY(-90deg) translateZ(66px); }
.cd-holo-top    { transform: rotateX(90deg) translateZ(66px); }
.cd-holo-bottom { transform: rotateX(-90deg) translateZ(66px); }

.cd-radar-ring {
  animation: cdRadarOrbit 10s linear infinite;
}

.cd-pulse-badge {
  animation: cdPulseGlow 2.4s ease-in-out infinite;
}

.cd-cursor {
  display: inline-block;
  width: 8px;
  height: 15px;
  background: var(--cd-primary);
  vertical-align: middle;
  margin-left: 4px;
  animation: cdBlink 1s steps(1) infinite;
}
`;

export const SimSalesPage: React.FC = () => {
  const [lightMode, setLightMode] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [shiftState, setShiftState] = useState<SimShiftState>(() =>
    createInitialSimulationState(undefined, 0)
  );
  const [catalogSource, setCatalogSource] = useState<'postgresql' | 'csv-fallback' | 'embedded'>(
    'embedded'
  );
  const [totalCatalogCount, setTotalCatalogCount] = useState(1000);
  const [per50gCount, setPer50gCount] = useState(400);

  const [isRunningTurn, setIsRunningTurn] = useState(false);
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [customInput, setCustomInput] = useState('');
  const [agentError, setAgentError] = useState<string | null>(null);

  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const latestStateRef = useRef<SimShiftState>(shiftState);
  latestStateRef.current = shiftState;

  // Inject Cyberdeck CSS in <head> and update English SEO / page title solely for /simsales
  useEffect(() => {
    const prevTitle = document.title;
    const prevLang = document.documentElement.lang;
    document.title = 'CYBERDECK // NIGHT CITY — Two-Agent Retail Sales Simulator';
    document.documentElement.lang = 'en';

    const styleEl = document.createElement('style');
    styleEl.id = 'cyberdeck-simsales-style';
    styleEl.textContent = CYBERDECK_HEAD_CSS;
    document.head.appendChild(styleEl);

    return () => {
      document.title = prevTitle;
      document.documentElement.lang = prevLang;
      styleEl.remove();
    };
  }, []);

  // Load real catalog prices (including 50g weighted snacks) from server PostgreSQL/CSV
  useEffect(() => {
    let active = true;
    fetch('/api/simsales/catalog', { credentials: 'same-origin' })
      .then((res) => res.json())
      .then(
        (json: {
          ok?: boolean;
          source?: 'postgresql' | 'csv-fallback';
          totalCatalogCount?: number;
          per50gCount?: number;
          catalog?: SimCatalogItem[];
        }) => {
          if (!active || !json.ok || !json.catalog?.length) return;
          setCatalogSource(json.source ?? 'csv-fallback');
          setTotalCatalogCount(json.totalCatalogCount ?? 1000);
          setPer50gCount(json.per50gCount ?? 400);
          setShiftState((prev) =>
            prev.transcript.length === 0 && prev.receipts.length === 0
              ? createInitialSimulationState(json.catalog, prev.visitIndex)
              : {
                  ...prev,
                  catalog: json.catalog!.map((item) => {
                    const existing = prev.catalog.find((c) => c.code === item.code);
                    return existing ? { ...item, stock: existing.stock } : item;
                  }),
                }
          );
        }
      )
      .catch(() => {
        // Keep embedded fallback catalog cleanly if offline
      });

    return () => {
      active = false;
    };
  }, []);

  // Auto-scroll agent interaction console to latest dialogue & tool reasoning
  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [shiftState.transcript, isRunningTurn]);

  const executeAgentTurn = async (
    baseState: SimShiftState,
    customCustomerPrompt?: string
  ): Promise<SimShiftState | null> => {
    setIsRunningTurn(true);
    setAgentError(null);
    try {
      const res = await fetch('/api/simsales/visit/turn', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          state: baseState,
          ...(customCustomerPrompt ? { customCustomerPrompt } : {}),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        nextState?: SimShiftState;
        message?: string;
        error?: { message?: string } | string;
      };
      if (!res.ok || !json.ok || !json.nextState) {
        const errMsg =
          typeof json.error === 'object'
            ? json.error?.message
            : json.message || 'Simulation agent request failed.';
        setAgentError(errMsg ?? 'Simulation agent request failed.');
        return null;
      }
      setShiftState(json.nextState);
      latestStateRef.current = json.nextState;
      return json.nextState;
    } catch {
      setAgentError('Network error communicating with Gemini agent server.');
      return null;
    } finally {
      setIsRunningTurn(false);
    }
  };

  const handleStepSingleTurn = async () => {
    const current = latestStateRef.current;
    const base =
      current.visitStatus === 'completed' ? prepareNextCustomerVisit(current) : current;
    if (base !== current) {
      setShiftState(base);
    }
    await executeAgentTurn(base);
  };

  const handleCompleteCurrentVisit = async (startFromState?: SimShiftState): Promise<SimShiftState | null> => {
    let working = startFromState ?? latestStateRef.current;
    if (working.visitStatus === 'completed') {
      working = prepareNextCustomerVisit(working);
      setShiftState(working);
    }

    for (let step = 0; step < 5; step += 1) {
      const updated = await executeAgentTurn(working);
      if (!updated) return null;
      working = updated;
      if (working.visitStatus === 'completed') {
        break;
      }
    }
    return working;
  };

  const handleRunFourVisitBatch = async () => {
    if (isBatchRunning || isRunningTurn) return;
    setIsBatchRunning(true);
    setAgentError(null);
    try {
      let working = latestStateRef.current;
      for (let v = 0; v < 4; v += 1) {
        if (working.visitStatus === 'completed' || working.transcript.length > 0) {
          working = prepareNextCustomerVisit(working);
          setShiftState(working);
        }
        const finished = await handleCompleteCurrentVisit(working);
        if (!finished) break;
        working = finished;
      }
    } finally {
      setIsBatchRunning(false);
    }
  };

  const handleSelectPersona = (index: number) => {
    if (isRunningTurn || isBatchRunning) return;
    setAgentError(null);
    setShiftState((prev) => prepareNextCustomerVisit(prev, index));
  };

  const handleResetShift = () => {
    if (isRunningTurn || isBatchRunning) return;
    setAgentError(null);
    setShiftState((prev) => createInitialSimulationState(prev.catalog, 0));
  };

  const handleSendCustomLine = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customInput.trim();
    if (!trimmed || isRunningTurn || isBatchRunning) return;
    setCustomInput('');
    const base =
      latestStateRef.current.visitStatus === 'completed'
        ? prepareNextCustomerVisit(latestStateRef.current)
        : latestStateRef.current;
    await executeAgentTurn(base, trimmed);
  };

  const activeCartTotal = calculateSimCartTotal(shiftState.cart);
  const approvalRate =
    shiftState.metrics.receiptsApproved + shiftState.metrics.declinedAttempts > 0
      ? Math.round(
          (shiftState.metrics.receiptsApproved /
            (shiftState.metrics.receiptsApproved + shiftState.metrics.declinedAttempts)) *
            100
        )
      : 100;

  return (
    <div
      className={`cyberdeck-shell cyberdeck-grid-bg ${lightMode ? 'cyberdeck-light' : ''}`}
      data-testid="simsales-cyberdeck-page"
    >
      <div className="cd-scanline-bar" aria-hidden="true" />

      {/* 1. NAVBAR */}
      <header
        className="sticky top-0 z-30 border-b backdrop-blur-md"
        style={{
          borderColor: 'rgba(51, 255, 102, 0.25)',
          backgroundColor: lightMode ? 'rgba(235, 247, 239, 0.9)' : 'rgba(5, 6, 7, 0.88)',
        }}
      >
        <div className="max-w-7xl mx-auto px-4 md:px-6 h-16 flex items-center justify-between gap-4">
          <a
            href="#top"
            className="flex items-center gap-2.5 font-bold tracking-wider text-sm md:text-base cursor-pointer"
            style={{ color: 'var(--cd-primary)' }}
          >
            <span
              className="w-9 h-9 rounded-[8px] flex items-center justify-center cd-neu-inset"
              style={{ borderColor: 'var(--cd-primary)' }}
            >
              <Terminal className="w-5 h-5" />
            </span>
            <span className="cd-glow-text">CYBERDECK // NIGHT CITY</span>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-xs uppercase tracking-widest">
            <a href="#live-deck" className="hover:opacity-100 opacity-80 transition-all cursor-pointer" style={{ color: 'var(--cd-text)' }}>
              Live Deck
            </a>
            <a href="#features" className="hover:opacity-100 opacity-80 transition-all cursor-pointer" style={{ color: 'var(--cd-text)' }}>
              Architecture
            </a>
            <a href="#testimonials" className="hover:opacity-100 opacity-80 transition-all cursor-pointer" style={{ color: 'var(--cd-text)' }}>
              Field Logs
            </a>
            <a href="#pricing" className="hover:opacity-100 opacity-80 transition-all cursor-pointer" style={{ color: 'var(--cd-text)' }}>
              Compute Tiers
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setLightMode((v) => !v)}
              className="h-9 px-3 rounded-[8px] cd-btn-ghost flex items-center gap-1.5 text-xs font-bold uppercase"
              aria-label="Toggle Light or Dark Terminal Theme"
            >
              {lightMode ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
              <span className="hidden sm:inline">{lightMode ? 'Dark' : 'Light'}</span>
            </button>

            <a
              href="#live-deck"
              onClick={(e) => {
                e.preventDefault();
                document.getElementById('live-deck')?.scrollIntoView({ behavior: 'smooth' });
                if (shiftState.transcript.length === 0) {
                  void handleStepSingleTurn();
                }
              }}
              className="hidden sm:inline-flex h-9 px-4 rounded-[8px] cd-btn-primary items-center gap-1.5 text-xs font-bold uppercase tracking-wider"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Launch Shift</span>
            </a>

            <button
              type="button"
              onClick={() => setMobileNavOpen((v) => !v)}
              className="md:hidden h-9 w-9 rounded-[8px] cd-btn-ghost flex items-center justify-center"
              aria-label="Toggle navigation menu"
            >
              {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {mobileNavOpen && (
          <div
            className="md:hidden px-4 py-3 border-t flex flex-col gap-2 text-xs uppercase tracking-widest"
            style={{ borderColor: 'rgba(51, 255, 102, 0.2)' }}
          >
            <a href="#live-deck" onClick={() => setMobileNavOpen(false)} className="py-1.5">
              Live Deck
            </a>
            <a href="#features" onClick={() => setMobileNavOpen(false)} className="py-1.5">
              Architecture
            </a>
            <a href="#testimonials" onClick={() => setMobileNavOpen(false)} className="py-1.5">
              Field Logs
            </a>
            <a href="#pricing" onClick={() => setMobileNavOpen(false)} className="py-1.5">
              Compute Tiers
            </a>
          </div>
        )}
      </header>

      <main id="top" className="max-w-7xl mx-auto px-4 md:px-6">
        {/* 2. HERO SECTION */}
        <section className="py-10 md:py-16 flex flex-col lg:flex-row items-center justify-between gap-10">
          <div className="flex-1 space-y-6 max-w-2xl">
            <div
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[4px] text-xs font-bold uppercase tracking-widest cd-pulse-badge"
              style={{
                backgroundColor: lightMode
                  ? 'rgba(18, 128, 58, 0.12)'
                  : 'rgba(29, 58, 36, 0.55)',
                border: '1px solid var(--cd-primary)',
                color: 'var(--cd-primary)',
              }}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>/SIMSALES ISOLATED SANDBOX // TWO-AGENT POS ENGINE</span>
            </div>

            <h1
              className="font-bold leading-tight tracking-tight cd-glow-text"
              style={{ fontSize: 'clamp(1.85rem, 3.6vw, 2.5rem)', color: 'var(--cd-primary)' }}
            >
              CYBERDECK // NIGHT CITY TWO-AGENT RETAIL SIMULATOR
              <span className="cd-cursor" aria-hidden="true" />
            </h1>

            <p className="text-base leading-relaxed opacity-90" style={{ color: 'var(--cd-text)' }}>
              Run a full retail shift between a{' '}
              <strong style={{ color: 'var(--cd-primary)' }}>Persistent Cashier Agent</strong>{' '}
              grounded in real PostgreSQL SKUs (including normalized 50g weighted snacks and
              draft/bottled beer) and an{' '}
              <strong style={{ color: 'var(--cd-primary)' }}>Ephemeral Customer Agent</strong>{' '}
              re-spawned per visit with isolated persona memory and live card terminal callbacks.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                disabled={isRunningTurn || isBatchRunning}
                onClick={handleStepSingleTurn}
                data-testid="simsales-hero-step-btn"
                className="h-12 px-6 rounded-[8px] cd-btn-primary inline-flex items-center gap-2 text-sm font-bold uppercase tracking-wider"
              >
                <Play className="w-4 h-4" />
                <span>{isRunningTurn ? 'Agent Thinking...' : 'Run Agent Interaction'}</span>
              </button>

              <button
                type="button"
                disabled={isRunningTurn || isBatchRunning}
                onClick={handleRunFourVisitBatch}
                data-testid="simsales-hero-batch-btn"
                className="h-12 px-6 rounded-[8px] cd-btn-ghost inline-flex items-center gap-2 text-sm font-bold uppercase tracking-wider"
              >
                <Sparkles className="w-4 h-4" />
                <span>{isBatchRunning ? 'Simulating Shift...' : 'Simulate 4-Visit Shift'}</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-6 pt-2 text-xs uppercase tracking-wider" style={{ color: 'var(--cd-muted)' }}>
              <span className="inline-flex items-center gap-1.5">
                <Database className="w-3.5 h-3.5" />
                Catalog: {totalCatalogCount} SKUs ({catalogSource})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Scale className="w-3.5 h-3.5" />
                {per50gCount} Weighted 50g Items
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" />
                Zero Context Leakage
              </span>
            </div>
          </div>

          {/* 3D CSS Visual Element */}
          <div className="w-full lg:w-[380px] flex items-center justify-center py-6">
            <div className="relative w-72 h-72 flex items-center justify-center cd-neu-card rounded-[16px]">
              <div
                className="absolute inset-4 rounded-full border border-dashed cd-radar-ring"
                style={{ borderColor: 'rgba(51, 255, 102, 0.4)' }}
              />
              <div
                className="absolute inset-10 rounded-full border"
                style={{ borderColor: 'rgba(51, 255, 102, 0.22)' }}
              />

              <div className="cd-holo-stage">
                <div className="cd-holo-cube">
                  <div className="cd-holo-face cd-holo-front">POS // CORE</div>
                  <div className="cd-holo-face cd-holo-back">50G // SCALE</div>
                  <div className="cd-holo-face cd-holo-right">AGENT // A</div>
                  <div className="cd-holo-face cd-holo-left">AGENT // B</div>
                  <div className="cd-holo-face cd-holo-top">GEMINI 4</div>
                  <div className="cd-holo-face cd-holo-bottom">PG // SYNC</div>
                </div>
              </div>

              <div
                className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-[10px] uppercase tracking-widest"
                style={{ color: 'var(--cd-primary)' }}
              >
                <span>NODE: {shiftState.shiftId}</span>
                <span>CLK: {shiftState.clock}</span>
              </div>
            </div>
          </div>
        </section>

        {/* LIVE SALES DATA & TWO-AGENT SIMULATION WORKSPACE */}
        <section id="live-deck" className="pb-16 space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 border-b pb-3" style={{ borderColor: 'rgba(51, 255, 102, 0.25)' }}>
            <div>
              <div className="text-xs uppercase tracking-widest" style={{ color: 'var(--cd-muted)' }}>
                REAL-TIME TELEMETRY &amp; AGENT CONVERSATION STREAM
              </div>
              <h2 className="text-2xl font-bold cd-glow-text" style={{ color: 'var(--cd-primary)' }}>
                LIVE SALES DECK // {shiftState.cashierName}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isRunningTurn || isBatchRunning}
                onClick={() => handleCompleteCurrentVisit()}
                className="h-9 px-3.5 rounded-[4px] cd-btn-ghost text-xs font-bold uppercase inline-flex items-center gap-1.5"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                <span>Auto-Finish Visit</span>
              </button>
              <button
                type="button"
                disabled={isRunningTurn || isBatchRunning}
                onClick={() => handleSelectPersona((shiftState.visitIndex + 1) % SIM_PERSONAS.length)}
                className="h-9 px-3.5 rounded-[4px] cd-btn-ghost text-xs font-bold uppercase inline-flex items-center gap-1.5"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Next Customer</span>
              </button>
              <button
                type="button"
                disabled={isRunningTurn || isBatchRunning}
                onClick={handleResetShift}
                className="h-9 px-3.5 rounded-[4px] cd-btn-ghost text-xs font-bold uppercase inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reset Shift</span>
              </button>
            </div>
          </div>

          {agentError && (
            <div
              className="rounded-[8px] p-3.5 flex items-center gap-2.5 text-sm font-bold"
              style={{
                backgroundColor: 'rgba(255, 77, 109, 0.14)',
                border: '1px solid var(--cd-danger)',
                color: 'var(--cd-danger)',
              }}
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{agentError}</span>
            </div>
          )}

          {/* Sales Metrics HUD */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="cd-neu-card rounded-[8px] p-4 space-y-1">
              <div className="flex items-center justify-between text-xs uppercase tracking-wider" style={{ color: 'var(--cd-muted)' }}>
                <span>Shift Revenue</span>
                <DollarSign className="w-4 h-4" style={{ color: 'var(--cd-primary)' }} />
              </div>
              <div className="text-2xl font-bold tabular-nums cd-glow-text" style={{ color: 'var(--cd-primary)' }} data-testid="simsales-total-revenue">
                {shiftState.metrics.totalRevenue.toFixed(2)} UAH
              </div>
              <div className="text-xs tabular-nums" style={{ color: 'var(--cd-muted)' }}>
                Card: {shiftState.metrics.cardRevenue.toFixed(2)} | Cash: {shiftState.metrics.cashRevenue.toFixed(2)}
              </div>
            </div>

            <div className="cd-neu-card rounded-[8px] p-4 space-y-1">
              <div className="flex items-center justify-between text-xs uppercase tracking-wider" style={{ color: 'var(--cd-muted)' }}>
                <span>Terminal Approvals</span>
                <CheckCircle2 className="w-4 h-4" style={{ color: 'var(--cd-primary)' }} />
              </div>
              <div className="text-2xl font-bold tabular-nums" style={{ color: 'var(--cd-text)' }} data-testid="simsales-receipts-count">
                {shiftState.metrics.receiptsApproved} Approved
              </div>
              <div className="text-xs tabular-nums" style={{ color: 'var(--cd-muted)' }}>
                Approval rate: {approvalRate}% | Declines: {shiftState.metrics.declinedAttempts}
              </div>
            </div>

            <div className="cd-neu-card rounded-[8px] p-4 space-y-1">
              <div className="flex items-center justify-between text-xs uppercase tracking-wider" style={{ color: 'var(--cd-muted)' }}>
                <span>50g Scale Volume</span>
                <Scale className="w-4 h-4" style={{ color: 'var(--cd-primary)' }} />
              </div>
              <div className="text-2xl font-bold tabular-nums" style={{ color: 'var(--cd-text)' }}>
                {shiftState.metrics.snacks50gGramsSold} g
              </div>
              <div className="text-xs tabular-nums" style={{ color: 'var(--cd-muted)' }}>
                Bottles/Sauces: {shiftState.metrics.itemsUnitsSold} pcs
              </div>
            </div>

            <div className="cd-neu-card rounded-[8px] p-4 space-y-1">
              <div className="flex items-center justify-between text-xs uppercase tracking-wider" style={{ color: 'var(--cd-muted)' }}>
                <span>Simulated Clock</span>
                <Cpu className="w-4 h-4" style={{ color: 'var(--cd-primary)' }} />
              </div>
              <div className="text-2xl font-bold tabular-nums" style={{ color: 'var(--cd-primary)' }}>
                {shiftState.clock}
              </div>
              <div className="text-xs tabular-nums" style={{ color: 'var(--cd-muted)' }}>
                Visits closed: {shiftState.metrics.visitsCompleted} | Shift memory: {shiftState.shiftMemory.length} {shiftState.shiftMemory.length === 1 ? 'log' : 'logs'}
              </div>
            </div>
          </div>

          {/* 3-Column Interactive Terminal Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* LEFT: Ephemeral Customer Spawner */}
            <div className="lg:col-span-3 cd-neu-card rounded-[16px] p-4 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b pb-2" style={{ borderColor: 'rgba(51, 255, 102, 0.2)' }}>
                  <span className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--cd-primary)' }}>
                    Agent B // Customer
                  </span>
                  <span
                    className="px-2 py-0.5 rounded-[4px] text-[10px] font-bold uppercase"
                    style={{
                      backgroundColor: lightMode
                        ? 'rgba(18, 128, 58, 0.14)'
                        : 'rgba(29, 58, 36, 0.65)',
                      color: 'var(--cd-mint)',
                    }}
                  >
                    Ephemeral
                  </span>
                </div>

                <div className="cd-neu-inset rounded-[8px] p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm" style={{ color: 'var(--cd-primary)' }}>
                      {shiftState.activePersona.name}
                    </span>
                    <span className="opacity-70">{shiftState.activePersona.handle}</span>
                  </div>
                  <div style={{ color: 'var(--cd-muted)' }}>
                    Archetype: <span style={{ color: 'var(--cd-text)' }}>{shiftState.activePersona.archetype}</span>
                  </div>
                  <div style={{ color: 'var(--cd-muted)' }}>
                    Mood: <span style={{ color: 'var(--cd-text)' }}>{shiftState.activePersona.mood}</span>
                  </div>
                  <div style={{ color: 'var(--cd-muted)' }}>
                    Budget: <span className="tabular-nums" style={{ color: 'var(--cd-text)' }}>{shiftState.activePersona.budgetUah} UAH</span> ({shiftState.activePersona.paymentPreference})
                  </div>
                  <div className="pt-1 border-t text-[11px] leading-relaxed" style={{ borderColor: 'rgba(51, 255, 102, 0.15)' }}>
                    {shiftState.activePersona.goalSummary}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] uppercase tracking-wider" style={{ color: 'var(--cd-muted)' }}>
                    Spawn Customer Scenario:
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {SIM_PERSONAS.map((p, idx) => {
                      const active = p.id === shiftState.activePersona.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          disabled={isRunningTurn || isBatchRunning}
                          onClick={() => handleSelectPersona(idx)}
                          className={`px-2.5 py-1.5 rounded-[4px] text-left text-xs transition-all cursor-pointer flex items-center justify-between ${
                            active ? 'cd-btn-primary font-bold' : 'cd-btn-ghost'
                          }`}
                        >
                          <span className="truncate">{p.name}</span>
                          <span className="text-[10px] opacity-80 shrink-0 ml-1">
                            {p.willApproveCard ? p.paymentPreference : 'DECLINE'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="text-[10px] uppercase tracking-wider pt-2 border-t" style={{ borderColor: 'rgba(51, 255, 102, 0.2)', color: 'var(--cd-muted)' }}>
                Context guard: Customer memory resets 100% between visits.
              </div>
            </div>

            {/* CENTER: Live Two-Agent Interaction Console */}
            <div className="lg:col-span-5 cd-neu-card rounded-[16px] p-4 flex flex-col gap-3 min-h-[520px] max-h-[640px]">
              <div className="flex items-center justify-between border-b pb-2" style={{ borderColor: 'rgba(51, 255, 102, 0.2)' }}>
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--cd-primary)' }}>
                  <Terminal className="w-4 h-4" />
                  <span>Agent Interaction Console</span>
                </div>
                <span
                  className="text-[10px] uppercase tracking-widest px-2 py-0.5 rounded-[4px]"
                  style={{
                    backgroundColor: lightMode
                      ? 'rgba(18, 128, 58, 0.12)'
                      : 'rgba(29, 58, 36, 0.6)',
                    color: 'var(--cd-primary)',
                  }}
                >
                  {shiftState.visitStatus.toUpperCase()}
                </span>
              </div>

              <div
                ref={chatScrollRef}
                data-testid="simsales-transcript"
                className="flex-1 overflow-y-auto cd-neu-inset rounded-[8px] p-3 space-y-3 text-xs"
              >
                {shiftState.transcript.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center px-4 py-10 space-y-3 opacity-80">
                    <Cpu className="w-8 h-8" style={{ color: 'var(--cd-primary)' }} />
                    <div className="font-bold uppercase tracking-wider" style={{ color: 'var(--cd-primary)' }}>
                      Ready to Spawn Interaction with {shiftState.activePersona.name}
                    </div>
                    <p className="max-w-xs leading-relaxed" style={{ color: 'var(--cd-muted)' }}>
                      Click &ldquo;Run Agent Interaction&rdquo; to initiate a live Gemini conversation
                      between the Ephemeral Customer and Persistent Cashier.
                    </p>
                  </div>
                ) : (
                  shiftState.transcript.map((turn) => {
                    const isCustomer = turn.speaker === 'customer';
                    return (
                      <div
                        key={turn.id}
                        className="rounded-[8px] p-3 space-y-2 border"
                        style={{
                          borderColor: isCustomer
                            ? lightMode
                              ? 'rgba(18, 128, 58, 0.45)'
                              : 'rgba(170, 255, 204, 0.32)'
                            : 'rgba(51, 255, 102, 0.45)',
                          backgroundColor: isCustomer
                            ? lightMode
                              ? 'rgba(18, 128, 58, 0.08)'
                              : 'rgba(29, 58, 36, 0.24)'
                            : lightMode
                              ? 'rgba(255, 255, 255, 0.72)'
                              : 'rgba(10, 24, 15, 0.65)',
                        }}
                      >
                        <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
                          <span style={{ color: isCustomer ? 'var(--cd-mint)' : 'var(--cd-primary)' }}>
                            {turn.label}
                          </span>
                          <span style={{ color: 'var(--cd-muted)' }}>{turn.timestamp}</span>
                        </div>

                        <div className="text-xs md:text-[13px] leading-relaxed" style={{ color: 'var(--cd-text)' }}>
                          {turn.text}
                        </div>

                        {turn.thoughtNote && (
                          <div
                            className="text-[11px] px-2.5 py-1.5 rounded-[4px] border-l-2"
                            style={{
                              borderColor: 'var(--cd-primary)',
                              backgroundColor: lightMode
                                ? 'rgba(18, 128, 58, 0.08)'
                                : 'rgba(5, 6, 7, 0.45)',
                              color: 'var(--cd-muted)',
                            }}
                          >
                            <span className="font-bold uppercase">Cashier Thought: </span>
                            {turn.thoughtNote}
                          </div>
                        )}

                        {turn.toolLogs && turn.toolLogs.length > 0 && (
                          <div className="space-y-1 pt-1">
                            {turn.toolLogs.map((log, idx) => (
                              <div
                                key={`${turn.id}-tool-${idx}`}
                                className="text-[10px] px-2 py-1 rounded-[4px] flex items-center justify-between gap-2 tabular-nums"
                                style={{
                                  backgroundColor: log.ok
                                    ? 'rgba(43, 143, 75, 0.22)'
                                    : 'rgba(255, 77, 109, 0.16)',
                                  color: log.ok ? 'var(--cd-primary)' : 'var(--cd-danger)',
                                }}
                              >
                                <span className="font-bold shrink-0">[{log.tool}]</span>
                                <span className="truncate">{log.detail}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}

                {isRunningTurn && (
                  <div className="text-xs px-3 py-2 rounded-[4px] cd-pulse-badge" style={{ color: 'var(--cd-primary)' }}>
                    AGENTS NEGOTIATING &amp; EXECUTING POS TOOLS...<span className="cd-cursor" />
                  </div>
                )}
              </div>

              {/* Manual Customer Override + Step Controls */}
              <form onSubmit={handleSendCustomLine} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={customInput}
                  onChange={(e) => setCustomInput(e.target.value)}
                  placeholder="Inject custom customer line..."
                  className="flex-1 h-10 px-3 rounded-[8px] cd-neu-inset text-xs focus:outline-none"
                  style={{ color: 'var(--cd-text)' }}
                />
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={isRunningTurn || isBatchRunning || !customInput.trim()}
                    className="h-10 px-3.5 rounded-[8px] cd-btn-ghost text-xs font-bold uppercase inline-flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Inject</span>
                  </button>
                  <button
                    type="button"
                    disabled={isRunningTurn || isBatchRunning}
                    onClick={handleStepSingleTurn}
                    className="h-10 px-4 rounded-[8px] cd-btn-primary text-xs font-bold uppercase inline-flex items-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Step</span>
                  </button>
                </div>
              </form>
            </div>

            {/* RIGHT: Payment Terminal, Active Cart, Cashier Shift Memory */}
            <div className="lg:col-span-4 flex flex-col gap-4">
              {/* Payment Terminal Screen */}
              <div className="cd-neu-card rounded-[16px] p-4 space-y-3">
                <div className="flex items-center justify-between border-b pb-2" style={{ borderColor: 'rgba(51, 255, 102, 0.2)' }}>
                  <span className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--cd-primary)' }}>
                    <CreditCard className="w-4 h-4" />
                    <span>Card Terminal Callback</span>
                  </span>
                  <span
                    className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-[4px]"
                    style={{
                      backgroundColor:
                        shiftState.terminal.status === 'DECLINED'
                          ? 'rgba(255, 77, 109, 0.2)'
                          : 'rgba(51, 255, 102, 0.16)',
                      color:
                        shiftState.terminal.status === 'DECLINED'
                          ? 'var(--cd-danger)'
                          : 'var(--cd-primary)',
                    }}
                  >
                    {shiftState.terminal.status}
                  </span>
                </div>

                <div className="cd-neu-inset rounded-[8px] p-3 space-y-1.5 text-xs tabular-nums">
                  <div className="font-bold" style={{ color: shiftState.terminal.status === 'DECLINED' ? 'var(--cd-danger)' : 'var(--cd-primary)' }}>
                    {shiftState.terminal.message}
                  </div>
                  <div className="flex justify-between" style={{ color: 'var(--cd-muted)' }}>
                    <span>Invoice: {shiftState.terminal.invoiceId ?? '---'}</span>
                    <span>Auth: {shiftState.terminal.authCode ?? '---'}</span>
                  </div>
                </div>

                {/* Active POS Cart */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] uppercase tracking-wider" style={{ color: 'var(--cd-muted)' }}>
                    <span>Active POS Cart</span>
                    <span className="font-bold tabular-nums" style={{ color: 'var(--cd-primary)' }}>
                      {activeCartTotal.toFixed(2)} UAH
                    </span>
                  </div>
                  <div className="cd-neu-inset rounded-[8px] p-2.5 space-y-1 text-xs max-h-28 overflow-y-auto">
                    {shiftState.cart.length === 0 ? (
                      <div className="opacity-60 text-[11px]">Cart empty — awaiting Cashier tool call.</div>
                    ) : (
                      shiftState.cart.map((line) => (
                        <div key={line.code} className="flex items-center justify-between gap-2 tabular-nums">
                          <span className="truncate">
                            {line.englishName} ({line.quantity}
                            {line.unit === '50 г' ? 'g' : 'x'})
                          </span>
                          <span className="font-bold shrink-0" style={{ color: 'var(--cd-primary)' }}>
                            {line.lineTotal.toFixed(2)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Persistent Cashier Shift Memory + Quick Stock Watch */}
              <div className="cd-neu-card rounded-[16px] p-4 flex-1 flex flex-col gap-3">
                <div className="text-xs font-bold uppercase tracking-wider border-b pb-2" style={{ borderColor: 'rgba(51, 255, 102, 0.2)', color: 'var(--cd-primary)' }}>
                  Agent A // Persistent Shift Memory
                </div>
                <div className="cd-neu-inset rounded-[8px] p-2.5 space-y-1.5 text-[11px] max-h-40 overflow-y-auto" data-testid="simsales-shift-memory">
                  {shiftState.shiftMemory.map((note, i) => (
                    <div key={`mem-${i}`} className="leading-snug" style={{ color: 'var(--cd-text)' }}>
                      &gt; {note}
                    </div>
                  ))}
                </div>

                <div className="text-[11px] uppercase tracking-wider pt-1" style={{ color: 'var(--cd-muted)' }}>
                  Sample Stock Watch (50g &amp; Out-of-Stock Check)
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[10px] tabular-nums">
                  {shiftState.catalog.slice(4, 10).map((item) => (
                    <div
                      key={item.code}
                      className="px-2 py-1 rounded-[4px] cd-neu-inset flex items-center justify-between gap-1"
                    >
                      <span className="truncate">{item.code}</span>
                      <span
                        className="font-bold shrink-0"
                        style={{ color: item.stock === 0 ? 'var(--cd-danger)' : 'var(--cd-primary)' }}
                      >
                        {item.stock}
                        {item.unit === '50 г' ? 'g' : 'u'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Recorded Sales Ledger */}
          <div className="cd-neu-card rounded-[16px] p-4 space-y-3 overflow-x-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold uppercase tracking-wider" style={{ color: 'var(--cd-primary)' }}>
                Recorded Sales Ledger ({shiftState.receipts.length})
              </h3>
              <span className="text-[11px] uppercase tracking-wider" style={{ color: 'var(--cd-muted)' }}>
                Atomic Commit Only After Approved Callback
              </span>
            </div>

            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b text-[11px] uppercase" style={{ borderColor: 'rgba(51, 255, 102, 0.25)', color: 'var(--cd-muted)' }}>
                  <th className="py-2 pr-3">Receipt</th>
                  <th className="py-2 pr-3">Clock</th>
                  <th className="py-2 pr-3">Customer</th>
                  <th className="py-2 pr-3">Method</th>
                  <th className="py-2 pr-3">Items</th>
                  <th className="py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'rgba(51, 255, 102, 0.12)' }}>
                {shiftState.receipts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-5 text-center opacity-60">
                      No receipts settled yet. Run an interaction or 4-visit shift above.
                    </td>
                  </tr>
                ) : (
                  shiftState.receipts.map((r) => (
                    <tr key={r.receiptNumber} className="tabular-nums">
                      <td className="py-2.5 pr-3 font-bold" style={{ color: 'var(--cd-primary)' }}>
                        {r.receiptNumber}
                      </td>
                      <td className="py-2.5 pr-3">{r.clock}</td>
                      <td className="py-2.5 pr-3">
                        {r.customerName} <span className="opacity-65">({r.archetype})</span>
                      </td>
                      <td className="py-2.5 pr-3 font-bold">{r.paymentMethod}</td>
                      <td className="py-2.5 pr-3">{r.itemsSummary}</td>
                      <td className="py-2.5 text-right font-bold" style={{ color: 'var(--cd-primary)' }}>
                        {r.total.toFixed(2)} UAH
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* 3. FEATURES SECTION (3 CARDS WITH SVG ICONS) */}
        <section id="features" className="py-12 space-y-6">
          <div className="space-y-1">
            <div className="text-xs uppercase tracking-widest" style={{ color: 'var(--cd-muted)' }}>
              SYSTEM ARCHITECTURE
            </div>
            <h2 className="text-2xl font-bold cd-glow-text" style={{ color: 'var(--cd-primary)' }}>
              CORE SIMULATION MODULES
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <article className="cd-neu-card rounded-[16px] p-6 space-y-3">
              <div className="w-11 h-11 rounded-[8px] cd-neu-inset flex items-center justify-center" style={{ color: 'var(--cd-primary)' }}>
                <Cpu className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold" style={{ color: 'var(--cd-primary)' }}>
                Persistent Cashier Core
              </h3>
              <p className="text-sm leading-relaxed opacity-90">
                Maintains structured shift memory across every visit while enforcing live catalog
                prices, normalized 50g snack math, and strict non-negative inventory checks.
              </p>
            </article>

            <article className="cd-neu-card rounded-[16px] p-6 space-y-3">
              <div className="w-11 h-11 rounded-[8px] cd-neu-inset flex items-center justify-center" style={{ color: 'var(--cd-primary)' }}>
                <Users className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold" style={{ color: 'var(--cd-primary)' }}>
                Ephemeral Customer Spawner
              </h3>
              <p className="text-sm leading-relaxed opacity-90">
                Spawns a brand-new Customer Agent per visit with zero memory from earlier buyers,
                exercising weight negotiations, stock pivots, and adversarial price-override tests.
              </p>
            </article>

            <article className="cd-neu-card rounded-[16px] p-6 space-y-3">
              <div className="w-11 h-11 rounded-[8px] cd-neu-inset flex items-center justify-center" style={{ color: 'var(--cd-primary)' }}>
                <CreditCard className="w-5 h-5" />
              </div>
              <h3 className="text-lg font-bold" style={{ color: 'var(--cd-primary)' }}>
                Terminal Callback Guard
              </h3>
              <p className="text-sm leading-relaxed opacity-90">
                Models the exact invoice-to-terminal lifecycle: wakes the reader, simulates NFC card
                approval or ERR_51 decline callbacks, and commits stock atomically only on success.
              </p>
            </article>
          </div>
        </section>

        {/* 4. TESTIMONIALS SECTION (3 CARDS) */}
        <section id="testimonials" className="py-12 space-y-6">
          <div className="space-y-1">
            <div className="text-xs uppercase tracking-widest" style={{ color: 'var(--cd-muted)' }}>
              OPERATOR TELEMETRY
            </div>
            <h2 className="text-2xl font-bold cd-glow-text" style={{ color: 'var(--cd-primary)' }}>
              NIGHT CITY FIELD REPORTS
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <blockquote className="cd-neu-card rounded-[16px] p-6 flex flex-col justify-between gap-4">
              <p className="text-sm leading-relaxed opacity-90">
                &ldquo;Replaying card declines alongside live 50g snack adjustments caught two
                rounding edge cases before our Friday taproom rush even started.&rdquo;
              </p>
              <footer className="text-xs border-t pt-3" style={{ borderColor: 'rgba(51, 255, 102, 0.2)' }}>
                <div className="font-bold" style={{ color: 'var(--cd-primary)' }}>KIRA VEX</div>
                <div style={{ color: 'var(--cd-muted)' }}>POS QA Lead // Sector 4 Taprooms</div>
              </footer>
            </blockquote>

            <blockquote className="cd-neu-card rounded-[16px] p-6 flex flex-col justify-between gap-4">
              <p className="text-sm leading-relaxed opacity-90">
                &ldquo;Separating the persistent Cashier shift log from ephemeral Customer personas
                stopped context bleed across 60+ simulated evening orders.&rdquo;
              </p>
              <footer className="text-xs border-t pt-3" style={{ borderColor: 'rgba(51, 255, 102, 0.2)' }}>
                <div className="font-bold" style={{ color: 'var(--cd-primary)' }}>AXEL CHEN</div>
                <div style={{ color: 'var(--cd-muted)' }}>Staff AI Architect // Orbital Retail</div>
              </footer>
            </blockquote>

            <blockquote className="cd-neu-card rounded-[16px] p-6 flex flex-col justify-between gap-4">
              <p className="text-sm leading-relaxed opacity-90">
                &ldquo;Having the simulator live on an isolated /simsales cyberdeck kept our
                daily store interface clean while giving engineers full diagnostic visibility.&rdquo;
              </p>
              <footer className="text-xs border-t pt-3" style={{ borderColor: 'rgba(51, 255, 102, 0.2)' }}>
                <div className="font-bold" style={{ color: 'var(--cd-primary)' }}>NORA KOWALSKI</div>
                <div style={{ color: 'var(--cd-muted)' }}>Head of Store Operations // Pinta Net</div>
              </footer>
            </blockquote>
          </div>
        </section>

        {/* 5. PRICING SECTION (3 TIERS, HIGHLIGHT MIDDLE ONE) */}
        <section id="pricing" className="py-12 space-y-6">
          <div className="space-y-1">
            <div className="text-xs uppercase tracking-widest" style={{ color: 'var(--cd-muted)' }}>
              SANDBOX COMPUTE TIERS
            </div>
            <h2 className="text-2xl font-bold cd-glow-text" style={{ color: 'var(--cd-primary)' }}>
              DEPLOYMENT SPECIFICATIONS
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
            <div className="cd-neu-card rounded-[16px] p-6 flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <div className="text-xs uppercase tracking-widest" style={{ color: 'var(--cd-muted)' }}>
                  NODE_STARTER
                </div>
                <div className="text-3xl font-bold tabular-nums" style={{ color: 'var(--cd-text)' }}>
                  $0 <span className="text-xs font-normal opacity-75">/ local shift</span>
                </div>
                <ul className="space-y-2 text-xs opacity-90">
                  <li>&gt; Single counter POS simulation</li>
                  <li>&gt; Up to 1,000 PostgreSQL SKUs</li>
                  <li>&gt; Deterministic 50g scale engine</li>
                </ul>
              </div>
              <a
                href="#live-deck"
                className="h-10 rounded-[8px] cd-btn-ghost flex items-center justify-center text-xs font-bold uppercase"
              >
                Run Local Deck
              </a>
            </div>

            {/* Highlighted Middle Tier */}
            <div
              className="cd-neu-card rounded-[16px] p-6 flex flex-col justify-between gap-6 relative md:-translate-y-2"
              style={{
                border: '2px solid var(--cd-primary)',
                boxShadow: '0 0 36px rgba(51, 255, 102, 0.26)',
              }}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs uppercase tracking-widest font-bold" style={{ color: 'var(--cd-primary)' }}>
                    CYBER_PRO
                  </span>
                  <span
                    className="px-2 py-0.5 rounded-[4px] text-[10px] font-bold uppercase"
                    style={{ backgroundColor: 'var(--cd-primary)', color: '#050607' }}
                  >
                    Recommended
                  </span>
                </div>
                <div className="text-3xl font-bold tabular-nums cd-glow-text" style={{ color: 'var(--cd-primary)' }}>
                  $49 <span className="text-xs font-normal opacity-75">/ month</span>
                </div>
                <ul className="space-y-2 text-xs">
                  <li>&gt; Dual-Agent Gemini 4 live dialogue</li>
                  <li>&gt; Card decline &amp; stock-out chaos matrix</li>
                  <li>&gt; Automated invariant &amp; Z-report checks</li>
                  <li>&gt; Real-time shift memory compaction</li>
                </ul>
              </div>
              <button
                type="button"
                onClick={handleRunFourVisitBatch}
                className="h-11 rounded-[8px] cd-btn-primary flex items-center justify-center text-xs font-bold uppercase"
              >
                Activate Cyber Pro Batch
              </button>
            </div>

            <div className="cd-neu-card rounded-[16px] p-6 flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <div className="text-xs uppercase tracking-widest" style={{ color: 'var(--cd-muted)' }}>
                  SYNDICATE_CLUSTER
                </div>
                <div className="text-3xl font-bold tabular-nums" style={{ color: 'var(--cd-text)' }}>
                  $199 <span className="text-xs font-normal opacity-75">/ month</span>
                </div>
                <ul className="space-y-2 text-xs opacity-90">
                  <li>&gt; Multi-outlet Go / WebSocket fleet</li>
                  <li>&gt; Hardware payment terminal bridge</li>
                  <li>&gt; CI/CD regression persona suites</li>
                </ul>
              </div>
              <a
                href="#footer"
                className="h-10 rounded-[8px] cd-btn-ghost flex items-center justify-center text-xs font-bold uppercase"
              >
                Contact Systems Ops
              </a>
            </div>
          </div>
        </section>

        {/* 6. FINAL CTA SECTION */}
        <section className="py-12">
          <div
            className="cd-neu-card rounded-[16px] p-8 md:p-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6"
            style={{
              background: lightMode
                ? 'linear-gradient(135deg, #d8efe0 0%, #f4fbf6 100%)'
                : 'linear-gradient(135deg, #1d3a24 0%, #050607 100%)',
            }}
          >
            <div className="space-y-2 max-w-xl">
              <div className="text-xs uppercase tracking-widest font-bold" style={{ color: 'var(--cd-primary)' }}>
                STRESS-TEST EVERY COUNTER BEFORE OPENING
              </div>
              <h2 className="text-2xl font-bold cd-glow-text" style={{ color: 'var(--cd-primary)' }}>
                READY TO LAUNCH YOUR NEXT SIMULATED RETAIL DAY?
              </h2>
              <p className="text-sm opacity-90">
                Execute another 4-visit wave or inspect every Cashier tool call and signed terminal
                callback directly in the live deck above.
              </p>
            </div>

            <a
              href="#live-deck"
              onClick={(e) => {
                e.preventDefault();
                document.getElementById('live-deck')?.scrollIntoView({ behavior: 'smooth' });
                void handleStepSingleTurn();
              }}
              className="h-12 px-6 rounded-[8px] cd-btn-primary inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider shrink-0"
            >
              <Zap className="w-4 h-4" />
              <span>Execute Live Turn</span>
            </a>
          </div>
        </section>
      </main>

      {/* 7. FULL FOOTER */}
      <footer
        id="footer"
        className="border-t mt-8 py-10 text-xs"
        style={{
          borderColor: 'rgba(51, 255, 102, 0.25)',
          backgroundColor: lightMode ? 'rgba(216, 239, 224, 0.5)' : 'rgba(5, 6, 7, 0.95)',
        }}
      >
        <div className="max-w-7xl mx-auto px-4 md:px-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          <div className="space-y-2.5">
            <div className="font-bold text-sm" style={{ color: 'var(--cd-primary)' }}>
              CYBERDECK // NIGHT CITY
            </div>
            <p className="opacity-80 leading-relaxed">
              Isolated Two-Agent POS Simulator built for 50g weighted pricing validation, inventory
              integrity, and payment terminal callback verification.
            </p>
            <div className="pt-1 opacity-75">Copyright 2026 CYBERDECK // NIGHT CITY</div>
          </div>

          <div className="space-y-2">
            <div className="font-bold uppercase tracking-wider" style={{ color: 'var(--cd-primary)' }}>
              Navigation
            </div>
            <ul className="space-y-1.5 opacity-85">
              <li><a href="#live-deck" className="hover:underline cursor-pointer">Live Simulation Deck</a></li>
              <li><a href="#features" className="hover:underline cursor-pointer">Two-Agent Architecture</a></li>
              <li><a href="#testimonials" className="hover:underline cursor-pointer">Field Reports</a></li>
              <li><a href="#pricing" className="hover:underline cursor-pointer">Compute Tiers</a></li>
            </ul>
          </div>

          <div className="space-y-2">
            <div className="font-bold uppercase tracking-wider" style={{ color: 'var(--cd-primary)' }}>
              Legal &amp; SEO Index
            </div>
            <ul className="space-y-1.5 opacity-85">
              <li><a href="#privacy-policy" className="hover:underline cursor-pointer">Privacy Policy</a></li>
              <li><a href="#terms-of-use" className="hover:underline cursor-pointer">Terms of Use</a></li>
              <li><a href="#live-deck" className="hover:underline cursor-pointer">POS Terminal Callback Sandbox</a></li>
              <li><a href="#live-deck" className="hover:underline cursor-pointer">50g Weighted Catalog Engine</a></li>
            </ul>
          </div>

          <div className="space-y-3">
            <div className="font-bold uppercase tracking-wider" style={{ color: 'var(--cd-primary)' }}>
              Contact &amp; Uplinks
            </div>
            <div className="opacity-85">Contact: ops@cyberdeck-pos.io</div>
            <div className="flex items-center gap-3 pt-1">
              <a
                href="#top"
                aria-label="GitHub Repository"
                className="w-9 h-9 rounded-[8px] cd-btn-ghost flex items-center justify-center"
              >
                <Github className="w-4 h-4" />
              </a>
              <a
                href="#live-deck"
                aria-label="Terminal Console"
                className="w-9 h-9 rounded-[8px] cd-btn-ghost flex items-center justify-center"
              >
                <Terminal className="w-4 h-4" />
              </a>
              <a
                href="#features"
                aria-label="Global Network"
                className="w-9 h-9 rounded-[8px] cd-btn-ghost flex items-center justify-center"
              >
                <Globe className="w-4 h-4" />
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};
