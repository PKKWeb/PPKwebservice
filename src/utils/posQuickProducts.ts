import type { Product, ProductCategory, RetailOutlet } from '../types/crm.ts';

export const POS_QUICK_PRODUCTS_STORAGE_KEY = 'pinta_pos_quick_products_v1';

const DEFAULT_QUICK_CATEGORIES: ProductCategory[] = [
  'Пиво розливне',
  'Пиво пляшкове',
  'Риба',
  'М’ясні снеки',
  'Горіхи та сухарики',
  'Чипси',
];

const DEFAULT_QUICK_LIMIT = 6;

export type QuickProductsByOutlet = Partial<Record<RetailOutlet, string[]>>;

export function getDefaultQuickProductIds(products: Product[]): string[] {
  if (products.length === 0) return [];

  const picked: string[] = [];
  const pickedSet = new Set<string>();

  const pickFirstFromCategory = (category: ProductCategory, maxCount: number) => {
    let added = 0;
    for (const p of products) {
      if (picked.length >= DEFAULT_QUICK_LIMIT || added >= maxCount) break;
      if (p.category === category && !pickedSet.has(p.id)) {
        picked.push(p.id);
        pickedSet.add(p.id);
        added += 1;
      }
    }
  };

  // Prioritize 2 draft beers + 1 each from bottled beer & popular snacks
  pickFirstFromCategory('Пиво розливне', 2);
  for (const cat of DEFAULT_QUICK_CATEGORIES.slice(1)) {
    pickFirstFromCategory(cat, 1);
  }

  // Fill remaining slots up to DEFAULT_QUICK_LIMIT if some categories had no items
  for (const p of products) {
    if (picked.length >= DEFAULT_QUICK_LIMIT) break;
    if (!pickedSet.has(p.id)) {
      picked.push(p.id);
      pickedSet.add(p.id);
    }
  }

  return picked;
}

export function sanitizeQuickProductIds(ids: string[], products: Product[]): string[] {
  const validIds = new Set(products.map((p) => p.id));
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const id of ids) {
    if (typeof id === 'string' && validIds.has(id) && !seen.has(id)) {
      seen.add(id);
      clean.push(id);
    }
  }
  return clean;
}

export function loadQuickProductsMap(storage?: Pick<Storage, 'getItem'>): QuickProductsByOutlet {
  const targetStorage =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!targetStorage) return {};
  try {
    const raw = targetStorage.getItem(POS_QUICK_PRODUCTS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: QuickProductsByOutlet = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (Array.isArray(val)) {
        result[key as RetailOutlet] = val.filter((item): item is string => typeof item === 'string');
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function saveQuickProductsForOutlet(
  outlet: RetailOutlet,
  productIds: string[],
  storage?: Pick<Storage, 'getItem' | 'setItem'>
): QuickProductsByOutlet {
  const current = loadQuickProductsMap(storage);
  const next: QuickProductsByOutlet = {
    ...current,
    [outlet]: [...new Set(productIds)],
  };
  const targetStorage =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (targetStorage) {
    try {
      targetStorage.setItem(POS_QUICK_PRODUCTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function getQuickProductIdsForOutlet(
  outlet: RetailOutlet,
  products: Product[],
  savedMap: QuickProductsByOutlet
): string[] {
  const configured = savedMap[outlet];
  if (Array.isArray(configured)) {
    return sanitizeQuickProductIds(configured, products);
  }
  return getDefaultQuickProductIds(products);
}

export function resolveQuickProducts(products: Product[], quickIds: string[]): Product[] {
  if (quickIds.length === 0 || products.length === 0) return [];
  const byId = new Map(products.map((p) => [p.id, p]));
  const result: Product[] = [];
  const seen = new Set<string>();
  for (const id of quickIds) {
    if (seen.has(id)) continue;
    const prod = byId.get(id);
    if (prod) {
      seen.add(id);
      result.push(prod);
    }
  }
  return result;
}

export function toggleQuickProductId(ids: string[], productId: string): string[] {
  if (ids.includes(productId)) {
    return ids.filter((id) => id !== productId);
  }
  return [...ids, productId];
}

export function moveQuickProductId(
  ids: string[],
  productId: string,
  direction: 'up' | 'down'
): string[] {
  const idx = ids.indexOf(productId);
  if (idx === -1) return ids;
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= ids.length) return ids;
  const next = [...ids];
  const temp = next[idx];
  next[idx] = next[swapIdx];
  next[swapIdx] = temp;
  return next;
}
