import pool from '../db/pool.js';
import * as XLSX from 'xlsx';
import { Product } from './productService.js';

export interface ImportResult {
  importedCount: number;
  updatedCount: number;
  failedRows: Array<{ row: number; reason: string }>;
}

export interface ImportOptions {
  defaultCurrency?: string;
  maxRows?: number;
}

const FORMULA_PREFIX_REGEX = /^[=+\-@]/;

function sanitizeCellString(value: unknown): string {
  if (value === undefined || value === null) return '';
  const cleaned = String(value).replace(FORMULA_PREFIX_REGEX, '').trim();
  return cleaned;
}

function findColumnValue(row: Record<string, unknown>, keys: string[]): unknown {
  const rowEntries = Object.entries(row);
  for (const key of keys) {
    const target = key.toLowerCase();
    const match = rowEntries.find(([k]) => k.trim().toLowerCase() === target);
    if (match) return match[1];
  }
  return undefined;
}

function parsePriceCents(row: Record<string, unknown>): {
  priceCents?: number;
  error?: string;
} {
  const rawCents = findColumnValue(row, ['price_cents']);
  if (rawCents !== undefined && rawCents !== null && String(rawCents).trim() !== '') {
    const num = Number(String(rawCents).replace(/,/g, '').trim());
    if (!Number.isFinite(num) || !Number.isInteger(num) || num < 0) {
      return { error: 'Invalid price_cents value' };
    }
    return { priceCents: num };
  }

  const rawPrice = findColumnValue(row, ['price', 'amount']);
  if (rawPrice === undefined || rawPrice === null || String(rawPrice).trim() === '') {
    return { priceCents: 0 };
  }

  if (typeof rawPrice === 'number') {
    if (!Number.isFinite(rawPrice) || rawPrice < 0) {
      return { error: 'Invalid price value' };
    }
    return { priceCents: Math.round(rawPrice * 100) };
  }

  const cleanedStr = String(rawPrice).replace(/[^0-9.-]+/g, '').trim();
  const parsed = Number.parseFloat(cleanedStr);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return { error: 'Invalid price value' };
  }

  return { priceCents: Math.round(parsed * 100) };
}

function parseStockQuantity(row: Record<string, unknown>): {
  stockQuantity?: number;
  error?: string;
} {
  const rawStock = findColumnValue(row, ['stock_quantity', 'stock', 'quantity', 'qty']);
  if (rawStock === undefined || rawStock === null || String(rawStock).trim() === '') {
    return { stockQuantity: 0 };
  }

  if (typeof rawStock === 'number') {
    if (!Number.isInteger(rawStock) || rawStock < 0) {
      return { error: 'stock_quantity must be a non-negative integer' };
    }
    return { stockQuantity: rawStock };
  }

  const trimmed = String(rawStock).trim();
  if (!/^\d+$/.test(trimmed)) {
    return { error: 'stock_quantity must be a non-negative integer' };
  }

  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    return { error: 'stock_quantity must be a non-negative integer' };
  }

  return { stockQuantity: parsed };
}

function parseBooleanValue(value: unknown, defaultValue: boolean): boolean {
  if (value === undefined || value === null || String(value).trim() === '') {
    return defaultValue;
  }
  if (typeof value === 'boolean') return value;

  const normalized = String(value).trim().toLowerCase();
  if (['true', 'yes', '1', 'y', 't'].includes(normalized)) return true;
  if (['false', 'no', '0', 'n', 'f'].includes(normalized)) return false;
  return defaultValue;
}

function mapRowToProduct(
  row: Record<string, unknown>,
  defaultCurrency: string
): { product?: Partial<Product>; error?: string } {
  const sku = sanitizeCellString(findColumnValue(row, ['sku', 'id', 'code']));
  const title = sanitizeCellString(findColumnValue(row, ['title', 'name', 'product_name']));

  if (!sku || !title) {
    return { error: 'Missing required fields: sku and title are mandatory.' };
  }

  const priceResult = parsePriceCents(row);
  if (priceResult.error || priceResult.priceCents === undefined) {
    return { error: priceResult.error || 'Invalid price' };
  }

  const stockResult = parseStockQuantity(row);
  if (stockResult.error || stockResult.stockQuantity === undefined) {
    return { error: stockResult.error || 'Invalid stock_quantity' };
  }

  const description = sanitizeCellString(findColumnValue(row, ['description', 'desc', 'summary']));
  const category = sanitizeCellString(findColumnValue(row, ['category', 'type']));
  const imageUrl = sanitizeCellString(findColumnValue(row, ['image_url', 'image', 'img']));
  const rawCurrency = sanitizeCellString(findColumnValue(row, ['currency']));
  const currency = rawCurrency ? rawCurrency.toUpperCase() : defaultCurrency;
  const isActive = parseBooleanValue(
    findColumnValue(row, ['is_active', 'active', 'enabled']),
    true
  );

  return {
    product: {
      sku,
      title,
      description: description || undefined,
      price_cents: priceResult.priceCents,
      currency,
      stock_quantity: stockResult.stockQuantity,
      category: category || undefined,
      image_url: imageUrl || undefined,
      is_active: isActive,
    },
  };
}

async function upsertProduct(
  tenantId: string,
  p: Partial<Product>
): Promise<'inserted' | 'updated'> {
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
    p.description ?? null,
    p.price_cents ?? 0,
    p.currency ?? 'UZS',
    p.stock_quantity ?? 0,
    p.category ?? null,
    p.image_url ?? null,
    p.is_active ?? true,
  ];

  const { rows } = await pool.query(query, values);
  return rows[0].inserted ? 'inserted' : 'updated';
}

export const importCatalogFromBuffer = async (
  tenantId: string,
  buffer: Buffer,
  options: ImportOptions = {}
): Promise<ImportResult> => {
  const maxRows = options.maxRows ?? 5000;
  const defaultCurrency = (options.defaultCurrency || 'UZS').toUpperCase();

  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const sheetName = workbook.SheetNames[0];
  const worksheet = sheetName ? workbook.Sheets[sheetName] : undefined;

  const result: ImportResult = {
    importedCount: 0,
    updatedCount: 0,
    failedRows: [],
  };

  if (!worksheet) {
    result.failedRows.push({ row: 1, reason: 'Worksheet is empty or missing' });
    return result;
  }

  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, { defval: '' });
  const limitedRows = rows.slice(0, maxRows);

  for (let i = 0; i < limitedRows.length; i++) {
    const rowNumber = i + 2;
    try {
      const { product, error } = mapRowToProduct(limitedRows[i], defaultCurrency);
      if (error || !product) {
        result.failedRows.push({
          row: rowNumber,
          reason: error || 'Invalid product row',
        });
        continue;
      }

      const outcome = await upsertProduct(tenantId, product);
      if (outcome === 'inserted') {
        result.importedCount++;
      } else {
        result.updatedCount++;
      }
    } catch (err: any) {
      result.failedRows.push({
        row: rowNumber,
        reason: err?.message || 'Unknown error during row processing',
      });
    }
  }

  return result;
};
