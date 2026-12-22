import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Download,
  MessageSquare,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  INITIAL_PROGRESS_NOTES,
  MATRIX_COLS,
  MATRIX_ROWS,
  MATRIX_TOTAL_CELLS,
  PROGRESS_CELLS,
  PROGRESS_MODULES,
  type ProgressCell,
  type ProgressCellStatus,
  type ProgressNote,
  type ProgressNoteKind,
  type ProgressNotePriority,
  type ProgressNoteState,
} from '../data/progressCatalog.ts';

const STORAGE_KEY = 'pkk_docslib_progress_v1';

interface PersistedProgressState {
  statusOverrides: Record<number, ProgressCellStatus>;
  notes: ProgressNote[];
}

const STATUS_META: Record<
  ProgressCellStatus,
  {
    label: string;
    short: string;
    darkCell: string;
    lightCell: string;
    barColor: string;
    textDark: string;
    textLight: string;
  }
> = {
  done: {
    label: 'Реалізовано',
    short: 'Готово',
    darkCell: 'bg-[#22C55E]',
    lightCell: 'bg-[#16A34A]',
    barColor: '#22C55E',
    textDark: 'text-emerald-400',
    textLight: 'text-emerald-700',
  },
  partial: {
    label: 'Частково / потребує БД або API',
    short: 'Частково',
    darkCell: 'bg-[#F59E0B]',
    lightCell: 'bg-[#D97706]',
    barColor: '#F59E0B',
    textDark: 'text-amber-400',
    textLight: 'text-amber-700',
  },
  in_progress: {
    label: 'В роботі / перевірка',
    short: 'В роботі',
    darkCell: 'bg-[#8B6BFF]',
    lightCell: 'bg-[#7C3AED]',
    barColor: '#8B6BFF',
    textDark: 'text-[#B8A6FF]',
    textLight: 'text-violet-700',
  },
  planned: {
    label: 'Заплановано / не реалізовано',
    short: 'Заплановано',
    darkCell: 'bg-[#272A32]',
    lightCell: 'bg-[#E2E5EC]',
    barColor: '#4B5563',
    textDark: 'text-[#9A9FA9]',
    textLight: 'text-[#5B6270]',
  },
};

const NOTE_KIND_META: Record<ProgressNoteKind, { label: string; darkText: string; lightText: string }> = {
  todo: { label: 'Треба реалізувати', darkText: 'text-[#B8A6FF]', lightText: 'text-violet-700' },
  risk: { label: 'Ризик / баг', darkText: 'text-amber-400', lightText: 'text-amber-700' },
  comment: { label: 'Коментар', darkText: 'text-[#9A9FA9]', lightText: 'text-[#5B6270]' },
  done: { label: 'Виконано', darkText: 'text-emerald-400', lightText: 'text-emerald-700' },
};

const PRIORITY_LABEL: Record<ProgressNotePriority, string> = {
  high: 'Високий',
  medium: 'Середній',
  low: 'Низький',
};

const NOTE_STATE_LABEL: Record<ProgressNoteState, string> = {
  open: 'Відкрито',
  in_progress: 'В роботі',
  resolved: 'Виконано',
};

const VALID_CELL_STATUSES: ReadonlySet<string> = new Set([
  'done',
  'partial',
  'in_progress',
  'planned',
]);

function loadPersistedState(): PersistedProgressState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { statusOverrides: {}, notes: INITIAL_PROGRESS_NOTES };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedProgressState>;
    const cleanOverrides: Record<number, ProgressCellStatus> = {};
    if (parsed.statusOverrides && typeof parsed.statusOverrides === 'object') {
      for (const [k, v] of Object.entries(parsed.statusOverrides)) {
        const idx = Number(k);
        if (
          Number.isInteger(idx) &&
          idx >= 0 &&
          idx < MATRIX_TOTAL_CELLS &&
          typeof v === 'string' &&
          VALID_CELL_STATUSES.has(v)
        ) {
          cleanOverrides[idx] = v as ProgressCellStatus;
        }
      }
    }
    const notes = Array.isArray(parsed.notes) && parsed.notes.length > 0
      ? parsed.notes
      : INITIAL_PROGRESS_NOTES;
    return { statusOverrides: cleanOverrides, notes };
  } catch {
    return { statusOverrides: {}, notes: INITIAL_PROGRESS_NOTES };
  }
}

function formatDateShort(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
    return d.toLocaleDateString('uk-UA', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

interface ProjectProgressViewProps {
  lightMode: boolean;
  viewerName: string;
  onNavigateSlug: (slug: string) => void;
}

export const ProjectProgressView: React.FC<ProjectProgressViewProps> = ({
  lightMode,
  viewerName,
  onNavigateSlug,
}) => {
  const [statusOverrides, setStatusOverrides] = useState<Record<number, ProgressCellStatus>>(
    () => loadPersistedState().statusOverrides
  );
  const [notes, setNotes] = useState<ProgressNote[]>(() => loadPersistedState().notes);

  // Matrix interaction state
  const [matrixTab, setMatrixTab] = useState<'grid' | 'modules'>('grid');
  const [filterStatus, setFilterStatus] = useState<ProgressCellStatus | 'all'>('all');
  const [filterModule, setFilterModule] = useState<string>('all');
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  // Notes & comments state
  const [noteKindFilter, setNoteKindFilter] = useState<ProgressNoteKind | 'all'>('all');
  const [noteStateFilter, setNoteStateFilter] = useState<ProgressNoteState | 'all'>('all');
  const [noteModuleFilter, setNoteModuleFilter] = useState<string>('all');
  const [noteSearch, setNoteSearch] = useState('');
  const [composerOpen, setComposerOpen] = useState(false);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [draftKind, setDraftKind] = useState<ProgressNoteKind>('todo');
  const [draftPriority, setDraftPriority] = useState<ProgressNotePriority>('medium');
  const [draftModule, setDraftModule] = useState<string>('core');
  const [draftLinkedCell, setDraftLinkedCell] = useState<string>('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [openReplyNoteId, setOpenReplyNoteId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  // Persist locally
  useEffect(() => {
    try {
      const payload: PersistedProgressState = { statusOverrides, notes };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [statusOverrides, notes]);

  // Effective cells with user overrides applied
  const cells = useMemo<ProgressCell[]>(() => {
    return PROGRESS_CELLS.map((c) => {
      const override = statusOverrides[c.index];
      return override ? { ...c, status: override } : c;
    });
  }, [statusOverrides]);

  // Sort cells strictly by status color: done -> partial -> in_progress -> planned
  const sortedCells = useMemo<ProgressCell[]>(() => {
    const order: Record<ProgressCellStatus, number> = {
      done: 0,
      partial: 1,
      in_progress: 2,
      planned: 3,
    };
    return [...cells]
      .sort((a, b) => order[a.status] - order[b.status] || a.index - b.index)
      .map((cell, visualIdx) => ({
        ...cell,
        row: Math.floor(visualIdx / MATRIX_COLS) + 1,
        col: (visualIdx % MATRIX_COLS) + 1,
      }));
  }, [cells]);

  const sortedCellByIndex = useMemo(() => {
    const map = new Map<number, ProgressCell>();
    for (const c of sortedCells) map.set(c.index, c);
    return map;
  }, [sortedCells]);

  // Real computed statistics across all 1800 squares
  const stats = useMemo(() => {
    const counts: Record<ProgressCellStatus, number> = {
      done: 0,
      partial: 0,
      in_progress: 0,
      planned: 0,
    };
    for (const c of cells) counts[c.status]++;
    const total = cells.length;
    const strictPct = (counts.done / total) * 100;
    const effectivePct =
      ((counts.done + counts.in_progress * 0.65 + counts.partial * 0.5) / total) * 100;
    return {
      total,
      counts,
      strictPct,
      effectivePct,
      remaining: total - counts.done,
    };
  }, [cells]);

  const moduleStats = useMemo(() => {
    const byMod = new Map<
      string,
      { done: number; partial: number; in_progress: number; planned: number; total: number }
    >();
    for (const mod of PROGRESS_MODULES) {
      byMod.set(mod.id, { done: 0, partial: 0, in_progress: 0, planned: 0, total: 0 });
    }
    for (const c of cells) {
      const entry = byMod.get(c.moduleId);
      if (!entry) continue;
      entry[c.status]++;
      entry.total++;
    }
    return PROGRESS_MODULES.map((mod) => {
      const s = byMod.get(mod.id)!;
      const donePct = s.total > 0 ? (s.done / s.total) * 100 : 0;
      const effPct =
        s.total > 0 ? ((s.done + s.in_progress * 0.65 + s.partial * 0.5) / s.total) * 100 : 0;
      return {
        ...mod,
        counts: s,
        donePct,
        effPct,
      };
    });
  }, [cells]);

  const moduleNameMap = useMemo(
    () => new Map(PROGRESS_MODULES.map((m) => [m.id, m.shortName])),
    []
  );

  const activeCell = useMemo(() => {
    if (hoveredIndex !== null) return sortedCellByIndex.get(hoveredIndex) ?? null;
    if (selectedIndex !== null) return sortedCellByIndex.get(selectedIndex) ?? null;
    return null;
  }, [hoveredIndex, selectedIndex, sortedCellByIndex]);

  const selectedCell = selectedIndex !== null ? sortedCellByIndex.get(selectedIndex) ?? null : null;

  const filteredNotes = useMemo(() => {
    const q = noteSearch.trim().toLowerCase();
    return notes.filter((n) => {
      if (noteKindFilter !== 'all' && n.kind !== noteKindFilter) return false;
      if (noteStateFilter !== 'all' && n.state !== noteStateFilter) return false;
      if (noteModuleFilter !== 'all' && n.moduleId !== noteModuleFilter) return false;
      if (q) {
        const hay = `${n.title} ${n.body} ${n.sourceRef ?? ''} ${n.replies.map((r) => r.text).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [notes, noteKindFilter, noteStateFilter, noteModuleFilter, noteSearch]);

  const noteSummary = useMemo(() => {
    const openTodos = notes.filter((n) => n.state !== 'resolved' && (n.kind === 'todo' || n.kind === 'risk')).length;
    const highOpen = notes.filter((n) => n.state !== 'resolved' && n.priority === 'high').length;
    const totalReplies = notes.reduce((s, n) => s + n.replies.length, 0);
    return { total: notes.length, openTodos, highOpen, totalReplies };
  }, [notes]);

  const overrideCount = Object.keys(statusOverrides).length;

  const handleSetCellStatus = (index: number, nextStatus: ProgressCellStatus) => {
    const base = PROGRESS_CELLS[index];
    if (!base) return;
    setStatusOverrides((prev) => {
      const next = { ...prev };
      if (nextStatus === base.status) {
        delete next[index];
      } else {
        next[index] = nextStatus;
      }
      return next;
    });
  };

  const handleOpenComposerForCell = (cell: ProgressCell) => {
    setDraftModule(cell.moduleId);
    setDraftLinkedCell(String(cell.index + 1));
    setDraftKind(cell.status === 'done' ? 'comment' : 'todo');
    setDraftTitle(cell.title);
    setDraftBody(`Клітинка R${String(cell.row).padStart(2, '0')}·C${String(cell.col).padStart(2, '0')} (${cell.aspect}): `);
    setComposerOpen(true);
    const el = document.getElementById('progress-notes-section');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleCreateNote = (e: React.FormEvent) => {
    e.preventDefault();
    const title = draftTitle.trim();
    const body = draftBody.trim();
    if (!title || !body) return;
    const cellNum = draftLinkedCell.trim() ? Number(draftLinkedCell.trim()) : NaN;
    const linkedCellIndex =
      Number.isInteger(cellNum) && cellNum >= 1 && cellNum <= MATRIX_TOTAL_CELLS
        ? cellNum - 1
        : undefined;
    const newNote: ProgressNote = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      kind: draftKind,
      priority: draftPriority,
      state: draftKind === 'done' ? 'resolved' : 'open',
      moduleId: draftModule,
      title,
      body,
      author: viewerName || 'Користувач',
      createdAt: new Date().toISOString(),
      linkedCellIndex,
      sourceRef: linkedCellIndex !== undefined ? cells[linkedCellIndex]?.sourceRef : undefined,
      replies: [],
      userCreated: true,
    };
    setNotes((prev) => [newNote, ...prev]);
    setDraftTitle('');
    setDraftBody('');
    setDraftLinkedCell('');
    setComposerOpen(false);
  };

  const handleCycleNoteState = (noteId: string) => {
    setNotes((prev) =>
      prev.map((n) => {
        if (n.id !== noteId) return n;
        const order: ProgressNoteState[] = ['open', 'in_progress', 'resolved'];
        const nextState = order[(order.indexOf(n.state) + 1) % order.length];
        return { ...n, state: nextState };
      })
    );
  };

  const handleAddReply = (noteId: string) => {
    const text = (replyDrafts[noteId] ?? '').trim();
    if (!text) return;
    setNotes((prev) =>
      prev.map((n) =>
        n.id === noteId
          ? {
              ...n,
              replies: [
                ...n.replies,
                {
                  id: `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  author: viewerName || 'Користувач',
                  text,
                  createdAt: new Date().toISOString(),
                },
              ],
            }
          : n
      )
    );
    setReplyDrafts((prev) => ({ ...prev, [noteId]: '' }));
  };

  const handleDeleteNote = (noteId: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
    setConfirmDeleteId(null);
  };

  const handleResetLocal = () => {
    setStatusOverrides({});
    setNotes(INITIAL_PROGRESS_NOTES);
    setConfirmReset(false);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      project: 'POS/ERP Пивна Кают Компанія',
      matrix: {
        rows: MATRIX_ROWS,
        cols: MATRIX_COLS,
        totalCells: MATRIX_TOTAL_CELLS,
        counts: stats.counts,
        donePercent: Number(stats.strictPct.toFixed(1)),
        effectivePercent: Number(stats.effectivePct.toFixed(1)),
      },
      modules: moduleStats.map((m) => ({
        id: m.id,
        name: m.name,
        total: m.counts.total,
        done: m.counts.done,
        partial: m.counts.partial,
        in_progress: m.counts.in_progress,
        planned: m.counts.planned,
        donePercent: Number(m.donePct.toFixed(1)),
        effectivePercent: Number(m.effPct.toFixed(1)),
      })),
      overrides: statusOverrides,
      notes,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pkk-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const borderCol = lightMode ? 'border-[#E2E4E9]' : 'border-[#26282E]';
  const surfaceCard = lightMode ? 'bg-white border-[#E2E4E9]' : 'bg-[#151619] border-[#26282E]';
  const subtleBg = lightMode ? 'bg-[#F6F7F9]' : 'bg-[#1A1C21]';
  const textMain = lightMode ? 'text-[#111318]' : 'text-[#E7E8EA]';
  const textMuted = lightMode ? 'text-[#5B6270]' : 'text-[#9A9FA9]';
  const inputClass = lightMode
    ? 'bg-white border-[#DDE1E8] text-[#111318] placeholder:text-[#8A91A3]'
    : 'bg-[#111214] border-[#303238] text-[#E7E8EA] placeholder:text-[#6E7480]';

  return (
    <main className="flex-1 min-w-0 overflow-y-auto px-5 sm:px-8 lg:px-10 py-6 lg:py-8">
      <div className="max-w-[1260px] mx-auto space-y-8 pb-16">
        {/* Top Header */}
        <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-[680px]">
            <div className={`text-[12px] ${textMuted}`}>
              Knowledge Base · Аудит кодової бази · {MATRIX_ROWS} × {MATRIX_COLS} клітинок
            </div>
            <h1 className="text-[28px] sm:text-[34px] font-bold tracking-tight leading-tight text-balance">
              Прогрес проєкту та журнал реалізації
            </h1>
            <p className={`text-[14.5px] leading-relaxed ${textMuted}`}>
              Кожен квадратик відповідає окремій функції, перевірці або запланованому компоненту
              POS/ERP. Натисніть на клітинку, щоб змінити її статус або прив’язати коментар.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportJson}
              className={`px-3.5 py-2 rounded-lg border text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                lightMode
                  ? 'bg-white border-[#DDE1E8] text-[#111318] hover:bg-[#F3F4F6]'
                  : 'bg-[#1A1C21] border-[#303238] text-[#E7E8EA] hover:bg-[#23262D]'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Експорт JSON</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setComposerOpen(true);
                document.getElementById('progress-notes-section')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="px-4 py-2 rounded-lg bg-[#8B6BFF] hover:bg-[#7A56F8] text-white text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Новий запис</span>
            </button>
          </div>
        </header>

        {/* Clean Summary Metrics Row (single-level hairline divider, no nested card soup) */}
        <section
          className={`grid grid-cols-2 lg:grid-cols-4 border rounded-xl divide-y lg:divide-y-0 lg:divide-x ${surfaceCard} ${
            lightMode ? 'divide-[#E2E4E9]' : 'divide-[#26282E]'
          }`}
        >
          <div className="p-5 space-y-1">
            <div className={`text-[12px] ${textMuted}`}>Повністю готово</div>
            <div className="flex items-baseline gap-2">
              <span className="text-[32px] font-bold tracking-tight tabular-nums leading-none">
                {stats.strictPct.toFixed(1)}%
              </span>
              <span className={`text-[12px] font-mono tabular-nums ${textMuted}`}>
                {stats.counts.done}/{stats.total}
              </span>
            </div>
            <div className={`h-1.5 w-full rounded-full overflow-hidden mt-3 ${lightMode ? 'bg-[#E5E7EB]' : 'bg-[#26282E]'}`}>
              <div
                className="h-full bg-[#22C55E] transition-[width] duration-200"
                style={{ width: `${stats.strictPct}%` }}
              />
            </div>
          </div>

          <div className="p-5 space-y-1">
            <div className={`text-[12px] ${textMuted}`}>З урахуванням часткових</div>
            <div className="flex items-baseline gap-2">
              <span className="text-[32px] font-bold tracking-tight tabular-nums leading-none">
                {stats.effectivePct.toFixed(1)}%
              </span>
              <span className={`text-[12px] font-mono tabular-nums ${textMuted}`}>
                зваж.
              </span>
            </div>
            <div className={`h-1.5 w-full rounded-full overflow-hidden mt-3 flex ${lightMode ? 'bg-[#E5E7EB]' : 'bg-[#26282E]'}`}>
              <div className="h-full bg-[#22C55E]" style={{ width: `${(stats.counts.done / stats.total) * 100}%` }} />
              <div className="h-full bg-[#F59E0B]" style={{ width: `${(stats.counts.partial / stats.total) * 100}%` }} />
              <div className="h-full bg-[#8B6BFF]" style={{ width: `${(stats.counts.in_progress / stats.total) * 100}%` }} />
            </div>
          </div>

          <div className="p-5 space-y-1">
            <div className={`text-[12px] ${textMuted}`}>Ще не завершено</div>
            <div className="flex items-baseline gap-2">
              <span className="text-[32px] font-bold tracking-tight tabular-nums leading-none">
                {stats.remaining}
              </span>
              <span className={`text-[12px] tabular-nums ${textMuted}`}>
                ({((stats.remaining / stats.total) * 100).toFixed(1)}%)
              </span>
            </div>
            <div className={`text-[12px] tabular-nums pt-1.5 ${textMuted}`}>
              Частк. {stats.counts.partial} · В роботі {stats.counts.in_progress} · План {stats.counts.planned}
            </div>
          </div>

          <div className="p-5 space-y-1">
            <div className={`text-[12px] ${textMuted}`}>Записи та задачі</div>
            <div className="flex items-baseline gap-2">
              <span className="text-[32px] font-bold tracking-tight tabular-nums leading-none">
                {noteSummary.openTodos}
              </span>
              <span className={`text-[12px] tabular-nums ${textMuted}`}>
                відкритих з {noteSummary.total}
              </span>
            </div>
            <div className={`text-[12px] tabular-nums pt-1.5 ${textMuted}`}>
              Критичних: {noteSummary.highOpen} · Коментарів: {noteSummary.totalReplies}
            </div>
          </div>
        </section>

        {/* Main 30x60 Matrix Panel */}
        <section className={`rounded-xl border p-5 space-y-4 ${surfaceCard}`}>
          {/* Toolbar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className={`inline-flex p-1 rounded-lg ${subtleBg}`}>
                <button
                  type="button"
                  onClick={() => setMatrixTab('grid')}
                  className={`px-3 py-1.5 rounded-md text-[12.5px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
                    matrixTab === 'grid'
                      ? lightMode
                        ? 'bg-white text-[#111318] shadow-xs'
                        : 'bg-[#2A2D35] text-white'
                      : textMuted
                  }`}
                >
                  Матриця 30×60 ({MATRIX_TOTAL_CELLS})
                </button>
                <button
                  type="button"
                  onClick={() => setMatrixTab('modules')}
                  className={`px-3 py-1.5 rounded-md text-[12.5px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
                    matrixTab === 'modules'
                      ? lightMode
                        ? 'bg-white text-[#111318] shadow-xs'
                        : 'bg-[#2A2D35] text-white'
                      : textMuted
                  }`}
                >
                  По модулях ({PROGRESS_MODULES.length})
                </button>
              </div>

              {matrixTab === 'grid' && (
                <select
                  value={filterModule}
                  onChange={(e) => setFilterModule(e.target.value)}
                  aria-label="Фільтр за модулем"
                  className={`h-8 px-2.5 rounded-lg border text-[12.5px] cursor-pointer ${inputClass}`}
                >
                  <option value="all">Усі модулі (14)</option>
                  {moduleStats.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.shortName} · {m.donePct.toFixed(0)}% ({m.counts.total})
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Interactive Status Legend / Filter */}
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'done', 'partial', 'in_progress', 'planned'] as const).map((st) => {
                const active = filterStatus === st;
                const count = st === 'all' ? stats.total : stats.counts[st];
                const label = st === 'all' ? 'Усі' : STATUS_META[st].short;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setFilterStatus(st)}
                    className={`px-2.5 py-1 rounded-md text-[12px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                      active
                        ? lightMode
                          ? 'bg-[#111318] text-white font-medium'
                          : 'bg-[#E7E8EA] text-[#111214] font-medium'
                        : lightMode
                        ? 'text-[#5B6270] hover:bg-[#F3F4F6]'
                        : 'text-[#9A9FA9] hover:bg-[#1E2026]'
                    }`}
                  >
                    {st !== 'all' && (
                      <span
                        className={`w-2.5 h-2.5 rounded-[2px] shrink-0 ${
                          lightMode ? STATUS_META[st].lightCell : STATUS_META[st].darkCell
                        }`}
                      />
                    )}
                    <span>{label}</span>
                    <span className="font-mono tabular-nums opacity-75">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {matrixTab === 'grid' ? (
            <>
              {/* Live Hover / Focus Telemetry Line */}
              <div
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-[12.5px] flex flex-wrap items-center justify-between gap-2 ${subtleBg}`}
              >
                {activeCell ? (
                  <>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                      <span className="font-mono text-[11.5px] tabular-nums shrink-0">
                        R{String(activeCell.row).padStart(2, '0')}·C{String(activeCell.col).padStart(2, '0')}
                        {' · '}#{activeCell.index + 1}
                      </span>
                      <span aria-hidden="true" className={textMuted}>·</span>
                      <span className={`shrink-0 ${textMuted}`}>{activeCell.moduleShortName}</span>
                      <span aria-hidden="true" className={textMuted}>·</span>
                      <span className={`font-medium truncate ${textMain}`}>{activeCell.title}</span>
                      <span aria-hidden="true" className={textMuted}>·</span>
                      <span className={textMuted}>{activeCell.aspect}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`font-medium ${
                          lightMode
                            ? STATUS_META[activeCell.status].textLight
                            : STATUS_META[activeCell.status].textDark
                        }`}
                      >
                        {STATUS_META[activeCell.status].short}
                      </span>
                      <span className={`font-mono text-[11px] ${textMuted}`}>{activeCell.sourceRef}</span>
                    </div>
                  </>
                ) : (
                  <div className={`flex flex-wrap items-center justify-between w-full gap-2 ${textMuted}`}>
                    <span>
                      Наведіть курсор на будь-який квадратик для деталей або клікніть, щоб зафіксувати його та оновити статус.
                    </span>
                    {overrideCount > 0 && (
                      <span className="font-mono text-[11.5px] tabular-nums">
                        Локальних правок: {overrideCount}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Exact 30 x 60 Square Matrix (sorted by color, no horizontal scrollbar) */}
              <div className="overflow-hidden p-1.5 -m-1.5">
                <div
                  className="w-full"
                  onMouseLeave={() => setHoveredIndex(null)}
                >
                  <div
                    className="grid gap-[2px] sm:gap-[3px]"
                    style={{ gridTemplateColumns: `repeat(${MATRIX_COLS}, minmax(0, 1fr))` }}
                    role="grid"
                    aria-label="Матриця прогресу проєкту 30 на 60"
                  >
                    {sortedCells.map((cell) => {
                      const matchesStatus = filterStatus === 'all' || cell.status === filterStatus;
                      const matchesModule = filterModule === 'all' || cell.moduleId === filterModule;
                      const highlighted = matchesStatus && matchesModule;
                      const isSelected = selectedIndex === cell.index;
                      const isOverridden = statusOverrides[cell.index] !== undefined;
                      const colorClass = lightMode
                        ? STATUS_META[cell.status].lightCell
                        : STATUS_META[cell.status].darkCell;

                      return (
                        <button
                          key={cell.id}
                          type="button"
                          onMouseEnter={() => setHoveredIndex(cell.index)}
                          onFocus={() => setHoveredIndex(cell.index)}
                          onClick={() =>
                            setSelectedIndex((prev) => (prev === cell.index ? null : cell.index))
                          }
                          aria-label={`${cell.moduleShortName}: ${cell.title} (${cell.aspect}) — ${STATUS_META[cell.status].short}`}
                          className={`aspect-square w-full rounded-[2px] cursor-pointer transition-opacity duration-100 focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#8B6BFF] ${colorClass} ${
                            highlighted ? 'opacity-100 hover:scale-115 hover:z-10' : 'opacity-15'
                          } ${isSelected ? 'ring-2 ring-[#8B6BFF] ring-offset-0 scale-115 z-10' : ''} ${
                            isOverridden && !isSelected ? 'ring-1 ring-white/70' : ''
                          }`}
                        />
                      );
                    })}
                  </div>
                  <div className={`flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums mt-2.5 ${textMuted}`}>
                    <span>Початок: Готово (1–{stats.counts.done})</span>
                    <span>{MATRIX_ROWS} рядів × {MATRIX_COLS} колонок = {MATRIX_TOTAL_CELLS} механік</span>
                    <span>Порядок: Готово → Частково → В роботі → Заплановано</span>
                  </div>
                </div>
              </div>

              {/* Pinned Cell Inspector */}
              {selectedCell && (
                <div className={`pt-4 border-t ${borderCol} flex flex-col lg:flex-row lg:items-center justify-between gap-4`}>
                  <div className="space-y-1 max-w-[700px]">
                    <div className={`text-[12px] ${textMuted} flex flex-wrap items-center gap-x-2`}>
                      <span className="font-mono tabular-nums">
                        R{String(selectedCell.row).padStart(2, '0')}·C{String(selectedCell.col).padStart(2, '0')} (#{selectedCell.index + 1})
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{selectedCell.moduleName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{selectedCell.sourceRef}</span>
                    </div>
                    <h3 className="text-[16px] font-semibold">
                      {selectedCell.title} — <span className={`font-normal ${textMuted}`}>{selectedCell.aspect}</span>
                    </h3>
                    <p className={`text-[13px] leading-relaxed ${textMuted}`}>{selectedCell.detail}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <div className={`inline-flex p-1 rounded-lg ${subtleBg}`}>
                      {(['done', 'partial', 'in_progress', 'planned'] as const).map((st) => {
                        const active = selectedCell.status === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() => handleSetCellStatus(selectedCell.index, st)}
                            className={`px-2.5 py-1 rounded-md text-[12px] cursor-pointer whitespace-nowrap transition-colors ${
                              active
                                ? lightMode
                                  ? 'bg-white text-[#111318] font-medium shadow-xs'
                                  : 'bg-[#2B2E38] text-white font-medium'
                                : textMuted
                            }`}
                          >
                            {STATUS_META[st].short}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleOpenComposerForCell(selectedCell)}
                      className="px-3 py-1.5 rounded-lg bg-[#8B6BFF] hover:bg-[#7A56F8] text-white text-[12px] font-medium cursor-pointer whitespace-nowrap"
                    >
                      Додати запис
                    </button>

                    {selectedCell.docsSlug && (
                      <button
                        type="button"
                        onClick={() => onNavigateSlug(selectedCell.docsSlug!)}
                        className={`px-2.5 py-1.5 rounded-lg border text-[12px] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                          lightMode ? 'border-[#DDE1E8] hover:bg-[#F3F4F6]' : 'border-[#303238] hover:bg-[#23262D]'
                        }`}
                      >
                        <span>Док.</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setSelectedIndex(null)}
                      aria-label="Закрити інспектор"
                      className={`p-1.5 rounded-lg cursor-pointer ${textMuted} hover:opacity-100`}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Clean Module Breakdown Table */
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[740px]">
                <thead>
                  <tr className={`border-b text-[12px] ${borderCol} ${textMuted}`}>
                    <th className="py-2.5 pr-4 font-medium">Модуль</th>
                    <th className="py-2.5 px-3 font-medium">Прогрес</th>
                    <th className="py-2.5 px-3 font-medium text-right">Готово</th>
                    <th className="py-2.5 px-3 font-medium text-right">Частк.</th>
                    <th className="py-2.5 px-3 font-medium text-right">В роботі</th>
                    <th className="py-2.5 px-3 font-medium text-right">План</th>
                    <th className="py-2.5 pl-3 font-medium text-right">% готово</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${lightMode ? 'divide-[#ECEEF2]' : 'divide-[#22252C]'}`}>
                  {moduleStats.map((m) => (
                    <tr
                      key={m.id}
                      onClick={() => {
                        setFilterModule(m.id);
                        setMatrixTab('grid');
                      }}
                      className={`cursor-pointer transition-colors ${
                        lightMode ? 'hover:bg-[#F7F8FA]' : 'hover:bg-[#1A1C22]'
                      }`}
                    >
                      <td className="py-3 pr-4">
                        <div className="text-[13.5px] font-medium">{m.name}</div>
                        <div className={`text-[11.5px] font-mono ${textMuted}`}>{m.sourceRef}</div>
                      </td>
                      <td className="py-3 px-3 w-[220px]">
                        <div className={`h-2 w-full rounded-full overflow-hidden flex ${lightMode ? 'bg-[#E5E7EB]' : 'bg-[#272A32]'}`}>
                          <div className="h-full bg-[#22C55E]" style={{ width: `${(m.counts.done / m.counts.total) * 100}%` }} />
                          <div className="h-full bg-[#F59E0B]" style={{ width: `${(m.counts.partial / m.counts.total) * 100}%` }} />
                          <div className="h-full bg-[#8B6BFF]" style={{ width: `${(m.counts.in_progress / m.counts.total) * 100}%` }} />
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-[12.5px] tabular-nums">{m.counts.done}</td>
                      <td className="py-3 px-3 text-right font-mono text-[12.5px] tabular-nums text-amber-500">{m.counts.partial}</td>
                      <td className="py-3 px-3 text-right font-mono text-[12.5px] tabular-nums text-[#8B6BFF]">{m.counts.in_progress}</td>
                      <td className={`py-3 px-3 text-right font-mono text-[12.5px] tabular-nums ${textMuted}`}>{m.counts.planned}</td>
                      <td className="py-3 pl-3 text-right font-mono text-[13px] font-semibold tabular-nums">
                        {m.donePct.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Compact Module Strip (for quick visual comparison right beneath the matrix) */}
        {matrixTab === 'grid' && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[16px] font-semibold">Зріз по модулях</h2>
              {filterModule !== 'all' && (
                <button
                  type="button"
                  onClick={() => setFilterModule('all')}
                  className="text-[12px] text-[#8B6BFF] hover:underline cursor-pointer"
                >
                  Показати всі 14 модулів
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-6 gap-y-4">
              {moduleStats.map((m) => {
                const selected = filterModule === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setFilterModule(selected ? 'all' : m.id)}
                    className={`text-left py-2 border-b transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#8B6BFF]'
                        : lightMode
                        ? 'border-[#E2E4E9] hover:border-[#8B6BFF]/60'
                        : 'border-[#26282E] hover:border-[#8B6BFF]/60'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className={`text-[13px] font-medium truncate ${selected ? 'text-[#8B6BFF]' : textMain}`}>
                        {m.shortName}
                      </span>
                      <span className="font-mono text-[12px] font-semibold tabular-nums shrink-0">
                        {m.donePct.toFixed(0)}%
                      </span>
                    </div>
                    <div className={`h-1.5 w-full rounded-full overflow-hidden flex mt-2 ${lightMode ? 'bg-[#E5E7EB]' : 'bg-[#26282E]'}`}>
                      <div className="h-full bg-[#22C55E]" style={{ width: `${(m.counts.done / m.counts.total) * 100}%` }} />
                      <div className="h-full bg-[#F59E0B]" style={{ width: `${(m.counts.partial / m.counts.total) * 100}%` }} />
                      <div className="h-full bg-[#8B6BFF]" style={{ width: `${(m.counts.in_progress / m.counts.total) * 100}%` }} />
                    </div>
                    <div className={`text-[11px] font-mono tabular-nums mt-1.5 ${textMuted}`}>
                      {m.counts.done}/{m.counts.total} готово · {m.counts.planned} план
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Notes, Backlog & Comments Section */}
        <section id="progress-notes-section" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-[20px] font-bold tracking-tight">
                Записи та коментарі по проєкту
              </h2>
              <p className={`text-[13px] ${textMuted}`}>
                Реальний перелік того, що ще потрібно реалізувати, закрити або перевірити в PPKwebservice (без Нової Пошти та онлайн-доставки).
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className={`px-3 py-1.5 rounded-lg border text-[12px] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    lightMode
                      ? 'border-[#DDE1E8] text-[#5B6270] hover:bg-[#F3F4F6]'
                      : 'border-[#303238] text-[#9A9FA9] hover:bg-[#1D1F23]'
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Скинути правки</span>
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleResetLocal}
                    className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-[12px] font-medium cursor-pointer whitespace-nowrap"
                  >
                    Підтвердити скидання
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className={`px-2 py-1.5 rounded-lg text-[12px] cursor-pointer ${textMuted}`}
                  >
                    Ні
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => setComposerOpen((v) => !v)}
                className="px-3.5 py-1.5 rounded-lg bg-[#8B6BFF] hover:bg-[#7A56F8] text-white text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{composerOpen ? 'Сховати форму' : 'Додати запис'}</span>
              </button>
            </div>
          </div>

          {/* Note Composer */}
          {composerOpen && (
            <form
              onSubmit={handleCreateNote}
              className={`rounded-xl border p-4 space-y-3 ${surfaceCard}`}
            >
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <select
                  value={draftKind}
                  onChange={(e) => setDraftKind(e.target.value as ProgressNoteKind)}
                  className={`h-9 px-2.5 rounded-lg border text-[12.5px] ${inputClass}`}
                >
                  <option value="todo">Треба реалізувати</option>
                  <option value="risk">Ризик / баг</option>
                  <option value="comment">Коментар</option>
                  <option value="done">Виконано</option>
                </select>
                <select
                  value={draftPriority}
                  onChange={(e) => setDraftPriority(e.target.value as ProgressNotePriority)}
                  className={`h-9 px-2.5 rounded-lg border text-[12.5px] ${inputClass}`}
                >
                  <option value="high">Високий пріоритет</option>
                  <option value="medium">Середній пріоритет</option>
                  <option value="low">Низький пріоритет</option>
                </select>
                <select
                  value={draftModule}
                  onChange={(e) => setDraftModule(e.target.value)}
                  className={`h-9 px-2.5 rounded-lg border text-[12.5px] ${inputClass}`}
                >
                  {PROGRESS_MODULES.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.shortName}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={MATRIX_TOTAL_CELLS}
                  value={draftLinkedCell}
                  onChange={(e) => setDraftLinkedCell(e.target.value)}
                  placeholder="№ клітинки (1–1800)"
                  className={`h-9 px-3 rounded-lg border text-[12.5px] font-mono ${inputClass}`}
                />
              </div>

              <input
                type="text"
                required
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder="Коротка назва запису або задачі…"
                className={`w-full h-10 px-3 rounded-lg border text-[13.5px] ${inputClass}`}
              />
              <textarea
                required
                rows={3}
                value={draftBody}
                onChange={(e) => setDraftBody(e.target.value)}
                placeholder="Опишіть, що потрібно доробити, очікуваний результат або важливий коментар…"
                className={`w-full p-3 rounded-lg border text-[13px] resize-y ${inputClass}`}
              />

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setComposerOpen(false)}
                  className={`px-3.5 py-1.5 rounded-lg text-[12.5px] cursor-pointer ${textMuted}`}
                >
                  Скасувати
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-[#8B6BFF] hover:bg-[#7A56F8] text-white text-[12.5px] font-medium cursor-pointer"
                >
                  Зберегти запис
                </button>
              </div>
            </form>
          )}

          {/* Filters */}
          <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
            <div className={`flex-1 flex items-center gap-2 px-3 h-9 rounded-lg border ${inputClass}`}>
              <Search className={`w-3.5 h-3.5 shrink-0 ${textMuted}`} />
              <input
                type="text"
                value={noteSearch}
                onChange={(e) => setNoteSearch(e.target.value)}
                placeholder="Пошук по записах, файлах і коментарях…"
                className="flex-1 bg-transparent outline-none text-[13px]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className={`inline-flex p-1 rounded-lg ${subtleBg}`}>
                {(
                  [
                    ['all', 'Усі'],
                    ['todo', 'Зробити'],
                    ['risk', 'Ризики'],
                    ['comment', 'Коментарі'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setNoteKindFilter(val)}
                    className={`px-2.5 py-1 rounded-md text-[12px] cursor-pointer whitespace-nowrap ${
                      noteKindFilter === val
                        ? lightMode
                          ? 'bg-white text-[#111318] font-medium shadow-xs'
                          : 'bg-[#2A2D35] text-white font-medium'
                        : textMuted
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <select
                value={noteStateFilter}
                onChange={(e) => setNoteStateFilter(e.target.value as ProgressNoteState | 'all')}
                className={`h-9 px-2.5 rounded-lg border text-[12.5px] ${inputClass}`}
              >
                <option value="all">Усі статуси</option>
                <option value="open">Відкрито</option>
                <option value="in_progress">В роботі</option>
                <option value="resolved">Виконано</option>
              </select>

              <select
                value={noteModuleFilter}
                onChange={(e) => setNoteModuleFilter(e.target.value)}
                className={`h-9 px-2.5 rounded-lg border text-[12.5px] ${inputClass}`}
              >
                <option value="all">Усі модулі</option>
                {PROGRESS_MODULES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.shortName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Notes List */}
          {filteredNotes.length === 0 ? (
            <div className={`rounded-xl border p-8 text-center space-y-2 ${surfaceCard}`}>
              <p className={`text-[13.5px] ${textMuted}`}>Записів за цими фільтрами немає.</p>
              <button
                type="button"
                onClick={() => {
                  setNoteKindFilter('all');
                  setNoteStateFilter('all');
                  setNoteModuleFilter('all');
                  setNoteSearch('');
                }}
                className="text-[12.5px] text-[#8B6BFF] hover:underline cursor-pointer"
              >
                Скинути фільтри
              </button>
            </div>
          ) : (
            <div className={`rounded-xl border divide-y ${surfaceCard} ${lightMode ? 'divide-[#ECEEF2]' : 'divide-[#23262E]'}`}>
              {filteredNotes.map((note) => {
                const kindMeta = NOTE_KIND_META[note.kind];
                const isRepliesOpen = openReplyNoteId === note.id;
                const linkedCell =
                  note.linkedCellIndex !== undefined ? cells[note.linkedCellIndex] : undefined;

                return (
                  <article key={note.id} className="p-4 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className={`text-[12px] flex flex-wrap items-center gap-x-2 gap-y-0.5 ${textMuted}`}>
                          <span className={`font-medium ${lightMode ? kindMeta.lightText : kindMeta.darkText}`}>
                            {kindMeta.label}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{moduleNameMap.get(note.moduleId) ?? note.moduleId}</span>
                          <span aria-hidden="true">·</span>
                          <span>Пріоритет: {PRIORITY_LABEL[note.priority]}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{formatDateShort(note.createdAt)}</span>
                          {linkedCell && (
                            <>
                              <span aria-hidden="true">·</span>
                              <button
                                type="button"
                                onClick={() => {
                                  setMatrixTab('grid');
                                  setFilterModule('all');
                                  setFilterStatus('all');
                                  setSelectedIndex(linkedCell.index);
                                  window.scrollTo({ top: 0, behavior: 'smooth' });
                                }}
                                className="font-mono text-[#8B6BFF] hover:underline cursor-pointer tabular-nums"
                              >
                                #{linkedCell.index + 1} (R{String(linkedCell.row).padStart(2, '0')}·C{String(linkedCell.col).padStart(2, '0')})
                              </button>
                            </>
                          )}
                        </div>

                        <h3 className={`text-[15px] font-semibold leading-snug ${note.state === 'resolved' ? 'line-through opacity-70' : ''}`}>
                          {note.title}
                        </h3>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleCycleNoteState(note.id)}
                          title="Натисніть, щоб змінити статус"
                          className={`px-2.5 py-1 rounded-md text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                            note.state === 'resolved'
                              ? lightMode
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-emerald-500/15 text-emerald-400'
                              : note.state === 'in_progress'
                              ? lightMode
                                ? 'bg-violet-50 text-violet-700'
                                : 'bg-[#8B6BFF]/20 text-[#C7BAFF]'
                              : subtleBg + ' ' + textMuted
                          }`}
                        >
                          {note.state === 'resolved' && <Check className="w-3 h-3" />}
                          <span>{NOTE_STATE_LABEL[note.state]}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setOpenReplyNoteId(isRepliesOpen ? null : note.id)}
                          aria-label="Коментарі"
                          className={`px-2 py-1 rounded-md text-[12px] inline-flex items-center gap-1 cursor-pointer ${textMuted} ${
                            lightMode ? 'hover:bg-[#F3F4F6]' : 'hover:bg-[#1E2026]'
                          }`}
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span className="font-mono tabular-nums">{note.replies.length}</span>
                        </button>

                        {note.userCreated && (
                          confirmDeleteId === note.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDeleteNote(note.id)}
                                className="px-2 py-1 rounded-md bg-red-600 text-white text-[11.5px] font-medium cursor-pointer"
                              >
                                Видалити
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className={`px-1.5 py-1 text-[11.5px] cursor-pointer ${textMuted}`}
                              >
                                Ні
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(note.id)}
                              aria-label="Видалити запис"
                              className={`p-1.5 rounded-md cursor-pointer ${textMuted} hover:text-red-500`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}
                      </div>
                    </div>

                    <p className={`text-[13.5px] leading-relaxed ${textMuted}`}>{note.body}</p>

                    <div className={`text-[11.5px] flex flex-wrap items-center gap-x-2 ${textMuted}`}>
                      <span>Автор: {note.author}</span>
                      {note.sourceRef && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{note.sourceRef}</span>
                        </>
                      )}
                    </div>

                    {/* Replies thread */}
                    {(isRepliesOpen || note.replies.length > 0) && (
                      <div className={`pt-2.5 mt-2 border-t space-y-2 ${lightMode ? 'border-[#ECEEF2]' : 'border-[#22252C]'}`}>
                        {note.replies.map((rep) => (
                          <div key={rep.id} className="pl-3 space-y-0.5 text-[12.5px]">
                            <div className={`text-[11.5px] ${textMuted}`}>
                              <span className={`font-medium ${textMain}`}>{rep.author}</span>
                              {' · '}
                              <span className="font-mono tabular-nums">{formatDateShort(rep.createdAt)}</span>
                            </div>
                            <p className={textMuted}>{rep.text}</p>
                          </div>
                        ))}
                        {isRepliesOpen && (
                          <div className="flex items-center gap-2 pt-1">
                            <input
                              type="text"
                              value={replyDrafts[note.id] ?? ''}
                              onChange={(e) =>
                                setReplyDrafts((prev) => ({ ...prev, [note.id]: e.target.value }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAddReply(note.id);
                                }
                              }}
                              placeholder="Написати коментар…"
                              className={`flex-1 h-8 px-3 rounded-lg border text-[12.5px] ${inputClass}`}
                            />
                            <button
                              type="button"
                              onClick={() => handleAddReply(note.id)}
                              className="px-3 h-8 rounded-lg bg-[#8B6BFF] hover:bg-[#7A56F8] text-white text-[12px] font-medium cursor-pointer whitespace-nowrap"
                            >
                              Додати
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
};
