import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  Download,
  ShoppingBag,
  Receipt as ReceiptIcon,
  Package,
  Lock,
  X,
  FileCheck2,
  ShieldAlert,
} from 'lucide-react';
import type {
  FopEntityConfig,
  PosCartItem,
  PosReceipt,
  Product,
  ProductCategory,
  RetailOutlet,
  TradeLocationRegistry,
} from '../types/crm';
import { formatCurrencyUk, formatQtyUk } from '../utils/formatters';
import {
  calculatePosCartTotal,
  exportReceiptsTo1CCsv,
  getProductStockForOutlet,
  RETAIL_OUTLETS,
} from '../utils/businessLogic';
import {
  calculateFiscalReceiptBreakdown,
  round2,
  validateFop3SaleCompliance,
} from '../utils/fop3Accounting';
import { getTodayIso } from '../utils/dateUtils';
import { MobileHeaderButton } from '../components/Sidebar';

interface PosScreenProps {
  products: Product[];
  receipts: PosReceipt[];
  fopConfig: FopEntityConfig;
  locations: TradeLocationRegistry[];
  lockedOutlet?: RetailOutlet;
  cashierName?: string;
  onRecordSale: (
    outlet: RetailOutlet,
    items: PosCartItem[],
    paymentMethod: 'Готівка' | 'Картка'
  ) => void;
  onCloseShiftZReport: (
    outlet: RetailOutlet,
    shiftReceipts: PosReceipt[],
    options?: { serviceInCash?: number; serviceOutCash?: number }
  ) => Promise<void> | void;
  onExport1C: () => void;
  onOpenMobileMenu: () => void;
}

const POS_CATEGORIES: ('Усі' | ProductCategory)[] = [
  'Усі',
  'Пиво розливне',
  'Пиво пляшкове',
  'Риба',
  'М’ясні снеки',
  'Горіхи та сухарики',
  'Чипси',
];

export const PosScreen: React.FC<PosScreenProps> = ({
  products,
  receipts,
  fopConfig,
  locations,
  lockedOutlet,
  cashierName,
  onRecordSale,
  onCloseShiftZReport,
  onExport1C,
  onOpenMobileMenu,
}) => {
  const [outlet, setOutlet] = useState<RetailOutlet>(lockedOutlet ?? 'Точка «Центр»');
  useEffect(() => {
    if (lockedOutlet) {
      setOutlet(lockedOutlet);
    }
  }, [lockedOutlet]);
  const effectiveOutlet: RetailOutlet = lockedOutlet ?? outlet;
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'Усі' | ProductCategory>('Усі');
  const [paymentMethod, setPaymentMethod] = useState<'Готівка' | 'Картка'>('Готівка');
  const [cart, setCart] = useState<PosCartItem[]>([]);
  const [complianceError, setComplianceError] = useState<string | null>(null);
  const [closeShiftOpen, setCloseShiftOpen] = useState(false);
  const [serviceInInput, setServiceInInput] = useState('2000');
  const [serviceOutInput, setServiceOutInput] = useState('0');
  const [closingShift, setClosingShift] = useState(false);

  // Volume / Weight bottom sheet state
  const [sheetProduct, setSheetProduct] = useState<Product | null>(null);
  const [sheetQty, setSheetQty] = useState('1.5');

  // Mobile POS tab & cart drawer state (390x844 view)
  const [mobileTab, setMobileTab] = useState<'sale' | 'journal' | 'catalog'>('sale');
  const [isMobileCartOpen, setIsMobileCartOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => {
      setIsMobileViewport(mq.matches);
      if (!mq.matches) {
        setIsMobileCartOpen(false);
      }
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const nextReceiptNumber = receipts.length === 0 ? 1 : Math.max(0, ...receipts.map((r) => r.number)) + 1;
  const outletReceipts = useMemo(
    () => receipts.filter((r) => r.outlet === effectiveOutlet),
    [receipts, effectiveOutlet]
  );

  const getOutletStock = (p: Product) => getProductStockForOutlet(p, effectiveOutlet);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (category !== 'Усі' && p.category !== category) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || p.barcode.includes(q);
    });
  }, [products, search, category]);

  const cartTotal = calculatePosCartTotal(cart);
  const cartBreakdown = useMemo(
    () => calculateFiscalReceiptBreakdown(cart, products, fopConfig),
    [cart, products, fopConfig]
  );

  const activeLocation = useMemo(
    () => locations.find((l) => l.outletName === effectiveOutlet) ?? locations[0],
    [locations, effectiveOutlet]
  );

  const todayIso = getTodayIso();
  const shiftPreview = useMemo(() => {
    const todayOutletReceipts = outletReceipts.filter(
      (r) => (r.isoDate ?? todayIso) === todayIso
    );
    const sourceReceipts = todayOutletReceipts.length > 0 ? todayOutletReceipts : outletReceipts;
    let cash = 0;
    let card = 0;
    let excise = 0;
    for (const r of sourceReceipts) {
      const bd = calculateFiscalReceiptBreakdown(r.items, products, fopConfig, {
        isReturn: r.isReturn,
      });
      if (r.paymentMethod === 'Готівка') cash += bd.totalGross;
      else card += bd.totalGross;
      excise += bd.exciseTax5Amount;
    }
    return {
      receipts: sourceReceipts,
      count: sourceReceipts.length,
      cash: round2(cash),
      card: round2(card),
      total: round2(cash + card),
      excise: round2(excise),
    };
  }, [outletReceipts, products, fopConfig, todayIso]);

  const addItemToCart = (product: Product, qtyToAdd: number) => {
    setComplianceError(null);
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        return prev.map((i) =>
          i.productId === product.id
            ? { ...i, qty: Math.round((i.qty + qtyToAdd) * 100) / 100 }
            : i
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          unit: product.unit,
          price: product.price,
          qty: qtyToAdd,
        },
      ];
    });
  };

  const handleTileClick = (p: Product) => {
    if (p.unit === 'л' || p.unit === 'кг' || p.unit === '50 г') {
      setSheetProduct(p);
      setSheetQty(p.unit === 'л' ? '1.5' : p.unit === '50 г' ? '250' : '0.5');
    } else {
      addItemToCart(p, 1);
    }
  };

  const updateCartQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.productId !== productId) return item;
          const step = item.unit === 'л' ? 0.5 : item.unit === 'кг' ? 0.1 : 1;
          const next = Math.round((item.qty + delta * step) * 100) / 100;
          return { ...item, qty: next };
        })
        .filter((item) => item.qty > 0)
    );
  };

  const handleCompleteSale = () => {
    if (cart.length === 0) return;
    const compliance = validateFop3SaleCompliance(cart, products, 'retail_pos');
    if (!compliance.allowed) {
      setComplianceError(
        `${compliance.blockReason ?? 'Операція заборонена'} (${compliance.legalBasis ?? 'ПКУ'})`
      );
      return;
    }
    setComplianceError(null);
    onRecordSale(effectiveOutlet, cart, paymentMethod);
    setCart([]);
    setIsMobileCartOpen(false);
  };

  const handleConfirmCloseShift = async () => {
    setClosingShift(true);
    try {
      await onCloseShiftZReport(effectiveOutlet, shiftPreview.receipts, {
        serviceInCash: Number(serviceInInput.replace(',', '.')) || 0,
        serviceOutCash: Number(serviceOutInput.replace(',', '.')) || 0,
      });
      setCloseShiftOpen(false);
    } finally {
      setClosingShift(false);
    }
  };

  const handleDownload1CCsv = () => {
    const csv = exportReceiptsTo1CCsv(outletReceipts);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pinta-1c-${effectiveOutlet.replace(/[^\wа-яА-ЯіІїЇєЄ]+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onExport1C();
  };

  const unexportedReceipts = outletReceipts.filter((r) => !r.exportedTo1C);
  const unexportedSum = unexportedReceipts.reduce((s, r) => s + r.total, 0);

  return (
    <div className="space-y-4 pb-20 md:pb-16">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <MobileHeaderButton onOpen={onOpenMobileMenu} />
          <h1 className="text-[28px] md:text-[40px] font-bold tracking-[-0.02em] leading-none truncate">
            <span className="text-[#12141A] dark:text-white">Каса, </span>
            <span className="text-[#8A91A3] dark:text-[#A8B7CE]">
              точка «{effectiveOutlet.replace('Точка «', '').replace('»', '')}»
            </span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="px-3.5 py-1.5 rounded-full bg-[#FFF5D6] dark:bg-[#E5A924]/20 text-[#7A5400] dark:text-[#FCD36A] border border-[#E5A924]/25 text-[12.5px] font-semibold inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#D93829] dark:bg-[#FF7367]" />
            офлайн: {outletReceipts.length} чеків локації
          </span>

          {lockedOutlet ? (
            <span
              data-testid="pos-locked-outlet"
              className="glass-card rounded-full h-10 px-4 text-[13px] font-semibold text-[#12141A] dark:text-white inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5 text-[#004B9B] dark:text-[#7CD4F8] shrink-0" />
              <span>
                {effectiveOutlet}
                {cashierName ? ` · ${cashierName}` : ' · закріплена каса'}
              </span>
            </span>
          ) : (
            <select
              aria-label="Вибрати точку продажу"
              value={effectiveOutlet}
              onChange={(e) => setOutlet(e.target.value as RetailOutlet)}
              className="hidden md:block glass-card rounded-full h-10 px-4 text-[13px] font-medium text-[#12141A] dark:text-white focus:outline-none cursor-pointer"
            >
              {RETAIL_OUTLETS.map((ro) => (
                <option key={ro} value={ro} className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
                  {ro}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            data-testid="open-close-shift-btn"
            onClick={() => setCloseShiftOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-full bg-[#004B9B] hover:bg-[#063B7A] text-white text-[13px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileCheck2 className="w-4 h-4 shrink-0" />
            Закрити зміну (Z-звіт)
          </button>

          <button
            type="button"
            onClick={handleDownload1CCsv}
            className="hidden md:inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-full bg-white/80 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] font-medium text-[#12141A] dark:text-white hover:bg-white dark:hover:bg-white/15 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4 shrink-0" />
            Вивантажити в 1С
          </button>

          {isMobileViewport && (
            <button
              type="button"
              data-testid="mobile-cart-open-btn"
              onClick={() => setIsMobileCartOpen(true)}
              aria-label={`Переглянути кошик (${cart.length} позицій)`}
              className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-4 h-4 shrink-0" />
              <span>Кошик ({cart.length})</span>
            </button>
          )}
        </div>
      </div>

      {/* DESKTOP POS LAYOUT (md and up) */}
      {!isMobileViewport && (
      <div className="grid grid-cols-12 gap-4 items-start">
        {/* Left 2/3: Search + Categories + 150px Glass Product Tiles */}
        <div className="col-span-8 space-y-3.5 min-w-0">
          <div className="glass-card rounded-full h-12 px-4 flex items-center gap-3">
            <Search className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Скануйте штрихкод або введіть назву"
              className="w-full min-w-0 bg-transparent text-[14.5px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#A8B7CE] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {POS_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`h-9 px-3.5 rounded-full text-[12.5px] font-medium cursor-pointer transition-colors inline-flex items-center justify-center whitespace-nowrap ${
                  category === cat
                    ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                    : 'glass-card text-[#5D6475] dark:text-[#B5BDCE]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {filteredProducts.map((p) => {
              const stock = getOutletStock(p);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleTileClick(p)}
                  className="glass-card rounded-[20px] p-4 min-h-[150px] min-w-0 overflow-hidden flex flex-col justify-between text-left hover:bg-white/90 dark:hover:bg-white/15 transition-all cursor-pointer group"
                >
                  <div className="flex items-start justify-between gap-2 w-full min-w-0">
                    <div className="text-[14px] font-bold text-[#12141A] dark:text-white leading-snug min-w-0 break-words">
                      {p.name}
                    </div>
                    {(p.unit === 'л' || p.unit === 'кг' || p.unit === '50 г') && (
                      <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] text-[11px] font-bold leading-none shrink-0 whitespace-nowrap">
                        {p.unit}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1 pt-2 w-full min-w-0">
                    {p.isExcise && p.uktzedCode && (
                      <div className="font-mono text-[10.5px] font-semibold text-[#004B9B] dark:text-[#7CD4F8] truncate tabular-nums">
                        УКТ ЗЕД {p.uktzedCode} · Акциз 5%
                      </div>
                    )}
                    <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums truncate">
                      На точці: {formatQtyUk(stock, p.unit)}
                    </div>
                    <div className="text-[15px] font-bold text-[#12141A] dark:text-white tabular-nums truncate">
                      {formatCurrencyUk(p.price, 2)} / {p.unit}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right 1/3: Sticky Cart Card Чек № 148 */}
        <div className="col-span-4 glass-card rounded-[24px] p-5 sticky top-4 space-y-4 min-w-0 overflow-hidden">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[20px] font-bold text-[#12141A] dark:text-white tabular-nums truncate">
              Чек № {nextReceiptNumber}
            </h2>
            <button
              type="button"
              onClick={() => setCart([])}
              aria-label="Очистити чек"
              className="w-8 h-8 rounded-full hover:bg-white/70 dark:hover:bg-white/15 inline-flex items-center justify-center text-[#8A91A3] dark:text-[#A8B7CE] hover:text-[#12141A] dark:hover:text-white cursor-pointer shrink-0"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>

          {cart.length === 0 ? (
            <div className="py-10 text-center text-[13.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
              Додайте позиції з каталогу ліворуч
            </div>
          ) : (
            <div className="divide-y divide-black/6 dark:divide-white/10 max-h-[300px] overflow-y-auto pr-1">
              {cart.map((item) => (
                <div key={item.productId} className="py-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-[13.5px] font-semibold text-[#12141A] dark:text-white">
                      {item.name}
                    </div>
                    <div className="text-[14px] font-bold text-[#12141A] dark:text-white tabular-nums shrink-0">
                      {formatCurrencyUk(item.price * item.qty, 2)}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums">
                      {formatCurrencyUk(item.price, 2)} / {item.unit} ×{' '}
                      {formatQtyUk(item.qty, item.unit)}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.productId, -1)}
                        aria-label={`Зменшити кількість ${item.name}`}
                        className="w-7 h-7 rounded-full bg-white/85 dark:bg-white/15 border border-black/10 dark:border-white/15 text-[#12141A] dark:text-white inline-flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.productId, 1)}
                        aria-label={`Збільшити кількість ${item.name}`}
                        className="w-7 h-7 rounded-full bg-white/85 dark:bg-white/15 border border-black/10 dark:border-white/15 text-[#12141A] dark:text-white inline-flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="pt-3 border-t border-black/8 dark:border-white/10 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[14px] text-[#8A91A3] dark:text-[#A8B7CE]">Разом</span>
              <span className="text-[clamp(24px,2.1vw,32px)] font-bold tracking-tight text-[#12141A] dark:text-white tabular-nums truncate">
                {formatCurrencyUk(cartTotal, 2)}
              </span>
            </div>

            {cart.length > 0 && (
              <div
                data-testid="pos-fiscal-breakdown"
                className="rounded-[12px] bg-[#F4F7FB] dark:bg-white/5 border border-black/6 dark:border-white/10 px-3 py-2 text-[11.5px] text-[#4B5263] dark:text-[#C5D2E6] space-y-0.5 tabular-nums"
              >
                <div className="flex justify-between gap-2">
                  <span>У т.ч. роздрібний акциз 5%:</span>
                  <strong className="text-[#004B9B] dark:text-[#7CD4F8]">
                    {formatCurrencyUk(cartBreakdown.exciseTax5Amount, 2)}
                  </strong>
                </div>
                {cartBreakdown.vatAmount > 0 && (
                  <div className="flex justify-between gap-2">
                    <span>ПДВ (20%):</span>
                    <strong>{formatCurrencyUk(cartBreakdown.vatAmount, 2)}</strong>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <span>База ЄП ({fopConfig.singleTaxRate}%) + ВЗ 1%:</span>
                  <strong>{formatCurrencyUk(cartBreakdown.singleTaxIncomeBase, 2)}</strong>
                </div>
              </div>
            )}

            {complianceError && (
              <div className="rounded-[12px] bg-[#DC2626]/10 border border-[#DC2626]/25 px-3 py-2 text-[12px] text-[#DC2626] dark:text-[#FF8C82] flex items-start gap-1.5">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{complianceError}</span>
              </div>
            )}

            <div className="glass-card rounded-full p-1 grid grid-cols-2">
              {(['Готівка', 'Картка'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPaymentMethod(m)}
                  className={`h-9 rounded-full text-[13px] font-medium inline-flex items-center justify-center cursor-pointer transition-colors ${
                    paymentMethod === m
                      ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                      : 'text-[#5D6475] dark:text-[#B5BDCE]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={cart.length === 0}
              data-testid="pos-complete-sale-btn"
              onClick={handleCompleteSale}
              className="w-full h-12 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[14.5px] font-semibold inline-flex items-center justify-center disabled:opacity-40 cursor-pointer hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              Записати продаж
            </button>
          </div>
        </div>
      </div>
      )}

      {/* MOBILE POS LAYOUT (<768px power outage mode) */}
      {isMobileViewport && (
      <div className="space-y-3">
        <div className="glass-card rounded-full p-1 grid grid-cols-3 gap-1">
          {[
            { id: 'sale', label: 'Продаж', icon: ShoppingBag },
            { id: 'journal', label: 'Журнал', icon: ReceiptIcon },
            { id: 'catalog', label: 'Каталог', icon: Package },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = mobileTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMobileTab(tab.id as typeof mobileTab)}
                className={`h-9 rounded-full flex items-center justify-center gap-1.5 text-[12.5px] font-semibold cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                    : 'text-[#5D6475] dark:text-[#B5BDCE]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {cart.length > 0 && mobileTab === 'sale' && (
          <div className="glass-card rounded-[18px] px-3.5 py-2.5 flex items-center justify-between gap-2.5">
            <div className="min-w-0 leading-tight">
              <div className="text-[11px] font-medium text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums truncate">
                Чек № {nextReceiptNumber} · {cart.length} поз.
              </div>
              <div className="text-[14.5px] font-bold text-[#12141A] dark:text-white tabular-nums">
                {formatCurrencyUk(cartTotal, 2)}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="mobile-cart-bar-view-btn"
                onClick={() => setIsMobileCartOpen(true)}
                className="h-10 px-3 rounded-full bg-white/85 dark:bg-white/15 border border-black/10 dark:border-white/15 text-[#12141A] dark:text-white text-[12px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
              >
                <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                <span>Кошик</span>
              </button>
              <button
                type="button"
                onClick={handleCompleteSale}
                className="h-10 px-3.5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12px] font-semibold shrink-0 cursor-pointer whitespace-nowrap"
              >
                Записати
              </button>
            </div>
          </div>
        )}

        {mobileTab === 'sale' && (
          <>
            <div className="glass-card rounded-full h-11 px-4 flex items-center gap-2">
              <Search className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Штрихкод або назва…"
                className="w-full bg-transparent text-[14px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#96A8C2] focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              {POS_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`h-8 px-3 rounded-full text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                    category === cat
                      ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                      : 'glass-card text-[#5D6475] dark:text-[#B5BDCE]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="glass-card rounded-[20px] divide-y divide-black/6 dark:divide-white/10">
              {filteredProducts.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleTileClick(p)}
                  className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-white/50 dark:hover:bg-white/5 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold text-[#12141A] dark:text-white truncate">
                      {p.name}
                    </div>
                    <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums">
                      Залишок: {formatQtyUk(getOutletStock(p), p.unit)}
                    </div>
                  </div>
                  <div className="text-[13.5px] font-bold text-[#12141A] dark:text-white tabular-nums shrink-0">
                    {formatCurrencyUk(p.price, 2)} / {p.unit}
                  </div>
                </button>
              ))}
            </div>
          </>
        )}

        {mobileTab === 'journal' && (
          <div className="space-y-3">
            <div className="glass-card rounded-[20px] p-4 space-y-3">
              <div className="text-[14px] font-semibold text-[#12141A] dark:text-white tabular-nums">
                {unexportedReceipts.length} чеків ·{' '}
                {formatCurrencyUk(unexportedSum, 2)} не вивантажено в 1С ({effectiveOutlet})
              </div>
              <button
                type="button"
                onClick={handleDownload1CCsv}
                className="w-full h-11 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[14px] font-semibold cursor-pointer"
              >
                Вивантажити в 1С
              </button>
            </div>

            <div className="glass-card rounded-[20px] divide-y divide-black/6 dark:divide-white/10">
              {outletReceipts.map((r) => (
                <div key={r.id} className="px-4 py-3 flex items-center justify-between text-[13px] text-[#12141A] dark:text-white">
                  <div>
                    <div className="font-semibold">
                      Чек №{r.number} · {r.paymentMethod}
                    </div>
                    <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
                      {r.time} · {r.items.length} поз.
                    </div>
                  </div>
                  <div className="font-bold tabular-nums">{formatCurrencyUk(r.total, 2)}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {mobileTab === 'catalog' && (
          <div className="glass-card rounded-[20px] divide-y divide-black/6 dark:divide-white/10">
            {products.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleTileClick(p)}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left text-[13px] text-[#12141A] dark:text-white hover:bg-white/50 dark:hover:bg-white/5 transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="font-semibold truncate">{p.name}</div>
                  <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE]">{p.code1C}</div>
                </div>
                <div className="font-bold tabular-nums shrink-0 whitespace-nowrap">
                  {formatCurrencyUk(p.price, 2)} / {p.unit}
                </div>
              </button>
            ))}
          </div>
        )}

      </div>
      )}

      {/* Mobile Shopping Cart Drawer / Bottom Sheet */}
      {isMobileViewport &&
        isMobileCartOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[75] flex items-end justify-center bg-[#12141A]/45 dark:bg-black/65 backdrop-blur-sm"
            onClick={() => setIsMobileCartOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Кошик чеку № ${nextReceiptNumber}`}
              data-testid="mobile-cart-drawer"
              onClick={(e) => e.stopPropagation()}
              className="glass-card w-full max-w-[520px] max-h-[85vh] flex flex-col rounded-t-[24px] p-5 space-y-4 shadow-2xl dark:bg-[#162235]/95 dark:border-white/15"
            >
              <div className="w-10 h-1.5 bg-black/15 dark:bg-white/25 rounded-full mx-auto -mt-1 shrink-0" />

              <div className="flex items-center justify-between gap-2 shrink-0">
                <div className="min-w-0">
                  <div className="text-[11.5px] font-medium text-[#8A91A3] dark:text-[#A8B7CE]">
                    {effectiveOutlet}
                  </div>
                  <h2 className="text-[20px] font-bold text-[#12141A] dark:text-white tabular-nums truncate">
                    Кошик · Чек № {nextReceiptNumber}
                  </h2>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {cart.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setCart([])}
                      aria-label="Очистити кошик"
                      className="w-10 h-10 rounded-full bg-white/80 dark:bg-white/10 text-[#8A91A3] dark:text-[#A8B7CE] hover:text-[#D93829] dark:hover:text-[#FF8C82] flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsMobileCartOpen(false)}
                    aria-label="Закрити кошик"
                    className="w-10 h-10 rounded-full bg-white/80 dark:bg-white/10 text-[#12141A] dark:text-white flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {cart.length === 0 ? (
                <div className="py-10 text-center space-y-3">
                  <div className="text-[14px] text-[#8A91A3] dark:text-[#A8B7CE]">
                    Кошик порожній — додайте позиції з каталогу
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMobileCartOpen(false);
                      setMobileTab('sale');
                    }}
                    className="h-11 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13.5px] font-semibold inline-flex items-center justify-center cursor-pointer"
                  >
                    До вітрини
                  </button>
                </div>
              ) : (
                <>
                  <div className="divide-y divide-black/6 dark:divide-white/10 overflow-y-auto pr-1 flex-1 min-h-0">
                    {cart.map((item) => (
                      <div key={item.productId} className="py-3 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="text-[14px] font-semibold text-[#12141A] dark:text-white min-w-0">
                            {item.name}
                          </div>
                          <div className="text-[14.5px] font-bold text-[#12141A] dark:text-white tabular-nums shrink-0">
                            {formatCurrencyUk(item.price * item.qty, 2)}
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[12.5px] text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums">
                            {formatCurrencyUk(item.price, 2)} / {item.unit} ×{' '}
                            {formatQtyUk(item.qty, item.unit)}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => updateCartQty(item.productId, -1)}
                              aria-label={`Зменшити кількість ${item.name}`}
                              className="w-10 h-10 rounded-full bg-white/85 dark:bg-white/15 border border-black/10 dark:border-white/15 text-[#12141A] dark:text-white inline-flex items-center justify-center cursor-pointer shrink-0"
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => updateCartQty(item.productId, 1)}
                              aria-label={`Збільшити кількість ${item.name}`}
                              className="w-10 h-10 rounded-full bg-white/85 dark:bg-white/15 border border-black/10 dark:border-white/15 text-[#12141A] dark:text-white inline-flex items-center justify-center cursor-pointer shrink-0"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="pt-3 border-t border-black/8 dark:border-white/10 space-y-3 shrink-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[14px] text-[#8A91A3] dark:text-[#A8B7CE]">Разом</span>
                      <span className="text-[26px] font-bold tracking-tight text-[#12141A] dark:text-white tabular-nums">
                        {formatCurrencyUk(cartTotal, 2)}
                      </span>
                    </div>

                    <div className="glass-card rounded-full p-1 grid grid-cols-2">
                      {(['Готівка', 'Картка'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setPaymentMethod(m)}
                          className={`h-10 rounded-full text-[13px] font-medium inline-flex items-center justify-center cursor-pointer transition-colors ${
                            paymentMethod === m
                              ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                              : 'text-[#5D6475] dark:text-[#B5BDCE]'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={handleCompleteSale}
                      className="w-full h-12 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[14.5px] font-semibold inline-flex items-center justify-center cursor-pointer whitespace-nowrap"
                    >
                      Записати продаж
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* Bottom Sheet / Modal for Volume (Об’єм) or Weight (portaled above sidebar active bridge & dock) */}
      {sheetProduct &&
        createPortal(
          <div
            className="fixed inset-0 z-[80] flex items-end md:items-center justify-center bg-[#12141A]/40 dark:bg-black/60 backdrop-blur-sm p-0 md:p-4"
            onClick={() => setSheetProduct(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={sheetProduct.unit === 'л' ? 'Об’єм' : 'Вага'}
              onClick={(e) => e.stopPropagation()}
              className="glass-card w-full max-w-[440px] rounded-t-[24px] md:rounded-[24px] p-6 space-y-4 shadow-2xl dark:bg-[#162235]/95 dark:border-white/15"
            >
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[12px] font-semibold text-[#8A91A3] dark:text-[#A8B7CE]">
                    {sheetProduct.unit === 'л' ? 'Об’єм' : 'Вага · ціна за 50 г'}
                  </div>
                  <h3 className="text-[18px] font-bold text-[#12141A] dark:text-white">
                    {sheetProduct.name}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSheetProduct(null)}
                  aria-label="Закрити вибір об’єму"
                  className="w-9 h-9 rounded-full bg-white/80 dark:bg-white/10 text-[#12141A] dark:text-white flex items-center justify-center cursor-pointer hover:bg-black/5 dark:hover:bg-white/20 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {(sheetProduct.unit === 'л'
                  ? ['0.5', '1', '1.5', '2', '5']
                  : sheetProduct.unit === '50 г'
                    ? ['50', '100', '150', '250', '500']
                    : ['0.2', '0.3', '0.5', '1', '2']
                ).map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setSheetQty(val)}
                    className={`h-9 px-3.5 rounded-full text-[13px] font-semibold cursor-pointer tabular-nums transition-colors ${
                      sheetQty === val
                        ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                        : 'bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[#12141A] dark:text-white'
                    }`}
                  >
                    {sheetProduct.unit === '50 г'
                      ? `${val} г`
                      : `${val.replace('.', ',')} ${sheetProduct.unit}`}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between gap-4 pt-1">
                <div className="flex-1">
                  <label className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE]" htmlFor="pos-qty-input">
                    {sheetProduct.unit === '50 г' ? 'Вага (г)' : `Кількість (${sheetProduct.unit})`}
                  </label>
                  <input
                    id="pos-qty-input"
                    type="number"
                    step={sheetProduct.unit === '50 г' ? '50' : '0.1'}
                    min={sheetProduct.unit === '50 г' ? '50' : '0.1'}
                    value={sheetQty}
                    onChange={(e) => setSheetQty(e.target.value)}
                    className="w-full h-11 px-3.5 mt-1 rounded-[14px] bg-white/90 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[#12141A] dark:text-white text-[16px] font-bold tabular-nums focus:outline-none"
                  />
                </div>
                <div className="text-right">
                  <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE]">Сума</div>
                  <div className="text-[22px] font-bold text-[#12141A] dark:text-white tabular-nums">
                    {formatCurrencyUk(
                      sheetProduct.unit === '50 г'
                        ? ((Number(sheetQty) || 0) / 50) * sheetProduct.price
                        : (Number(sheetQty) || 0) * sheetProduct.price,
                      2
                    )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  const rawNum = Number(sheetQty) || 0;
                  const qtyToAdd =
                    sheetProduct.unit === '50 г'
                      ? Math.round((rawNum / 50) * 100) / 100
                      : rawNum;
                  if (qtyToAdd > 0) {
                    addItemToCart(sheetProduct, qtyToAdd);
                  }
                  setSheetProduct(null);
                }}
                className="w-full h-11 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[14px] font-semibold inline-flex items-center justify-center cursor-pointer"
              >
                Додати в чек
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* Close Shift WORM Z-Report Modal */}
      {closeShiftOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[82] flex items-center justify-center p-4 bg-[#12141A]/45 dark:bg-black/65 backdrop-blur-sm"
            onClick={() => setCloseShiftOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Закриття зміни та формування Z-звіту"
              data-testid="close-shift-zreport-modal"
              onClick={(e) => e.stopPropagation()}
              className="glass-card w-full max-w-[470px] rounded-[24px] p-6 space-y-4 shadow-2xl bg-white dark:bg-[#162235]"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[11.5px] font-semibold uppercase tracking-wider text-[#004B9B] dark:text-[#7CD4F8]">
                    Фіскальне закриття зміни ПРРО (WORM 5 років)
                  </div>
                  <h3 className="text-[19px] font-bold text-[#12141A] dark:text-white mt-0.5">
                    {effectiveOutlet}
                  </h3>
                  {activeLocation && (
                    <div className="text-[11.5px] font-mono text-[#6C788C] dark:text-[#A8B7CE] tabular-nums">
                      ФН {activeLocation.prroFiscalNumber} · КАТОТТГ {activeLocation.katottgCode}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setCloseShiftOpen(false)}
                  aria-label="Закрити вікно Z-звіту"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[#8A91A3] hover:text-[#12141A] dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="rounded-[16px] bg-[#F4F7FB] dark:bg-white/5 border border-black/8 dark:border-white/10 p-4 space-y-2 text-[13px] tabular-nums">
                <div className="flex justify-between">
                  <span className="text-[#6C788C] dark:text-[#A8B7CE]">Кількість чеків за зміну</span>
                  <strong className="text-[#12141A] dark:text-white">{shiftPreview.count}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6C788C] dark:text-[#A8B7CE]">Готівка (брутто)</span>
                  <strong className="text-[#12141A] dark:text-white">
                    {formatCurrencyUk(shiftPreview.cash, 2)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#6C788C] dark:text-[#A8B7CE]">Картка термінал (брутто)</span>
                  <strong className="text-[#004B9B] dark:text-[#7CD4F8]">
                    {formatCurrencyUk(shiftPreview.card, 2)}
                  </strong>
                </div>
                <div className="flex justify-between pt-2 border-t border-black/6 dark:border-white/10">
                  <span className="text-[#6C788C] dark:text-[#A8B7CE]">Роздрібний акциз 5% (Дод. 5)</span>
                  <strong className="text-[#004B9B] dark:text-[#7CD4F8]">
                    {formatCurrencyUk(shiftPreview.excise, 2)}
                  </strong>
                </div>
                <div className="flex justify-between font-bold text-[15px] text-[#12141A] dark:text-white">
                  <span>Разом виторг зміни</span>
                  <span>{formatCurrencyUk(shiftPreview.total, 2)}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="z-service-in"
                    className="text-[12px] font-medium text-[#5D6475] dark:text-[#B8C5D9]"
                  >
                    Службове внесення (грн)
                  </label>
                  <input
                    id="z-service-in"
                    type="number"
                    min="0"
                    step="0.01"
                    value={serviceInInput}
                    onChange={(e) => setServiceInInput(e.target.value)}
                    className="w-full h-10 px-3 rounded-[12px] bg-white dark:bg-white/10 border border-black/15 dark:border-white/15 text-[13.5px] font-semibold tabular-nums text-[#12141A] dark:text-white focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="z-service-out"
                    className="text-[12px] font-medium text-[#5D6475] dark:text-[#B8C5D9]"
                  >
                    Службова видача / інкасація
                  </label>
                  <input
                    id="z-service-out"
                    type="number"
                    min="0"
                    step="0.01"
                    value={serviceOutInput}
                    onChange={(e) => setServiceOutInput(e.target.value)}
                    className="w-full h-10 px-3 rounded-[12px] bg-white dark:bg-white/10 border border-black/15 dark:border-white/15 text-[13.5px] font-semibold tabular-nums text-[#12141A] dark:text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="text-[11.5px] text-[#6C788C] dark:text-[#A8B7CE]">
                Після збереження Z-звіт фіксується з SHA-256 підписом у незмінному реєстрі WORM (ст. 44 ПКУ, видалення заборонено для всіх ролей) та передається Бухгалтеру на звірку з IBAN.
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCloseShiftOpen(false)}
                  className="h-10 px-4 rounded-full bg-white dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] font-medium text-[#12141A] dark:text-white cursor-pointer"
                >
                  Скасувати
                </button>
                <button
                  type="button"
                  disabled={closingShift}
                  data-testid="confirm-close-shift-btn"
                  onClick={() => void handleConfirmCloseShift()}
                  className="h-10 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {closingShift ? 'Фіксація…' : 'Сформувати WORM Z-звіт'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
