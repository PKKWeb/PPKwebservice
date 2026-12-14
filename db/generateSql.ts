import fs from 'fs';
import {
  DEFAULT_CATALOG_CSV_PATH,
  DEFAULT_CATALOG_SQL_PATH,
  loadCatalogRowsFromCsv,
} from './uploadCatalog.ts';
import { generateCatalogPostgresSql } from './catalogParser.ts';

const rows = loadCatalogRowsFromCsv(DEFAULT_CATALOG_CSV_PATH);
const sql = generateCatalogPostgresSql(rows);
fs.writeFileSync(DEFAULT_CATALOG_SQL_PATH, sql, 'utf8');

const per50gCount = rows.filter((r) => r.unit === '50 г').length;
console.log(
  `Generated ${DEFAULT_CATALOG_SQL_PATH} with ${rows.length} products (${per50gCount} priced per 50 g).`
);
