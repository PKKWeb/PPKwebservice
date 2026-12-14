import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computePer50gPricing,
  extractPackWeightGrams,
  generateCatalogPostgresSql,
  parseBeerCatalogCsv,
  summarizeCatalogCategories,
} from './catalogParser';

test('extractPackWeightGrams parses Ukrainian gram and kg suffixes accurately', () => {
  assert.equal(extractPackWeightGrams('Сухарики пивні, уп. 40 г, варіант 1'), 40);
  assert.equal(extractPackWeightGrams('Скумбрія холодного копчення, вагова упаковка 100 г'), 100);
  assert.equal(extractPackWeightGrams('Морський коктейль, фасування 1000 г'), 1000);
  assert.equal(extractPackWeightGrams('Пакет 1,5 кг'), 1500);
  assert.equal(extractPackWeightGrams('Львівське Світле 0.33 л (пляшка)'), null);
  assert.equal(extractPackWeightGrams('Горчиця, пляшка 250 мл, гострота 1'), null);
});

test('computePer50gPricing normalizes weighted snacks and kg items to per-50g prices', () => {
  // 28.00 UAH for 40 g -> 35.00 UAH / 50 g
  assert.deepEqual(computePer50gPricing(28, 'шт', 40), {
    unit: '50 г',
    price: 35,
    pricePer50g: 35,
  });

  // 95.00 UAH for 100 g -> 47.50 UAH / 50 g
  assert.deepEqual(computePer50gPricing(95, 'кг', 100), {
    unit: '50 г',
    price: 47.5,
    pricePer50g: 47.5,
  });

  // 640.00 UAH / кг without explicit pack weight -> 32.00 UAH / 50 g
  assert.deepEqual(computePer50gPricing(640, 'кг', null), {
    unit: '50 г',
    price: 32,
    pricePer50g: 32,
  });

  // Non-weighted bottled beer keeps original unit & price
  assert.deepEqual(computePer50gPricing(30.94, 'шт', null), {
    unit: 'шт',
    price: 30.94,
    pricePer50g: null,
  });
});

test('Full 1000-row beer catalog CSV parses cleanly and generates valid PostgreSQL SQL', () => {
  const csvPath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/beer_catalog_1000_c232edd7.csv'
  );
  const rawCsv = fs.readFileSync(csvPath, 'utf8');
  const rows = parseBeerCatalogCsv(rawCsv);

  assert.equal(rows.length, 1000);
  assert.equal(rows[0].code, 'PN-0001');
  assert.equal(rows[0].unit, 'шт');
  assert.equal(rows[0].price, 30.94);

  const snackRow = rows.find((r) => r.code === 'PN-0421')!;
  assert.equal(snackRow.unit, '50 г');
  assert.equal(snackRow.packWeightGrams, 40);
  assert.equal(snackRow.price, 35);
  assert.equal(snackRow.originalPrice, 28);

  const fishRow = rows.find((r) => r.code === 'PN-0601')!;
  assert.equal(fishRow.unit, '50 г');
  assert.equal(fishRow.packWeightGrams, 100);
  assert.equal(fishRow.price, 47.5);

  const seafoodRow = rows.find((r) => r.code === 'PN-0721')!;
  assert.equal(seafoodRow.unit, '50 г');
  assert.equal(seafoodRow.packWeightGrams, 250);
  assert.equal(seafoodRow.price, 36);

  const categories = summarizeCatalogCategories(rows);
  assert.deepEqual(categories, {
    'Пиво пляшкове': 420,
    Снеки: 180,
    'Риба вагова': 120,
    Морепродукти: 100,
    'Тара та пакування': 130,
    Соуси: 50,
  });

  const sql = generateCatalogPostgresSql(rows);
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.catalog_products'));
  assert.equal((sql.match(/INSERT INTO public\.catalog_products/g) ?? []).length, 10);
  assert.ok(sql.includes('ON CONFLICT (code) DO UPDATE SET'));
  assert.ok(sql.includes("'PN-1000'"));
  assert.ok(sql.includes('GROUP BY category'));
});
