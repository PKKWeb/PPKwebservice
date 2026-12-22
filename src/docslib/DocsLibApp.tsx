import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  Filter,
  LayoutGrid,
  Lock,
  LogOut,
  Menu,
  Moon,
  Network,
  RotateCcw,
  Search,
  ShieldAlert,
  Sun,
  Tag,
  X,
} from 'lucide-react';
import { logoutSession } from '../../security/clientAuth.ts';
import {
  DocsLibApiError,
  fetchDocBySlug,
  fetchDocsBootstrap,
  fetchDocsGraph,
  searchDocs,
  type DocDetailPayload,
} from './DocsLibApi.ts';
import { CommandPalette } from './components/CommandPalette.tsx';
import { GraphCanvas } from './components/GraphCanvas.tsx';
import { ProjectProgressView } from './components/ProjectProgressView.tsx';
import {
  extractTocFromMarkdown,
  MarkdownRenderer,
} from './components/MarkdownRenderer.tsx';
import type {
  DocsBootstrapPayload,
  DocumentationStatus,
  DocTreeNode,
  GraphNode,
  GraphPayload,
  SearchHit,
} from './types.ts';
import { buildLoginRedirectUrl } from './utils/safeReturnUrl.ts';

const THEME_KEY = 'pkk_docslib_theme';

const STATUS_META: Record<
  DocumentationStatus,
  { label: string; darkClass: string; lightClass: string; dot: string }
> = {
  verified: {
    label: 'Перевірено в коді',
    darkClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    lightClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dot: '#22C55E',
  },
  needs_verification: {
    label: 'Потребує перевірки',
    darkClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    lightClass: 'bg-amber-50 text-amber-800 border-amber-200',
    dot: '#F59E0B',
  },
  draft: {
    label: 'Чернетка',
    darkClass: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
    lightClass: 'bg-slate-100 text-slate-700 border-slate-200',
    dot: '#94A3B8',
  },
  planned: {
    label: 'Заплановано',
    darkClass: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
    lightClass: 'bg-violet-50 text-violet-700 border-violet-200',
    dot: '#A995FF',
  },
  deprecated: {
    label: 'Застаріло',
    darkClass: 'bg-red-500/15 text-red-300 border-red-500/30',
    lightClass: 'bg-red-50 text-red-700 border-red-200',
    dot: '#EF4444',
  },
};

type ParsedRoute =
  | { view: 'doc'; slug: string }
  | { view: 'graph'; focus?: string }
  | { view: 'search'; q: string }
  | { view: 'progress' };

function parseDocsRoute(pathname: string, search: string): ParsedRoute {
  const clean = pathname.replace(/\/+$/, '') || '/docslib';
  const qs = new URLSearchParams(search);
  if (clean === '/docslib/graph') {
    const focus = qs.get('focus')?.trim() || undefined;
    return { view: 'graph', focus };
  }
  if (clean === '/docslib/progress') {
    return { view: 'progress' };
  }
  if (clean === '/docslib/search') {
    return { view: 'search', q: qs.get('q') ?? '' };
  }
  if (clean === '/docslib') {
    return { view: 'doc', slug: 'overview' };
  }
  const rest = clean.startsWith('/docslib/') ? clean.slice('/docslib/'.length) : 'overview';
  const slug = decodeURIComponent(rest.split('/')[0] || 'overview');
  return { view: 'doc', slug };
}

export const DocsLibApp: React.FC = () => {
  const [lightMode, setLightMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_KEY) === 'light';
    } catch {
      return false;
    }
  });

  const [route, setRoute] = useState<ParsedRoute>(() =>
    parseDocsRoute(window.location.pathname, window.location.search)
  );
  const [bootstrap, setBootstrap] = useState<DocsBootstrapPayload | null>(null);
  const [authRedirecting, setAuthRedirecting] = useState(false);
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);

  const [docDetail, setDocDetail] = useState<DocDetailPayload | null>(null);
  const [docError, setDocError] = useState<{ status: number; message: string } | null>(null);
  const [docLoading, setDocLoading] = useState(false);
  const [miniGraph, setMiniGraph] = useState<GraphPayload | null>(null);

  // Global graph state
  const [globalGraph, setGlobalGraph] = useState<GraphPayload | null>(null);
  const [graphSelectedNode, setGraphSelectedNode] = useState<GraphNode | null>(null);
  const [graphFilterTypes, setGraphFilterTypes] = useState<string[]>([]);
  const [graphFilterRelations, setGraphFilterRelations] = useState<string[]>([]);
  const [graphFilterStatus, setGraphFilterStatus] = useState<string>('all');
  const [graphFilterModule, setGraphFilterModule] = useState<string>('all');
  const [graphIncludeOrphans, setGraphIncludeOrphans] = useState<boolean>(true);
  const [graphShowLabels, setGraphShowLabels] = useState<boolean>(true);
  const [graphDepth, setGraphDepth] = useState<number>(0); // 0 = all
  const [graphLayoutSeed, setGraphLayoutSeed] = useState<number>(0);

  // Search view state
  const [searchInput, setSearchInput] = useState<string>(() =>
    route.view === 'search' ? route.q : ''
  );
  const [searchTypeFilter, setSearchTypeFilter] = useState<string>('all');
  const [searchStatusFilter, setSearchStatusFilter] = useState<string>('all');
  const [searchHits, setSearchHits] = useState<SearchHit[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);

  // UI chrome state
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({
    'group-start': true,
    'group-pos': true,
    'group-finance': true,
    'group-security': true,
  });
  const [activeHeadingId, setActiveHeadingId] = useState<string>('');
  const [recentSlugs, setRecentSlugs] = useState<string[]>([]);
  const mainScrollRef = useRef<HTMLDivElement | null>(null);

  // Theme persistence
  useEffect(() => {
    try {
      localStorage.setItem(THEME_KEY, lightMode ? 'light' : 'dark');
    } catch {
      // Ignore storage errors
    }
  }, [lightMode]);

  // Document title & robots meta protection client-side too
  useEffect(() => {
    document.title = 'Knowledge Base · Пивна Кают Компанія';
    let robots = document.querySelector('meta[name="robots"]') as HTMLMetaElement | null;
    if (!robots) {
      robots = document.createElement('meta');
      robots.name = 'robots';
      document.head.appendChild(robots);
    }
    robots.content = 'noindex, nofollow';
  }, []);

  const redirectToLogin = useCallback(() => {
    setAuthRedirecting(true);
    const target = `${window.location.pathname}${window.location.search}`;
    window.location.replace(buildLoginRedirectUrl(target));
  }, []);

  const navigate = useCallback((to: string) => {
    window.history.pushState({}, '', to);
    const parsed = parseDocsRoute(
      to.split('?')[0],
      to.includes('?') ? `?${to.split('?')[1]}` : ''
    );
    setRoute(parsed);
    if (parsed.view === 'search') {
      setSearchInput(parsed.q);
    }
    setMobileDrawerOpen(false);
    mainScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const navigateSlug = useCallback(
    (slug: string) => navigate(`/docslib/${encodeURIComponent(slug)}`),
    [navigate]
  );

  useEffect(() => {
    const onPop = () => {
      const parsed = parseDocsRoute(window.location.pathname, window.location.search);
      setRoute(parsed);
      if (parsed.view === 'search') setSearchInput(parsed.q);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Keyboard shortcuts: Ctrl/Cmd+K or Alt+K for palette, Esc close
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;
      if ((e.ctrlKey || e.metaKey || e.altKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (e.key === 'Escape' && !isEditable) {
        setPaletteOpen(false);
        setMobileDrawerOpen(false);
        setGraphSelectedNode(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Bootstrap auth + tree
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await fetchDocsBootstrap();
        if (cancelled) return;
        setBootstrap(data);
        setRecentSlugs(data.recentIds);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof DocsLibApiError && err.status === 401) {
          redirectToLogin();
          return;
        }
        setBootstrapError(
          err instanceof Error ? err.message : 'Не вдалося завантажити базу знань.'
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [redirectToLogin]);

  // Load doc view & mini local graph
  useEffect(() => {
    if (!bootstrap || route.view !== 'doc') return;
    let cancelled = false;
    setDocLoading(true);
    setDocError(null);
    (async () => {
      try {
        const [detail, mini] = await Promise.all([
          fetchDocBySlug(route.slug),
          fetchDocsGraph({ focus: route.slug, depth: 1, includeOrphans: true }),
        ]);
        if (cancelled) return;
        setDocDetail(detail);
        setMiniGraph(mini);
        setRecentSlugs((prev) => [
          detail.object.slug,
          ...prev.filter((s) => s !== detail.object.slug),
        ].slice(0, 6));
      } catch (err) {
        if (cancelled) return;
        if (err instanceof DocsLibApiError && err.status === 401) {
          redirectToLogin();
          return;
        }
        setDocDetail(null);
        setMiniGraph(null);
        setDocError({
          status: err instanceof DocsLibApiError ? err.status : 500,
          message: err instanceof Error ? err.message : 'Помилка завантаження документа.',
        });
      } finally {
        if (!cancelled) setDocLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bootstrap, route, redirectToLogin]);

  // Load global graph
  useEffect(() => {
    if (!bootstrap || route.view !== 'graph') return;
    let cancelled = false;
    (async () => {
      try {
        const data = await fetchDocsGraph({
          focus: route.focus,
          depth: route.focus && graphDepth > 0 ? graphDepth : undefined,
          types: graphFilterTypes,
          relations: graphFilterRelations,
          status: graphFilterStatus,
          module: graphFilterModule,
          includeOrphans: graphIncludeOrphans,
        });
        if (cancelled) return;
        setGlobalGraph(data);
        if (route.focus) {
          const found = data.nodes.find((n) => n.id === route.focus || n.slug === route.focus);
          if (found) setGraphSelectedNode(found);
        }
      } catch (err) {
        if (err instanceof DocsLibApiError && err.status === 401) {
          redirectToLogin();
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    bootstrap,
    route,
    graphDepth,
    graphFilterTypes,
    graphFilterRelations,
    graphFilterStatus,
    graphFilterModule,
    graphIncludeOrphans,
    redirectToLogin,
  ]);

  // Load search results
  useEffect(() => {
    if (!bootstrap || route.view !== 'search') return;
    let cancelled = false;
    setSearchLoading(true);
    (async () => {
      try {
        const res = await searchDocs(route.q, {
          type: searchTypeFilter,
          status: searchStatusFilter,
        });
        if (!cancelled) setSearchHits(res.hits);
      } catch (err) {
        if (err instanceof DocsLibApiError && err.status === 401) {
          redirectToLogin();
        }
      } finally {
        if (!cancelled) setSearchLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bootstrap, route, searchTypeFilter, searchStatusFilter, redirectToLogin]);

  const typeMap = useMemo(
    () => new Map((bootstrap?.objectTypes ?? []).map((t) => [t.id, t])),
    [bootstrap]
  );

  const flatDocsMap = useMemo(() => {
    const map = new Map<string, DocTreeNode>();
    const walk = (nodes: DocTreeNode[]) => {
      for (const n of nodes) {
        if (n.slug) map.set(n.slug, n);
        if (n.children) walk(n.children);
      }
    };
    if (bootstrap?.tree) walk(bootstrap.tree);
    return map;
  }, [bootstrap]);

  const tocItems = useMemo(
    () => (docDetail ? extractTocFromMarkdown(docDetail.object.body) : []),
    [docDetail]
  );

  // Scroll-spy for TOC
  useEffect(() => {
    const container = mainScrollRef.current;
    if (!container || route.view !== 'doc' || tocItems.length === 0) return;
    const onScroll = () => {
      let current = tocItems[0]?.id ?? '';
      for (const item of tocItems) {
        const el = document.getElementById(item.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= 140) current = item.id;
      }
      setActiveHeadingId(current);
    };
    onScroll();
    container.addEventListener('scroll', onScroll, { passive: true });
    return () => container.removeEventListener('scroll', onScroll);
  }, [route.view, tocItems]);

  const handleLogout = async () => {
    try {
      await logoutSession();
    } catch {
      // Ignore network errors, force redirect
    }
    redirectToLogin();
  };

  if (authRedirecting) {
    return (
      <div className="min-h-screen bg-[#111214] text-[#E7E8EA] flex items-center justify-center text-sm">
        Перенаправлення на вхід у POS-систему…
      </div>
    );
  }

  if (bootstrapError) {
    return (
      <div className="min-h-screen bg-[#111214] text-[#E7E8EA] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-[#303238] bg-[#151619] p-6 text-center space-y-3">
          <ShieldAlert className="w-8 h-8 text-amber-400 mx-auto" />
          <h1 className="text-lg font-semibold">Не вдалося відкрити базу знань</h1>
          <p className="text-sm text-[#9A9FA9]">{bootstrapError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-lg bg-[#8B6BFF] text-white text-sm font-medium cursor-pointer"
          >
            Спробувати ще раз
          </button>
        </div>
      </div>
    );
  }

  if (!bootstrap) {
    return (
      <div
        className={`min-h-screen flex items-center justify-center text-sm ${
          lightMode ? 'bg-[#F6F7F9] text-[#4B5563]' : 'bg-[#111214] text-[#9A9FA9]'
        }`}
      >
        Перевірка доступу та завантаження бази знань…
      </div>
    );
  }

  const surfaceBg = lightMode ? 'bg-[#FFFFFF]' : 'bg-[#111214]';
  const panelBg = lightMode ? 'bg-[#F6F7F9] border-[#E2E4E9]' : 'bg-[#151619] border-[#26282E]';
  const cardBg = lightMode ? 'bg-white border-[#E2E4E9]' : 'bg-[#1A1C21] border-[#303238]';
  const textMain = lightMode ? 'text-[#111318]' : 'text-[#E7E8EA]';
  const textMuted = lightMode ? 'text-[#5B6270]' : 'text-[#9A9FA9]';

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Brand */}
      <div className={`px-4 py-3.5 border-b ${lightMode ? 'border-[#E2E4E9]' : 'border-[#26282E]'}`}>
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('/docslib')}
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
          >
            <div className="w-7 h-7 rounded-lg bg-[#8B6BFF] text-white flex items-center justify-center font-bold text-xs shrink-0">
              ПК
            </div>
            <div className="min-w-0">
              <div className={`text-[13px] font-semibold truncate ${textMain}`}>
                Пивна Кают Компанія
              </div>
              <div className="text-[11px] text-[#8B6BFF] font-medium truncate">
                Knowledge Base
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(false)}
            className="lg:hidden p-1 rounded-md text-[#8E939E] hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className={`mt-3 w-full px-3 py-2 rounded-lg border flex items-center justify-between text-[12.5px] transition-colors cursor-pointer ${
            lightMode
              ? 'bg-white border-[#DDE1E8] text-[#5B6270] hover:border-[#8B6BFF]'
              : 'bg-[#111214] border-[#303238] text-[#8E939E] hover:border-[#8B6BFF]/60'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            <Search className="w-3.5 h-3.5" />
            <span>Пошук…</span>
          </span>
          <kbd className="text-[10.5px] font-mono opacity-75">Ctrl+K</kbd>
        </button>

        <button
          type="button"
          onClick={() => navigate('/docslib/graph')}
          className={`mt-2 w-full px-3 py-2 rounded-lg text-[12.5px] font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer ${
            route.view === 'graph'
              ? 'bg-[#8B6BFF] text-white'
              : lightMode
              ? 'bg-[#EEF0F4] text-[#353A45] hover:bg-[#E4E7EE]'
              : 'bg-[#1D1F23] text-[#E7E8EA] hover:bg-[#262930]'
          }`}
        >
          <Network className="w-3.5 h-3.5" />
          <span>Увесь граф знань</span>
        </button>

        <button
          type="button"
          onClick={() => navigate('/docslib/progress')}
          className={`mt-1.5 w-full px-3 py-2 rounded-lg text-[12.5px] font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer ${
            route.view === 'progress'
              ? 'bg-[#8B6BFF] text-white'
              : lightMode
              ? 'bg-[#EEF0F4] text-[#353A45] hover:bg-[#E4E7EE]'
              : 'bg-[#1D1F23] text-[#E7E8EA] hover:bg-[#262930]'
          }`}
        >
          <LayoutGrid className="w-3.5 h-3.5" />
          <span>Прогрес проєкту</span>
        </button>
      </div>

      {/* Tree */}
      <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-3">
        {bootstrap.tree.map((group) => {
          const isOpen = expandedGroups[group.id] !== false;
          return (
            <div key={group.id}>
              <button
                type="button"
                onClick={() =>
                  setExpandedGroups((prev) => ({ ...prev, [group.id]: !isOpen }))
                }
                className={`w-full px-2 py-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider cursor-pointer ${textMuted}`}
              >
                {isOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                <span className="truncate">{group.label}</span>
              </button>
              {isOpen && group.children && (
                <div className="mt-1 space-y-0.5 pl-1.5">
                  {group.children.map((node) => {
                    const active = route.view === 'doc' && route.slug === node.slug;
                    const typeColor = node.objectType
                      ? typeMap.get(node.objectType)?.color ?? '#8B6BFF'
                      : '#8B6BFF';
                    return (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => node.slug && navigateSlug(node.slug)}
                        className={`w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-[13px] text-left transition-colors cursor-pointer ${
                          active
                            ? lightMode
                              ? 'bg-[#EDE9FE] text-[#4C1D95] font-semibold'
                              : 'bg-[#221D33] text-[#C7BAFF] font-medium'
                            : lightMode
                            ? 'text-[#353A45] hover:bg-[#EAECEF]'
                            : 'text-[#C4C7CE] hover:bg-[#1D1F23] hover:text-white'
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: typeColor }}
                        />
                        <span className="truncate">{node.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {/* Recent */}
        {recentSlugs.length > 0 && (
          <div className={`pt-3 mt-2 border-t ${lightMode ? 'border-[#E2E4E9]' : 'border-[#26282E]'}`}>
            <div className={`px-2 mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider ${textMuted}`}>
              <Clock className="w-3 h-3" />
              <span>Нещодавні</span>
            </div>
            <div className="space-y-0.5 pl-1.5">
              {recentSlugs.slice(0, 4).map((slug) => {
                const node = flatDocsMap.get(slug);
                if (!node) return null;
                return (
                  <button
                    key={slug}
                    type="button"
                    onClick={() => navigateSlug(slug)}
                    className={`w-full px-2.5 py-1 rounded-md text-[12px] text-left truncate cursor-pointer ${
                      lightMode
                        ? 'text-[#5B6270] hover:bg-[#EAECEF]'
                        : 'text-[#9A9FA9] hover:bg-[#1D1F23] hover:text-[#E7E8EA]'
                    }`}
                  >
                    {node.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Footer user / actions */}
      <div className={`p-3 border-t space-y-2 ${lightMode ? 'border-[#E2E4E9]' : 'border-[#26282E]'}`}>
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <div className={`text-[12.5px] font-medium truncate ${textMain}`}>
              {bootstrap.viewer.displayName}
            </div>
            <div className="text-[11px] text-[#8B6BFF] truncate">
              {bootstrap.viewer.classLabel} · {bootstrap.totalObjects} док.
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLightMode((v) => !v)}
            title={lightMode ? 'Темна тема' : 'Світла тема'}
            className={`p-1.5 rounded-lg border cursor-pointer ${
              lightMode
                ? 'bg-white border-[#DDE1E8] text-[#353A45] hover:bg-[#F3F4F6]'
                : 'bg-[#1D1F23] border-[#303238] text-[#D4D6DC] hover:bg-[#272A32]'
            }`}
          >
            {lightMode ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <a
            href="/"
            className={`flex-1 px-2.5 py-1.5 rounded-lg border text-[12px] font-medium inline-flex items-center justify-center gap-1.5 ${
              lightMode
                ? 'bg-white border-[#DDE1E8] text-[#353A45] hover:bg-[#F3F4F6]'
                : 'bg-[#1D1F23] border-[#303238] text-[#D4D6DC] hover:bg-[#272A32]'
            }`}
          >
            <ArrowLeft className="w-3 h-3" />
            <span>До POS</span>
          </a>
          <button
            type="button"
            onClick={() => void handleLogout()}
            title="Вийти із системи"
            className={`px-2.5 py-1.5 rounded-lg border text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer ${
              lightMode
                ? 'bg-white border-[#DDE1E8] text-red-600 hover:bg-red-50'
                : 'bg-[#1D1F23] border-[#303238] text-red-400 hover:bg-red-500/10'
            }`}
          >
            <LogOut className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );

  const uniqueModules = ['core', 'frontend', 'backend', 'database', 'security', 'pos', 'discounts', 'finance', 'vault', 'chats', 'ai', 'simsales', 'ops', 'qa'];

  return (
    <div className={`h-screen w-screen overflow-hidden flex ${surfaceBg} ${textMain}`}>
      {/* Desktop Left Sidebar */}
      <aside className={`hidden lg:flex w-[268px] shrink-0 flex-col border-r ${panelBg}`}>
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileDrawerOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden flex bg-black/60 backdrop-blur-xs"
          onClick={() => setMobileDrawerOpen(false)}
        >
          <aside
            className={`w-[280px] max-w-[85vw] h-full border-r ${panelBg}`}
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden">
        {/* Top bar (mobile & quick nav) */}
        <header
          className={`lg:hidden h-12 px-3 border-b flex items-center justify-between gap-2 shrink-0 ${panelBg}`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="Відкрити меню"
              className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <span className="text-[13.5px] font-semibold truncate">
              {route.view === 'graph'
                ? 'Граф знань'
                : route.view === 'progress'
                ? 'Прогрес проєкту'
                : route.view === 'search'
                ? 'Пошук'
                : docDetail?.object.title ?? 'Knowledge Base'}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Пошук"
              className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => navigate('/docslib/progress')}
              aria-label="Прогрес проєкту"
              className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => navigate('/docslib/graph')}
              aria-label="Граф знань"
              className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
            >
              <Network className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* ROUTE: DOC READER */}
        {route.view === 'doc' && (
          <div className="flex-1 min-h-0 flex overflow-hidden">
            <main ref={mainScrollRef} className="flex-1 min-w-0 overflow-y-auto px-5 sm:px-8 lg:px-12 py-6 lg:py-8">
              <div className="max-w-[780px] mx-auto">
                {docLoading && (
                  <div className={`py-16 text-center text-sm ${textMuted}`}>Завантаження документа…</div>
                )}

                {!docLoading && docError && (
                  <div className={`my-10 rounded-2xl border p-8 text-center space-y-3 ${cardBg}`}>
                    {docError.status === 403 ? (
                      <Lock className="w-8 h-8 text-amber-400 mx-auto" />
                    ) : (
                      <FileText className="w-8 h-8 text-[#8B6BFF] mx-auto" />
                    )}
                    <h1 className="text-lg font-semibold">
                      {docError.status === 403 ? 'Доступ обмежено' : 'Документ не знайдено'}
                    </h1>
                    <p className={`text-sm ${textMuted}`}>{docError.message}</p>
                    <button
                      type="button"
                      onClick={() => navigateSlug('overview')}
                      className="mt-2 px-4 py-2 rounded-lg bg-[#8B6BFF] text-white text-sm font-medium cursor-pointer"
                    >
                      Повернутись до огляду
                    </button>
                  </div>
                )}

                {!docLoading && docDetail && (
                  <>
                    {/* Breadcrumbs */}
                    <nav className={`flex items-center gap-1.5 text-[12px] mb-4 ${textMuted}`}>
                      <button
                        type="button"
                        onClick={() => navigateSlug('overview')}
                        className="hover:text-[#A995FF] cursor-pointer"
                      >
                        Knowledge Base
                      </button>
                      <span>/</span>
                      <span>{docDetail.object.module}</span>
                      <span>/</span>
                      <span className={textMain}>{docDetail.object.slug}</span>
                    </nav>

                    {/* Title & Summary */}
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11.5px] font-medium border"
                          style={{
                            borderColor: `${typeMap.get(docDetail.object.objectType)?.color ?? '#8B6BFF'}55`,
                            color: typeMap.get(docDetail.object.objectType)?.color ?? '#A995FF',
                          }}
                        >
                          {typeMap.get(docDetail.object.objectType)?.label ?? docDetail.object.objectType}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11.5px] font-medium border ${
                            lightMode
                              ? STATUS_META[docDetail.object.status].lightClass
                              : STATUS_META[docDetail.object.status].darkClass
                          }`}
                        >
                          {STATUS_META[docDetail.object.status].label}
                        </span>
                        {docDetail.object.visibility === 'restricted' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-amber-500/15 text-amber-400 border border-amber-500/30">
                            <Lock className="w-3 h-3" />
                            <span>Restricted</span>
                          </span>
                        )}
                      </div>

                      <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight leading-tight">
                        {docDetail.object.title}
                      </h1>
                      <p className={`text-[15.5px] leading-relaxed ${textMuted}`}>
                        {docDetail.object.summary}
                      </p>
                    </div>

                    {/* Metadata strip */}
                    <div
                      className={`mt-5 p-3.5 rounded-xl border grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12px] ${cardBg}`}
                    >
                      <div>
                        <div className={textMuted}>Відповідальний</div>
                        <div className="font-medium mt-0.5 truncate">{docDetail.object.owner}</div>
                      </div>
                      <div>
                        <div className={textMuted}>Оновлено</div>
                        <div className="font-mono mt-0.5">{docDetail.object.updatedAt}</div>
                      </div>
                      <div>
                        <div className={textMuted}>Перевірено</div>
                        <div className="font-mono mt-0.5">{docDetail.object.lastVerifiedAt}</div>
                      </div>
                      <div>
                        <div className={textMuted}>Рівень доказу</div>
                        <div className="font-mono text-[11px] mt-0.5 truncate">
                          {docDetail.object.evidenceLevel}
                        </div>
                      </div>
                    </div>

                    {/* Body */}
                    <article className="mt-6">
                      <MarkdownRenderer
                        markdown={docDetail.object.body}
                        linkTargets={docDetail.linkTargets}
                        onNavigateSlug={navigateSlug}
                        lightMode={lightMode}
                      />
                    </article>

                    {/* Source refs */}
                    {docDetail.object.sourceRefs.length > 0 && (
                      <section className={`mt-8 pt-5 border-t ${lightMode ? 'border-[#E5E7EB]' : 'border-[#26282E]'}`}>
                        <h2 className={`text-[12px] font-semibold uppercase tracking-wider mb-2.5 ${textMuted}`}>
                          Джерела у кодовій базі
                        </h2>
                        <div className="flex flex-wrap gap-2">
                          {docDetail.object.sourceRefs.map((ref) => (
                            <code
                              key={ref}
                              className={`px-2.5 py-1 rounded-md text-[11.5px] font-mono border ${
                                lightMode
                                  ? 'bg-[#F3F4F6] border-[#E2E4E9] text-[#353A45]'
                                  : 'bg-[#151619] border-[#303238] text-[#B4B9C3]'
                              }`}
                            >
                              {ref}
                            </code>
                          ))}
                        </div>
                      </section>
                    )}

                    {/* Relations & Backlinks */}
                    <section className={`mt-8 pt-5 border-t grid grid-cols-1 md:grid-cols-2 gap-4 ${lightMode ? 'border-[#E5E7EB]' : 'border-[#26282E]'}`}>
                      <div className={`rounded-xl border p-4 ${cardBg}`}>
                        <h3 className={`text-[12px] font-semibold uppercase tracking-wider mb-3 ${textMuted}`}>
                          Пов’язані об’єкти ({docDetail.outgoing.length})
                        </h3>
                        {docDetail.outgoing.length === 0 ? (
                          <p className={`text-xs ${textMuted}`}>Вихідних зв’язків немає.</p>
                        ) : (
                          <div className="space-y-1.5">
                            {docDetail.outgoing.map((rel) => (
                              <button
                                key={rel.relationId}
                                type="button"
                                onClick={() => navigateSlug(rel.object.slug)}
                                className={`w-full px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 text-left text-[12.5px] cursor-pointer ${
                                  lightMode ? 'hover:bg-[#F3F4F6]' : 'hover:bg-[#23262D]'
                                }`}
                              >
                                <span className="min-w-0">
                                  <span className="block font-medium truncate">{rel.object.title}</span>
                                  <span className={`text-[11px] ${textMuted}`}>{rel.label}</span>
                                </span>
                                <ArrowUpRight className="w-3.5 h-3.5 shrink-0 text-[#8B6BFF]" />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className={`rounded-xl border p-4 ${cardBg}`}>
                        <h3 className={`text-[12px] font-semibold uppercase tracking-wider mb-3 ${textMuted}`}>
                          Зворотні посилання ({docDetail.backlinks.length})
                        </h3>
                        {docDetail.backlinks.length === 0 ? (
                          <p className={`text-xs ${textMuted}`}>Зворотних посилань немає.</p>
                        ) : (
                          <div className="space-y-1.5">
                            {docDetail.backlinks.map((rel) => (
                              <button
                                key={rel.relationId}
                                type="button"
                                onClick={() => navigateSlug(rel.object.slug)}
                                className={`w-full px-2.5 py-2 rounded-lg flex items-center justify-between gap-2 text-left text-[12.5px] cursor-pointer ${
                                  lightMode ? 'hover:bg-[#F3F4F6]' : 'hover:bg-[#23262D]'
                                }`}
                              >
                                <span className="min-w-0">
                                  <span className="block font-medium truncate">{rel.object.title}</span>
                                  <span className={`text-[11px] ${textMuted}`}>{rel.label}</span>
                                </span>
                                <ArrowUpRight className="w-3.5 h-3.5 shrink-0 text-[#A995FF]" />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </section>
                  </>
                )}
              </div>
            </main>

            {/* Right Context Rail */}
            <aside className={`hidden xl:flex w-[300px] shrink-0 flex-col border-l overflow-y-auto p-4 space-y-5 ${panelBg}`}>
              {/* Mini Graph */}
              <div>
                <div className={`text-[11px] font-semibold uppercase tracking-wider mb-2 ${textMuted}`}>
                  Локальний граф
                </div>
                {miniGraph && docDetail && (
                  <GraphCanvas
                    nodes={miniGraph.nodes}
                    edges={miniGraph.edges}
                    objectTypes={bootstrap.objectTypes}
                    focusId={docDetail.object.id}
                    mode="mini"
                    lightMode={lightMode}
                    onSelectNode={(n) => navigateSlug(n.slug)}
                    onOpenGlobalGraph={() =>
                      navigate(`/docslib/graph?focus=${encodeURIComponent(docDetail.object.id)}`)
                    }
                  />
                )}
              </div>

              {/* TOC */}
              {tocItems.length > 0 && (
                <div>
                  <div className={`text-[11px] font-semibold uppercase tracking-wider mb-2 ${textMuted}`}>
                    Зміст сторінки
                  </div>
                  <nav className="space-y-1">
                    {tocItems.map((item) => {
                      const active = activeHeadingId === item.id;
                      return (
                        <a
                          key={item.id}
                          href={`#${item.id}`}
                          style={{ paddingLeft: `${Math.max(0, item.level - 2) * 12 + 8}px` }}
                          className={`block py-1 pr-2 text-[12.5px] rounded-md border-l-2 transition-colors ${
                            active
                              ? 'border-[#8B6BFF] text-[#A995FF] font-medium'
                              : `border-transparent ${textMuted} hover:text-[#E7E8EA]`
                          }`}
                        >
                          {item.text}
                        </a>
                      );
                    })}
                  </nav>
                </div>
              )}

              {/* Tags */}
              {docDetail && docDetail.object.tags.length > 0 && (
                <div>
                  <div className={`text-[11px] font-semibold uppercase tracking-wider mb-2 flex items-center gap-1.5 ${textMuted}`}>
                    <Tag className="w-3 h-3" />
                    <span>Теги</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {docDetail.object.tags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => navigate(`/docslib/search?q=${encodeURIComponent(tag)}`)}
                        className={`px-2 py-0.5 rounded-md text-[11.5px] border cursor-pointer ${
                          lightMode
                            ? 'bg-white border-[#DDE1E8] text-[#4B5563] hover:border-[#8B6BFF]'
                            : 'bg-[#1D1F23] border-[#303238] text-[#B4B9C3] hover:border-[#8B6BFF]'
                        }`}
                      >
                        #{tag}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </aside>
          </div>
        )}

        {/* ROUTE: GLOBAL GRAPH */}
        {route.view === 'graph' && (
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
            {/* Filter Panel */}
            <div className={`w-full lg:w-[270px] shrink-0 border-b lg:border-b-0 lg:border-r overflow-y-auto p-4 space-y-4 ${panelBg}`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[13px] font-semibold">
                  <Filter className="w-3.5 h-3.5 text-[#8B6BFF]" />
                  <span>Фільтри графа</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGraphFilterTypes([]);
                    setGraphFilterRelations([]);
                    setGraphFilterStatus('all');
                    setGraphFilterModule('all');
                    setGraphIncludeOrphans(true);
                    setGraphDepth(0);
                    if (route.focus) navigate('/docslib/graph');
                  }}
                  className="text-[11.5px] text-[#A995FF] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Скинути
                </button>
              </div>

              {route.focus && (
                <div className={`p-2.5 rounded-lg border text-[12px] space-y-2 ${cardBg}`}>
                  <div className="flex items-center justify-between">
                    <span className="font-medium truncate">Фокус: {route.focus}</span>
                    <button
                      type="button"
                      onClick={() => navigate('/docslib/graph')}
                      className="text-[#8E939E] hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 0].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setGraphDepth(d)}
                        className={`flex-1 py-1 rounded text-[11px] font-medium cursor-pointer ${
                          graphDepth === d
                            ? 'bg-[#8B6BFF] text-white'
                            : lightMode
                            ? 'bg-[#EEF0F4] text-[#353A45]'
                            : 'bg-[#111214] text-[#9A9FA9]'
                        }`}
                      >
                        {d === 0 ? 'Всі' : `${d}`}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className={`text-[11px] font-semibold uppercase tracking-wider mb-1.5 ${textMuted}`}>
                  Статус
                </div>
                <select
                  value={graphFilterStatus}
                  onChange={(e) => setGraphFilterStatus(e.target.value)}
                  className={`w-full px-2.5 py-1.5 rounded-lg border text-[12.5px] ${
                    lightMode
                      ? 'bg-white border-[#DDE1E8]'
                      : 'bg-[#111214] border-[#303238] text-[#E7E8EA]'
                  }`}
                >
                  <option value="all">Усі статуси</option>
                  <option value="verified">Перевірено в коді</option>
                  <option value="needs_verification">Потребує перевірки</option>
                  <option value="draft">Чернетка</option>
                  <option value="planned">Заплановано</option>
                </select>
              </div>

              <div>
                <div className={`text-[11px] font-semibold uppercase tracking-wider mb-1.5 ${textMuted}`}>
                  Модуль
                </div>
                <select
                  value={graphFilterModule}
                  onChange={(e) => setGraphFilterModule(e.target.value)}
                  className={`w-full px-2.5 py-1.5 rounded-lg border text-[12.5px] ${
                    lightMode
                      ? 'bg-white border-[#DDE1E8]'
                      : 'bg-[#111214] border-[#303238] text-[#E7E8EA]'
                  }`}
                >
                  <option value="all">Усі модулі</option>
                  {uniqueModules.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="flex items-center justify-between text-[12.5px] cursor-pointer">
                  <span>Показувати підписи</span>
                  <input
                    type="checkbox"
                    checked={graphShowLabels}
                    onChange={(e) => setGraphShowLabels(e.target.checked)}
                    className="accent-[#8B6BFF]"
                  />
                </label>
                <label className="flex items-center justify-between text-[12.5px] cursor-pointer">
                  <span>Ізольовані вузли</span>
                  <input
                    type="checkbox"
                    checked={graphIncludeOrphans}
                    onChange={(e) => setGraphIncludeOrphans(e.target.checked)}
                    className="accent-[#8B6BFF]"
                  />
                </label>
              </div>

              <div>
                <div className={`text-[11px] font-semibold uppercase tracking-wider mb-2 ${textMuted}`}>
                  Типи об’єктів
                </div>
                <div className="space-y-1 max-h-[220px] overflow-y-auto pr-1">
                  {bootstrap.objectTypes.map((def) => {
                    const count = globalGraph?.countsByType[def.id] ?? 0;
                    if (count === 0) return null;
                    const active = graphFilterTypes.includes(def.id);
                    return (
                      <button
                        key={def.id}
                        type="button"
                        onClick={() =>
                          setGraphFilterTypes((prev) =>
                            prev.includes(def.id)
                              ? prev.filter((t) => t !== def.id)
                              : [...prev, def.id]
                          )
                        }
                        className={`w-full px-2 py-1 rounded-md flex items-center justify-between text-[12px] cursor-pointer ${
                          active
                            ? 'bg-[#8B6BFF]/20 text-[#C7BAFF]'
                            : lightMode
                            ? 'hover:bg-[#E9ECEF]'
                            : 'hover:bg-[#1D1F23]'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full"
                            style={{ backgroundColor: def.color }}
                          />
                          <span>{def.labelPlural}</span>
                        </span>
                        <span className={`font-mono text-[11px] ${textMuted}`}>{count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setGraphLayoutSeed((s) => s + 1)}
                className={`w-full py-1.5 rounded-lg border text-[12px] font-medium cursor-pointer ${
                  lightMode
                    ? 'bg-white border-[#DDE1E8] hover:bg-[#F3F4F6]'
                    : 'bg-[#1D1F23] border-[#303238] hover:bg-[#252830]'
                }`}
              >
                Перебудувати розкладку
              </button>
            </div>

            {/* Canvas + Floating Inspector */}
            <div className="relative flex-1 min-w-0 min-h-0 p-3">
              {globalGraph && (
                <GraphCanvas
                  nodes={globalGraph.nodes}
                  edges={globalGraph.edges}
                  objectTypes={bootstrap.objectTypes}
                  focusId={globalGraph.focusId}
                  selectedId={graphSelectedNode?.id ?? null}
                  showLabels={graphShowLabels}
                  mode="global"
                  lightMode={lightMode}
                  layoutSeed={graphLayoutSeed}
                  onSelectNode={(n) => setGraphSelectedNode(n)}
                  onFocusNode={(n) => navigate(`/docslib/graph?focus=${encodeURIComponent(n.id)}`)}
                />
              )}

              {/* Graph summary badge */}
              {globalGraph && (
                <div
                  className={`absolute top-5 left-5 px-3 py-1.5 rounded-lg border text-[11.5px] font-medium ${
                    lightMode
                      ? 'bg-white/90 border-[#E2E4E9] text-[#353A45]'
                      : 'bg-[#151619]/90 border-[#303238] text-[#C4C7CE]'
                  }`}
                >
                  Вузлів: <span className="font-mono">{globalGraph.nodes.length}</span> · Зв’язків:{' '}
                  <span className="font-mono">{globalGraph.edges.length}</span>
                </div>
              )}

              {/* Inspector */}
              {graphSelectedNode && (
                <div
                  className={`absolute bottom-5 right-5 w-[310px] max-w-[calc(100%-2.5rem)] rounded-2xl border p-4 shadow-2xl space-y-3 ${
                    lightMode
                      ? 'bg-white/95 border-[#DDE1E8]'
                      : 'bg-[#151619]/95 border-[#303238]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] font-medium">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{
                            backgroundColor:
                              typeMap.get(graphSelectedNode.objectType)?.color ?? '#8B6BFF',
                          }}
                        />
                        <span className={textMuted}>
                          {typeMap.get(graphSelectedNode.objectType)?.label ??
                            graphSelectedNode.objectType}
                        </span>
                        <span>·</span>
                        <span className={textMuted}>{graphSelectedNode.degree} зв’язків</span>
                      </div>
                      <h2 className="text-[14.5px] font-semibold mt-1 leading-snug">
                        {graphSelectedNode.title}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setGraphSelectedNode(null)}
                      className="p-1 text-[#8E939E] hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <p className={`text-[12.5px] leading-relaxed line-clamp-3 ${textMuted}`}>
                    {graphSelectedNode.summary}
                  </p>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => navigateSlug(graphSelectedNode.slug)}
                      className="flex-1 py-1.5 rounded-lg bg-[#8B6BFF] hover:bg-[#7A56F8] text-white text-[12.5px] font-medium cursor-pointer"
                    >
                      Відкрити документ
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        navigate(`/docslib/graph?focus=${encodeURIComponent(graphSelectedNode.id)}`)
                      }
                      className={`px-3 py-1.5 rounded-lg border text-[12.5px] font-medium cursor-pointer ${
                        lightMode
                          ? 'border-[#DDE1E8] hover:bg-[#F3F4F6]'
                          : 'border-[#303238] hover:bg-[#23262D]'
                      }`}
                    >
                      Фокус
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ROUTE: SEARCH */}
        {route.view === 'search' && (
          <main className="flex-1 min-w-0 overflow-y-auto px-5 sm:px-8 py-6">
            <div className="max-w-[820px] mx-auto space-y-5">
              <h1 className="text-2xl font-bold tracking-tight">Пошук по документації</h1>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  navigate(`/docslib/search?q=${encodeURIComponent(searchInput.trim())}`);
                }}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <div className={`flex-1 flex items-center gap-2 px-3.5 py-2.5 rounded-xl border ${cardBg}`}>
                  <Search className="w-4 h-4 text-[#8B6BFF] shrink-0" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Наприклад: дисконт, pinta_sid, R2, Z-звіт…"
                    className="flex-1 bg-transparent outline-none text-[14px]"
                  />
                </div>
                <select
                  value={searchTypeFilter}
                  onChange={(e) => setSearchTypeFilter(e.target.value)}
                  className={`px-3 py-2.5 rounded-xl border text-[13px] ${cardBg}`}
                >
                  <option value="all">Усі типи</option>
                  {bootstrap.objectTypes.map((def) => (
                    <option key={def.id} value={def.id}>
                      {def.labelPlural}
                    </option>
                  ))}
                </select>
                <select
                  value={searchStatusFilter}
                  onChange={(e) => setSearchStatusFilter(e.target.value)}
                  className={`px-3 py-2.5 rounded-xl border text-[13px] ${cardBg}`}
                >
                  <option value="all">Усі статуси</option>
                  <option value="verified">Перевірено</option>
                  <option value="needs_verification">Потребує перевірки</option>
                </select>
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-xl bg-[#8B6BFF] text-white text-[13.5px] font-medium cursor-pointer"
                >
                  Знайти
                </button>
              </form>

              <div className={`text-xs ${textMuted}`}>
                {searchLoading ? 'Пошук…' : `Знайдено результатів: ${searchHits.length}`}
              </div>

              <div className="space-y-3">
                {searchHits.map((hit) => {
                  const def = typeMap.get(hit.objectType);
                  return (
                    <button
                      key={hit.id}
                      type="button"
                      onClick={() => navigateSlug(hit.slug)}
                      className={`w-full text-left rounded-xl border p-4 transition-colors cursor-pointer ${cardBg} hover:border-[#8B6BFF]`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: def?.color ?? '#8B6BFF' }}
                          />
                          <span className="font-semibold text-[15px] truncate">{hit.title}</span>
                        </div>
                        <span className={`text-[11px] shrink-0 ${textMuted}`}>
                          {def?.label ?? hit.objectType}
                        </span>
                      </div>
                      <p className={`text-[13px] mt-1.5 leading-relaxed ${textMuted}`}>
                        {hit.snippet}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-2.5 text-[11px]">
                        {hit.matchedIn.map((m) => (
                          <span
                            key={m}
                            className="px-2 py-0.5 rounded bg-[#8B6BFF]/15 text-[#A995FF]"
                          >
                            {m}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </main>
        )}

        {/* ROUTE: PROJECT PROGRESS TRACKER (30x60 GUI) */}
        {route.view === 'progress' && (
          <ProjectProgressView
            lightMode={lightMode}
            viewerName={bootstrap.viewer.displayName}
            onNavigateSlug={navigateSlug}
          />
        )}
      </div>

      {/* Command Palette */}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        objectTypes={bootstrap.objectTypes}
        lightMode={lightMode}
        onSelectSlug={navigateSlug}
        onOpenGraph={() => navigate('/docslib/graph')}
        onOpenSearchPage={(q) => navigate(`/docslib/search?q=${encodeURIComponent(q)}`)}
      />
    </div>
  );
};
