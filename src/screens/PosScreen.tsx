import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  BadgePercent,
  SlidersHorizontal,
  Zap,
  Check,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  FileBarChart2,
  Printer,
  Wifi,
  WifiOff,
  RefreshCw,
  CreditCard,
  ArrowDownLeft,
  PlayCircle,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import type {
  DiscountCardRecord,
  DiscountIdentificationMode,
  DiscountOutletConfig,
  FopEntityConfig,
  OutletDiscountRule,
  PosCartItem,
  PosPaymentMethod,
  PosReceipt,
  Product,
  ProductCategory,
  RetailOutlet,
  TradeLocationRegistry,
  VchasnoOutletConfig,
  VchasnoShiftStatus,
  VchasnoTerminalPayResult,
} from '../types/crm';
import { formatCurrencyUk, formatQtyUk } from '../utils/formatters';
import {
  exportReceiptsTo1CCsv,
  getProductStockForOutlet,
  RETAIL_OUTLETS,
} from '../utils/businessLogic';
import {
  calculateCartDiscounts,
  DISCOUNT_IDENTIFICATION_LABELS,
  lookupDiscountCard,
} from '../utils/discountLogic';
import {
  calculateFiscalReceiptBreakdown,
  round2,
  validateFop3SaleCompliance,
} from '../utils/fop3Accounting';
import {
  buildXReportSummary,
  getReceiptPaymentSplit,
} from '../utils/posOfflineQueue';
import {
  getDefaultQuickProductIds,
  getQuickProductIdsForOutlet,
  loadQuickProductsMap,
  moveQuickProductId,
  resolveQuickProducts,
  saveQuickProductsForOutlet,
  toggleQuickProductId,
  type QuickProductsByOutlet,
} from '../utils/posQuickProducts';
import { getTodayIso } from '../utils/dateUtils';
import { MobileHeaderButton } from '../components/Sidebar';
import { useConfirm } from '../components/ConfirmDialog';
import {
  ReceiptPrintModal,
  RefundReceiptModal,
  XReportModal,
} from '../components/pos/PosModals';
import {
  VchasnoCashOpModal,
  VchasnoPaymentProgressModal,
  type VchasnoPaymentFlowState,
} from '../components/pos/VchasnoPosModals';
import {
  dmCancelOrRefundTerminal,
  dmCashOperation,
  dmCheckShiftStatus,
  dmCloseShiftZReport,
  dmFiscalizeReturnReceipt,
  dmFiscalizeSaleReceipt,
  dmOpenShift,
  dmPayOnTerminal,
  dmRunXReport,
  generateDmTag,
  loadVchasnoConfigMap,
} from '../utils/vchasnoDeviceManager';

interface PosScreenProps {
  products: Product[];
  receipts: PosReceipt[];
  fopConfig: FopEntityConfig;
  locations: TradeLocationRegistry[];
  discountOutlets?: DiscountOutletConfig[];
  discountRules?: OutletDiscountRule[];
  discountCards?: DiscountCardRecord[];
  lockedOutlet?: RetailOutlet;
  cashierName?: string;
  onRecordSale: (
    outlet: RetailOutlet,
    items: PosCartItem[],
    paymentMethod: PosPaymentMethod,
    discountInfo?: {
      cardNumber: string;
      holderName: string;
      matchedBy: DiscountIdentificationMode;
      discountTotalUah: number;
    },
    splitAmounts?: { cashAmount: number; cardAmount: number },
    fiscalMeta?: Partial<
      Pick<
        PosReceipt,
        | 'fiscalNumber'
        | 'authCode'
        | 'rrn'
        | 'cardMask'
        | 'paySystem'
        | 'terminalId'
        | 'bankId'
        | 'bankName'
        | 'fiscalQrUrl'
        | 'fiscalTag'
        | 'prroMode'
      >
    >
  ) => void;
  onRecordRefund?: (payload: {
    originalReceipt: PosReceipt;
    items: PosCartItem[];
    refundMethod: PosPaymentMethod;
    splitCashAmount?: number;
    splitCardAmount?: number;
    reason: string;
    fiscalMeta?: Partial<
      Pick<
        PosReceipt,
        | 'fiscalNumber'
        | 'authCode'
        | 'rrn'
        | 'cardMask'
        | 'paySystem'
        | 'terminalId'
        | 'bankId'
        | 'bankName'
        | 'fiscalQrUrl'
        | 'fiscalTag'
        | 'prroMode'
      >
    >;
  }) => Promise<void> | void;
  offlinePendingCount?: number;
  isOnline?: boolean;
  syncingOffline?: boolean;
  onSyncOfflineQueue?: () => Promise<void> | void;
  onCloseShiftZReport: (
    outlet: RetailOutlet,
    shiftReceipts: PosReceipt[],
    options?: { serviceInCash?: number; serviceOutCash?: number; fiscalZNumber?: string }
  ) => Promise<void> | void;
  onExport1C: () => void;
  onOpenMobileMenu: () => void;
}

type PosCategoryFilter = 'Швидкі товари' | 'Усі' | ProductCategory;

const PRODUCT_CATEGORY_LIST: ProductCategory[] = [
  'Пиво розливне',
  'Пиво пляшкове',
  'Риба',
  'М’ясні снеки',
  'Горіхи та сухарики',
  'Чипси',
];

const POS_CATEGORIES: PosCategoryFilter[] = [
  'Швидкі товари',
  'Усі',
  ...PRODUCT_CATEGORY_LIST,
];

export const PosScreen: React.FC<PosScreenProps> = ({
  products,
  receipts,
  fopConfig,
  locations,
  discountOutlets = [],
  discountRules = [],
  discountCards = [],
  lockedOutlet,
  cashierName,
  onRecordSale,
  onRecordRefund,
  offlinePendingCount = 0,
  isOnline = true,
  syncingOffline = false,
  onSyncOfflineQueue,
  onCloseShiftZReport,
  onExport1C,
  onOpenMobileMenu,
}) => {
  const confirm = useConfirm();
  const [outlet, setOutlet] = useState<RetailOutlet>(lockedOutlet ?? 'Точка «Центр»');
  useEffect(() => {
    if (lockedOutlet) {
      setOutlet(lockedOutlet);
    }
  }, [lockedOutlet]);
  const effectiveOutlet: RetailOutlet = lockedOutlet ?? outlet;
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<PosCategoryFilter>('Швидкі товари');
  const [paymentMethod, setPaymentMethod] = useState<PosPaymentMethod>('Готівка');
  const [splitCashInput, setSplitCashInput] = useState('0');
  const [cart, setCart] = useState<PosCartItem[]>([]);
  const [discountQuery, setDiscountQuery] = useState('');
  const [appliedCardId, setAppliedCardId] = useState<string | null>(null);
  const [appliedMatchedBy, setAppliedMatchedBy] = useState<DiscountIdentificationMode | null>(null);
  const [discountLookupError, setDiscountLookupError] = useState<string | null>(null);
  const [complianceError, setComplianceError] = useState<string | null>(null);
  const [closeShiftOpen, setCloseShiftOpen] = useState(false);
  const [xReportOpen, setXReportOpen] = useState(false);
  const [printTargetReceipt, setPrintTargetReceipt] = useState<PosReceipt | null>(null);
  const [refundTargetReceipt, setRefundTargetReceipt] = useState<PosReceipt | null>(null);
  const [serviceInInput, setServiceInInput] = useState('2000');
  const [serviceOutInput, setServiceOutInput] = useState('0');
  const [closingShift, setClosingShift] = useState(false);

  // Vchasno.Kasa Device Manager integration (per-outlet)
  const [vchasnoConfigMap, setVchasnoConfigMap] = useState<Record<RetailOutlet, VchasnoOutletConfig>>(
    () => loadVchasnoConfigMap()
  );
  const vchasnoConfig = vchasnoConfigMap[effectiveOutlet];
  const [prroShiftStatus, setPrroShiftStatus] = useState<VchasnoShiftStatus | null>(null);
  const [prroBusy, setPrroBusy] = useState(false);
  const [prroBanner, setPrroBanner] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(
    null
  );
  const [cashOpOpen, setCashOpOpen] = useState(false);
  const [xReportPrroNote, setXReportPrroNote] = useState<string | undefined>(undefined);
  const [vchasnoFlow, setVchasnoFlow] = useState<VchasnoPaymentFlowState | null>(null);
  const terminalAbortRef = useRef<AbortController | null>(null);
  const pendingSaleRef = useRef<{
    outlet: RetailOutlet;
    items: PosCartItem[];
    paymentMethod: PosPaymentMethod;
    total: number;
    discountInfo?: {
      cardNumber: string;
      holderName: string;
      matchedBy: DiscountIdentificationMode;
      discountTotalUah: number;
    };
    splitAmounts?: { cashAmount: number; cardAmount: number };
    cashAmount: number;
    cardAmount: number;
    fiscalTag: string;
    terminalPay: VchasnoTerminalPayResult | null;
  } | null>(null);

  const refreshVchasnoConfig = useCallback(() => {
    setVchasnoConfigMap(loadVchasnoConfigMap());
  }, []);

  useEffect(() => {
    refreshVchasnoConfig();
    window.addEventListener('focus', refreshVchasnoConfig);
    return () => window.removeEventListener('focus', refreshVchasnoConfig);
  }, [effectiveOutlet, refreshVchasnoConfig]);

  useEffect(() => {
    let cancelled = false;
    setPrroShiftStatus(null);
    setPrroBanner(null);
    if (!vchasnoConfig?.enabled) return;
    void dmCheckShiftStatus(vchasnoConfig).then((st) => {
      if (!cancelled) setPrroShiftStatus(st);
    });
    return () => {
      cancelled = true;
    };
  }, [
    vchasnoConfig?.enabled,
    vchasnoConfig?.mode,
    vchasnoConfig?.baseUrl,
    vchasnoConfig?.prroDeviceName,
    effectiveOutlet,
  ]);

  // Quick products state (per outlet) + settings modal
  const [quickProductsMap, setQuickProductsMap] = useState<QuickProductsByOutlet>(() =>
    loadQuickProductsMap()
  );
  const [quickSettingsOpen, setQuickSettingsOpen] = useState(false);
  const [draftQuickIds, setDraftQuickIds] = useState<string[]>([]);
  const [quickModalSearch, setQuickModalSearch] = useState('');
  const [quickModalFilter, setQuickModalFilter] = useState<'Усі' | 'Обрані' | ProductCategory>('Усі');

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

  useEffect(() => {
    if (!quickSettingsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setQuickSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [quickSettingsOpen]);

  const nextReceiptNumber = receipts.length === 0 ? 1 : Math.max(0, ...receipts.map((r) => r.number)) + 1;
  const outletReceipts = useMemo(
    () => receipts.filter((r) => r.outlet === effectiveOutlet),
    [receipts, effectiveOutlet]
  );

  const getOutletStock = (p: Product) => getProductStockForOutlet(p, effectiveOutlet);

  const quickProductIds = useMemo(
    () => getQuickProductIdsForOutlet(effectiveOutlet, products, quickProductsMap),
    [effectiveOutlet, products, quickProductsMap]
  );

  const quickProducts = useMemo(
    () => resolveQuickProducts(products, quickProductIds),
    [products, quickProductIds]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const source =
      category === 'Швидкі товари'
        ? quickProducts
        : category === 'Усі'
          ? products
          : products.filter((p) => p.category === category);

    if (!q) return source;
    return source.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.barcode.includes(q) ||
        p.code1C.toLowerCase().includes(q)
    );
  }, [products, quickProducts, search, category]);

  const openQuickSettingsModal = () => {
    setDraftQuickIds(quickProductIds);
    setQuickModalSearch('');
    setQuickModalFilter('Усі');
    setQuickSettingsOpen(true);
  };

  const handleSaveQuickProducts = () => {
    const nextMap = saveQuickProductsForOutlet(effectiveOutlet, draftQuickIds);
    setQuickProductsMap(nextMap);
    setQuickSettingsOpen(false);
    setCategory('Швидкі товари');
  };

  const quickModalVisibleProducts = useMemo(() => {
    const q = quickModalSearch.trim().toLowerCase();
    const baseList =
      quickModalFilter === 'Обрані'
        ? resolveQuickProducts(products, draftQuickIds)
        : quickModalFilter === 'Усі'
          ? products
          : products.filter((p) => p.category === quickModalFilter);

    if (!q) return baseList;
    return baseList.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.barcode.includes(q) ||
        p.code1C.toLowerCase().includes(q)
    );
  }, [products, draftQuickIds, quickModalFilter, quickModalSearch]);

  const appliedDiscountCard = useMemo(
    () => (appliedCardId ? discountCards.find((c) => c.id === appliedCardId) ?? null : null),
    [discountCards, appliedCardId]
  );

  const cartDiscountEval = useMemo(
    () =>
      calculateCartDiscounts({
        items: cart,
        products,
        outletName: effectiveOutlet,
        card: appliedDiscountCard,
        matchedBy: appliedMatchedBy,
        outletConfigs: discountOutlets,
        rules: discountRules,
      }),
    [cart, products, effectiveOutlet, appliedDiscountCard, appliedMatchedBy, discountOutlets, discountRules]
  );

  const effectiveCartItems = cartDiscountEval.discountedItems;
  const cartTotal = cartDiscountEval.finalTotal;
  const cartBreakdown = useMemo(
    () => calculateFiscalReceiptBreakdown(effectiveCartItems, products, fopConfig),
    [effectiveCartItems, products, fopConfig]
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
      const split = getReceiptPaymentSplit(r);
      cash += split.cashAmount;
      card += split.cardAmount;
      const bd = calculateFiscalReceiptBreakdown(r.items, products, fopConfig, {
        isReturn: r.isReturn,
      });
      excise += r.isReturn ? -bd.exciseTax5Amount : bd.exciseTax5Amount;
    }
    return {
      receipts: sourceReceipts,
      count: sourceReceipts.length,
      cash: round2(cash),
      card: round2(card),
      total: round2(cash + card),
      excise: round2(Math.max(0, excise)),
    };
  }, [outletReceipts, products, fopConfig, todayIso]);

  const xReportSummary = useMemo(
    () =>
      buildXReportSummary({
        outlet: effectiveOutlet,
        receipts: shiftPreview.receipts,
        products,
        fopConfig,
        serviceInCash: Number(serviceInInput.replace(',', '.')) || 0,
        serviceOutCash: Number(serviceOutInput.replace(',', '.')) || 0,
      }),
    [effectiveOutlet, shiftPreview.receipts, products, fopConfig, serviceInInput, serviceOutInput]
  );

  const parsedSplitCash = Math.max(
    0,
    Math.min(cartTotal, Number(splitCashInput.replace(',', '.')) || 0)
  );
  const parsedSplitCard = round2(Math.max(0, cartTotal - parsedSplitCash));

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

  const handleApplyDiscountLookup = (e?: React.FormEvent) => {
    e?.preventDefault();
    const res = lookupDiscountCard(discountCards, discountQuery);
    if (res.inactive) {
      setAppliedCardId(null);
      setAppliedMatchedBy(null);
      setDiscountLookupError('Дисконтну картку деактивовано адміністратором.');
      return;
    }
    if (!res.found || !res.card || !res.matchedBy) {
      setAppliedCardId(null);
      setAppliedMatchedBy(null);
      setDiscountLookupError('Не знайдено картки, штрихкоду чи телефону.');
      return;
    }
    setDiscountLookupError(null);
    setAppliedCardId(res.card.id);
    setAppliedMatchedBy(res.matchedBy);
  };

  const handleClearDiscount = () => {
    setDiscountQuery('');
    setAppliedCardId(null);
    setAppliedMatchedBy(null);
    setDiscountLookupError(null);
  };

  const finalizeRecordedSale = (
    pending: NonNullable<typeof pendingSaleRef.current>,
    fiscalMeta?: Partial<
      Pick<
        PosReceipt,
        | 'fiscalNumber'
        | 'authCode'
        | 'rrn'
        | 'cardMask'
        | 'paySystem'
        | 'terminalId'
        | 'bankId'
        | 'bankName'
        | 'fiscalQrUrl'
        | 'fiscalTag'
        | 'prroMode'
      >
    >
  ) => {
    onRecordSale(
      pending.outlet,
      pending.items,
      pending.paymentMethod,
      pending.discountInfo,
      pending.splitAmounts,
      fiscalMeta
    );
    pendingSaleRef.current = null;
    setVchasnoFlow(null);
    setCart([]);
    setSplitCashInput('0');
    handleClearDiscount();
    setIsMobileCartOpen(false);
  };

  const runVchasnoStep2Fiscalize = async (
    pending: NonNullable<typeof pendingSaleRef.current>,
    terminalPay: VchasnoTerminalPayResult | null
  ) => {
    setVchasnoFlow({
      step: 'fiscalizing',
      cardAmount: pending.cardAmount,
      cashAmount: pending.cashAmount,
      totalAmount: pending.total,
      mode: vchasnoConfig.mode,
      terminalResult: terminalPay,
    });

    const fiscRes = await dmFiscalizeSaleReceipt({
      cfg: vchasnoConfig,
      cashierName: cashierName || 'Касир',
      items: pending.items,
      products,
      totalAmount: pending.total,
      paymentMethod: pending.paymentMethod,
      splitCashAmount: pending.splitAmounts?.cashAmount,
      splitCardAmount: pending.splitAmounts?.cardAmount,
      terminalPay,
      tag: pending.fiscalTag,
    });

    if (!fiscRes.ok) {
      setVchasnoFlow({
        step: 'fiscal_failed',
        cardAmount: pending.cardAmount,
        cashAmount: pending.cashAmount,
        totalAmount: pending.total,
        mode: vchasnoConfig.mode,
        terminalResult: terminalPay,
        errorMessage:
          fiscRes.errorMessage ?? 'Не вдалося фіскалізувати чек. Повторіть без повторного списання.',
      });
      return;
    }

    finalizeRecordedSale(pending, {
      fiscalNumber: fiscRes.fiscalNumber,
      fiscalQrUrl: fiscRes.fiscalQrUrl,
      fiscalTag: fiscRes.tag,
      prroMode: fiscRes.mode,
      rrn: terminalPay?.rrn,
      authCode: terminalPay?.authCode,
      cardMask: terminalPay?.cardMask,
      paySystem: terminalPay?.paySystem,
      terminalId: terminalPay?.terminalId,
      bankId: terminalPay?.bankId,
      bankName: terminalPay?.bankName,
    });
    const printWarning = fiscRes.printWarning || terminalPay?.printWarning;
    setPrroBanner({
      tone: printWarning ? 'info' : 'ok',
      text: `Чек фіскалізовано${fiscRes.fiscalNumber ? ` №${fiscRes.fiscalNumber}` : ''}${
        terminalPay?.rrn ? ` · RRN ${terminalPay.rrn}` : ''
      }${printWarning ? ` · ⚠ ${printWarning}` : fiscRes.printed ? ' · надіслано на друк' : ''}.`,
    });
  };

  const runVchasnoStep1Terminal = async (pending: NonNullable<typeof pendingSaleRef.current>) => {
    terminalAbortRef.current?.abort();
    const controller = new AbortController();
    terminalAbortRef.current = controller;

    setVchasnoFlow({
      step: 'terminal_pending',
      cardAmount: pending.cardAmount,
      cashAmount: pending.cashAmount,
      totalAmount: pending.total,
      mode: vchasnoConfig.mode,
    });

    const termRes = await dmPayOnTerminal(vchasnoConfig, pending.cardAmount, generateDmTag(), {
      signal: controller.signal,
    });
    if (terminalAbortRef.current === controller) {
      terminalAbortRef.current = null;
    }

    if (!termRes.ok) {
      setVchasnoFlow({
        step: 'terminal_declined',
        cardAmount: pending.cardAmount,
        cashAmount: pending.cashAmount,
        totalAmount: pending.total,
        mode: vchasnoConfig.mode,
        errorMessage: termRes.errorMessage ?? 'Оплату на POS-терміналі відхилено.',
      });
      return;
    }

    pending.terminalPay = termRes;
    await runVchasnoStep2Fiscalize(pending, termRes);
  };

  const handleCancelTerminalCharge = async () => {
    const pending = pendingSaleRef.current;
    if (!pending) {
      setVchasnoFlow(null);
      return;
    }
    setVchasnoFlow({
      step: 'canceling_terminal',
      cardAmount: pending.cardAmount,
      cashAmount: pending.cashAmount,
      totalAmount: pending.total,
      mode: vchasnoConfig.mode,
      terminalResult: pending.terminalPay,
    });
    const revRes = await dmCancelOrRefundTerminal({
      cfg: vchasnoConfig,
      amountUah: pending.cardAmount,
      rrn: pending.terminalPay?.rrn,
      isSameDayCancel: true,
    });
    if (!revRes.ok) {
      setVchasnoFlow({
        step: 'fiscal_failed',
        cardAmount: pending.cardAmount,
        cashAmount: pending.cashAmount,
        totalAmount: pending.total,
        mode: vchasnoConfig.mode,
        terminalResult: pending.terminalPay,
        errorMessage:
          revRes.errorMessage ?? 'Не вдалося скасувати транзакцію на терміналі. Звірте чек вручну.',
      });
      return;
    }
    pendingSaleRef.current = null;
    setVchasnoFlow(null);
    setPrroBanner({
      tone: 'info',
      text: `Оплату на терміналі скасовано${revRes.rrn ? ` (RRN ${revRes.rrn})` : ''}. Чек не проведено.`,
    });
  };

  const handleOpenPrroShift = async () => {
    if (!vchasnoConfig.enabled) return;
    setPrroBusy(true);
    setPrroBanner(null);
    try {
      const res = await dmOpenShift(vchasnoConfig, cashierName || 'Касир');
      setPrroShiftStatus(res);
      if (res.ok) {
        setPrroBanner({
          tone: 'ok',
          text: res.rawSummary || 'Касову зміну в ПРРО відкрито.',
        });
      } else {
        setPrroBanner({
          tone: 'error',
          text: res.errorMessage || 'Не вдалося відкрити зміну в ПРРО.',
        });
      }
    } finally {
      setPrroBusy(false);
    }
  };

  const handleCashOperation = async (params: {
    operationType: 'cash_in' | 'cash_out';
    amountUah: number;
    comment: string;
  }) => {
    const res = await dmCashOperation({
      cfg: vchasnoConfig,
      cashierName: cashierName || 'Касир',
      operationType: params.operationType,
      amountUah: params.amountUah,
      comment: params.comment,
    });
    if (res.ok) {
      if (params.operationType === 'cash_in') {
        const current = Number(serviceInInput.replace(',', '.')) || 0;
        setServiceInInput(String(round2(current + params.amountUah)));
      } else {
        const current = Number(serviceOutInput.replace(',', '.')) || 0;
        setServiceOutInput(String(round2(current + params.amountUah)));
      }
      setPrroBanner({
        tone: res.printWarning ? 'info' : 'ok',
        text: `${params.operationType === 'cash_in' ? 'Службове внесення' : 'Службова видача'} ${formatCurrencyUk(params.amountUah, 2)}${res.fiscalNumber ? ` · №${res.fiscalNumber}` : ''}${
          res.printWarning ? ` · ⚠ ${res.printWarning}` : res.printed ? ' · надіслано на друк' : ''
        }.`,
      });
    }
    return res;
  };

  const handleRunXReport = async () => {
    if (!vchasnoConfig.enabled) {
      setXReportPrroNote(undefined);
      setXReportOpen(true);
      return;
    }
    setPrroBusy(true);
    try {
      const res = await dmRunXReport(vchasnoConfig);
      if (res.ok) {
        const baseNote =
          res.rawText ||
          `X-звіт сформовано через ${res.mode === 'emulator' ? 'емуляцію' : 'Device Manager'}${
            res.cashInDrawer !== undefined
              ? ` · У касі: ${formatCurrencyUk(res.cashInDrawer, 2)}`
              : ''
          }`;
        setXReportPrroNote(
          `${baseNote}${
            res.printWarning ? ` · ⚠ ${res.printWarning}` : res.printed ? ' · надіслано на друк' : ''
          }`
        );
      } else {
        setXReportPrroNote(`Помилка ПРРО: ${res.errorMessage || 'немає зв’язку з Device Manager.'}`);
      }
      setXReportOpen(true);
    } finally {
      setPrroBusy(false);
    }
  };

  const handleRefundWithVchasno = async (payload: {
    originalReceipt: PosReceipt;
    items: PosCartItem[];
    refundMethod: PosPaymentMethod;
    splitCashAmount?: number;
    splitCardAmount?: number;
    reason: string;
  }) => {
    if (!onRecordRefund) return;
    if (!vchasnoConfig.enabled) {
      await onRecordRefund(payload);
      return;
    }

    const totalRefund = round2(payload.items.reduce((s, it) => s + it.price * it.qty, 0));
    const cardRefund =
      payload.refundMethod === 'Картка'
        ? totalRefund
        : payload.refundMethod === 'Комбінована'
          ? round2(Math.max(0, payload.splitCardAmount ?? 0))
          : 0;

    let terminalPay: VchasnoTerminalPayResult | null = null;
    if (cardRefund > 0 && vchasnoConfig.useTerminal) {
      const revRes = await dmCancelOrRefundTerminal({
        cfg: vchasnoConfig,
        amountUah: cardRefund,
        rrn: payload.originalReceipt.rrn,
        isSameDayCancel: (payload.originalReceipt.isoDate ?? todayIso) === todayIso,
      });
      if (!revRes.ok) {
        const msg = revRes.errorMessage ?? 'Помилка повернення коштів на POS-терміналі.';
        setPrroBanner({ tone: 'error', text: msg });
        throw new Error(msg);
      }
      terminalPay = revRes;
    }

    const fiscRes = await dmFiscalizeReturnReceipt({
      cfg: vchasnoConfig,
      cashierName: cashierName || 'Касир',
      items: payload.items,
      products,
      totalAmount: totalRefund,
      refundMethod: payload.refundMethod,
      splitCashAmount: payload.splitCashAmount,
      splitCardAmount: payload.splitCardAmount,
      originalFiscalNumber: payload.originalReceipt.fiscalNumber,
      terminalPay,
    });
    if (!fiscRes.ok) {
      const msg = fiscRes.errorMessage ?? 'Не вдалося фіскалізувати чек повернення в ПРРО.';
      setPrroBanner({ tone: 'error', text: msg });
      throw new Error(msg);
    }

    await onRecordRefund({
      ...payload,
      fiscalMeta: {
        fiscalNumber: fiscRes.fiscalNumber,
        fiscalQrUrl: fiscRes.fiscalQrUrl,
        fiscalTag: fiscRes.tag,
        prroMode: fiscRes.mode,
        rrn: terminalPay?.rrn ?? payload.originalReceipt.rrn,
        authCode: terminalPay?.authCode ?? payload.originalReceipt.authCode,
        cardMask: terminalPay?.cardMask ?? payload.originalReceipt.cardMask,
        paySystem: terminalPay?.paySystem ?? payload.originalReceipt.paySystem,
        terminalId: terminalPay?.terminalId ?? payload.originalReceipt.terminalId,
        bankId: terminalPay?.bankId ?? payload.originalReceipt.bankId,
        bankName: terminalPay?.bankName ?? payload.originalReceipt.bankName,
      },
    });
    const printWarning = fiscRes.printWarning || terminalPay?.printWarning;
    setPrroBanner({
      tone: printWarning ? 'info' : 'ok',
      text: `Повернення фіскалізовано${fiscRes.fiscalNumber ? ` №${fiscRes.fiscalNumber}` : ''}${
        terminalPay?.rrn ? ` · RRN ${terminalPay.rrn}` : ''
      }${printWarning ? ` · ⚠ ${printWarning}` : fiscRes.printed ? ' · надіслано на друк' : ''}.`,
    });
  };

  const handleCompleteSale = async () => {
    if (effectiveCartItems.length === 0) return;
    const compliance = validateFop3SaleCompliance(effectiveCartItems, products, 'retail_pos');
    if (!compliance.allowed) {
      setComplianceError(
        `${compliance.blockReason ?? 'Операція заборонена'} (${compliance.legalBasis ?? 'ПКУ'})`
      );
      return;
    }
    setComplianceError(null);
    const discountInfo =
      appliedDiscountCard && appliedMatchedBy && cartDiscountEval.discountTotalUah > 0
        ? {
            cardNumber: appliedDiscountCard.cardNumber,
            holderName: appliedDiscountCard.holderName,
            matchedBy: appliedMatchedBy,
            discountTotalUah: cartDiscountEval.discountTotalUah,
          }
        : undefined;

    const splitAmounts =
      paymentMethod === 'Комбінована'
        ? { cashAmount: round2(parsedSplitCash), cardAmount: round2(parsedSplitCard) }
        : undefined;

    const cashAmount =
      paymentMethod === 'Готівка' ? round2(cartTotal) : splitAmounts ? splitAmounts.cashAmount : 0;
    const cardAmount =
      paymentMethod === 'Картка' ? round2(cartTotal) : splitAmounts ? splitAmounts.cardAmount : 0;

    const details: string[] = [
      `Точка продажу: ${effectiveOutlet}`,
      `Позицій у чеку: ${effectiveCartItems.length}`,
      splitAmounts
        ? `Оплата: Комбінована (готівка ${formatCurrencyUk(splitAmounts.cashAmount, 2)} · картка ${formatCurrencyUk(splitAmounts.cardAmount, 2)})`
        : `Спосіб оплати: ${paymentMethod}`,
      `До сплати: ${formatCurrencyUk(cartTotal, 2)}`,
    ];
    if (vchasnoConfig.enabled) {
      details.push(
        `ПРРО Вчасно.Каса: ${vchasnoConfig.mode === 'emulator' ? 'тестова емуляція' : vchasnoConfig.baseUrl}` +
          (cardAmount > 0 && vchasnoConfig.useTerminal ? ' (спочатку POS-термінал)' : '')
      );
    }
    if (!isOnline) {
      details.push('Режим: ОФЛАЙН — чек буде поставлено в чергу синхронізації');
    }
    if (cartBreakdown.exciseTax5Amount > 0) {
      details.push(`У т.ч. акциз 5%: ${formatCurrencyUk(cartBreakdown.exciseTax5Amount, 2)}`);
    }
    if (discountInfo) {
      details.push(
        `Дисконт ${discountInfo.cardNumber}: -${formatCurrencyUk(discountInfo.discountTotalUah, 2)}`
      );
    }

    const ok = await confirm({
      title: `Підтвердити продаж (Чек № ${nextReceiptNumber})?`,
      message:
        'Після підтвердження чек буде зафіксовано в журналі оплат, а товарні залишки списано з точки продажу.',
      details,
      confirmLabel: vchasnoConfig.enabled ? 'Провести оплату' : 'Записати продаж',
      cancelLabel: 'Скасувати',
      tone: 'primary',
      irreversible: true,
    });
    if (!ok) return;

    if (!vchasnoConfig.enabled) {
      onRecordSale(effectiveOutlet, effectiveCartItems, paymentMethod, discountInfo, splitAmounts);
      setCart([]);
      setSplitCashInput('0');
      handleClearDiscount();
      setIsMobileCartOpen(false);
      return;
    }

    setPrroBanner(null);
    const pending = {
      outlet: effectiveOutlet,
      items: effectiveCartItems,
      paymentMethod,
      total: cartTotal,
      discountInfo,
      splitAmounts,
      cashAmount,
      cardAmount,
      fiscalTag: generateDmTag(),
      terminalPay: null as VchasnoTerminalPayResult | null,
    };
    pendingSaleRef.current = pending;

    if (cardAmount > 0 && vchasnoConfig.useTerminal) {
      await runVchasnoStep1Terminal(pending);
      return;
    }

    setPrroBusy(true);
    try {
      const fiscRes = await dmFiscalizeSaleReceipt({
        cfg: vchasnoConfig,
        cashierName: cashierName || 'Касир',
        items: pending.items,
        products,
        totalAmount: pending.total,
        paymentMethod: pending.paymentMethod,
        splitCashAmount: pending.splitAmounts?.cashAmount,
        splitCardAmount: pending.splitAmounts?.cardAmount,
        tag: pending.fiscalTag,
      });
      if (!fiscRes.ok) {
        setPrroBanner({
          tone: 'error',
          text: fiscRes.errorMessage ?? 'Помилка фіскалізації чека у Вчасно.Каса.',
        });
        return;
      }
      finalizeRecordedSale(pending, {
        fiscalNumber: fiscRes.fiscalNumber,
        fiscalQrUrl: fiscRes.fiscalQrUrl,
        fiscalTag: fiscRes.tag,
        prroMode: fiscRes.mode,
      });
      setPrroBanner({
        tone: fiscRes.printWarning ? 'info' : 'ok',
        text: `Чек фіскалізовано${fiscRes.fiscalNumber ? ` №${fiscRes.fiscalNumber}` : ''}${
          fiscRes.printWarning ? ` · ⚠ ${fiscRes.printWarning}` : fiscRes.printed ? ' · надіслано на друк' : ''
        }.`,
      });
    } finally {
      setPrroBusy(false);
    }
  };

  const handleConfirmCloseShift = async () => {
    const serviceIn = Number(serviceInInput.replace(',', '.')) || 0;
    const serviceOut = Number(serviceOutInput.replace(',', '.')) || 0;
    const details = [
      `Точка: ${effectiveOutlet}`,
      `Чеків у зміні: ${shiftPreview.count}`,
      `Готівка: ${formatCurrencyUk(shiftPreview.cash, 2)} · Картка: ${formatCurrencyUk(shiftPreview.card, 2)}`,
      `Загальна виручка: ${formatCurrencyUk(shiftPreview.total, 2)}`,
      `Роздрібний акциз 5%: ${formatCurrencyUk(shiftPreview.excise, 2)}`,
      `Службове внесення: ${formatCurrencyUk(serviceIn, 2)} · Вилучення: ${formatCurrencyUk(serviceOut, 2)}`,
    ];
    if (vchasnoConfig.enabled) {
      details.push(
        `ПРРО Z-звіт: ${vchasnoConfig.mode === 'emulator' ? 'тестова емуляція' : 'Вчасно.Каса Device Manager'}`
      );
    }
    const ok = await confirm({
      title: 'Остаточно закрити касову зміну (WORM Z-звіт)?',
      message:
        'Z-звіт буде зафіксовано з SHA-256 підписом у незмінному реєстрі WORM (ст. 44 ПКУ). Редагування або видалення заборонено для всіх ролей.',
      details,
      confirmLabel: 'Сформувати WORM Z-звіт',
      cancelLabel: 'Повернутися',
      tone: 'danger',
      irreversible: true,
      requireAckCheckbox: true,
      ackLabel: 'Я перевірив(ла) підсумки готівки та терміналу і розумію, що Z-звіт незмінний (5 років)',
    });
    if (!ok) return;

    setClosingShift(true);
    try {
      let fiscalZNumber: string | undefined;
      let zPrintWarning: string | undefined;
      let zPrinted: boolean | undefined;
      if (vchasnoConfig.enabled) {
        const zRes = await dmCloseShiftZReport(vchasnoConfig, cashierName || 'Касир');
        if (!zRes.ok) {
          setPrroBanner({
            tone: 'error',
            text: zRes.errorMessage ?? 'Не вдалося закрити зміну у Вчасно.Каса.',
          });
          return;
        }
        fiscalZNumber = zRes.fiscalZNumber;
        zPrintWarning = zRes.printWarning;
        zPrinted = zRes.printed;
        setPrroShiftStatus({
          ok: true,
          resCode: 0,
          shiftOpen: false,
          shiftNumber: zRes.shiftNumber,
          checkedAtIso: zRes.closedAtIso,
          mode: zRes.mode,
          rawSummary: 'Зміна закрита (Z-звіт сформовано)',
        });
      }
      await onCloseShiftZReport(effectiveOutlet, shiftPreview.receipts, {
        serviceInCash: serviceIn,
        serviceOutCash: serviceOut,
        fiscalZNumber,
      });
      setCloseShiftOpen(false);
      if (fiscalZNumber) {
        setPrroBanner({
          tone: zPrintWarning ? 'info' : 'ok',
          text: `Зміну закрито · фіскальний Z-звіт №${fiscalZNumber}${
            zPrintWarning ? ` · ⚠ ${zPrintWarning}` : zPrinted ? ' · надіслано на друк' : ''
          }.`,
        });
      }
    } finally {
      setClosingShift(false);
    }
  };

  const handleDownload1CCsv = async () => {
    const pendingCount = outletReceipts.filter((r) => !r.exportedTo1C).length;
    const totalSum = outletReceipts.reduce((s, r) => s + r.total, 0);
    const ok = await confirm({
      title: 'Вивантажити чеки у 1С?',
      message:
        'Буде сформовано CSV-файл для обміну, а всі чеки точки отримають позначку «Вивантажено в 1С».',
      details: [
        `Точка: ${effectiveOutlet}`,
        `Усього чеків у вивантаженні: ${outletReceipts.length}`,
        `Ще не вивантажено: ${pendingCount}`,
        `Загальна сума: ${formatCurrencyUk(totalSum, 2)}`,
      ],
      confirmLabel: 'Вивантажити в 1С',
      cancelLabel: 'Скасувати',
      tone: 'warning',
    });
    if (!ok) return;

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
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <MobileHeaderButton onOpen={onOpenMobileMenu} />
          <h1 className="text-[26px] md:text-[30px] xl:text-[32px] font-bold tracking-[-0.02em] leading-none truncate">
            <span className="text-[#12141A] dark:text-white">Каса, </span>
            <span className="text-[#8A91A3] dark:text-[#A8B7CE]">
              точка «{effectiveOutlet.replace('Точка «', '').replace('»', '')}»
            </span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center lg:justify-end gap-2">
          <span
            data-testid="pos-sync-status-badge"
            className={`h-9 px-3 rounded-full border text-[12px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
              !isOnline || offlinePendingCount > 0
                ? 'bg-[#FFF5D6] dark:bg-[#E5A924]/20 text-[#7A5400] dark:text-[#FCD36A] border-[#E5A924]/25'
                : 'bg-[#E5F7EC] dark:bg-[#1E8E4C]/20 text-[#1D6B3B] dark:text-[#75E29C] border-[#1E8E4C]/20'
            }`}
          >
            {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {!isOnline
              ? `Офлайн · черга: ${offlinePendingCount}`
              : offlinePendingCount > 0
                ? `Очік. синхр.: ${offlinePendingCount}`
                : `Онлайн · ${outletReceipts.length} чеків`}
          </span>

          {offlinePendingCount > 0 && onSyncOfflineQueue && (
            <button
              type="button"
              disabled={!isOnline || syncingOffline}
              onClick={() => void onSyncOfflineQueue()}
              className="h-9 px-3 rounded-full bg-[#E5A924] hover:bg-[#C99118] disabled:opacity-50 text-[#12141A] text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingOffline ? 'animate-spin' : ''}`} />
              Синхр. ({offlinePendingCount})
            </button>
          )}

          {lockedOutlet ? (
            <span
              data-testid="pos-locked-outlet"
              className="glass-card rounded-full h-9 px-3.5 text-[12.5px] font-semibold text-[#12141A] dark:text-white inline-flex items-center gap-1.5 whitespace-nowrap"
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
              className="hidden md:block glass-card rounded-full h-9 px-3.5 text-[12.5px] font-medium text-[#12141A] dark:text-white focus:outline-none cursor-pointer"
            >
              {RETAIL_OUTLETS.map((ro) => (
                <option key={ro} value={ro} className="bg-white text-[#12141A] dark:bg-[#162235] dark:text-white">
                  {ro}
                </option>
              ))}
            </select>
          )}

          {vchasnoConfig.enabled && (
            <>
              <span
                data-testid="pos-prro-status"
                className={`h-9 px-3 rounded-full border text-[12px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap ${
                  prroShiftStatus?.ok && prroShiftStatus.shiftOpen
                    ? 'bg-[#EAF3FF] dark:bg-[#004B9B]/25 text-[#004B9B] dark:text-[#7CD4F8] border-[#004B9B]/25'
                    : prroShiftStatus && !prroShiftStatus.ok
                      ? 'bg-[#FDE8E6] dark:bg-[#D93829]/20 text-[#A82419] dark:text-[#FF8C82] border-[#D93829]/25'
                      : 'bg-black/4 dark:bg-white/8 text-[#5D6475] dark:text-[#B8C5D9] border-black/10 dark:border-white/15'
                }`}
              >
                <CreditCard className="w-3.5 h-3.5 shrink-0" />
                {vchasnoConfig.mode === 'emulator' ? 'ПРРО Тест' : 'Вчасно.Каса'}
                {' · '}
                {!prroShiftStatus
                  ? 'Перевірка…'
                  : !prroShiftStatus.ok
                    ? 'Немає зв’язку'
                    : prroShiftStatus.shiftOpen
                      ? 'Зміна відкрита'
                      : 'Зміна закрита'}
              </span>

              {(!prroShiftStatus || !prroShiftStatus.shiftOpen) && (
                <button
                  type="button"
                  data-testid="pos-prro-open-shift-btn"
                  disabled={prroBusy}
                  onClick={() => void handleOpenPrroShift()}
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-full bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-50 text-white text-[12.5px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
                >
                  <PlayCircle className="w-3.5 h-3.5 shrink-0" />
                  Відкрити зміну
                </button>
              )}

              <button
                type="button"
                data-testid="pos-prro-cash-op-btn"
                disabled={prroBusy}
                onClick={() => setCashOpOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-full bg-white/80 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[12.5px] font-semibold text-[#12141A] dark:text-white hover:bg-white dark:hover:bg-white/15 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                <ArrowDownLeft className="w-3.5 h-3.5 shrink-0 text-[#004B9B] dark:text-[#7CD4F8]" />
                Внесення / Видача
              </button>
            </>
          )}

          <button
            type="button"
            data-testid="open-x-report-btn"
            disabled={prroBusy}
            onClick={() => void handleRunXReport()}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-full bg-white/80 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[12.5px] font-semibold text-[#004B9B] dark:text-[#7CD4F8] hover:bg-white dark:hover:bg-white/15 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileBarChart2 className="w-3.5 h-3.5 shrink-0" />
            X-звіт
          </button>

          <button
            type="button"
            data-testid="open-close-shift-btn"
            onClick={() => setCloseShiftOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-full bg-[#004B9B] hover:bg-[#063B7A] text-white text-[12.5px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
            Закрити зміну (Z-звіт)
          </button>

          <button
            type="button"
            onClick={handleDownload1CCsv}
            className="hidden md:inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-full bg-white/80 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[12.5px] font-medium text-[#12141A] dark:text-white hover:bg-white dark:hover:bg-white/15 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            Вивантажити в 1С
          </button>

          <button
            type="button"
            data-testid="pos-quick-settings-btn"
            onClick={openQuickSettingsModal}
            aria-label="Налаштування швидких товарів"
            title="Налаштування швидких товарів для точки"
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-full bg-white/80 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[12.5px] font-medium text-[#12141A] dark:text-white hover:bg-white dark:hover:bg-white/15 cursor-pointer whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-[#004B9B] focus-visible:outline-offset-2"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0 text-[#004B9B] dark:text-[#7CD4F8]" />
            <span>Швидкі товари</span>
          </button>

          {isMobileViewport && (
            <button
              type="button"
              data-testid="mobile-cart-open-btn"
              onClick={() => setIsMobileCartOpen(true)}
              aria-label={`Переглянути кошик (${cart.length} позицій)`}
              className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12.5px] font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
              <span>Кошик ({cart.length})</span>
            </button>
          )}
        </div>
      </div>

      {prroBanner && (
        <div
          data-testid="pos-prro-banner"
          className={`rounded-[16px] border px-4 py-2.5 text-[13px] font-medium flex items-center justify-between gap-3 ${
            prroBanner.tone === 'ok'
              ? 'bg-[#E9F7EF] dark:bg-[#16A34A]/15 border-[#16A34A]/25 text-[#15803D] dark:text-[#6EE091]'
              : prroBanner.tone === 'error'
                ? 'bg-[#FDE8E6] dark:bg-[#D93829]/20 border-[#D93829]/25 text-[#A82419] dark:text-[#FF8C82]'
                : 'bg-[#EAF3FF] dark:bg-[#004B9B]/20 border-[#004B9B]/25 text-[#004B9B] dark:text-[#7CD4F8]'
          }`}
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            {prroBanner.tone === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span className="break-words">{prroBanner.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setPrroBanner(null)}
            aria-label="Сховати повідомлення"
            className="w-7 h-7 rounded-full hover:bg-black/8 dark:hover:bg-white/10 inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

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
            {POS_CATEGORIES.map((cat) => {
              const isQuick = cat === 'Швидкі товари';
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  data-testid={isQuick ? 'pos-quick-tab-desktop' : undefined}
                  onClick={() => setCategory(cat)}
                  className={`h-9 px-3.5 rounded-full text-[12.5px] font-medium cursor-pointer transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
                    active
                      ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                      : 'glass-card text-[#5D6475] dark:text-[#B5BDCE]'
                  }`}
                >
                  {isQuick && (
                    <Zap
                      className={`w-3.5 h-3.5 shrink-0 ${
                        active
                          ? 'text-[#FCD36A] dark:text-[#004B9B]'
                          : 'text-[#004B9B] dark:text-[#7CD4F8]'
                      }`}
                    />
                  )}
                  <span>{cat}</span>
                  {isQuick && (
                    <span
                      className={`tabular-nums text-[11px] font-semibold ${
                        active
                          ? 'text-white/80 dark:text-[#12141A]/75'
                          : 'text-[#6C788C] dark:text-[#A8B7CE]'
                      }`}
                    >
                      ({quickProducts.length})
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {filteredProducts.length === 0 ? (
            <div className="glass-card rounded-[20px] p-8 text-center space-y-3">
              <div className="text-[15px] font-semibold text-[#12141A] dark:text-white">
                {category === 'Швидкі товари' && quickProducts.length === 0
                  ? `Швидкі товари для «${effectiveOutlet}» ще не вибрані`
                  : 'За обраними умовами товари не знайдено'}
              </div>
              <p className="text-[13px] text-[#6C788C] dark:text-[#A8B7CE] max-w-[420px] mx-auto">
                {category === 'Швидкі товари' && quickProducts.length === 0
                  ? 'Додайте найпопулярніші позиції, щоб оформлювати чек в один дотик.'
                  : 'Спробуйте змінити пошуковий запит або переключитись на вкладку «Усі».'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {category === 'Швидкі товари' && (
                  <button
                    type="button"
                    onClick={openQuickSettingsModal}
                    className="h-9 px-4 rounded-full bg-[#004B9B] hover:bg-[#063B7A] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                    <span>Налаштувати швидкі товари</span>
                  </button>
                )}
                {category !== 'Усі' && (
                  <button
                    type="button"
                    onClick={() => setCategory('Усі')}
                    className="h-9 px-4 rounded-full bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[#12141A] dark:text-white text-[13px] font-medium cursor-pointer whitespace-nowrap"
                  >
                    Показати всі товари
                  </button>
                )}
              </div>
            </div>
          ) : (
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
          )}
        </div>

        {/* Right 1/3: Sticky Cart Card Чек № 148 */}
        <div className="col-span-4 glass-card rounded-[24px] p-5 sticky top-4 space-y-4 min-w-0 overflow-hidden">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[20px] font-bold text-[#12141A] dark:text-white tabular-nums truncate">
              Чек № {nextReceiptNumber}
            </h2>
            <button
              type="button"
              onClick={() => {
                setCart([]);
                handleClearDiscount();
              }}
              aria-label="Очистити чек"
              className="w-8 h-8 rounded-full hover:bg-white/70 dark:hover:bg-white/15 inline-flex items-center justify-center text-[#8A91A3] dark:text-[#A8B7CE] hover:text-[#12141A] dark:hover:text-white cursor-pointer shrink-0"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>

          {effectiveCartItems.length === 0 ? (
            <div className="py-10 text-center text-[13.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
              Додайте позиції з каталогу ліворуч
            </div>
          ) : (
            <div className="divide-y divide-black/6 dark:divide-white/10 max-h-[300px] overflow-y-auto pr-1">
              {effectiveCartItems.map((item) => (
                <div key={item.productId} className="py-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-semibold text-[#12141A] dark:text-white">
                        {item.name}
                      </div>
                      {item.discountPercent ? (
                        <div className="text-[11px] font-semibold text-[#2C7B45] dark:text-[#6EE091]">
                          Дисконт -{item.discountPercent}% · {item.discountRuleTitle}
                        </div>
                      ) : null}
                    </div>
                    <div className="text-right shrink-0">
                      {item.originalPrice && item.originalPrice > item.price ? (
                        <div className="text-[11px] line-through text-[#8A91A3] tabular-nums">
                          {formatCurrencyUk(item.originalPrice * item.qty, 2)}
                        </div>
                      ) : null}
                      <div className="text-[14px] font-bold text-[#12141A] dark:text-white tabular-nums">
                        {formatCurrencyUk(item.price * item.qty, 2)}
                      </div>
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

          {/* Discount Lookup Block (Card / Barcode / Phone) */}
          <div className="rounded-[14px] bg-white/75 dark:bg-white/5 border border-black/8 dark:border-white/10 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-semibold text-[#4B5263] dark:text-[#C5D2E6] inline-flex items-center gap-1.5">
                <BadgePercent className="w-3.5 h-3.5 text-[#004B9B] dark:text-[#7CD4F8]" />
                <span>Дисконт гостя (картка / штрихкод / тел.)</span>
              </span>
              {appliedDiscountCard && (
                <button
                  type="button"
                  data-testid="pos-discount-clear-btn"
                  onClick={handleClearDiscount}
                  className="text-[11px] font-semibold text-[#A82419] dark:text-[#FF8C82] hover:underline cursor-pointer"
                >
                  Скасувати
                </button>
              )}
            </div>

            <form onSubmit={handleApplyDiscountLookup} className="flex items-center gap-1.5">
              <input
                type="text"
                data-testid="pos-discount-input"
                value={discountQuery}
                onChange={(e) => setDiscountQuery(e.target.value)}
                placeholder="ПК-1042, штрихкод або 067..."
                className="flex-1 min-w-0 h-9 px-3 rounded-[10px] bg-white dark:bg-white/10 border border-black/10 dark:border-white/15 text-[12.5px] text-[#12141A] dark:text-white focus:outline-none"
              />
              <button
                type="submit"
                data-testid="pos-discount-apply-btn"
                className="h-9 px-3 rounded-[10px] bg-[#004B9B] hover:bg-[#063B7A] text-white text-[12px] font-semibold whitespace-nowrap cursor-pointer shrink-0"
              >
                Застосувати
              </button>
            </form>

            {discountLookupError && (
              <div className="text-[11.5px] font-medium text-[#A82419] dark:text-[#FF8C82]">
                {discountLookupError}
              </div>
            )}

            {appliedDiscountCard && (
              <div
                data-testid="pos-discount-applied-info"
                className="text-[11.5px] space-y-0.5 text-[#2C7B45] dark:text-[#6EE091]"
              >
                <div className="font-semibold">
                  {appliedDiscountCard.holderName} · {appliedDiscountCard.cardNumber} (
                  {appliedMatchedBy ? DISCOUNT_IDENTIFICATION_LABELS[appliedMatchedBy] : 'Картка'})
                </div>
                {cartDiscountEval.appliedRules.length > 0 ? (
                  <div className="tabular-nums">
                    Знижка за категоріями: -{formatCurrencyUk(cartDiscountEval.discountTotalUah, 2)}
                  </div>
                ) : null}
                {cartDiscountEval.ineligibleReasons.map((reason) => (
                  <div key={reason} className="text-[#B87C0C] dark:text-[#FCD36A]">
                    {reason}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-black/8 dark:border-white/10 space-y-3">
            {cartDiscountEval.discountTotalUah > 0 && (
              <div className="flex items-center justify-between text-[12px] text-[#2C7B45] dark:text-[#6EE091] font-semibold tabular-nums">
                <span>Знижка за дисконтом ({appliedDiscountCard?.cardNumber})</span>
                <span>-{formatCurrencyUk(cartDiscountEval.discountTotalUah, 2)}</span>
              </div>
            )}
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[14px] text-[#8A91A3] dark:text-[#A8B7CE]">Разом</span>
              <span
                data-testid="pos-cart-total"
                className="text-[clamp(24px,2.1vw,32px)] font-bold tracking-tight text-[#12141A] dark:text-white tabular-nums truncate"
              >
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

            <div className="glass-card rounded-full p-1 grid grid-cols-3 gap-0.5">
              {(['Готівка', 'Картка', 'Комбінована'] as PosPaymentMethod[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setPaymentMethod(m);
                    if (m === 'Комбінована' && Number(splitCashInput) === 0 && cartTotal > 0) {
                      setSplitCashInput(String(round2(cartTotal / 2)));
                    }
                  }}
                  className={`h-9 rounded-full text-[12px] font-medium inline-flex items-center justify-center cursor-pointer transition-colors px-1 ${
                    paymentMethod === m
                      ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                      : 'text-[#5D6475] dark:text-[#B5BDCE]'
                  }`}
                >
                  {m === 'Комбінована' ? 'Комбо' : m}
                </button>
              ))}
            </div>

            {paymentMethod === 'Комбінована' && (
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-[12px] bg-white/80 dark:bg-white/8 border border-black/10 dark:border-white/15 px-3 py-1.5">
                  <div className="text-[10.5px] text-[#8A91A3] dark:text-[#A8B7CE]">Готівкою, ₴</div>
                  <input
                    type="number"
                    min={0}
                    max={cartTotal}
                    step="0.01"
                    value={splitCashInput}
                    onChange={(e) => setSplitCashInput(e.target.value)}
                    className="w-full bg-transparent text-[14px] font-bold tabular-nums focus:outline-none text-[#12141A] dark:text-white"
                  />
                </div>
                <div className="rounded-[12px] bg-black/4 dark:bg-white/5 border border-black/8 dark:border-white/10 px-3 py-1.5">
                  <div className="text-[10.5px] text-[#8A91A3] dark:text-[#A8B7CE]">Карткою, ₴</div>
                  <div className="text-[14px] font-bold tabular-nums text-[#004B9B] dark:text-[#7CD4F8]">
                    {formatCurrencyUk(parsedSplitCard, 2)}
                  </div>
                </div>
              </div>
            )}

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

      {/* Desktop Receipts Journal (Print/QR + Refund/Item Cancellation) */}
      {!isMobileViewport && (
        <div className="glass-card rounded-[24px] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[16px] font-bold text-[#12141A] dark:text-white">
                Журнал чеків точки · {effectiveOutlet}
              </h2>
              <div className="text-[12px] text-[#8A91A3] dark:text-[#A8B7CE] tabular-nums">
                Всього: {outletReceipts.length} · Не вивантажено в 1С: {unexportedReceipts.length} ({formatCurrencyUk(unexportedSum, 2)})
              </div>
            </div>
            <button
              type="button"
              onClick={() => setXReportOpen(true)}
              className="h-9 px-3.5 rounded-full bg-black/5 dark:bg-white/10 text-[12.5px] font-semibold text-[#12141A] dark:text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileBarChart2 className="w-3.5 h-3.5 text-[#004B9B] dark:text-[#7CD4F8]" />
              Відкрити X-звіт
            </button>
          </div>

          {outletReceipts.length === 0 ? (
            <div className="text-[13px] text-[#8A91A3] dark:text-[#A8B7CE] py-4 text-center">
              На цій точці ще немає проведених чеків.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px] border-collapse">
                <thead>
                  <tr className="border-b border-black/8 dark:border-white/10 text-left text-[11.5px] uppercase tracking-wider text-[#8A91A3] dark:text-[#A8B7CE]">
                    <th className="py-2 pr-3">Чек</th>
                    <th className="py-2 pr-3">Час</th>
                    <th className="py-2 pr-3">Позиції</th>
                    <th className="py-2 pr-3">Оплата</th>
                    <th className="py-2 pr-3">Статус</th>
                    <th className="py-2 pr-3 text-right">Сума</th>
                    <th className="py-2 text-right">Дії</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/6 dark:divide-white/8">
                  {outletReceipts.slice(0, 20).map((r) => {
                    const split = getReceiptPaymentSplit(r);
                    return (
                      <tr key={r.id} className="hover:bg-white/40 dark:hover:bg-white/5 transition-colors">
                        <td className="py-2.5 pr-3 font-semibold tabular-nums whitespace-nowrap">
                          {r.isReturn ? (
                            <span className="text-[#A82419] dark:text-[#FF8C82]">↩ №{r.number}</span>
                          ) : (
                            <span>№{r.number}</span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 tabular-nums text-[#5D6475] dark:text-[#B8C5D9] whitespace-nowrap">
                          {r.date} {r.time}
                        </td>
                        <td className="py-2.5 pr-3 text-[#5D6475] dark:text-[#B8C5D9] max-w-[260px] truncate">
                          {r.items.map((it) => `${it.name} (${formatQtyUk(it.qty, it.unit)})`).join(', ')}
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          {r.paymentMethod === 'Комбінована' ? (
                            <span className="text-[12px]">
                              Комбо ({formatCurrencyUk(Math.abs(split.cashAmount), 0)} / {formatCurrencyUk(Math.abs(split.cardAmount), 0)})
                            </span>
                          ) : (
                            r.paymentMethod
                          )}
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          {r.syncStatus === 'pending' ? (
                            <span className="px-2 py-0.5 rounded-[7px] bg-[#FFF5D6] dark:bg-[#E5A924]/25 text-[#7A5400] dark:text-[#FCD36A] text-[11px] font-semibold">
                              Офлайн-черга
                            </span>
                          ) : r.isReturn ? (
                            <span className="px-2 py-0.5 rounded-[7px] bg-[#FDE8E6] dark:bg-[#D93829]/25 text-[#A82419] dark:text-[#FF8C82] text-[11px] font-semibold">
                              Повернення
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-[7px] bg-[#E5F7EC] dark:bg-[#1E8E4C]/25 text-[#1D6B3B] dark:text-[#75E29C] text-[11px] font-semibold">
                              Проведено
                            </span>
                          )}
                        </td>
                        <td className={`py-2.5 pr-3 text-right font-bold tabular-nums whitespace-nowrap ${r.isReturn ? 'text-[#A82419] dark:text-[#FF8C82]' : ''}`}>
                          {r.isReturn ? `-${formatCurrencyUk(Math.abs(r.total), 2)}` : formatCurrencyUk(r.total, 2)}
                        </td>
                        <td className="py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPrintTargetReceipt(r)}
                              title="Друк 58/80 мм / QR / PDF"
                              className="h-8 px-2.5 rounded-full bg-black/5 dark:bg-white/10 hover:bg-black/10 text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              Чек
                            </button>
                            {!r.isReturn && onRecordRefund && (
                              <button
                                type="button"
                                onClick={() => setRefundTargetReceipt(r)}
                                title="Повернення або скасування позицій"
                                className="h-8 px-2.5 rounded-full bg-[#FDE8E6] dark:bg-[#D93829]/20 text-[#A82419] dark:text-[#FF8C82] text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer hover:opacity-90"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Поверн.
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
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
              {POS_CATEGORIES.map((cat) => {
                const isQuick = cat === 'Швидкі товари';
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    data-testid={isQuick ? 'pos-quick-tab-mobile' : undefined}
                    onClick={() => setCategory(cat)}
                    className={`h-8 px-3 rounded-full text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1 ${
                      active
                        ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                        : 'glass-card text-[#5D6475] dark:text-[#B5BDCE]'
                    }`}
                  >
                    {isQuick && (
                      <Zap
                        className={`w-3 h-3 shrink-0 ${
                          active
                            ? 'text-[#FCD36A] dark:text-[#004B9B]'
                            : 'text-[#004B9B] dark:text-[#7CD4F8]'
                        }`}
                      />
                    )}
                    <span>{cat}</span>
                    {isQuick && (
                      <span className="tabular-nums opacity-75">({quickProducts.length})</span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="glass-card rounded-[20px] divide-y divide-black/6 dark:divide-white/10">
              {filteredProducts.length === 0 ? (
                <div className="p-6 text-center space-y-2.5">
                  <div className="text-[13.5px] font-semibold text-[#12141A] dark:text-white">
                    {category === 'Швидкі товари' && quickProducts.length === 0
                      ? 'Швидкі товари ще не вибрані'
                      : 'Нічого не знайдено'}
                  </div>
                  {category === 'Швидкі товари' && (
                    <button
                      type="button"
                      onClick={openQuickSettingsModal}
                      className="h-9 px-4 rounded-full bg-[#004B9B] text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>Налаштувати швидкі</span>
                    </button>
                  )}
                </div>
              ) : (
                filteredProducts.map((p) => (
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
                ))
              )}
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
                <div key={r.id} className="px-4 py-3 flex items-center justify-between gap-2 text-[13px] text-[#12141A] dark:text-white">
                  <div className="min-w-0">
                    <div className="font-semibold truncate">
                      {r.isReturn ? '↩ ' : ''}Чек №{r.number} · {r.paymentMethod}
                    </div>
                    <div className="text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
                      {r.time} · {r.items.length} поз.
                      {r.syncStatus === 'pending' ? ' · офлайн-черга' : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <div className={`font-bold tabular-nums mr-1 ${r.isReturn ? 'text-[#A82419] dark:text-[#FF8C82]' : ''}`}>
                      {r.isReturn ? `-${formatCurrencyUk(Math.abs(r.total), 2)}` : formatCurrencyUk(r.total, 2)}
                    </div>
                    <button
                      type="button"
                      onClick={() => setPrintTargetReceipt(r)}
                      aria-label="Друк чека"
                      className="w-8 h-8 rounded-full bg-black/5 dark:bg-white/10 inline-flex items-center justify-center cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                    </button>
                    {!r.isReturn && onRecordRefund && (
                      <button
                        type="button"
                        onClick={() => setRefundTargetReceipt(r)}
                        aria-label="Повернення"
                        className="w-8 h-8 rounded-full bg-[#FDE8E6] dark:bg-[#D93829]/20 text-[#A82419] dark:text-[#FF8C82] inline-flex items-center justify-center cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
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
                      onClick={() => {
                        setCart([]);
                        handleClearDiscount();
                      }}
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

              {effectiveCartItems.length === 0 ? (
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
                    {effectiveCartItems.map((item) => (
                      <div key={item.productId} className="py-3 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[14px] font-semibold text-[#12141A] dark:text-white">
                              {item.name}
                            </div>
                            {item.discountPercent ? (
                              <div className="text-[11px] font-semibold text-[#2C7B45] dark:text-[#6EE091]">
                                Дисконт -{item.discountPercent}%
                              </div>
                            ) : null}
                          </div>
                          <div className="text-right shrink-0">
                            {item.originalPrice && item.originalPrice > item.price ? (
                              <div className="text-[11px] line-through text-[#8A91A3] tabular-nums">
                                {formatCurrencyUk(item.originalPrice * item.qty, 2)}
                              </div>
                            ) : null}
                            <div className="text-[14.5px] font-bold text-[#12141A] dark:text-white tabular-nums">
                              {formatCurrencyUk(item.price * item.qty, 2)}
                            </div>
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
                    <form onSubmit={handleApplyDiscountLookup} className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={discountQuery}
                        onChange={(e) => setDiscountQuery(e.target.value)}
                        placeholder="Картка, штрихкод або телефон…"
                        className="flex-1 min-w-0 h-10 px-3 rounded-[12px] bg-white dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] text-[#12141A] dark:text-white focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="h-10 px-3.5 rounded-[12px] bg-[#004B9B] text-white text-[12.5px] font-semibold whitespace-nowrap cursor-pointer shrink-0"
                      >
                        Дисконт
                      </button>
                    </form>
                    {appliedDiscountCard && (
                      <div className="flex items-center justify-between gap-2 text-[12px] font-semibold text-[#2C7B45] dark:text-[#6EE091]">
                        <span className="truncate">
                          {appliedDiscountCard.holderName} · -{formatCurrencyUk(cartDiscountEval.discountTotalUah, 2)}
                        </span>
                        <button
                          type="button"
                          onClick={handleClearDiscount}
                          className="text-[#A82419] dark:text-[#FF8C82] cursor-pointer shrink-0"
                        >
                          Скинути
                        </button>
                      </div>
                    )}
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[14px] text-[#8A91A3] dark:text-[#A8B7CE]">Разом</span>
                      <span className="text-[26px] font-bold tracking-tight text-[#12141A] dark:text-white tabular-nums">
                        {formatCurrencyUk(cartTotal, 2)}
                      </span>
                    </div>

                    <div className="glass-card rounded-full p-1 grid grid-cols-3 gap-0.5">
                      {(['Готівка', 'Картка', 'Комбінована'] as PosPaymentMethod[]).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => {
                            setPaymentMethod(m);
                            if (m === 'Комбінована' && Number(splitCashInput) === 0 && cartTotal > 0) {
                              setSplitCashInput(String(round2(cartTotal / 2)));
                            }
                          }}
                          className={`h-10 rounded-full text-[12px] font-medium inline-flex items-center justify-center cursor-pointer transition-colors ${
                            paymentMethod === m
                              ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                              : 'text-[#5D6475] dark:text-[#B5BDCE]'
                          }`}
                        >
                          {m === 'Комбінована' ? 'Комбо' : m}
                        </button>
                      ))}
                    </div>
                    {paymentMethod === 'Комбінована' && (
                      <div className="grid grid-cols-2 gap-2">
                        <div className="rounded-[12px] bg-white/80 dark:bg-white/8 border border-black/10 px-3 py-1.5">
                          <div className="text-[10.5px] text-[#8A91A3]">Готівкою, ₴</div>
                          <input
                            type="number"
                            min={0}
                            max={cartTotal}
                            step="0.01"
                            value={splitCashInput}
                            onChange={(e) => setSplitCashInput(e.target.value)}
                            className="w-full bg-transparent text-[14px] font-bold tabular-nums focus:outline-none"
                          />
                        </div>
                        <div className="rounded-[12px] bg-black/4 dark:bg-white/5 px-3 py-1.5">
                          <div className="text-[10.5px] text-[#8A91A3]">Карткою, ₴</div>
                          <div className="text-[14px] font-bold tabular-nums">
                            {formatCurrencyUk(parsedSplitCard, 2)}
                          </div>
                        </div>
                      </div>
                    )}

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

      {/* Quick Products Configuration Modal */}
      {quickSettingsOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[84] flex items-end md:items-center justify-center p-0 md:p-4 bg-[#12141A]/45 dark:bg-black/65 backdrop-blur-sm"
            onClick={() => setQuickSettingsOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Налаштування швидких товарів"
              data-testid="pos-quick-settings-modal"
              onClick={(e) => e.stopPropagation()}
              className="glass-card w-full max-w-[680px] rounded-t-[24px] md:rounded-[24px] p-5 md:p-6 space-y-4 shadow-2xl bg-white dark:bg-[#162235] border border-black/10 dark:border-white/15 max-h-[90vh] flex flex-col"
            >
              <div className="flex items-start justify-between gap-3 shrink-0">
                <div>
                  <div className="text-[11.5px] font-semibold uppercase tracking-wider text-[#004B9B] dark:text-[#7CD4F8]">
                    Швидкий доступ на касі
                  </div>
                  <h3 className="text-[19px] font-bold text-[#12141A] dark:text-white mt-0.5">
                    Налаштування швидких товарів · {effectiveOutlet}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setQuickSettingsOpen(false)}
                  aria-label="Закрити налаштування швидких товарів"
                  className="w-9 h-9 rounded-full bg-black/5 dark:bg-white/10 text-[#12141A] dark:text-white flex items-center justify-center cursor-pointer hover:bg-black/10 dark:hover:bg-white/20 transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
                <span className="text-[13px] font-semibold text-[#12141A] dark:text-white tabular-nums">
                  Обрано позицій: {draftQuickIds.length}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="pos-quick-reset-defaults-btn"
                    onClick={() => setDraftQuickIds(getDefaultQuickProductIds(products))}
                    className="h-8 px-3 rounded-full bg-[#F4F7FB] dark:bg-white/10 border border-black/10 dark:border-white/15 text-[12px] font-medium text-[#12141A] dark:text-white hover:bg-black/5 dark:hover:bg-white/15 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>Типові</span>
                  </button>
                  <button
                    type="button"
                    data-testid="pos-quick-clear-btn"
                    disabled={draftQuickIds.length === 0}
                    onClick={() => setDraftQuickIds([])}
                    className="h-8 px-3 rounded-full bg-[#F4F7FB] dark:bg-white/10 border border-black/10 dark:border-white/15 text-[12px] font-medium text-[#A82419] dark:text-[#FF8C82] hover:bg-black/5 dark:hover:bg-white/15 cursor-pointer disabled:opacity-40 whitespace-nowrap"
                  >
                    Очистити
                  </button>
                </div>
              </div>

              <div className="space-y-2.5 shrink-0">
                <div className="h-10 px-3.5 rounded-[12px] bg-[#F4F7FB] dark:bg-white/10 border border-black/10 dark:border-white/15 flex items-center gap-2">
                  <Search className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
                  <input
                    type="text"
                    data-testid="pos-quick-modal-search"
                    value={quickModalSearch}
                    onChange={(e) => setQuickModalSearch(e.target.value)}
                    placeholder="Пошук товару за назвою, кодом або штрихкодом…"
                    className="w-full min-w-0 bg-transparent text-[13.5px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#A8B7CE] focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(['Усі', 'Обрані', ...PRODUCT_CATEGORY_LIST] as const).map((filterItem) => {
                    const active = quickModalFilter === filterItem;
                    return (
                      <button
                        key={filterItem}
                        type="button"
                        onClick={() => setQuickModalFilter(filterItem)}
                        className={`h-8 px-3 rounded-full text-[12px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                            : 'bg-[#F4F7FB] dark:bg-white/10 border border-black/8 dark:border-white/10 text-[#5D6475] dark:text-[#B5BDCE]'
                        }`}
                      >
                        {filterItem === 'Обрані' ? `Обрані (${draftQuickIds.length})` : filterItem}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex-1 min-h-[220px] overflow-y-auto rounded-[16px] border border-black/10 dark:border-white/10 divide-y divide-black/6 dark:divide-white/10 bg-[#FAFBFD] dark:bg-white/5">
                {quickModalVisibleProducts.length === 0 ? (
                  <div className="py-12 px-4 text-center text-[13.5px] text-[#6C788C] dark:text-[#A8B7CE]">
                    {quickModalFilter === 'Обрані' && draftQuickIds.length === 0
                      ? 'Жодного товару не обрано. Перейдіть на «Усі» та виберіть потрібні позиції.'
                      : 'За цим фільтром товари не знайдено.'}
                  </div>
                ) : (
                  <>
                    {quickModalVisibleProducts.slice(0, 150).map((p) => {
                      const orderIdx = draftQuickIds.indexOf(p.id);
                      const isSelected = orderIdx !== -1;
                      return (
                        <div
                          key={p.id}
                          className={`px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                            isSelected
                              ? 'bg-[#EAF2FF]/70 dark:bg-[#004B9B]/20'
                              : 'hover:bg-black/[0.03] dark:hover:bg-white/5'
                          }`}
                        >
                          <button
                            type="button"
                            data-testid={`quick-product-toggle-${p.id}`}
                            onClick={() => setDraftQuickIds((prev) => toggleQuickProductId(prev, p.id))}
                            className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer"
                          >
                            <span
                              className={`w-5 h-5 rounded-[6px] border flex items-center justify-center shrink-0 transition-colors ${
                                isSelected
                                  ? 'bg-[#004B9B] border-[#004B9B] text-white'
                                  : 'bg-white dark:bg-white/10 border-black/20 dark:border-white/25'
                              }`}
                            >
                              {isSelected && <Check className="w-3.5 h-3.5" strokeWidth={2.5} />}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="text-[13.5px] font-semibold text-[#12141A] dark:text-white truncate">
                                {p.name}
                              </div>
                              <div className="text-[11.5px] text-[#6C788C] dark:text-[#A8B7CE] truncate tabular-nums">
                                {p.category} · {formatCurrencyUk(p.price, 2)} / {p.unit}
                              </div>
                            </div>
                          </button>

                          {isSelected && (
                            <div className="flex items-center gap-1 shrink-0">
                              <span className="text-[11.5px] font-mono font-semibold text-[#004B9B] dark:text-[#7CD4F8] tabular-nums px-1.5">
                                #{orderIdx + 1}
                              </span>
                              {quickModalFilter === 'Обрані' && draftQuickIds.length > 1 && (
                                <>
                                  <button
                                    type="button"
                                    disabled={orderIdx === 0}
                                    onClick={() =>
                                      setDraftQuickIds((prev) => moveQuickProductId(prev, p.id, 'up'))
                                    }
                                    aria-label={`Підняти ${p.name}`}
                                    className="w-7 h-7 rounded-full border border-black/10 dark:border-white/15 bg-white dark:bg-white/10 text-[#12141A] dark:text-white flex items-center justify-center cursor-pointer disabled:opacity-35"
                                  >
                                    <ArrowUp className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={orderIdx === draftQuickIds.length - 1}
                                    onClick={() =>
                                      setDraftQuickIds((prev) => moveQuickProductId(prev, p.id, 'down'))
                                    }
                                    aria-label={`Опустити ${p.name}`}
                                    className="w-7 h-7 rounded-full border border-black/10 dark:border-white/15 bg-white dark:bg-white/10 text-[#12141A] dark:text-white flex items-center justify-center cursor-pointer disabled:opacity-35"
                                  >
                                    <ArrowDown className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {quickModalVisibleProducts.length > 150 && (
                      <div className="px-4 py-2.5 text-center text-[12px] text-[#6C788C] dark:text-[#A8B7CE]">
                        Показано перші 150 із {quickModalVisibleProducts.length} позицій — уточніть пошук
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setQuickSettingsOpen(false)}
                  className="h-10 px-4 rounded-full bg-white dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] font-medium text-[#12141A] dark:text-white cursor-pointer"
                >
                  Скасувати
                </button>
                <button
                  type="button"
                  data-testid="pos-quick-save-btn"
                  onClick={handleSaveQuickProducts}
                  className="h-10 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-semibold cursor-pointer tabular-nums whitespace-nowrap"
                >
                  Зберегти ({draftQuickIds.length})
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {xReportOpen && (
        <XReportModal
          summary={xReportSummary}
          fopConfig={fopConfig}
          prroNote={xReportPrroNote}
          onClose={() => setXReportOpen(false)}
        />
      )}

      {printTargetReceipt && (
        <ReceiptPrintModal
          receipt={printTargetReceipt}
          fopConfig={fopConfig}
          location={activeLocation}
          onClose={() => setPrintTargetReceipt(null)}
        />
      )}

      {refundTargetReceipt && onRecordRefund && (
        <RefundReceiptModal
          originalReceipt={refundTargetReceipt}
          onConfirmRefund={handleRefundWithVchasno}
          onClose={() => setRefundTargetReceipt(null)}
        />
      )}

      {cashOpOpen && vchasnoConfig.enabled && (
        <VchasnoCashOpModal
          cfg={vchasnoConfig}
          cashierName={cashierName || 'Касир'}
          onExecute={handleCashOperation}
          onClose={() => setCashOpOpen(false)}
        />
      )}

      {vchasnoFlow && (
        <VchasnoPaymentProgressModal
          state={vchasnoFlow}
          onCancelWait={() => {
            terminalAbortRef.current?.abort();
          }}
          onRetryTerminal={() => {
            const pending = pendingSaleRef.current;
            if (pending) void runVchasnoStep1Terminal(pending);
          }}
          onRetryFiscal={() => {
            const pending = pendingSaleRef.current;
            if (pending) void runVchasnoStep2Fiscalize(pending, pending.terminalPay);
          }}
          onCancelTerminalCharge={() => void handleCancelTerminalCharge()}
          onClose={() => {
            terminalAbortRef.current?.abort();
            setVchasnoFlow(null);
            pendingSaleRef.current = null;
          }}
        />
      )}
    </div>
  );
};
