import test from 'node:test';
import assert from 'node:assert/strict';
import { SEED_PRODUCTS } from '../data/seedData.ts';
import {
  getDefaultQuickProductIds,
  getQuickProductIdsForOutlet,
  loadQuickProductsMap,
  moveQuickProductId,
  POS_QUICK_PRODUCTS_STORAGE_KEY,
  resolveQuickProducts,
  saveQuickProductsForOutlet,
  toggleQuickProductId,
} from './posQuickProducts.ts';

function createMemoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const map = new Map<string, string>();
  return {
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

test('getDefaultQuickProductIds selects balanced defaults across categories', () => {
  const defaults = getDefaultQuickProductIds(SEED_PRODUCTS);
  assert.equal(defaults.length, 6);
  const resolved = resolveQuickProducts(SEED_PRODUCTS, defaults);
  assert.equal(resolved[0]?.category, 'Пиво розливне');
  assert.equal(resolved[1]?.category, 'Пиво розливне');
  assert.ok(resolved.some((p) => p.category === 'Риба'));
});

test('per-outlet quick products persist independently and preserve explicit empty list', () => {
  const storage = createMemoryStorage();
  const initialMap = loadQuickProductsMap(storage);
  assert.deepEqual(
    getQuickProductIdsForOutlet('Точка «Центр»', SEED_PRODUCTS, initialMap),
    getDefaultQuickProductIds(SEED_PRODUCTS)
  );

  const afterSave = saveQuickProductsForOutlet(
    'Точка «Центр»',
    ['prod-5', 'prod-1', 'non-existent-id'],
    storage
  );
  assert.deepEqual(
    getQuickProductIdsForOutlet('Точка «Центр»', SEED_PRODUCTS, afterSave),
    ['prod-5', 'prod-1']
  );
  assert.deepEqual(
    getQuickProductIdsForOutlet('Точка «Привоз»', SEED_PRODUCTS, afterSave),
    getDefaultQuickProductIds(SEED_PRODUCTS)
  );

  // Explicit empty array remains empty instead of falling back to defaults
  const afterClear = saveQuickProductsForOutlet('Точка «Центр»', [], storage);
  assert.deepEqual(
    getQuickProductIdsForOutlet('Точка «Центр»', SEED_PRODUCTS, afterClear),
    []
  );
  assert.ok(storage.getItem(POS_QUICK_PRODUCTS_STORAGE_KEY)?.includes('Точка «Центр»'));
});

test('toggleQuickProductId and moveQuickProductId update selection and order cleanly', () => {
  let ids = ['prod-1', 'prod-2', 'prod-3'];
  ids = toggleQuickProductId(ids, 'prod-2');
  assert.deepEqual(ids, ['prod-1', 'prod-3']);

  ids = toggleQuickProductId(ids, 'prod-8');
  assert.deepEqual(ids, ['prod-1', 'prod-3', 'prod-8']);

  ids = moveQuickProductId(ids, 'prod-8', 'up');
  assert.deepEqual(ids, ['prod-1', 'prod-8', 'prod-3']);

  ids = moveQuickProductId(ids, 'prod-1', 'up');
  assert.deepEqual(ids, ['prod-1', 'prod-8', 'prod-3']);
});
