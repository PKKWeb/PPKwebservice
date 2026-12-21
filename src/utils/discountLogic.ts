import type {
  CartDiscountEvaluation,
  DiscountCardRecord,
  DiscountIdentificationMode,
  DiscountOutletConfig,
  EmployeeClassId,
  OutletDiscountRule,
  PosCartItem,
  Product,
  ProductCategory,
} from '../types/crm.ts';
import { getTodayIso } from './dateUtils.ts';
import { round2 } from './fop3Accounting.ts';

export const PRODUCT_CATEGORIES_LIST: ProductCategory[] = [
  'Пиво розливне',
  'Пиво пляшкове',
  'Риба',
  'М’ясні снеки',
  'Горіхи та сухарики',
  'Чипси',
];

export const DISCOUNT_IDENTIFICATION_LABELS: Record<DiscountIdentificationMode, string> = {
  card: 'Картка',
  barcode: 'Штрихкод',
  phone: 'Телефон',
};

/**
 * Керування дисконтною системою (точки, правила знижок, умови та картки)
 * дозволено ВИКЛЮЧНО для класів «Власник» (owner) та «Керівник» (manager).
 */
export function canManageDiscounts(classId: EmployeeClassId | null | undefined): boolean {
  return classId === 'owner' || classId === 'manager';
}

export function normalizePhoneDigits(raw: string): string {
  const digits = raw.replace(/\D+/g, '');
  if (!digits) return '';
  if (digits.length === 10 && digits.startsWith('0')) {
    return `38${digits}`;
  }
  if (digits.length === 11 && digits.startsWith('80')) {
    return `3${digits}`;
  }
  if (digits.length === 9 && !digits.startsWith('38')) {
    return `380${digits}`;
  }
  return digits;
}

export function normalizeCardToken(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[\s\-–—]+/g, '');
}

export interface DiscountLookupResult {
  found: boolean;
  card: DiscountCardRecord | null;
  matchedBy: DiscountIdentificationMode | null;
  inactive: boolean;
}

/**
 * Пошук дисконтної картки гостя за номером картки (ПК-1042), штрихкодом (2900001042001)
 * або номером телефону (+380 67 718 14 63 / 0677181463).
 */
export function lookupDiscountCard(
  cards: DiscountCardRecord[],
  rawQuery: string
): DiscountLookupResult {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return { found: false, card: null, matchedBy: null, inactive: false };
  }

  const normalizedToken = normalizeCardToken(trimmed);
  const digitsOnly = trimmed.replace(/\D+/g, '');
  const phoneNormalized = normalizePhoneDigits(trimmed);

  // 1. Точний або нормалізований збіг за номером дисконтної картки
  for (const card of cards) {
    if (normalizeCardToken(card.cardNumber) === normalizedToken) {
      return {
        found: true,
        card: card.active ? card : null,
        matchedBy: 'card',
        inactive: !card.active,
      };
    }
  }

  // 2. Збіг за штрихкодом (EAN-13 / Code128)
  if (digitsOnly.length >= 6) {
    for (const card of cards) {
      const cardBarcode = card.barcode.replace(/\D+/g, '');
      if (cardBarcode && cardBarcode === digitsOnly) {
        return {
          found: true,
          card: card.active ? card : null,
          matchedBy: 'barcode',
          inactive: !card.active,
        };
      }
    }
  }

  // 3. Збіг за телефоном гостя (повний міжнародний або останні 9 цифр)
  if (phoneNormalized.length >= 9) {
    const queryLast9 = phoneNormalized.slice(-9);
    for (const card of cards) {
      const cardPhone = normalizePhoneDigits(card.phone);
      if (!cardPhone) continue;
      if (cardPhone === phoneNormalized || cardPhone.slice(-9) === queryLast9) {
        return {
          found: true,
          card: card.active ? card : null,
          matchedBy: 'phone',
          inactive: !card.active,
        };
      }
    }
  }

  return { found: false, card: null, matchedBy: null, inactive: false };
}

export function findDiscountCardByQuery(
  cards: DiscountCardRecord[],
  rawQuery: string
): { card: DiscountCardRecord; matchedBy: DiscountIdentificationMode } | null {
  const res = lookupDiscountCard(cards, rawQuery);
  if (!res.found || !res.card || !res.matchedBy) return null;
  return { card: res.card, matchedBy: res.matchedBy };
}

export function isDiscountRuleActiveOnDate(
  rule: Pick<OutletDiscountRule, 'enabled' | 'validFromIso' | 'validToIso'>,
  dateIso: string = getTodayIso()
): boolean {
  if (!rule.enabled) return false;
  if (rule.validFromIso && dateIso < rule.validFromIso) return false;
  if (rule.validToIso && dateIso > rule.validToIso) return false;
  return true;
}

export function inferProductCategoryFromName(name: string): ProductCategory {
  const lower = name.toLowerCase();
  if (lower.includes('розлив')) return 'Пиво розливне';
  if (lower.includes('пляшк') || lower.includes('банка') || lower.includes('ж/б') || lower.includes('скло')) {
    return 'Пиво пляшкове';
  }
  if (
    lower.includes('вобла') ||
    lower.includes('таран') ||
    lower.includes('лящ') ||
    lower.includes('кальмар') ||
    lower.includes('тунець') ||
    lower.includes('щука') ||
    lower.includes('стружк') ||
    lower.includes('бичок') ||
    lower.includes('ікра') ||
    lower.includes('риб')
  ) {
    return 'Риба';
  }
  if (
    lower.includes('бастурм') ||
    lower.includes('джерк') ||
    lower.includes('ковбаск') ||
    lower.includes('курка') ||
    lower.includes('ялович') ||
    lower.includes('свинин') ||
    lower.includes('м’яс') ||
    lower.includes("м'яс") ||
    lower.includes('вушка')
  ) {
    return 'М’ясні снеки';
  }
  if (lower.includes('чипс') || lower.includes('чіпс')) return 'Чипси';
  if (
    lower.includes('фісташ') ||
    lower.includes('арахіс') ||
    lower.includes('мигдал') ||
    lower.includes('сухар') ||
    lower.includes('грінк') ||
    lower.includes('горіх')
  ) {
    return 'Горіхи та сухарики';
  }
  return 'Пиво пляшкове';
}

export function formatRuleConditionsSummary(rule: OutletDiscountRule): string {
  const parts: string[] = [];
  if (rule.minReceiptAmountUah > 0) {
    parts.push(`Чек від ${Math.round(rule.minReceiptAmountUah)} грн`);
  } else {
    parts.push('Без мін. суми чека');
  }
  if (rule.identificationModes.length > 0) {
    parts.push(
      rule.identificationModes.map((m) => DISCOUNT_IDENTIFICATION_LABELS[m]).join(' / ')
    );
  }
  if (rule.validFromIso || rule.validToIso) {
    if (rule.validFromIso && rule.validToIso) {
      parts.push(`${rule.validFromIso} — ${rule.validToIso}`);
    } else if (rule.validFromIso) {
      parts.push(`з ${rule.validFromIso}`);
    } else if (rule.validToIso) {
      parts.push(`до ${rule.validToIso}`);
    }
  }
  return parts.join(' · ');
}

/**
 * Обчислює підсумкову знижку та оновлені ціни позицій чеку з урахуванням:
 * - вибраної точки продажу та її активності у дисконтній програмі;
 * - активної дисконтної картки / штрихкоду / телефону;
 * - категорії кожного товару у кошику;
 * - умов правила (мінімальна сума чека, дозволений спосіб ідентифікації, дати дії).
 *
 * Гарантує ідемпотентність: базовою ціною завжди виступає `item.originalPrice ?? item.price`.
 */
export function calculateCartDiscounts(params: {
  items: PosCartItem[];
  products: Product[];
  outletName: string;
  card: DiscountCardRecord | null;
  matchedBy?: DiscountIdentificationMode | null;
  outletConfigs: DiscountOutletConfig[];
  rules: OutletDiscountRule[];
  dateIso?: string;
}): CartDiscountEvaluation {
  const {
    items,
    products,
    outletName,
    card,
    matchedBy = 'card',
    outletConfigs,
    rules,
    dateIso = getTodayIso(),
  } = params;

  const productById = new Map(products.map((p) => [p.id, p]));
  const baseItems: PosCartItem[] = items.map((item) => {
    const basePrice = round2(item.originalPrice ?? item.price);
    return {
      productId: item.productId,
      name: item.name,
      unit: item.unit,
      price: basePrice,
      qty: item.qty,
    };
  });

  const subtotalBeforeDiscount = round2(
    baseItems.reduce((sum, item) => sum + item.price * item.qty, 0)
  );

  const outletConfig = outletConfigs.find(
    (o) => o.outletName.trim().toLowerCase() === outletName.trim().toLowerCase()
  );
  const outletConfigured = Boolean(outletConfig);
  const outletEnabled = Boolean(outletConfig?.enabled);

  if (!card || !card.active) {
    return {
      matchedCard: null,
      matchedBy: null,
      outletConfigured,
      outletEnabled,
      subtotalBeforeDiscount,
      discountTotalUah: 0,
      finalTotal: subtotalBeforeDiscount,
      appliedRules: [],
      ineligibleReasons: card && !card.active ? ['Дисконтну картку заблоковано або деактивовано'] : [],
      discountedItems: baseItems,
    };
  }

  if (!outletConfig || !outletConfig.enabled) {
    return {
      matchedCard: card,
      matchedBy,
      outletConfigured,
      outletEnabled,
      subtotalBeforeDiscount,
      discountTotalUah: 0,
      finalTotal: subtotalBeforeDiscount,
      appliedRules: [],
      ineligibleReasons: [
        outletConfigured
          ? `Для ${outletName} дисконтну програму тимчасово вимкнено`
          : `Точку ${outletName} ще не додано до списку точок з дисконтами`,
      ],
      discountedItems: baseItems,
    };
  }

  const outletRules = rules.filter(
    (r) =>
      r.outletId === outletConfig.id ||
      r.outletName.trim().toLowerCase() === outletConfig.outletName.trim().toLowerCase()
  );

  const cartCategories = new Set<ProductCategory>(
    baseItems.map((item) => {
      const prod = productById.get(item.productId);
      return prod?.category ?? inferProductCategoryFromName(item.name);
    })
  );

  const ineligibleReasons: string[] = [];
  const activeRulesForOutlet: OutletDiscountRule[] = [];

  for (const rule of outletRules) {
    if (!isDiscountRuleActiveOnDate(rule, dateIso)) continue;
    if (matchedBy && rule.identificationModes.length > 0 && !rule.identificationModes.includes(matchedBy)) {
      const intersectsCategory = rule.categories.some((c) => cartCategories.has(c));
      if (intersectsCategory) {
        ineligibleReasons.push(
          `«${rule.title}»: діє лише за ${rule.identificationModes
            .map((m) => DISCOUNT_IDENTIFICATION_LABELS[m].toLowerCase())
            .join(' або ')}`
        );
      }
      continue;
    }
    if (rule.minReceiptAmountUah > 0 && subtotalBeforeDiscount < rule.minReceiptAmountUah) {
      const intersectsCategory = rule.categories.some((c) => cartCategories.has(c));
      if (intersectsCategory) {
        ineligibleReasons.push(
          `«${rule.title}»: потрібен чек від ${Math.round(rule.minReceiptAmountUah)} грн`
        );
      }
      continue;
    }
    activeRulesForOutlet.push(rule);
  }

  const appliedRuleMap = new Map<string, OutletDiscountRule>();

  const discountedItems: PosCartItem[] = baseItems.map((item) => {
    const prod = productById.get(item.productId);
    const category = prod?.category ?? inferProductCategoryFromName(item.name);

    let bestRule: OutletDiscountRule | null = null;
    for (const rule of activeRulesForOutlet) {
      if (!rule.categories.includes(category)) continue;
      if (!bestRule || rule.discountPercent > bestRule.discountPercent) {
        bestRule = rule;
      }
    }

    if (!bestRule) {
      return item;
    }

    appliedRuleMap.set(bestRule.id, bestRule);
    const discountedPrice = round2(item.price * (1 - bestRule.discountPercent / 100));
    return {
      ...item,
      originalPrice: item.price,
      price: discountedPrice,
      discountPercent: bestRule.discountPercent,
      discountRuleId: bestRule.id,
      discountRuleTitle: bestRule.title,
    };
  });

  const finalTotal = round2(
    discountedItems.reduce((sum, item) => sum + item.price * item.qty, 0)
  );
  const discountTotalUah = round2(Math.max(0, subtotalBeforeDiscount - finalTotal));

  return {
    matchedCard: card,
    matchedBy,
    outletConfigured,
    outletEnabled,
    subtotalBeforeDiscount,
    discountTotalUah,
    finalTotal,
    appliedRules: Array.from(appliedRuleMap.values()),
    ineligibleReasons,
    discountedItems,
  };
}
