export interface CatalogProductRow {
  code: string;
  barcode: string;
  name: string;
  category: string;
  originalUnit: string;
  originalPrice: number;
  packWeightGrams: number | null;
  pricePer50g: number | null;
  unit: string;
  price: number;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Extracts package or portion weight in grams from a Ukrainian product name
 * (e.g. "Сухарики пивні, уп. 40 г" -> 40, "Кальмар сушений, фасування 250 г" -> 250).
 */
export function extractPackWeightGrams(name: string): number | null {
  const kgMatch = name.match(/(\d+(?:[.,]\d+)?)\s*кг(?![а-яА-ЯіІїЇєЄa-zA-Z])/i);
  if (kgMatch && kgMatch[1]) {
    const kg = Number(kgMatch[1].replace(',', '.'));
    if (Number.isFinite(kg) && kg > 0) {
      return Math.round(kg * 1000);
    }
  }

  const gMatch = name.match(/(\d+(?:[.,]\d+)?)\s*г(?![а-яА-ЯіІїЇєЄa-zA-Z])/i);
  if (gMatch && gMatch[1]) {
    const grams = Number(gMatch[1].replace(',', '.'));
    if (Number.isFinite(grams) && grams > 0) {
      return Math.round(grams);
    }
  }

  return null;
}

export function inferCatalogCategory(code: string, name: string, originalUnit: string): string {
  const numMatch = code.match(/(\d+)$/);
  const num = numMatch ? Number(numMatch[1]) : 0;
  const lower = name.toLowerCase();

  if ((num >= 1 && num <= 420) || lower.includes('(пляшка)')) {
    return 'Пиво пляшкове';
  }
  if (num >= 421 && num <= 600) {
    return 'Снеки';
  }
  if ((num >= 601 && num <= 720) || originalUnit === 'кг') {
    return 'Риба вагова';
  }
  if (num >= 721 && num <= 820) {
    return 'Морепродукти';
  }
  if (num >= 821 && num <= 950) {
    return 'Тара та пакування';
  }
  if (num >= 951 && num <= 1000) {
    return 'Соуси';
  }
  return 'Інше';
}

/**
 * Converts a catalog price to UAH per 50 grams whenever the item is sold by weight
 * (has explicit grams in its name or unit === 'кг').
 */
export function computePer50gPricing(
  originalPrice: number,
  originalUnit: string,
  packWeightGrams: number | null
): { unit: string; price: number; pricePer50g: number | null } {
  if (packWeightGrams !== null && packWeightGrams > 0) {
    const pricePer50g = roundMoney((originalPrice * 50) / packWeightGrams);
    return {
      unit: '50 г',
      price: pricePer50g,
      pricePer50g,
    };
  }

  if (originalUnit.trim().toLowerCase() === 'кг') {
    const pricePer50g = roundMoney(originalPrice / 20);
    return {
      unit: '50 г',
      price: pricePer50g,
      pricePer50g,
    };
  }

  return {
    unit: originalUnit,
    price: roundMoney(originalPrice),
    pricePer50g: null,
  };
}

/**
 * Parses the semicolon-delimited UTF-8 CSV beer/snack catalog (`Код;Штрихкод;Назва;Одиниця;Ціна`).
 */
export function parseBeerCatalogCsv(csvText: string): CatalogProductRow[] {
  const cleaned = csvText.replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    return [];
  }

  const lines = cleaned.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length <= 1) {
    return [];
  }

  const rows: CatalogProductRow[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i];
    const parts = line.split(';');
    if (parts.length < 5) {
      throw new Error(`Invalid CSV row at line ${i + 1}: expected 5 columns`);
    }

    const code = parts[0].trim();
    const barcode = parts[1].trim();
    const name = parts.slice(2, parts.length - 2).join(';').trim();
    const originalUnit = parts[parts.length - 2].trim();
    const rawPrice = parts[parts.length - 1].trim().replace(/\s+/g, '').replace(',', '.');
    const originalPrice = Number(rawPrice);

    if (!code || !barcode || !name || !originalUnit || !Number.isFinite(originalPrice)) {
      throw new Error(`Malformed data at CSV line ${i + 1}`);
    }

    const packWeightGrams = extractPackWeightGrams(name);
    const category = inferCatalogCategory(code, name, originalUnit);
    const pricing = computePer50gPricing(originalPrice, originalUnit, packWeightGrams);

    rows.push({
      code,
      barcode,
      name,
      category,
      originalUnit,
      originalPrice: roundMoney(originalPrice),
      packWeightGrams,
      pricePer50g: pricing.pricePer50g,
      unit: pricing.unit,
      price: pricing.price,
    });
  }

  return rows;
}

function sqlLiteral(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function summarizeCatalogCategories(rows: CatalogProductRow[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of rows) {
    counts[row.category] = (counts[row.category] ?? 0) + 1;
  }
  return counts;
}

/**
 * Generates idempotent PostgreSQL DDL + batched UPSERT statements for the catalog.
 */
export function generateCatalogPostgresSql(rows: CatalogProductRow[]): string {
  const categorySummary = Object.entries(summarizeCatalogCategories(rows))
    .map(([category, count]) => `--   • ${category}: ${count}`)
    .join('\n');

  const header = `-- Beer & Snack Catalog (PostgreSQL Migration)
-- Generated deterministically from public/assets/aistudio/beer_catalog_1000_c232edd7.csv
-- Total products: ${rows.length}
${categorySummary ? `${categorySummary}\n` : ''}-- Note: Weighted/gram products use normalized unit '50 г' and price per 50 grams.

BEGIN;

CREATE TABLE IF NOT EXISTS public.catalog_products (
  code TEXT PRIMARY KEY,
  barcode TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  unit TEXT NOT NULL,
  price NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
  price_per_50g NUMERIC(12, 2),
  pack_weight_grams INTEGER,
  original_unit TEXT NOT NULL,
  original_price NUMERIC(12, 2) NOT NULL CHECK (original_price >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_catalog_products_category ON public.catalog_products (category);
CREATE INDEX IF NOT EXISTS idx_catalog_products_barcode ON public.catalog_products (barcode);

`;

  const chunks: string[] = [header];
  const batchSize = 100;

  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = rows.slice(i, i + batchSize);
    const valuesSql = batch
      .map((row) => {
        const pricePer50gSql = row.pricePer50g === null ? 'NULL' : row.pricePer50g.toFixed(2);
        const weightSql = row.packWeightGrams === null ? 'NULL' : String(row.packWeightGrams);
        return `  (${sqlLiteral(row.code)}, ${sqlLiteral(row.barcode)}, ${sqlLiteral(row.name)}, ${sqlLiteral(row.category)}, ${sqlLiteral(row.unit)}, ${row.price.toFixed(2)}, ${pricePer50gSql}, ${weightSql}, ${sqlLiteral(row.originalUnit)}, ${row.originalPrice.toFixed(2)})`;
      })
      .join(',\n');

    chunks.push(`INSERT INTO public.catalog_products (
  code, barcode, name, category, unit, price, price_per_50g, pack_weight_grams, original_unit, original_price
) VALUES
${valuesSql}
ON CONFLICT (code) DO UPDATE SET
  barcode = EXCLUDED.barcode,
  name = EXCLUDED.name,
  category = EXCLUDED.category,
  unit = EXCLUDED.unit,
  price = EXCLUDED.price,
  price_per_50g = EXCLUDED.price_per_50g,
  pack_weight_grams = EXCLUDED.pack_weight_grams,
  original_unit = EXCLUDED.original_unit,
  original_price = EXCLUDED.original_price,
  updated_at = NOW();

`);
  }

  chunks.push(`COMMIT;

-- Перевірка кількості завантажених товарів по всіх категоріях (усього має бути ${rows.length}):
SELECT
  category,
  COUNT(*) AS rows_count,
  COUNT(*) FILTER (WHERE unit = '50 г') AS per_50g_count,
  MIN(code) AS first_code,
  MAX(code) AS last_code
FROM public.catalog_products
GROUP BY category
ORDER BY MIN(code);
`);
  return chunks.join('');
}
