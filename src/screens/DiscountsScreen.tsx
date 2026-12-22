import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BadgePercent,
  Barcode,
  Check,
  CreditCard,
  Lock,
  Phone,
  Plus,
  Search,
  Sparkles,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DiscountCardRecord,
  DiscountIdentificationMode,
  DiscountOutletConfig,
  EmployeeClassId,
  OutletDiscountRule,
  ProductCategory,
} from '../types/crm';
import {
  canManageDiscounts,
  DISCOUNT_IDENTIFICATION_LABELS,
  formatRuleConditionsSummary,
  lookupDiscountCard,
  PRODUCT_CATEGORIES_LIST,
} from '../utils/discountLogic';
import { RETAIL_OUTLETS } from '../utils/businessLogic';
import { MobileHeaderButton } from '../components/Sidebar';
import { useConfirm } from '../components/ConfirmDialog';

interface DiscountsScreenProps {
  userClassId: EmployeeClassId;
  outlets: DiscountOutletConfig[];
  rules: OutletDiscountRule[];
  cards: DiscountCardRecord[];
  onAddOutlet: (payload: {
    outletName: string;
    address?: string;
    enabled?: boolean;
  }) => Promise<{ ok: boolean; message?: string }>;
  onToggleOutlet: (outletId: string, nextEnabled: boolean) => Promise<void> | void;
  onDeleteOutlet: (outletId: string) => Promise<void> | void;
  onAddRule: (payload: {
    outletId: string;
    title: string;
    discountPercent: number;
    categories: ProductCategory[];
    identificationModes: DiscountIdentificationMode[];
    minReceiptAmountUah: number;
    validFromIso?: string;
    validToIso?: string;
    conditionsText?: string;
  }) => Promise<{ ok: boolean; message?: string }>;
  onToggleRule: (ruleId: string, nextEnabled: boolean) => Promise<void> | void;
  onDeleteRule: (ruleId: string) => Promise<void> | void;
  onAddCard: (payload: {
    holderName: string;
    phone: string;
    cardNumber: string;
    barcode: string;
    tierLabel?: string;
    preferredOutlet?: string;
  }) => Promise<{ ok: boolean; message?: string }>;
  onToggleCard: (cardId: string, nextActive: boolean) => Promise<void> | void;
  onDeleteCard: (cardId: string) => Promise<void> | void;
  onOpenMobileMenu: () => void;
}

const IDENTIFICATION_MODES: DiscountIdentificationMode[] = ['card', 'barcode', 'phone'];

function generateRandomBarcode(): string {
  const randomDigits = Math.floor(10000000 + Math.random() * 89999999);
  return `29000${randomDigits}`;
}

function generateNextCardNumber(existing: DiscountCardRecord[]): string {
  let maxNum = 1150;
  for (const c of existing) {
    const m = c.cardNumber.match(/(\d+)/);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `ПК-${maxNum + 1}`;
}

export const DiscountsScreen: React.FC<DiscountsScreenProps> = ({
  userClassId,
  outlets,
  rules,
  cards,
  onAddOutlet,
  onToggleOutlet,
  onDeleteOutlet,
  onAddRule,
  onToggleRule,
  onDeleteRule,
  onAddCard,
  onToggleCard,
  onDeleteCard,
  onOpenMobileMenu,
}) => {
  const confirm = useConfirm();
  const hasManageAccess = canManageDiscounts(userClassId);

  const [activeTab, setActiveTab] = useState<'outlets' | 'cards'>('outlets');
  const [outletSearch, setOutletSearch] = useState('');
  const [cardSearch, setCardSearch] = useState('');
  const [lookupTestQuery, setLookupTestQuery] = useState('ПК-1042');

  // Add Outlet modal
  const [showAddOutletModal, setShowAddOutletModal] = useState(false);
  const [newOutletName, setNewOutletName] = useState('');
  const [newOutletAddress, setNewOutletAddress] = useState('');
  const [outletError, setOutletError] = useState<string | null>(null);
  const [savingOutlet, setSavingOutlet] = useState(false);

  // Add Rule modal
  const [showAddRuleModal, setShowAddRuleModal] = useState(false);
  const [ruleOutletId, setRuleOutletId] = useState('');
  const [ruleTitle, setRuleTitle] = useState('');
  const [rulePercent, setRulePercent] = useState('10');
  const [ruleCategories, setRuleCategories] = useState<ProductCategory[]>(['Пиво розливне']);
  const [ruleIdModes, setRuleIdModes] = useState<DiscountIdentificationMode[]>([
    'card',
    'barcode',
    'phone',
  ]);
  const [ruleMinReceipt, setRuleMinReceipt] = useState('250');
  const [ruleValidFrom, setRuleValidFrom] = useState('');
  const [ruleValidTo, setRuleValidTo] = useState('');
  const [ruleConditionsText, setRuleConditionsText] = useState('');
  const [ruleError, setRuleError] = useState<string | null>(null);
  const [savingRule, setSavingRule] = useState(false);

  // Add Card modal
  const [showAddCardModal, setShowAddCardModal] = useState(false);
  const [cardHolderName, setCardHolderName] = useState('');
  const [cardPhone, setCardPhone] = useState('+380 ');
  const [cardNumber, setCardNumber] = useState(() => generateNextCardNumber(cards));
  const [cardBarcode, setCardBarcode] = useState(() => generateRandomBarcode());
  const [cardTierLabel, setCardTierLabel] = useState('Постійний гість');
  const [cardPreferredOutlet, setCardPreferredOutlet] = useState('');
  const [cardError, setCardError] = useState<string | null>(null);
  const [savingCard, setSavingCard] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowAddOutletModal(false);
        setShowAddRuleModal(false);
        setShowAddCardModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const stats = useMemo(() => {
    const activeOutletsCount = outlets.filter((o) => o.enabled).length;
    const activeRulesCount = rules.filter((r) => r.enabled).length;
    const activeCardsCount = cards.filter((c) => c.active).length;
    const maxPercent = rules.reduce(
      (max, r) => (r.enabled && r.discountPercent > max ? r.discountPercent : max),
      0
    );
    return {
      activeOutletsCount,
      totalOutletsCount: outlets.length,
      activeRulesCount,
      totalRulesCount: rules.length,
      activeCardsCount,
      totalCardsCount: cards.length,
      maxPercent,
    };
  }, [outlets, rules, cards]);

  const filteredOutlets = useMemo(() => {
    const q = outletSearch.trim().toLowerCase();
    if (!q) return outlets;
    return outlets.filter((o) => {
      if (o.outletName.toLowerCase().includes(q)) return true;
      if ((o.address ?? '').toLowerCase().includes(q)) return true;
      return rules.some(
        (r) =>
          r.outletId === o.id &&
          (r.title.toLowerCase().includes(q) ||
            r.categories.some((c) => c.toLowerCase().includes(q)))
      );
    });
  }, [outlets, rules, outletSearch]);

  const filteredCards = useMemo(() => {
    const q = cardSearch.trim().toLowerCase();
    if (!q) return cards;
    return cards.filter(
      (c) =>
        c.holderName.toLowerCase().includes(q) ||
        c.cardNumber.toLowerCase().includes(q) ||
        c.barcode.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q)
    );
  }, [cards, cardSearch]);

  const lookupPreview = useMemo(
    () => lookupDiscountCard(cards, lookupTestQuery),
    [cards, lookupTestQuery]
  );

  if (!hasManageAccess) {
    return (
      <div className="space-y-4 pb-16">
        <div className="flex items-center gap-3">
          <MobileHeaderButton onOpen={onOpenMobileMenu} />
          <h1 className="text-[28px] md:text-[40px] font-bold tracking-[-0.02em] leading-none text-[#12141A] dark:text-white">
            Дисконт-система
          </h1>
        </div>
        <div className="glass-card rounded-[24px] p-8 max-w-[540px] space-y-3">
          <div className="w-11 h-11 rounded-[14px] bg-[#D93829]/12 text-[#D93829] dark:text-[#FF8C82] inline-flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <h2 className="text-[20px] font-bold text-[#12141A] dark:text-white">
            Доступ лише для Власника та Керівника
          </h2>
          <p className="text-[13.5px] text-[#5D6475] dark:text-[#B8C5D9]">
            Налаштування точок з дисконтами, умов та категорій знижок обмежено класом доступу. Касир може застосовувати дисконтні картки, штрихкоди й телефони гостей безпосередньо у модулі «Каса».
          </p>
        </div>
      </div>
    );
  }

  const openRuleModalForOutlet = (outletId?: string) => {
    const resolvedId = outletId || outlets[0]?.id || '';
    setRuleOutletId(resolvedId);
    setRuleTitle('');
    setRulePercent('10');
    setRuleCategories(['Пиво розливне']);
    setRuleIdModes(['card', 'barcode', 'phone']);
    setRuleMinReceipt('250');
    setRuleValidFrom('');
    setRuleValidTo('');
    setRuleConditionsText('');
    setRuleError(null);
    setShowAddRuleModal(true);
  };

  const openAddCardModal = () => {
    setCardHolderName('');
    setCardPhone('+380 ');
    setCardNumber(generateNextCardNumber(cards));
    setCardBarcode(generateRandomBarcode());
    setCardTierLabel('Постійний гість');
    setCardPreferredOutlet(outlets[0]?.outletName ?? '');
    setCardError(null);
    setShowAddCardModal(true);
  };

  const handleToggleCategory = (cat: ProductCategory) => {
    setRuleCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleToggleIdMode = (mode: DiscountIdentificationMode) => {
    setRuleIdModes((prev) =>
      prev.includes(mode) ? prev.filter((m) => m !== mode) : [...prev, mode]
    );
  };

  const handleSubmitOutlet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newOutletName.trim().length < 2) {
      setOutletError('Вкажіть назву торгової точки.');
      return;
    }
    setSavingOutlet(true);
    setOutletError(null);
    try {
      const res = await onAddOutlet({
        outletName: newOutletName.trim(),
        address: newOutletAddress.trim() || undefined,
        enabled: true,
      });
      if (!res.ok) {
        setOutletError(res.message || 'Не вдалося додати точку.');
        return;
      }
      setNewOutletName('');
      setNewOutletAddress('');
      setShowAddOutletModal(false);
    } finally {
      setSavingOutlet(false);
    }
  };

  const handleSubmitRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleOutletId) {
      setRuleError('Оберіть точку зі списку.');
      return;
    }
    if (ruleTitle.trim().length < 2) {
      setRuleError('Вкажіть назву дисконтного правила.');
      return;
    }
    const pct = Number(rulePercent);
    if (!Number.isFinite(pct) || pct < 1 || pct > 99) {
      setRuleError('Розмір знижки має бути від 1% до 99%.');
      return;
    }
    if (ruleCategories.length === 0) {
      setRuleError('Оберіть принаймні одну категорію товарів.');
      return;
    }
    if (ruleIdModes.length === 0) {
      setRuleError('Оберіть спосіб ідентифікації (картка, штрихкод або телефон).');
      return;
    }
    const minAmount = Math.max(0, Number(ruleMinReceipt) || 0);
    setSavingRule(true);
    setRuleError(null);
    try {
      const res = await onAddRule({
        outletId: ruleOutletId,
        title: ruleTitle.trim(),
        discountPercent: Math.round(pct),
        categories: ruleCategories,
        identificationModes: ruleIdModes,
        minReceiptAmountUah: minAmount,
        validFromIso: ruleValidFrom.trim() || undefined,
        validToIso: ruleValidTo.trim() || undefined,
        conditionsText: ruleConditionsText.trim() || undefined,
      });
      if (!res.ok) {
        setRuleError(res.message || 'Не вдалося додати дисконт.');
        return;
      }
      setShowAddRuleModal(false);
    } finally {
      setSavingRule(false);
    }
  };

  const handleSubmitCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cardHolderName.trim().length < 2) {
      setCardError('Вкажіть ім’я власника картки.');
      return;
    }
    if (cardPhone.replace(/\D+/g, '').length < 9) {
      setCardError('Вкажіть коректний номер телефону гостя.');
      return;
    }
    if (cardNumber.trim().length < 2) {
      setCardError('Вкажіть номер картки.');
      return;
    }
    if (cardBarcode.replace(/\D+/g, '').length < 6) {
      setCardError('Штрихкод має містити щонайменше 6 цифр.');
      return;
    }
    setSavingCard(true);
    setCardError(null);
    try {
      const res = await onAddCard({
        holderName: cardHolderName.trim(),
        phone: cardPhone.trim(),
        cardNumber: cardNumber.trim(),
        barcode: cardBarcode.replace(/\D+/g, ''),
        tierLabel: cardTierLabel.trim() || 'Постійний гість',
        preferredOutlet: cardPreferredOutlet.trim() || undefined,
      });
      if (!res.ok) {
        setCardError(res.message || 'Не вдалося додати картку.');
        return;
      }
      setShowAddCardModal(false);
    } finally {
      setSavingCard(false);
    }
  };

  const presetMissingOutlets = RETAIL_OUTLETS.filter(
    (ro) => !outlets.some((o) => o.outletName.toLowerCase() === ro.toLowerCase())
  );

  return (
    <div className="space-y-5 pb-16">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <MobileHeaderButton onOpen={onOpenMobileMenu} />
          <div className="min-w-0">
            <h1 className="text-[28px] md:text-[40px] font-bold tracking-[-0.02em] leading-none text-[#12141A] dark:text-white truncate">
              Дисконт-система
            </h1>
            <p className="text-[13px] text-[#6C788C] dark:text-[#A8B7CE] mt-1">
              Точки мережі, знижки на вибрані категорії товарів, картки, штрихкоди та номери телефонів
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="add-discount-outlet-btn"
            onClick={() => {
              setOutletError(null);
              setNewOutletName('');
              setNewOutletAddress('');
              setShowAddOutletModal(true);
            }}
            className="h-10 px-4 rounded-full bg-white/85 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[#12141A] dark:text-white text-[13px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer hover:bg-white dark:hover:bg-white/15 transition-colors"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Додати точку</span>
          </button>

          <button
            type="button"
            data-testid="add-discount-rule-btn"
            disabled={outlets.length === 0}
            onClick={() => openRuleModalForOutlet()}
            className="h-10 px-4 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer hover:opacity-90 disabled:opacity-40 transition-opacity"
          >
            <BadgePercent className="w-4 h-4 shrink-0" />
            <span>Додати дисконт на точку</span>
          </button>

          <button
            type="button"
            data-testid="add-discount-card-btn"
            onClick={openAddCardModal}
            className="h-10 px-4 rounded-full bg-[#004B9B] hover:bg-[#063B7A] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
          >
            <CreditCard className="w-4 h-4 shrink-0" />
            <span>Додати картку</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="glass-card rounded-[20px] p-4 space-y-1">
          <div className="text-[11.5px] font-medium text-[#6C788C] dark:text-[#A8B7CE]">
            Точок з дисконтами
          </div>
          <div className="text-[24px] font-bold text-[#12141A] dark:text-white tabular-nums">
            {stats.activeOutletsCount} / {stats.totalOutletsCount}
          </div>
          <div className="text-[11.5px] text-[#3F9B5B] dark:text-[#6EE091]">
            активних точок мережі
          </div>
        </div>

        <div className="glass-card rounded-[20px] p-4 space-y-1">
          <div className="text-[11.5px] font-medium text-[#6C788C] dark:text-[#A8B7CE]">
            Правила по категоріях
          </div>
          <div className="text-[24px] font-bold text-[#12141A] dark:text-white tabular-nums">
            {stats.activeRulesCount} / {stats.totalRulesCount}
          </div>
          <div className="text-[11.5px] text-[#6C788C] dark:text-[#A8B7CE]">
            діючих налаштувань знижок
          </div>
        </div>

        <div className="glass-card rounded-[20px] p-4 space-y-1">
          <div className="text-[11.5px] font-medium text-[#6C788C] dark:text-[#A8B7CE]">
            Макс. розмір знижки
          </div>
          <div className="text-[24px] font-bold text-[#004B9B] dark:text-[#7CD4F8] tabular-nums">
            {stats.maxPercent}%
          </div>
          <div className="text-[11.5px] text-[#6C788C] dark:text-[#A8B7CE]">
            лише на обрані категорії
          </div>
        </div>

        <div className="glass-card rounded-[20px] p-4 space-y-1">
          <div className="text-[11.5px] font-medium text-[#6C788C] dark:text-[#A8B7CE]">
            Картки, штрихкоди, телефони
          </div>
          <div className="text-[24px] font-bold text-[#12141A] dark:text-white tabular-nums">
            {stats.activeCardsCount} / {stats.totalCardsCount}
          </div>
          <div className="text-[11.5px] text-[#6C788C] dark:text-[#A8B7CE]">
            активних клієнтських профілів
          </div>
        </div>
      </div>

      {/* Tabs + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="glass-card rounded-full p-1 inline-flex items-center gap-1 self-start">
          <button
            type="button"
            data-testid="discounts-tab-outlets"
            onClick={() => setActiveTab('outlets')}
            className={`h-9 px-4 rounded-full text-[13px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              activeTab === 'outlets'
                ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                : 'text-[#5D6475] dark:text-[#B5BDCE]'
            }`}
          >
            <Store className="w-4 h-4 shrink-0" />
            <span>Точки та дисконти ({outlets.length})</span>
          </button>

          <button
            type="button"
            data-testid="discounts-tab-cards"
            onClick={() => setActiveTab('cards')}
            className={`h-9 px-4 rounded-full text-[13px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              activeTab === 'cards'
                ? 'bg-[#12141A] dark:bg-white text-white dark:text-[#12141A]'
                : 'text-[#5D6475] dark:text-[#B5BDCE]'
            }`}
          >
            <Barcode className="w-4 h-4 shrink-0" />
            <span>Картки, штрихкоди та телефони ({cards.length})</span>
          </button>
        </div>

        <div className="glass-card rounded-full h-10 px-4 flex items-center gap-2 w-full sm:w-[300px]">
          <Search className="w-4 h-4 text-[#8A91A3] dark:text-[#A8B7CE] shrink-0" />
          <input
            type="text"
            value={activeTab === 'outlets' ? outletSearch : cardSearch}
            onChange={(e) =>
              activeTab === 'outlets'
                ? setOutletSearch(e.target.value)
                : setCardSearch(e.target.value)
            }
            placeholder={
              activeTab === 'outlets'
                ? 'Пошук точки, категорії, умови…'
                : 'Ім’я, ПК-картка, штрихкод, телефон…'
            }
            className="w-full bg-transparent text-[13px] text-[#12141A] dark:text-white placeholder:text-[#8A91A3] dark:placeholder:text-[#A8B7CE] focus:outline-none"
          />
        </div>
      </div>

      {/* TAB 1: OUTLETS & CATEGORY DISCOUNT RULES */}
      {activeTab === 'outlets' && (
        <div className="space-y-4">
          {filteredOutlets.length === 0 ? (
            <div className="glass-card rounded-[24px] p-8 text-center space-y-3">
              <div className="text-[16px] font-bold text-[#12141A] dark:text-white">
                Список точок із дисконтами порожній
              </div>
              <p className="text-[13px] text-[#6C788C] dark:text-[#A8B7CE]">
                Додайте першу торгову точку та налаштуйте знижки на потрібні категорії товарів.
              </p>
              <button
                type="button"
                onClick={() => setShowAddOutletModal(true)}
                className="h-10 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Додати точку</span>
              </button>
            </div>
          ) : (
            filteredOutlets.map((outlet) => {
              const outletRules = rules.filter(
                (r) =>
                  r.outletId === outlet.id ||
                  r.outletName.trim().toLowerCase() === outlet.outletName.trim().toLowerCase()
              );

              return (
                <section
                  key={outlet.id}
                  data-testid={`discount-outlet-card-${outlet.id}`}
                  className="glass-card rounded-[24px] p-5 space-y-4 min-w-0 overflow-hidden"
                >
                  {/* Outlet Header Row */}
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-black/8 dark:border-white/10">
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className={`w-10 h-10 rounded-[12px] inline-flex items-center justify-center shrink-0 ${
                          outlet.enabled
                            ? 'bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#7CD4F8]'
                            : 'bg-black/6 dark:bg-white/10 text-[#8A91A3]'
                        }`}
                      >
                        <Store className="w-5 h-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-[18px] font-bold text-[#12141A] dark:text-white truncate">
                            {outlet.outletName}
                          </h2>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                              outlet.enabled
                                ? 'bg-[#3F9B5B]/15 text-[#2C7B45] dark:text-[#6EE091]'
                                : 'bg-black/8 dark:bg-white/10 text-[#6C788C] dark:text-[#A8B7CE]'
                            }`}
                          >
                            {outlet.enabled ? 'Дисконт активний' : 'Вимкнено'}
                          </span>
                        </div>
                        <div className="text-[12.5px] text-[#6C788C] dark:text-[#A8B7CE] truncate mt-0.5">
                          {outlet.address || 'Адреса не вказана'} · Правил дисконту:{' '}
                          <strong className="text-[#12141A] dark:text-white tabular-nums">
                            {outletRules.length}
                          </strong>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={outlet.enabled}
                        aria-label={`Перемкнути дисконт для ${outlet.outletName}`}
                        onClick={() => void onToggleOutlet(outlet.id, !outlet.enabled)}
                        className={`w-[44px] h-[26px] rounded-full p-0.5 flex items-center transition-colors cursor-pointer shrink-0 ${
                          outlet.enabled ? 'bg-[#12141A] dark:bg-[#1FA4DC]' : 'bg-[#8A91A3]/40'
                        }`}
                      >
                        <span
                          className={`block w-[22px] h-[22px] rounded-full bg-white transition-transform ${
                            outlet.enabled ? 'translate-x-[18px]' : 'translate-x-0'
                          }`}
                        />
                      </button>

                      <button
                        type="button"
                        data-testid={`add-rule-for-outlet-${outlet.id}`}
                        onClick={() => openRuleModalForOutlet(outlet.id)}
                        className="h-9 px-3.5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[12.5px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer hover:opacity-90"
                      >
                        <Plus className="w-3.5 h-3.5 shrink-0" />
                        <span>Додати дисконт на точку</span>
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await confirm({
                            title: `Видалити точку «${outlet.outletName}» із дисконтів?`,
                            message:
                              'Разом із точкою будуть безповоротно видалені всі прикріплені до неї дисконтні правила.',
                            details: [
                              `Точка: ${outlet.outletName}`,
                              `Прикріплених правил: ${outletRules.length}`,
                            ],
                            confirmLabel: 'Видалити точку',
                            cancelLabel: 'Скасувати',
                            tone: 'danger',
                            irreversible: true,
                          });
                          if (ok) await onDeleteOutlet(outlet.id);
                        }}
                        title={`Видалити точку «${outlet.outletName}»`}
                        aria-label={`Видалити точку ${outlet.outletName}`}
                        className="h-9 px-3 rounded-full bg-[#FDE8E6] dark:bg-[#D93829]/20 text-[#A82419] dark:text-[#FF8C82] text-[12px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer hover:opacity-90"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Видалити точку</span>
                      </button>
                    </div>
                  </div>

                  {/* Rules List for this Outlet */}
                  {outletRules.length === 0 ? (
                    <div className="rounded-[16px] bg-white/70 dark:bg-white/5 border border-dashed border-black/15 dark:border-white/15 p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                      <div className="text-[13px] text-[#6C788C] dark:text-[#A8B7CE]">
                        На цій точці ще не додано дисконтів на категорії товарів.
                      </div>
                      <button
                        type="button"
                        onClick={() => openRuleModalForOutlet(outlet.id)}
                        className="h-8 px-3.5 rounded-full bg-white dark:bg-white/10 border border-black/10 dark:border-white/15 text-[12px] font-semibold text-[#12141A] dark:text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Додати дисконт</span>
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {outletRules.map((rule) => (
                        <div
                          key={rule.id}
                          data-testid={`discount-rule-row-${rule.id}`}
                          className="rounded-[18px] bg-white/85 dark:bg-white/10 border border-white dark:border-white/15 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 min-w-0"
                        >
                          <div className="flex items-start gap-3.5 min-w-0 flex-1">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={rule.enabled}
                              aria-label={`Активувати правило ${rule.title}`}
                              onClick={() => void onToggleRule(rule.id, !rule.enabled)}
                              className={`mt-1 w-[42px] h-[24px] rounded-full p-0.5 flex items-center transition-colors cursor-pointer shrink-0 ${
                                rule.enabled && outlet.enabled
                                  ? 'bg-[#3F9B5B]'
                                  : 'bg-[#8A91A3]/40'
                              }`}
                            >
                              <span
                                className={`block w-[20px] h-[20px] rounded-full bg-white transition-transform ${
                                  rule.enabled ? 'translate-x-[18px]' : 'translate-x-0'
                                }`}
                              />
                            </button>

                            <div className="space-y-1.5 min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-[15px] font-bold text-[#12141A] dark:text-white">
                                  {rule.title}
                                </span>
                                <span className="px-2.5 py-0.5 rounded-full bg-[#004B9B] text-white text-[12px] font-bold tabular-nums">
                                  -{rule.discountPercent}%
                                </span>
                              </div>

                              {/* Selected Product Categories */}
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[11.5px] font-medium text-[#6C788C] dark:text-[#A8B7CE]">
                                  Категорії:
                                </span>
                                {rule.categories.map((cat) => (
                                  <span
                                    key={cat}
                                    className="px-2.5 py-0.5 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] text-[11.5px] font-semibold whitespace-nowrap"
                                  >
                                    {cat}
                                  </span>
                                ))}
                              </div>

                              {/* Conditions */}
                              <div className="text-[12px] text-[#4B5263] dark:text-[#C5D2E6]">
                                <strong className="text-[#12141A] dark:text-white">Умови:</strong>{' '}
                                {formatRuleConditionsSummary(rule)}
                                {rule.conditionsText ? ` · ${rule.conditionsText}` : ''}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 self-end lg:self-center shrink-0">
                            <button
                              type="button"
                              data-testid={`delete-discount-rule-${rule.id}`}
                              onClick={async () => {
                                const ok = await confirm({
                                  title: `Видалити дисконт «${rule.title}»?`,
                                  message:
                                    'Правило знижки буде безповоротно видалено та перестане діяти на касі.',
                                  details: [
                                    `Точка: ${outlet.outletName}`,
                                    `Знижка: -${rule.discountPercent}%`,
                                  ],
                                  confirmLabel: 'Видалити дисконт',
                                  cancelLabel: 'Скасувати',
                                  tone: 'danger',
                                  irreversible: true,
                                });
                                if (ok) await onDeleteRule(rule.id);
                              }}
                              className="h-9 px-3.5 rounded-full bg-[#FDE8E6] dark:bg-[#D93829]/20 text-[#A82419] dark:text-[#FF8C82] text-[12.5px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer hover:opacity-90"
                            >
                              <Trash2 className="w-3.5 h-3.5 shrink-0" />
                              <span>Видалити дисконт</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: DISCOUNT CARDS, BARCODES & PHONES */}
      {activeTab === 'cards' && (
        <div className="space-y-4">
          {/* Quick Lookup Tester */}
          <div className="glass-card rounded-[24px] p-5 space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="text-[16px] font-bold text-[#12141A] dark:text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#004B9B] dark:text-[#7CD4F8]" />
                  <span>Швидка перевірка ідентифікації (картка / штрихкод / телефон)</span>
                </h2>
                <p className="text-[12.5px] text-[#6C788C] dark:text-[#A8B7CE]">
                  Введіть номер картки (ПК-1042), штрихкод (2900001042001) або телефон гостя (0677181463)
                </p>
              </div>
              <div className="flex items-center gap-2 w-full md:w-[340px]">
                <input
                  type="text"
                  data-testid="discount-test-lookup-input"
                  value={lookupTestQuery}
                  onChange={(e) => setLookupTestQuery(e.target.value)}
                  placeholder="ПК-1042, штрихкод або телефон…"
                  className="w-full h-10 px-3.5 rounded-full bg-white/90 dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] font-medium text-[#12141A] dark:text-white focus:outline-none"
                />
              </div>
            </div>

            {lookupTestQuery.trim() && (
              <div className="rounded-[16px] bg-white/85 dark:bg-white/10 border border-white dark:border-white/15 p-3.5 text-[13px]">
                {lookupPreview.found && lookupPreview.card ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="font-bold text-[#12141A] dark:text-white">
                        Знайдено: {lookupPreview.card.holderName} ·{' '}
                        <span className="text-[#004B9B] dark:text-[#7CD4F8]">
                          {lookupPreview.card.cardNumber}
                        </span>
                      </div>
                      <div className="text-[12px] text-[#5D6475] dark:text-[#B8C5D9] tabular-nums">
                        Ідентифіковано через:{' '}
                        <strong>
                          {lookupPreview.matchedBy
                            ? DISCOUNT_IDENTIFICATION_LABELS[lookupPreview.matchedBy]
                            : '—'}
                        </strong>{' '}
                        · Штрихкод: {lookupPreview.card.barcode} · Тел: {lookupPreview.card.phone}
                      </div>
                    </div>
                    <span className="px-3 py-1 rounded-full bg-[#3F9B5B]/15 text-[#2C7B45] dark:text-[#6EE091] text-[12px] font-semibold">
                      Активна · {lookupPreview.card.tierLabel}
                    </span>
                  </div>
                ) : lookupPreview.inactive ? (
                  <div className="text-[#A82419] dark:text-[#FF8C82] font-semibold">
                    Картку знайдено, але її зараз деактивовано.
                  </div>
                ) : (
                  <div className="text-[#6C788C] dark:text-[#A8B7CE]">
                    За запитом «{lookupTestQuery}» дисконтної картки не знайдено.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {filteredCards.map((card) => (
              <div
                key={card.id}
                data-testid={`discount-card-item-${card.id}`}
                className="glass-card rounded-[20px] p-4 space-y-3 flex flex-col justify-between min-w-0"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[15px] font-bold text-[#12141A] dark:text-white truncate">
                        {card.holderName}
                      </div>
                      <div className="text-[12px] font-semibold text-[#004B9B] dark:text-[#7CD4F8]">
                        {card.cardNumber} · {card.tierLabel}
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={card.active}
                      aria-label={`Активність картки ${card.cardNumber}`}
                      onClick={async () => {
                        const nextActive = !card.active;
                        if (!nextActive) {
                          const ok = await confirm({
                            title: `Деактивувати картку ${card.cardNumber}?`,
                            message:
                              'Гість тимчасово не зможе отримати знижку за цією карткою, штрихкодом або телефоном на касі.',
                            details: [`Власник: ${card.holderName}`, `Телефон: ${card.phone}`],
                            confirmLabel: 'Деактивувати',
                            cancelLabel: 'Скасувати',
                            tone: 'warning',
                          });
                          if (!ok) return;
                        }
                        await onToggleCard(card.id, nextActive);
                      }}
                      className={`w-[40px] h-[22px] rounded-full p-0.5 flex items-center transition-colors cursor-pointer shrink-0 ${
                        card.active ? 'bg-[#3F9B5B]' : 'bg-[#8A91A3]/40'
                      }`}
                    >
                      <span
                        className={`block w-[18px] h-[18px] rounded-full bg-white transition-transform ${
                          card.active ? 'translate-x-[18px]' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="space-y-1 text-[12px] text-[#4B5263] dark:text-[#C5D2E6] tabular-nums">
                    <div className="flex items-center gap-1.5">
                      <Barcode className="w-3.5 h-3.5 text-[#8A91A3] shrink-0" />
                      <span className="font-mono">{card.barcode}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-[#8A91A3] shrink-0" />
                      <span>{card.phone}</span>
                    </div>
                    {card.preferredOutlet && (
                      <div className="flex items-center gap-1.5">
                        <Store className="w-3.5 h-3.5 text-[#8A91A3] shrink-0" />
                        <span>{card.preferredOutlet}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-2 border-t border-black/6 dark:border-white/10 flex items-center justify-between gap-2 text-[11.5px] text-[#8A91A3] dark:text-[#A8B7CE]">
                  <span>Видана: {card.issuedAtIso}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await confirm({
                        title: `Видалити дисконтну картку ${card.cardNumber}?`,
                        message:
                          'Картка, її штрихкод та прив’язка до номера телефону будуть безповоротно видалені з системи.',
                        details: [`Власник: ${card.holderName}`, `Штрихкод: ${card.barcode}`],
                        confirmLabel: 'Видалити картку',
                        cancelLabel: 'Скасувати',
                        tone: 'danger',
                        irreversible: true,
                      });
                      if (ok) await onDeleteCard(card.id);
                    }}
                    className="text-[#A82419] dark:text-[#FF8C82] font-semibold inline-flex items-center gap-1 hover:underline cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Видалити</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODAL 1: ADD OUTLET («Додати точку») */}
      {showAddOutletModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-[#12141A]/45 dark:bg-black/65 backdrop-blur-sm"
            onClick={() => setShowAddOutletModal(false)}
          >
            <form
              role="dialog"
              aria-modal="true"
              aria-label="Додати точку до дисконтної програми"
              data-testid="add-discount-outlet-modal"
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => void handleSubmitOutlet(e)}
              className="glass-card w-full max-w-[460px] rounded-[24px] p-6 space-y-4 shadow-2xl bg-white dark:bg-[#162235]"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-[19px] font-bold text-[#12141A] dark:text-white">
                  Додати точку до дисконтів
                </h2>
                <button
                  type="button"
                  onClick={() => setShowAddOutletModal(false)}
                  className="w-8 h-8 rounded-full bg-black/5 dark:bg-white/10 text-[#12141A] dark:text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {presetMissingOutlets.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11.5px] font-medium text-[#6C788C] dark:text-[#A8B7CE]">
                    Швидкий вибір точки мережі:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {presetMissingOutlets.map((ro) => (
                      <button
                        key={ro}
                        type="button"
                        onClick={() => setNewOutletName(ro)}
                        className="h-7 px-3 rounded-full bg-[#DFF2FC] dark:bg-[#1FA4DC]/25 text-[#004B9B] dark:text-[#8CD9FA] text-[11.5px] font-semibold cursor-pointer"
                      >
                        {ro}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <label
                  htmlFor="disc-outlet-name"
                  className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]"
                >
                  Назва торгової точки
                </label>
                <input
                  id="disc-outlet-name"
                  type="text"
                  required
                  value={newOutletName}
                  onChange={(e) => setNewOutletName(e.target.value)}
                  placeholder="Наприклад: Точка «Аркадія»"
                  className="w-full h-10 px-3.5 rounded-[12px] bg-white dark:bg-white/10 border border-black/15 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="disc-outlet-addr"
                  className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]"
                >
                  Адреса (необов’язково)
                </label>
                <input
                  id="disc-outlet-addr"
                  type="text"
                  value={newOutletAddress}
                  onChange={(e) => setNewOutletAddress(e.target.value)}
                  placeholder="м. Одеса, вул. Генуезька, 24"
                  className="w-full h-10 px-3.5 rounded-[12px] bg-white dark:bg-white/10 border border-black/15 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white focus:outline-none"
                />
              </div>

              {outletError && (
                <div className="text-[12px] font-semibold text-[#A82419] dark:text-[#FF8C82]">
                  {outletError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowAddOutletModal(false)}
                  className="h-10 px-4 rounded-full bg-white dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] font-medium text-[#12141A] dark:text-white cursor-pointer"
                >
                  Скасувати
                </button>
                <button
                  type="submit"
                  disabled={savingOutlet}
                  data-testid="submit-discount-outlet-btn"
                  className="h-10 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingOutlet ? 'Збереження…' : 'Додати точку'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* MODAL 2: ADD DISCOUNT RULE TO OUTLET («Додати дисконт на точку») */}
      {showAddRuleModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-[#12141A]/45 dark:bg-black/65 backdrop-blur-sm"
            onClick={() => setShowAddRuleModal(false)}
          >
            <form
              role="dialog"
              aria-modal="true"
              aria-label="Додати дисконт на точку"
              data-testid="add-discount-rule-modal"
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => void handleSubmitRule(e)}
              className="glass-card w-full max-w-[540px] max-h-[90vh] overflow-y-auto rounded-[24px] p-6 space-y-4 shadow-2xl bg-white dark:bg-[#162235]"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-[19px] font-bold text-[#12141A] dark:text-white">
                  Додати дисконт на точку
                </h2>
                <button
                  type="button"
                  onClick={() => setShowAddRuleModal(false)}
                  className="w-8 h-8 rounded-full bg-black/5 dark:bg-white/10 text-[#12141A] dark:text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="disc-rule-outlet"
                    className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]"
                  >
                    Торгова точка
                  </label>
                  <select
                    id="disc-rule-outlet"
                    value={ruleOutletId}
                    onChange={(e) => setRuleOutletId(e.target.value)}
                    className="w-full h-10 px-3 rounded-[12px] bg-white dark:bg-white/10 border border-black/15 dark:border-white/15 text-[13px] text-[#12141A] dark:text-white focus:outline-none cursor-pointer"
                  >
                    {outlets.map((o) => (
                      <option key={o.id} value={o.id} className="bg-white text-[#12141A]">
                        {o.outletName}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="disc-rule-percent"
                    className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]"
                  >
                    Розмір знижки (%)
                  </label>
                  <input
                    id="disc-rule-percent"
                    type="number"
                    min="1"
                    max="99"
                    required
                    value={rulePercent}
                    onChange={(e) => setRulePercent(e.target.value)}
                    className="w-full h-10 px-3.5 rounded-[12px] bg-white dark:bg-white/10 border border-black/15 dark:border-white/15 text-[14px] font-bold tabular-nums text-[#12141A] dark:text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="disc-rule-title"
                  className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]"
                >
                  Назва дисконту
                </label>
                <input
                  id="disc-rule-title"
                  type="text"
                  required
                  value={ruleTitle}
                  onChange={(e) => setRuleTitle(e.target.value)}
                  placeholder="Наприклад: Вихідна знижка на розливне і рибу"
                  className="w-full h-10 px-3.5 rounded-[12px] bg-white dark:bg-white/10 border border-black/15 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white focus:outline-none"
                />
              </div>

              {/* Product Categories Multi-Select */}
              <div className="space-y-2">
                <div className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
                  Обрані категорії товарів (на які діє знижка):
                </div>
                <div className="flex flex-wrap gap-2">
                  {PRODUCT_CATEGORIES_LIST.map((cat) => {
                    const selected = ruleCategories.includes(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        data-testid={`rule-cat-${cat}`}
                        onClick={() => handleToggleCategory(cat)}
                        className={`h-8 px-3 rounded-full text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                          selected
                            ? 'bg-[#004B9B] text-white'
                            : 'bg-black/6 dark:bg-white/10 text-[#4B5263] dark:text-[#C5D2E6]'
                        }`}
                      >
                        {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                        <span>{cat}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Identification Modes */}
              <div className="space-y-2">
                <div className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]">
                  Дозволені способи ідентифікації на касі:
                </div>
                <div className="flex flex-wrap gap-2">
                  {IDENTIFICATION_MODES.map((mode) => {
                    const selected = ruleIdModes.includes(mode);
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => handleToggleIdMode(mode)}
                        className={`h-8 px-3 rounded-full text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                          selected
                            ? 'bg-[#3F9B5B] text-white'
                            : 'bg-black/6 dark:bg-white/10 text-[#4B5263] dark:text-[#C5D2E6]'
                        }`}
                      >
                        {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                        <span>{DISCOUNT_IDENTIFICATION_LABELS[mode]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Conditions */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="disc-rule-min"
                    className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]"
                  >
                    Мін. чек (грн)
                  </label>
                  <input
                    id="disc-rule-min"
                    type="number"
                    min="0"
                    step="10"
                    value={ruleMinReceipt}
                    onChange={(e) => setRuleMinReceipt(e.target.value)}
                    className="w-full h-10 px-3 rounded-[12px] bg-white dark:bg-white/10 border border-black/15 dark:border-white/15 text-[13px] tabular-nums text-[#12141A] dark:text-white focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="disc-rule-from"
                    className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]"
                  >
                    Діє з дати
                  </label>
                  <input
                    id="disc-rule-from"
                    type="date"
                    value={ruleValidFrom}
                    onChange={(e) => setRuleValidFrom(e.target.value)}
                    className="w-full h-10 px-3 rounded-[12px] bg-white dark:bg-white/10 border border-black/15 dark:border-white/15 text-[12.5px] text-[#12141A] dark:text-white focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="disc-rule-to"
                    className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]"
                  >
                    Діє до дати
                  </label>
                  <input
                    id="disc-rule-to"
                    type="date"
                    value={ruleValidTo}
                    onChange={(e) => setRuleValidTo(e.target.value)}
                    className="w-full h-10 px-3 rounded-[12px] bg-white dark:bg-white/10 border border-black/15 dark:border-white/15 text-[12.5px] text-[#12141A] dark:text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="disc-rule-note"
                  className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]"
                >
                  Примітка до умов (необов’язково)
                </label>
                <input
                  id="disc-rule-note"
                  type="text"
                  value={ruleConditionsText}
                  onChange={(e) => setRuleConditionsText(e.target.value)}
                  placeholder="Наприклад: Не сумується з акційними кегами"
                  className="w-full h-10 px-3.5 rounded-[12px] bg-white dark:bg-white/10 border border-black/15 dark:border-white/15 text-[13px] text-[#12141A] dark:text-white focus:outline-none"
                />
              </div>

              {ruleError && (
                <div className="text-[12px] font-semibold text-[#A82419] dark:text-[#FF8C82]">
                  {ruleError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowAddRuleModal(false)}
                  className="h-10 px-4 rounded-full bg-white dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] font-medium text-[#12141A] dark:text-white cursor-pointer"
                >
                  Скасувати
                </button>
                <button
                  type="submit"
                  disabled={savingRule}
                  data-testid="submit-discount-rule-btn"
                  className="h-10 px-5 rounded-full bg-[#12141A] dark:bg-white text-white dark:text-[#12141A] text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingRule ? 'Додавання…' : 'Додати дисконт на точку'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* MODAL 3: ADD CARD / BARCODE / PHONE */}
      {showAddCardModal &&
        createPortal(
          <div
            className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-[#12141A]/45 dark:bg-black/65 backdrop-blur-sm"
            onClick={() => setShowAddCardModal(false)}
          >
            <form
              role="dialog"
              aria-modal="true"
              aria-label="Додати дисконтну картку"
              data-testid="add-discount-card-modal"
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => void handleSubmitCard(e)}
              className="glass-card w-full max-w-[480px] rounded-[24px] p-6 space-y-4 shadow-2xl bg-white dark:bg-[#162235]"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-[19px] font-bold text-[#12141A] dark:text-white">
                  Видати картку / прив’язати телефон
                </h2>
                <button
                  type="button"
                  onClick={() => setShowAddCardModal(false)}
                  className="w-8 h-8 rounded-full bg-black/5 dark:bg-white/10 text-[#12141A] dark:text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="disc-card-holder"
                  className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]"
                >
                  Ім’я та прізвище гостя
                </label>
                <input
                  id="disc-card-holder"
                  type="text"
                  required
                  value={cardHolderName}
                  onChange={(e) => setCardHolderName(e.target.value)}
                  placeholder="Наприклад: Андрій Шевченко"
                  className="w-full h-10 px-3.5 rounded-[12px] bg-white dark:bg-white/10 border border-black/15 dark:border-white/15 text-[13.5px] text-[#12141A] dark:text-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="disc-card-phone"
                    className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]"
                  >
                    Номер телефону
                  </label>
                  <input
                    id="disc-card-phone"
                    type="text"
                    required
                    value={cardPhone}
                    onChange={(e) => setCardPhone(e.target.value)}
                    placeholder="+380 67 123 45 67"
                    className="w-full h-10 px-3.5 rounded-[12px] bg-white dark:bg-white/10 border border-black/15 dark:border-white/15 text-[13.5px] tabular-nums text-[#12141A] dark:text-white focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="disc-card-number"
                    className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]"
                  >
                    Номер картки
                  </label>
                  <input
                    id="disc-card-number"
                    type="text"
                    required
                    value={cardNumber}
                    onChange={(e) => setCardNumber(e.target.value)}
                    placeholder="ПК-1200"
                    className="w-full h-10 px-3.5 rounded-[12px] bg-white dark:bg-white/10 border border-black/15 dark:border-white/15 text-[13.5px] font-semibold text-[#12141A] dark:text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="disc-card-barcode"
                    className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]"
                  >
                    Штрихкод картки
                  </label>
                  <button
                    type="button"
                    onClick={() => setCardBarcode(generateRandomBarcode())}
                    className="text-[11.5px] font-semibold text-[#004B9B] dark:text-[#7CD4F8] hover:underline cursor-pointer"
                  >
                    Згенерувати новий
                  </button>
                </div>
                <input
                  id="disc-card-barcode"
                  type="text"
                  required
                  value={cardBarcode}
                  onChange={(e) => setCardBarcode(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-[12px] bg-white dark:bg-white/10 border border-black/15 dark:border-white/15 font-mono text-[13.5px] text-[#12141A] dark:text-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="disc-card-tier"
                    className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]"
                  >
                    Статус картки
                  </label>
                  <input
                    id="disc-card-tier"
                    type="text"
                    value={cardTierLabel}
                    onChange={(e) => setCardTierLabel(e.target.value)}
                    className="w-full h-10 px-3.5 rounded-[12px] bg-white dark:bg-white/10 border border-black/15 dark:border-white/15 text-[13px] text-[#12141A] dark:text-white focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="disc-card-outlet"
                    className="text-[12px] font-semibold text-[#5D6475] dark:text-[#B8C5D9]"
                  >
                    Основна точка
                  </label>
                  <select
                    id="disc-card-outlet"
                    value={cardPreferredOutlet}
                    onChange={(e) => setCardPreferredOutlet(e.target.value)}
                    className="w-full h-10 px-3 rounded-[12px] bg-white dark:bg-white/10 border border-black/15 dark:border-white/15 text-[13px] text-[#12141A] dark:text-white focus:outline-none cursor-pointer"
                  >
                    <option value="" className="bg-white text-[#12141A]">
                      Будь-яка точка
                    </option>
                    {outlets.map((o) => (
                      <option key={o.id} value={o.outletName} className="bg-white text-[#12141A]">
                        {o.outletName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {cardError && (
                <div className="text-[12px] font-semibold text-[#A82419] dark:text-[#FF8C82]">
                  {cardError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowAddCardModal(false)}
                  className="h-10 px-4 rounded-full bg-white dark:bg-white/10 border border-black/10 dark:border-white/15 text-[13px] font-medium text-[#12141A] dark:text-white cursor-pointer"
                >
                  Скасувати
                </button>
                <button
                  type="submit"
                  disabled={savingCard}
                  data-testid="submit-discount-card-btn"
                  className="h-10 px-5 rounded-full bg-[#004B9B] hover:bg-[#063B7A] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {savingCard ? 'Збереження…' : 'Зберегти картку'}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
};
