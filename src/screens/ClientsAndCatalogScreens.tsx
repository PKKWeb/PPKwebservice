import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Building2,
  Phone,
  MapPin,
  AlertTriangle,
  Trash2,
  Database,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type { Client, Product } from '../types/crm';
import { formatCurrencyUk } from '../utils/formatters';
import { MobileHeaderButton } from '../components/Sidebar';
import { getAuthHeaders } from '../../security/clientAuth';

interface FullCatalogRow {
  code: string;
  barcode: string;
  name: string;
  category: string;
  unit: string;
  price: number;
  pricePer50g: number | null;
  packWeightGrams: number | null;
  originalUnit: string;
  originalPrice: number;
}

interface CatalogProductsResponse {
  ok: boolean;
  source?: 'postgresql' | 'csv-fallback';
  total?: number;
  returned?: number;
  categoryCounts?: Record<string, number>;
  rows?: FullCatalogRow[];
}

export const ClientsScreen: React.FC<{
  clients: Client[];
  onOpenMobileMenu: () => void;
  onCreateOrderForClient: (client: Client) => void;
}> = ({ clients, onOpenMobileMenu, onCreateOrderForClient }) => {
  const [search, setSearch] = useState('');
  const filtered = clients.filter(
    (c) =>
      !search.trim() ||
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.contactName.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-4 pb-16">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex items-center gap-3">
          <MobileHeaderButton onOpen={onOpenMobileMenu} />
          <h1 className="text-[32px] md:text-[44px] font-bold tracking-[-0.02em] leading-none">
            <span className="text-[#12141A] dark:text-white">Клієнти, </span>
            <span className="text-[#8A91A3] dark:text-[#A8B7CE]">{clients.length} гостей</span>
          </h1>
        </div>
      </div>

      <div className="glass-card rounded-full h-11 px-4 max-w-[420px] flex items-center gap-2 min-w-0">
        <Search className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Пошук гостя, телефону…"
          className="w-full min-w-0 bg-transparent text-[13.5px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.map((c) => (
          <div key={c.id} className="glass-card rounded-[24px] p-5 flex flex-col justify-between gap-4 min-w-0 overflow-hidden">
            <div className="space-y-2 min-w-0">
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span className="w-9 h-9 rounded-[10px] bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] inline-flex items-center justify-center shrink-0">
                    <Building2 className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[15px] font-bold text-[#12141A] dark:text-white truncate">
                      {c.name}
                    </div>
                    <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE] truncate">
                      {c.type} · Картка {c.loyaltyCard} · {c.preferredOutlet}
                    </div>
                  </div>
                </div>
                {c.debt > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#FFF5D6] dark:bg-[#E5A924]/25 text-[#7A5400] dark:text-[#FCD36A] text-[11px] font-semibold tabular-nums whitespace-nowrap shrink-0 leading-none">
                    післяплата {formatCurrencyUk(c.debt, 2)}
                  </span>
                )}
              </div>

              <div className="text-[12.5px] text-[#5D6475] dark:text-[#B8C5D9] space-y-1 pt-1 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Phone className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
                  <span className="truncate">
                    {c.contactName} · <span className="tabular-nums">{c.phone}</span>
                  </span>
                </div>
                <div className="flex items-center gap-1.5 min-w-0">
                  <MapPin className="w-3.5 h-3.5 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
                  <span className="truncate">
                    {c.city}, {c.address}
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-black/5 dark:border-white/10 flex items-center justify-between gap-2">
              <div className="text-[12.5px] tabular-nums min-w-0 truncate">
                <span className="text-[#8A91A3] dark:text-[#A8B7CE]">{c.ordersCount} зам. · </span>
                <span className="font-bold text-[#12141A] dark:text-white">{formatCurrencyUk(c.totalRevenue)}</span>
              </div>
              <button
                type="button"
                onClick={() => onCreateOrderForClient(c)}
                className="h-8 px-3.5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12px] font-medium inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Замовлення</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

const CATALOG_PAGE_SIZE = 50;

export const ProductsScreen: React.FC<{
  products: Product[];
  isOwner?: boolean;
  onOpenMobileMenu: () => void;
}> = ({ products, isOwner = false, onOpenMobileMenu }) => {
  const [viewMode, setViewMode] = useState<'crm' | 'full'>('crm');
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Усі');
  const [page, setPage] = useState(1);

  const [fullCatalog, setFullCatalog] = useState<FullCatalogRow[]>([]);
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [catalogSource, setCatalogSource] = useState<'postgresql' | 'csv-fallback' | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [syncingDb, setSyncingDb] = useState(false);
  const [catalogNotice, setCatalogNotice] = useState<string | null>(null);

  const loadFullCatalog = async () => {
    setLoadingCatalog(true);
    setCatalogNotice(null);
    try {
      const res = await fetch('/api/catalog/products?limit=1000', {
        credentials: 'same-origin',
        headers: getAuthHeaders(false),
      });
      const json = (await res.json()) as CatalogProductsResponse & {
        notice?: string;
        message?: string;
        error?: string | { message?: string };
      };
      if (!res.ok || !json.ok) {
        const errMsg =
          json.message ?? (typeof json.error === 'object' ? json.error?.message : undefined);
        setCatalogNotice(errMsg ?? 'Не вдалося завантажити каталог.');
        return;
      }
      setFullCatalog(json.rows ?? []);
      setCategoryCounts(json.categoryCounts ?? {});
      setCatalogSource(json.source ?? null);
      if (json.notice) {
        setCatalogNotice(json.notice);
      }
    } catch {
      setCatalogNotice('Помилка зʼєднання при завантаженні каталогу.');
    } finally {
      setLoadingCatalog(false);
    }
  };

  useEffect(() => {
    if (viewMode === 'full' && fullCatalog.length === 0 && !loadingCatalog) {
      void loadFullCatalog();
    }
  }, [viewMode]);

  const handleSyncToPostgres = async () => {
    setSyncingDb(true);
    setCatalogNotice(null);
    try {
      const res = await fetch('/api/catalog/upload', {
        method: 'POST',
        credentials: 'same-origin',
        headers: getAuthHeaders(true),
        body: JSON.stringify({}),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        message?: string;
        data?: { upsertedCount: number; totalRowsInTable: number; weighted50gCount: number };
        error?: string | { message?: string };
      };
      if (!res.ok || !json.ok || !json.data) {
        const errMsg =
          json.message ?? (typeof json.error === 'object' ? json.error?.message : undefined);
        setCatalogNotice(errMsg ?? 'Не вдалося синхронізувати каталог із PostgreSQL.');
        return;
      }
      setCatalogNotice(
        `Завантажено ${json.data.totalRowsInTable} позицій у PostgreSQL (з них ${json.data.weighted50gCount} по 50 г).`
      );
      await loadFullCatalog();
    } catch {
      setCatalogNotice('Не вдалося виконати запит синхронізації.');
    } finally {
      setSyncingDb(false);
    }
  };

  const filteredCrm = useMemo(
    () =>
      products.filter(
        (p) =>
          !search.trim() ||
          p.name.toLowerCase().includes(search.toLowerCase()) ||
          p.code1C.toLowerCase().includes(search.toLowerCase()) ||
          p.barcode.includes(search)
      ),
    [products, search]
  );

  const filteredFull = useMemo(() => {
    const q = search.trim().toLowerCase();
    return fullCatalog.filter((item) => {
      const matchesCat = selectedCategory === 'Усі' || item.category === selectedCategory;
      const matchesSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q) ||
        item.barcode.includes(q);
      return matchesCat && matchesSearch;
    });
  }, [fullCatalog, search, selectedCategory]);

  const totalPages = Math.max(1, Math.ceil(filteredFull.length / CATALOG_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedFull = useMemo(() => {
    const start = (safePage - 1) * CATALOG_PAGE_SIZE;
    return filteredFull.slice(start, start + CATALOG_PAGE_SIZE);
  }, [filteredFull, safePage]);

  const categoriesList = useMemo(() => {
    const entries = Object.entries(categoryCounts);
    if (entries.length > 0) return entries;
    const map: Record<string, number> = {};
    for (const r of fullCatalog) map[r.category] = (map[r.category] ?? 0) + 1;
    return Object.entries(map);
  }, [categoryCounts, fullCatalog]);

  const headerCountText =
    viewMode === 'crm'
      ? `${products.length} позицій`
      : `${fullCatalog.length || 1000} позицій`;

  return (
    <div className="space-y-4 pb-16">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center gap-3">
          <MobileHeaderButton onOpen={onOpenMobileMenu} />
          <h1 className="text-[32px] md:text-[44px] font-bold tracking-[-0.02em] leading-none">
            <span className="text-[#12141A] dark:text-white">Товари, </span>
            <span className="text-[#8A91A3] dark:text-[#A8B7CE]">{headerCountText}</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="glass-card rounded-full p-1 inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setViewMode('crm');
                setPage(1);
              }}
              className={`h-8 px-3.5 rounded-full text-[12.5px] font-medium transition-colors cursor-pointer ${
                viewMode === 'crm'
                  ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                  : 'text-[#5D6475] dark:text-[#B8C5D9] hover:text-[#12141A] dark:hover:text-white'
              }`}
            >
              Точки CRM ({products.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setViewMode('full');
                setPage(1);
              }}
              className={`h-8 px-3.5 rounded-full text-[12.5px] font-medium transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                viewMode === 'full'
                  ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                  : 'text-[#5D6475] dark:text-[#B8C5D9] hover:text-[#12141A] dark:hover:text-white'
              }`}
            >
              <Database className="w-3.5 h-3.5 shrink-0" />
              <span>Повний каталог (1 000)</span>
            </button>
          </div>

          {viewMode === 'full' && isOwner && (
            <button
              type="button"
              disabled={syncingDb}
              onClick={handleSyncToPostgres}
              className="h-10 px-4 rounded-full bg-[#004B9B] dark:bg-[#1FA4DC] text-white dark:text-[#08131E] text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingDb ? 'animate-spin' : ''}`} />
              <span>{syncingDb ? 'Синхронізація…' : 'Синхронізувати БД'}</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="glass-card rounded-full h-11 px-4 w-full md:max-w-[420px] flex items-center gap-2 min-w-0">
          <Search className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Назва, код або штрихкод…"
            className="w-full min-w-0 bg-transparent text-[13.5px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none"
          />
        </div>

        {viewMode === 'full' && catalogSource && (
          <div className="text-[12.5px] text-[#5D6475] dark:text-[#B8C5D9] tabular-nums">
            Джерело: {catalogSource === 'postgresql' ? 'PostgreSQL' : 'Локальний CSV-каталог'} · Показано{' '}
            {filteredFull.length} з {fullCatalog.length}
          </div>
        )}
      </div>

      {catalogNotice && (
        <div className="glass-card rounded-[16px] px-4 py-2.5 text-[13px] text-[#12141A] dark:text-white">
          {catalogNotice}
        </div>
      )}

      {viewMode === 'full' && categoriesList.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setSelectedCategory('Усі');
              setPage(1);
            }}
            className={`h-8 px-3 rounded-full text-[12px] font-medium cursor-pointer transition-colors ${
              selectedCategory === 'Усі'
                ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                : 'glass-card text-[#5D6475] dark:text-[#B8C5D9]'
            }`}
          >
            Усі · {fullCatalog.length}
          </button>
          {categoriesList.map(([cat, count]) => (
            <button
              key={cat}
              type="button"
              onClick={() => {
                setSelectedCategory(cat);
                setPage(1);
              }}
              className={`h-8 px-3 rounded-full text-[12px] font-medium cursor-pointer transition-colors tabular-nums ${
                selectedCategory === cat
                  ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                  : 'glass-card text-[#5D6475] dark:text-[#B8C5D9]'
              }`}
            >
              {cat} · {count}
            </button>
          ))}
        </div>
      )}

      {viewMode === 'crm' ? (
        <div className="glass-card rounded-[24px] p-4 overflow-x-auto min-w-0">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] border-b border-black/5 dark:border-white/10">
                <th className="py-3 px-3 font-medium">Назва</th>
                <th className="py-3 px-3 font-medium">Категорія</th>
                <th className="py-3 px-3 font-medium">Фасування</th>
                <th className="py-3 px-3 font-medium">Од.</th>
                <th className="py-3 px-3 font-medium">Код 1С</th>
                <th className="py-3 px-3 font-medium">Штрихкод</th>
                <th className="py-3 px-3 font-medium text-right">Собівартість</th>
                <th className="py-3 px-3 font-medium text-right">Прайс</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/5 dark:divide-white/10 text-[13.5px] text-[#12141A] dark:text-white">
              {filteredCrm.map((p) => (
                <tr key={p.id} className="h-[56px]">
                  <td className="px-3 font-semibold">{p.name}</td>
                  <td className="px-3 text-[#5D6475] dark:text-[#B8C5D9]">{p.category}</td>
                  <td className="px-3 text-[#8A91A3] dark:text-[#A8B7CE]">{p.packDescription}</td>
                  <td className="px-3 font-medium">{p.unit}</td>
                  <td className="px-3 tabular-nums text-[#8A91A3] dark:text-[#A8B7CE]">{p.code1C}</td>
                  <td className="px-3 tabular-nums text-[#8A91A3] dark:text-[#A8B7CE]">{p.barcode}</td>
                  <td className="px-3 text-right tabular-nums text-[#8A91A3] dark:text-[#A8B7CE]">
                    {formatCurrencyUk(p.costPrice, 2)}
                  </td>
                  <td className="px-3 text-right font-bold tabular-nums whitespace-nowrap">
                    {formatCurrencyUk(p.price, 2)} / {p.unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="glass-card rounded-[24px] p-4 overflow-x-auto min-w-0 space-y-3">
          {loadingCatalog ? (
            <div className="py-12 text-center text-[13.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
              Завантаження каталогу (1 000 позицій)…
            </div>
          ) : (
            <>
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] border-b border-black/5 dark:border-white/10">
                    <th className="py-3 px-3 font-medium">Код</th>
                    <th className="py-3 px-3 font-medium">Назва</th>
                    <th className="py-3 px-3 font-medium">Категорія</th>
                    <th className="py-3 px-3 font-medium">Од.</th>
                    <th className="py-3 px-3 font-medium">Штрихкод</th>
                    <th className="py-3 px-3 font-medium text-right">Базова ціна</th>
                    <th className="py-3 px-3 font-medium text-right">Актуальний прайс</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5 dark:divide-white/10 text-[13.5px] text-[#12141A] dark:text-white">
                  {pagedFull.map((item) => (
                    <tr key={item.code} className="h-[52px]">
                      <td className="px-3 tabular-nums text-[#8A91A3] dark:text-[#A8B7CE] whitespace-nowrap">
                        {item.code}
                      </td>
                      <td className="px-3 font-semibold">{item.name}</td>
                      <td className="px-3 text-[#5D6475] dark:text-[#B8C5D9] whitespace-nowrap">
                        {item.category}
                      </td>
                      <td className="px-3 font-medium whitespace-nowrap">{item.unit}</td>
                      <td className="px-3 tabular-nums text-[#8A91A3] dark:text-[#A8B7CE] whitespace-nowrap">
                        {item.barcode}
                      </td>
                      <td className="px-3 text-right tabular-nums text-[#8A91A3] dark:text-[#A8B7CE] whitespace-nowrap">
                        {formatCurrencyUk(item.originalPrice, 2)} / {item.originalUnit}
                      </td>
                      <td className="px-3 text-right font-bold tabular-nums whitespace-nowrap">
                        {formatCurrencyUk(item.price, 2)} / {item.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex items-center justify-between pt-2 border-t border-black/5 dark:border-white/10 text-[12.5px] text-[#5D6475] dark:text-[#B8C5D9]">
                <span className="tabular-nums">
                  Сторінка {safePage} з {totalPages} · Усього знайдено {filteredFull.length}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="h-8 w-8 rounded-full glass-card inline-flex items-center justify-center disabled:opacity-40 cursor-pointer"
                    aria-label="Попередня сторінка"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="h-8 w-8 rounded-full glass-card inline-flex items-center justify-center disabled:opacity-40 cursor-pointer"
                    aria-label="Наступна сторінка"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export const ErrorsScreen: React.FC<{ onOpenMobileMenu: () => void }> = ({ onOpenMobileMenu }) => (
  <div className="space-y-4 pb-16">
    <div className="flex items-center gap-3">
      <MobileHeaderButton onOpen={onOpenMobileMenu} />
      <h1 className="text-[32px] md:text-[44px] font-bold tracking-[-0.02em] leading-none text-[#12141A] dark:text-white">
        Помилки
      </h1>
    </div>
    <div className="glass-card rounded-[24px] p-8 flex flex-col items-center justify-center text-center gap-3 min-w-0 overflow-hidden">
      <span className="w-12 h-12 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] inline-flex items-center justify-center shrink-0">
        <AlertTriangle className="w-6 h-6" />
      </span>
      <div className="text-[16px] font-bold text-[#12141A] dark:text-white">Критичних помилок інтеграцій немає</div>
      <div className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">
        Telegram, Instagram, Viber та обмін з 1С працюють у штатному режимі.
      </div>
    </div>
  </div>
);

const TRASH_ENTITY_LABELS: Record<'order' | 'task' | 'transfer' | 'shipment', string> = {
  order: 'Замовлення',
  task: 'Задача',
  transfer: 'Переміщення',
  shipment: 'Відвантаження',
};

export interface TrashScreenItemView {
  id: string;
  entityType: 'order' | 'task' | 'transfer' | 'shipment';
  title: string;
  subtitle: string;
  deletedAtIso: string;
  deletedBy: string;
}

export const TrashScreen: React.FC<{
  onOpenMobileMenu: () => void;
  items?: TrashScreenItemView[];
  onRestoreItem?: (trashId: string) => void;
  onPermanentDeleteItem?: (trashId: string) => void;
  onEmptyTrash?: () => void;
}> = ({
  onOpenMobileMenu,
  items = [],
  onRestoreItem,
  onPermanentDeleteItem,
  onEmptyTrash,
}) => (
  <div className="space-y-4 pb-16">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3">
        <MobileHeaderButton onOpen={onOpenMobileMenu} />
        <h1 className="text-[32px] md:text-[44px] font-bold tracking-[-0.02em] leading-none text-[#12141A] dark:text-white">
          Кошик
        </h1>
        {items.length > 0 && (
          <span className="h-7 px-2.5 rounded-full bg-[#FDE8E6] dark:bg-[#D93829]/25 text-[#A82419] dark:text-[#FF8C82] text-[12.5px] font-bold tabular-nums inline-flex items-center">
            {items.length}
          </span>
        )}
      </div>

      {items.length > 0 && onEmptyTrash && (
        <button
          type="button"
          data-testid="empty-trash-btn"
          onClick={onEmptyTrash}
          className="h-10 px-4 rounded-full bg-[#D93829] hover:bg-[#B8281C] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <Trash2 className="w-4 h-4 shrink-0" />
          Очистити кошик
        </button>
      )}
    </div>

    {items.length === 0 ? (
      <div className="glass-card rounded-[24px] p-8 flex flex-col items-center justify-center text-center gap-3 min-w-0 overflow-hidden">
        <span className="w-12 h-12 rounded-full bg-white/80 dark:bg-white/10 text-[#8A91A3] dark:text-[#A8B7CE] inline-flex items-center justify-center shrink-0">
          <Trash2 className="w-6 h-6" />
        </span>
        <div className="text-[16px] font-bold text-[#12141A] dark:text-white">Кошик порожній</div>
        <div className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE]">
          Перетягніть картку з канбану (Замовлення, Задачі, Переміщення, Відвантаження) на іконку кошика зліва або натисніть кнопку видалення.
        </div>
      </div>
    ) : (
      <div className="glass-card rounded-[24px] divide-y divide-black/6 dark:divide-white/10 overflow-hidden">
        {items.map((item) => {
          const dt = new Date(item.deletedAtIso);
          const dateLabel = Number.isNaN(dt.getTime())
            ? item.deletedAtIso
            : `${String(dt.getDate()).padStart(2, '0')}.${String(dt.getMonth() + 1).padStart(
                2,
                '0'
              )}.${dt.getFullYear()} · ${String(dt.getHours()).padStart(2, '0')}:${String(
                dt.getMinutes()
              ).padStart(2, '0')}`;
          return (
            <div
              key={item.id}
              data-testid={`trash-item-${item.id}`}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white/40 dark:hover:bg-white/5 transition-colors"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded-[7px] bg-[#004B9B]/12 text-[#004B9B] dark:text-[#7CD4F8] text-[11px] font-semibold">
                    {TRASH_ENTITY_LABELS[item.entityType]}
                  </span>
                  <span className="text-[14px] font-bold text-[#12141A] dark:text-white truncate">
                    {item.title}
                  </span>
                </div>
                <div className="text-[12.5px] text-[#5D6475] dark:text-[#B5BDCE] truncate">
                  {item.subtitle}
                </div>
                <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums">
                  Видалено: {dateLabel} · {item.deletedBy}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {onRestoreItem && (
                  <button
                    type="button"
                    data-testid={`trash-restore-${item.id}`}
                    onClick={() => onRestoreItem(item.id)}
                    className="h-9 px-3.5 rounded-full bg-white/80 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[12.5px] font-semibold text-[#12141A] dark:text-white hover:bg-white dark:hover:bg-white/20 cursor-pointer whitespace-nowrap"
                  >
                    Відновити
                  </button>
                )}
                {onPermanentDeleteItem && (
                  <button
                    type="button"
                    data-testid={`trash-delete-perm-${item.id}`}
                    onClick={() => onPermanentDeleteItem(item.id)}
                    className="h-9 px-3.5 rounded-full bg-[#FDE8E6] dark:bg-[#D93829]/20 text-[#A82419] dark:text-[#FF8C82] text-[12.5px] font-semibold hover:opacity-90 cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    Назавжди
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    )}
  </div>
);
