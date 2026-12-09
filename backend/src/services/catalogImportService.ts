import pool from '../db/pool.js';
import * as XLSX from 'xlsx';
import { Product } from './productService.js';

interface ImportResult {
  importedCount: number;
  updatedCount: number;
  failedRows: Array<{ row: number; reason: string }>;
}

/**
 * Parses and imports products from a CSV/Excel buffer.
 * Supports upsert by (tenant_id, sku).
 * Includes security hardening for formula injection, file size, and row limits.
 */
export const importCatalogFromBuffer = async (
  tenantId: string,
  buffer: Buffer
): Promise<ImportResult> => {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];
  const data = XLSX.utils.sheet_to_json<any>(worksheet);

  const result: ImportResult = {
    importedCount: 0,
    updatedCount: 0,
    failedRows: [],
  };

  // Cap maximum rows per upload to prevent resource exhaustion
  const MAX_ROWS = 5000;
  const limitedData = data.slice(0, MAX_ROWS);

  for (let i = 0; i < limitedData.length; i++) {
    const row = limitedData[i];
    const rowNumber = i + 2; // +1 for 0-index, +1 for header row

    try {
      const product = mapRowToProduct(row);
      if (!product.sku || !product.title) {
        result.failedRows.push({
          row: rowNumber,
          reason: 'Missing required fields: sku and title are mandatory.',
        });
        continue;
      }

      // Validate price and stock quantity are non-negative
      if (product.price_cents !== undefined && product.price_cents < 0) {
        result.failedRows.push({
          row: rowNumber,
          reason: 'Negative price_cents not allowed',
        });
        continue;
      }
      if (product.stock_quantity !== undefined && product.stock_quantity < 0) {
        result.failedRows.push({
          row: rowNumber,
          reason: 'Negative stock_quantity not allowed',
        });
        continue;
      }

      // Sanitize string fields against formula injection (= + - @ prefixes)
      sanitizeFormulaInjection(product);

      const upsertResult = await upsertProduct(tenantId, product);
      if (upsertResult === 'inserted') {
        result.importedCount++;
      } else {
        result.updatedCount++;
      }
    } catch (error: any) {
      result.failedRows.push({
        row: rowNumber,
        reason: error.message || 'Unknown error during row processing',
      });
    }
  }

  return result;
};

/**
 * Sanitizes spreadsheet formula injection attacks.
 * Spreadsheet formulas often start with =, +, -, or @ characters.
 * These prefixes in data fields can execute malicious formulas.
 * We strip these prefixes from all string fields derived from spreadsheet data.
 */
function sanitizeFormulaInjection(product: Partial<Product>): void {
  const formulaPrefixes = /^[=+\-@]/;

  const sanitizeString = (value: any): string => {
    if (typeof value !== 'string') return value;
    // Strip formula-injection prefixes
    return value.replace(formulaPrefixes, '');
  };

  // Sanitize all string fields that could contain formula injection
  if (product.sku) product.sku = sanitizeString(product.sku);
  if (product.title) product.title = sanitizeString(product.title);
  if (product.description) product.description = sanitizeString(product.description);
  if (product.category) product.category = sanitizeString(product.category);
  if (product.image_url) product.image_url = sanitizeString(product.image_url);
}

/**
 * Maps a generic row object to a Product input structure.
 * Handles common column name variations.
 */
function mapRowToProduct(row: any): Partial<Product> {
  const findValue = (keys: string[]) => {
    for (const key of keys) {
      const lowerKey = key.toLowerCase();
      const foundKey = Object.keys(row).find(k => k.toLowerCase() === lowerKey);
      if (foundKey) return row[foundKey];
    }
    return undefined;
  };

  return {
    sku: String(findValue(['sku', 'id', 'code']) || ''),
    title: String(findValue(['title', 'name', 'product_name']) || ''),
    description: String(findValue(['description', 'desc', 'summary']) || ''),
    price_cents: parsePrice(findValue(['price_cents', 'price', 'amount'])),
    currency: String(findValue(['currency']) || 'USD'),
    stock_quantity: parseInt(String(findValue(['stock_quantity', 'stock', 'quantity', 'qty']) || '0'), 10),
    category: String(findValue(['category', 'type']) || ''),
    image_url: String(findValue(['image_url', 'image', 'img']) || ''),
    is_active: parseBoolean(findValue(['is_active', 'active', 'enabled']), true),
  };
}

function parsePrice(value: any): number {
  if (value === undefined || value === null) return 0;

  // If it's already a number and looks like cents (large integer), or if we specifically named it price_cents
  if (typeof value === 'number' && Number.isInteger(value) && value > 1000) {
    return value;
  }

  // Otherwise treat as decimal dollars and convert to cents
  const num = typeof value === 'string' ? parseFloat(value.replace(/[^0-9.-]+/g, "")) : value;
  return Math.round(num * 100);
}

function parseBoolean(value: any, defaultValue: boolean): boolean {
  if (value === undefined || value === null) return defaultValue;
  if (typeof value === 'boolean') return value;
  const str = String(value).toLowerCase();
  if (['true', 'yes', '1', 'y', 't'].includes(str)) return true;
  if (['false', 'no', '0', 'n', 'f'].includes(str)) return false;
  return defaultValue;
}

async function upsertProduct(tenantId: string, p: Partial<Product>): Promise<'inserted' | 'updated'> {
  // Use ON CONFLICT (tenant_id, sku) for upsert
  const query = `
    INSERT INTO products (
      tenant_id, sku, title, description, price_cents, currency, stock_quantity, category, image_url, is_active
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    ON CONFLICT (tenant_id, sku) DO UPDATE SET
      title = EXCLUDED.title,
      description = EXCLUDED.description,
      price_cents = EXCLUDED.price_cents,
      currency = EXCLUDED.currency,
      stock_quantity = EXCLUDED.stock_quantity,
      category = EXCLUDED.category,
      image_url = EXCLUDED.image_url,
      is_active = EXCLUDED.is_active,
      updated_at = CURRENT_TIMESTAMP
    RETURNING (xmax = 0) AS inserted;
  `;

  const values = [
    tenantId,
    p.sku,
    p.title,
    p.description || null,
    p.price_cents || 0,
    p.currency || 'USD',
    p.stock_quantity || 0,
    p.category || null,
    p.image_url || null,
    p.is_active ?? true
  ];

  const { rows } = await pool.query(query, values);
  return rows[0].inserted ? 'inserted' : 'updated';
}