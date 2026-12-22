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
  Pencil,
  History,
  Truck,
  CheckCircle2,
  XCircle,
  WifiOff,
} from 'lucide-react';
import type {
  Client,
  Order,
  PosReceipt,
  Product,
  Supplier,
  SystemErrorEntry,
} from '../types/crm';
import { formatCurrencyUk } from '../utils/formatters';
import { MobileHeaderButton } from '../components/Sidebar';
import { getAuthHeaders } from '../../security/clientAuth';
import { useConfirm } from '../components/ConfirmDialog';
import {
  ClientEditorModal,
  ClientHistoryModal,
  ProductEditorModal,
  SupplierEditorModal,
} from '../components/CatalogCrudModals';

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
  orders?: Order[];
  posReceipts?: PosReceipt[];
  onSaveClient?: (client: Client, isNew: boolean) => void;
  onDeleteClient?: (clientId: string) => void;
  onOpenMobileMenu: () => void;
  onCreateOrderForClient: (client: Client) => void;
}> = ({
  clients,
  orders = [],
  posReceipts = [],
  onSaveClient,
  onDeleteClient,
  onOpenMobileMenu,
  onCreateOrderForClient,
}) => {
  const confirm = useConfirm();
  const [search, setSearch] = useState('');
  const [editorTarget, setEditorTarget] = useState<Client | 'new' | null>(null);
  const [historyTarget, setHistoryTarget] = useState<Client | null>(null);

  const filtered = clients.filter(
    (c) =>
      !search.trim() ||
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.contactName.toLowerCase().includes(search.toLowerCase()) ||
      c.phone.includes(search) ||
      c.loyaltyCard.toLowerCase().includes(search.toLowerCase())
  );

  const handleDelete = async (client: Client) => {
    if (!onDeleteClient) return;
    const ok = await confirm({
      title: `Видалити клієнта «${client.name}»?`,
      message: 'Картку клієнта буде видалено зі списку CRM (наявні чеки та замовлення залишаться).',
      details: [`Картка: ${client.loyaltyCard}`, `Телефон: ${client.phone || '—'}`],
      confirmLabel: 'Видалити',
      tone: 'danger',
      irreversible: true,
    });
    if (ok) onDeleteClient(client.id);
  };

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
        {onSaveClient && (
          <button
            type="button"
            data-testid="add-client-btn"
            onClick={() => setEditorTarget('new')}
            className="h-10 px-4 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer self-start md:self-auto whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            Новий клієнт
          </button>
        )}
      </div>

      <div className="glass-card rounded-full h-11 px-4 max-w-[420px] flex items-center gap-2 min-w-0">
        <Search className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Пошук гостя, телефону, картки…"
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

            <div className="pt-3 border-t border-black/5 dark:border-white/10 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[12.5px] tabular-nums min-w-0 truncate">
                  <span className="text-[#8A91A3] dark:text-[#A8B7CE]">{c.ordersCount} зам. · </span>
                  <span className="font-bold text-[#12141A] dark:text-white">{formatCurrencyUk(c.totalRevenue)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onCreateOrderForClient(c)}
                  className="h-8 px-3 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12px] font-medium inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>Замовлення</span>
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setHistoryTarget(c)}
                  className="h-8 px-2.5 rounded-full bg-black/5 dark:bg-white/10 text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <History className="w-3.5 h-3.5" />
                  Історія
                </button>
                {onSaveClient && (
                  <button
                    type="button"
                    onClick={() => setEditorTarget(c)}
                    aria-label="Редагувати клієнта"
                    className="h-8 px-2.5 rounded-full bg-black/5 dark:bg-white/10 text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Змінити
                  </button>
                )}
                {onDeleteClient && (
                  <button
                    type="button"
                    onClick={() => void handleDelete(c)}
                    aria-label="Видалити клієнта"
                    className="h-8 px-2.5 rounded-full bg-[#FDE8E6] dark:bg-[#D93829]/20 text-[#A82419] dark:text-[#FF8C82] text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer ml-auto"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {editorTarget && onSaveClient && (
        <ClientEditorModal
          initial={editorTarget === 'new' ? null : editorTarget}
          onSave={(saved, isNew) => {
            onSaveClient(saved, isNew);
            setEditorTarget(null);
          }}
          onClose={() => setEditorTarget(null)}
        />
      )}

      {historyTarget && (
        <ClientHistoryModal
          client={historyTarget}
          orders={orders}
          posReceipts={posReceipts}
          onClose={() => setHistoryTarget(null)}
        />
      )}
    </div>
  );
};

const CATALOG_PAGE_SIZE = 50;

export const ProductsScreen: React.FC<{
  products: Product[];
  suppliers?: Supplier[];
  isOwner?: boolean;
  onSaveProduct?: (product: Product, isNew: boolean) => void;
  onDeleteProduct?: (productId: string) => void;
  onSaveSupplier?: (supplier: Supplier, isNew: boolean) => void;
  onDeleteSupplier?: (supplierId: string) => void;
  onOpenMobileMenu: () => void;
}> = ({
  products,
  suppliers = [],
  isOwner = false,
  onSaveProduct,
  onDeleteProduct,
  onSaveSupplier,
  onDeleteSupplier,
  onOpenMobileMenu,
}) => {
  const confirm = useConfirm();
  const [viewMode, setViewMode] = useState<'crm' | 'full' | 'suppliers'>('crm');
  const [productEditor, setProductEditor] = useState<Product | 'new' | null>(null);
  const [supplierEditor, setSupplierEditor] = useState<Supplier | 'new' | null>(null);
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

  const filteredSuppliers = useMemo(
    () =>
      suppliers.filter(
        (s) =>
          !search.trim() ||
          s.name.toLowerCase().includes(search.toLowerCase()) ||
          s.edrpou.includes(search) ||
          s.phone.includes(search)
      ),
    [suppliers, search]
  );

  const headerCountText =
    viewMode === 'crm'
      ? `${products.length} позицій`
      : viewMode === 'suppliers'
        ? `${suppliers.length} постач.`
        : `${fullCatalog.length || 1000} позицій`;

  const handleDeleteProductClick = async (p: Product) => {
    if (!onDeleteProduct) return;
    const ok = await confirm({
      title: `Видалити товар «${p.name}»?`,
      message: 'Позицію буде видалено з каталогу CRM і каси (наявні архівні чеки не зміняться).',
      details: [`Код 1С: ${p.code1C}`, `Ціна: ${formatCurrencyUk(p.price, 2)} / ${p.unit}`],
      confirmLabel: 'Видалити товар',
      tone: 'danger',
      irreversible: true,
    });
    if (ok) onDeleteProduct(p.id);
  };

  const handleDeleteSupplierClick = async (s: Supplier) => {
    if (!onDeleteSupplier) return;
    const ok = await confirm({
      title: `Видалити постачальника «${s.name}»?`,
      message: 'Запис постачальника буде видалено з довідника.',
      details: [`ЄДРПОУ: ${s.edrpou || '—'}`, `Контакт: ${s.phone || '—'}`],
      confirmLabel: 'Видалити',
      tone: 'danger',
      irreversible: true,
    });
    if (ok) onDeleteSupplier(s.id);
  };

  return (
    <div className="space-y-4 pb-16">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center gap-3">
          <MobileHeaderButton onOpen={onOpenMobileMenu} />
          <h1 className="text-[32px] md:text-[44px] font-bold tracking-[-0.02em] leading-none">
            <span className="text-[#12141A] dark:text-white">
              {viewMode === 'suppliers' ? 'Постачальники, ' : 'Товари, '}
            </span>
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
              <span>Каталог (1 000)</span>
            </button>
            <button
              type="button"
              data-testid="suppliers-tab-btn"
              onClick={() => {
                setViewMode('suppliers');
                setPage(1);
              }}
              className={`h-8 px-3.5 rounded-full text-[12.5px] font-medium transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                viewMode === 'suppliers'
                  ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                  : 'text-[#5D6475] dark:text-[#B8C5D9] hover:text-[#12141A] dark:hover:text-white'
              }`}
            >
              <Truck className="w-3.5 h-3.5 shrink-0" />
              <span>Постачальники ({suppliers.length})</span>
            </button>
          </div>

          {viewMode === 'crm' && onSaveProduct && (
            <button
              type="button"
              data-testid="add-product-btn"
              onClick={() => setProductEditor('new')}
              className="h-10 px-4 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              Новий товар
            </button>
          )}

          {viewMode === 'suppliers' && onSaveSupplier && (
            <button
              type="button"
              data-testid="add-supplier-btn"
              onClick={() => setSupplierEditor('new')}
              className="h-10 px-4 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              Новий постачальник
            </button>
          )}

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
                {(onSaveProduct || onDeleteProduct) && (
                  <th className="py-3 px-3 font-medium text-right">Дії</th>
                )}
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
                  {(onSaveProduct || onDeleteProduct) && (
                    <td className="px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {onSaveProduct && (
                          <button
                            type="button"
                            onClick={() => setProductEditor(p)}
                            aria-label="Редагувати товар"
                            className="w-8 h-8 rounded-full bg-black/5 dark:bg-white/10 inline-flex items-center justify-center cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {onDeleteProduct && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteProductClick(p)}
                            aria-label="Видалити товар"
                            className="w-8 h-8 rounded-full bg-[#FDE8E6] dark:bg-[#D93829]/20 text-[#A82419] dark:text-[#FF8C82] inline-flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : viewMode === 'suppliers' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredSuppliers.length === 0 ? (
            <div className="md:col-span-2 xl:col-span-3 glass-card rounded-[24px] p-8 text-center text-[13.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
              Постачальників не знайдено. Натисніть «Новий постачальник», щоб додати.
            </div>
          ) : (
            filteredSuppliers.map((s) => (
              <div key={s.id} className="glass-card rounded-[24px] p-5 flex flex-col justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[15px] font-bold text-[#12141A] dark:text-white truncate">{s.name}</div>
                      <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
                        {s.category} {s.edrpou ? `· ЄДРПОУ ${s.edrpou}` : ''}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-[7px] text-[11px] font-semibold shrink-0 ${
                        s.active
                          ? 'bg-[#E5F7EC] dark:bg-[#1E8E4C]/25 text-[#1D6B3B] dark:text-[#75E29C]'
                          : 'bg-black/8 dark:bg-white/10 text-[#5D6475] dark:text-[#B8C5D9]'
                      }`}
                    >
                      {s.active ? 'Активний' : 'Пауза'}
                    </span>
                  </div>
                  <div className="text-[12.5px] text-[#5D6475] dark:text-[#B8C5D9] space-y-0.5">
                    <div>{s.contactName || '—'} · <span className="tabular-nums">{s.phone || '—'}</span></div>
                    {s.email && <div className="truncate">{s.email}</div>}
                    <div className="text-[#004B9B] dark:text-[#7CD4F8] font-medium">{s.paymentTerms}</div>
                  </div>
                </div>
                <div className="pt-2.5 border-t border-black/6 dark:border-white/10 flex items-center justify-end gap-1.5">
                  {onSaveSupplier && (
                    <button
                      type="button"
                      onClick={() => setSupplierEditor(s)}
                      className="h-8 px-3 rounded-full bg-black/5 dark:bg-white/10 text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Змінити
                    </button>
                  )}
                  {onDeleteSupplier && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteSupplierClick(s)}
                      aria-label="Видалити постачальника"
                      className="h-8 px-2.5 rounded-full bg-[#FDE8E6] dark:bg-[#D93829]/20 text-[#A82419] dark:text-[#FF8C82] inline-flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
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
      {productEditor && onSaveProduct && (
        <ProductEditorModal
          initial={productEditor === 'new' ? null : productEditor}
          onSave={(saved, isNew) => {
            onSaveProduct(saved, isNew);
            setProductEditor(null);
          }}
          onClose={() => setProductEditor(null)}
        />
      )}

      {supplierEditor && onSaveSupplier && (
        <SupplierEditorModal
          initial={supplierEditor === 'new' ? null : supplierEditor}
          onSave={(saved, isNew) => {
            onSaveSupplier(saved, isNew);
            setSupplierEditor(null);
          }}
          onClose={() => setSupplierEditor(null)}
        />
      )}
    </div>
  );
};

interface HealthProbe {
  id: string;
  label: string;
  status: 'ok' | 'warning' | 'error' | 'not_connected';
  detail: string;
}

export const ErrorsScreen: React.FC<{
  onOpenMobileMenu: () => void;
  telegramAuthorized?: boolean;
  telegramError?: string | null;
  offlinePendingCount?: number;
  isOnline?: boolean;
  errors?: SystemErrorEntry[];
  onRetryOfflineSync?: () => Promise<void> | void;
  onClearErrors?: () => void;
}> = ({
  onOpenMobileMenu,
  telegramAuthorized = false,
  telegramError = null,
  offlinePendingCount = 0,
  isOnline = true,
  errors = [],
  onRetryOfflineSync,
  onClearErrors,
}) => {
  const confirm = useConfirm();
  const [probes, setProbes] = useState<HealthProbe[]>([]);
  const [checking, setChecking] = useState(false);
  const [severityFilter, setSeverityFilter] = useState<'all' | 'error' | 'warning'>('all');

  const runHealthChecks = async () => {
    setChecking(true);
    const results: HealthProbe[] = [];

    try {
      const r = await fetch('/api/catalog/status', { credentials: 'same-origin' });
      const j = await r.json().catch(() => ({}));
      results.push({
        id: 'catalog',
        label: 'Каталог товарів (PostgreSQL)',
        status: r.ok && j?.ok ? 'ok' : 'warning',
        detail:
          r.ok && j?.ok
            ? `Доступний · режим: ${j.source ?? 'ok'} (${j.totalRows ?? j.total ?? '—'} поз.)`
            : j?.message ?? `HTTP ${r.status}`,
      });
    } catch {
      results.push({
        id: 'catalog',
        label: 'Каталог товарів (PostgreSQL)',
        status: 'error',
        detail: 'Сервер недоступний або відсутнє з’єднання',
      });
    }

    try {
      const r = await fetch('/api/vault/status', {
        credentials: 'same-origin',
        headers: getAuthHeaders(false),
      });
      const j = await r.json().catch(() => ({}));
      const st = j?.data ?? j;
      if (r.ok && st?.r2Reachable) {
        results.push({
          id: 'vault',
          label: 'Е-Архів документів (Cloudflare R2)',
          status: 'ok',
          detail: `R2 підключено · ${st.totalDocuments ?? 0} док.`,
        });
      } else if (r.ok) {
        results.push({
          id: 'vault',
          label: 'Е-Архів документів (Cloudflare R2)',
          status: 'warning',
          detail: st?.lastError || `Режим: ${st?.storageMode ?? 'local_preview'} (R2 не підключено)`,
        });
      } else {
        results.push({
          id: 'vault',
          label: 'Е-Архів документів (Cloudflare R2)',
          status: 'warning',
          detail: j?.message ?? `HTTP ${r.status}`,
        });
      }
    } catch {
      results.push({
        id: 'vault',
        label: 'Е-Архів документів (Cloudflare R2)',
        status: 'error',
        detail: 'Помилка запиту до /api/vault/status',
      });
    }

    results.push({
      id: 'telegram',
      label: 'Telegram MTProto',
      status: telegramError ? 'error' : telegramAuthorized ? 'ok' : 'warning',
      detail: telegramError
        ? telegramError
        : telegramAuthorized
          ? 'Сесія активна'
          : 'Не авторизовано — підключіть у розділі «Чати»',
    });

    results.push({
      id: 'pos_queue',
      label: 'Офлайн-черга POS',
      status: !isOnline ? 'warning' : offlinePendingCount > 0 ? 'warning' : 'ok',
      detail: !isOnline
        ? `Немає інтернету · у черзі ${offlinePendingCount} чек.`
        : offlinePendingCount > 0
          ? `${offlinePendingCount} чек. очікують синхронізації`
          : 'Усі чеки синхронізовано',
    });

    results.push({
      id: 'instagram',
      label: 'Instagram Direct',
      status: 'not_connected',
      detail: 'Інтеграція не підключена (доступний лише Telegram)',
    });

    results.push({
      id: 'viber',
      label: 'Viber',
      status: 'not_connected',
      detail: 'Інтеграція не підключена (доступний лише Telegram)',
    });

    results.push({
      id: 'onec',
      label: 'Обмін з 1С',
      status: 'warning',
      detail: 'Файловий обмін (CSV/JSON імпорт та експорт) · прямий HTTP-API не підключений',
    });

    setProbes(results);
    setChecking(false);
  };

  useEffect(() => {
    void runHealthChecks();
  }, [telegramAuthorized, telegramError, offlinePendingCount, isOnline]);

  const visibleErrors = errors.filter(
    (e) => severityFilter === 'all' || e.severity === severityFilter
  );

  const activeIssuesCount =
    probes.filter((p) => p.status === 'error').length +
    errors.filter((e) => e.severity === 'error').length;

  const handleClear = async () => {
    if (!onClearErrors) return;
    const ok = await confirm({
      title: 'Очистити журнал помилок?',
      message: 'Усі зафіксовані системні повідомлення та помилки буде видалено з журналу.',
      confirmLabel: 'Очистити',
      tone: 'warning',
    });
    if (ok) onClearErrors();
  };

  return (
    <div className="space-y-4 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <MobileHeaderButton onOpen={onOpenMobileMenu} />
          <h1 className="text-[32px] md:text-[44px] font-bold tracking-[-0.02em] leading-none text-[#12141A] dark:text-white">
            Моніторинг і помилки
          </h1>
          {activeIssuesCount > 0 && (
            <span className="h-7 px-2.5 rounded-full bg-[#FDE8E6] dark:bg-[#D93829]/25 text-[#A82419] dark:text-[#FF8C82] text-[12.5px] font-bold tabular-nums inline-flex items-center">
              {activeIssuesCount}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {offlinePendingCount > 0 && onRetryOfflineSync && (
            <button
              type="button"
              disabled={!isOnline}
              onClick={() => void onRetryOfflineSync()}
              className="h-9 px-3.5 rounded-full bg-[#E5A924] text-[#12141A] text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Синхронізувати POS ({offlinePendingCount})
            </button>
          )}
          <button
            type="button"
            onClick={() => void runHealthChecks()}
            disabled={checking}
            className="h-9 px-3.5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
            Перевірити зараз
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
        {probes.map((p) => {
          const badge =
            p.status === 'ok'
              ? { cls: 'bg-[#E5F7EC] dark:bg-[#1E8E4C]/25 text-[#1D6B3B] dark:text-[#75E29C]', icon: CheckCircle2, label: 'OK' }
              : p.status === 'error'
                ? { cls: 'bg-[#FDE8E6] dark:bg-[#D93829]/25 text-[#A82419] dark:text-[#FF8C82]', icon: XCircle, label: 'Помилка' }
                : p.status === 'not_connected'
                  ? { cls: 'bg-black/8 dark:bg-white/10 text-[#5D6475] dark:text-[#B8C5D9]', icon: WifiOff, label: 'Не підкл.' }
                  : { cls: 'bg-[#FFF5D6] dark:bg-[#E5A924]/25 text-[#7A5400] dark:text-[#FCD36A]', icon: AlertTriangle, label: 'Увага' };
          const Icon = badge.icon;
          return (
            <div key={p.id} className="glass-card rounded-[20px] p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="text-[14px] font-bold text-[#12141A] dark:text-white">{p.label}</div>
                <span className={`px-2 py-0.5 rounded-[7px] text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 ${badge.cls}`}>
                  <Icon className="w-3 h-3" />
                  {badge.label}
                </span>
              </div>
              <div className="text-[12.5px] text-[#5D6475] dark:text-[#B8C5D9]">{p.detail}</div>
            </div>
          );
        })}
      </div>

      <div className="glass-card rounded-[24px] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-[16px] font-bold text-[#12141A] dark:text-white">
              Журнал системних подій та помилок ({errors.length})
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            {(['all', 'error', 'warning'] as const).map((sev) => (
              <button
                key={sev}
                type="button"
                onClick={() => setSeverityFilter(sev)}
                className={`h-8 px-3 rounded-full text-[12px] font-semibold cursor-pointer ${
                  severityFilter === sev
                    ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                    : 'bg-black/5 dark:bg-white/10 text-[#5D6475] dark:text-[#B8C5D9]'
                }`}
              >
                {sev === 'all' ? 'Усі' : sev === 'error' ? 'Помилки' : 'Попередження'}
              </button>
            ))}
            {errors.length > 0 && onClearErrors && (
              <button
                type="button"
                onClick={() => void handleClear()}
                className="h-8 px-3 rounded-full bg-[#FDE8E6] dark:bg-[#D93829]/20 text-[#A82419] dark:text-[#FF8C82] text-[12px] font-semibold cursor-pointer"
              >
                Очистити
              </button>
            )}
          </div>
        </div>

        {visibleErrors.length === 0 ? (
          <div className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE] py-6 text-center">
            У журналі немає зафіксованих помилок за вибраним фільтром.
          </div>
        ) : (
          <div className="divide-y divide-black/6 dark:divide-white/8">
            {visibleErrors.map((err) => {
              const dt = new Date(err.timestampIso);
              const ts = Number.isNaN(dt.getTime())
                ? err.timestampIso
                : `${String(dt.getDate()).padStart(2, '0')}.${String(dt.getMonth() + 1).padStart(2, '0')} ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
              return (
                <div key={err.id} className="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-[13px]">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-[7px] text-[11px] font-semibold ${
                          err.severity === 'error'
                            ? 'bg-[#FDE8E6] dark:bg-[#D93829]/25 text-[#A82419] dark:text-[#FF8C82]'
                            : 'bg-[#FFF5D6] dark:bg-[#E5A924]/25 text-[#7A5400] dark:text-[#FCD36A]'
                        }`}
                      >
                        {err.source}
                      </span>
                      <span className="font-semibold text-[#12141A] dark:text-white">{err.title}</span>
                    </div>
                    <div className="text-[12.5px] text-[#5D6475] dark:text-[#B8C5D9] break-words">{err.message}</div>
                  </div>
                  <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums shrink-0">{ts}</div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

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
