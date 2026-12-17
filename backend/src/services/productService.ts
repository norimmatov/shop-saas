import pool from '../db/pool.js';

export interface Product {
  id: string;
  tenant_id: string;
  sku: string;
  title: string;
  description?: string | null;
  price_cents: number;
  currency: string;
  stock_quantity: number;
  category?: string | null;
  image_url?: string | null;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

const ALLOWED_IMAGE_PROTOCOLS = new Set(['https:', 'http:']);
const ALLOWED_UPDATE_FIELDS = [
  'sku',
  'title',
  'description',
  'price_cents',
  'currency',
  'stock_quantity',
  'category',
  'image_url',
  'is_active',
] as const;

function createHttpError(message: string, status: number): Error & { status: number } {
  const err = new Error(message) as Error & { status: number };
  err.status = status;
  return err;
}

function escapeLikePattern(value: string): string {
  return value.replace(/[%_\\]/g, '\\$&');
}

function normalizePositiveInt(raw: unknown, fallback: number, max?: number): number {
  const num = typeof raw === 'number' ? raw : Number.parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(num) || num < 1) return fallback;
  const floored = Math.floor(num);
  return max ? Math.min(floored, max) : floored;
}

export const validateProductInput = (
  input: Partial<Product>,
  isCreate = false
): { valid: boolean; error?: string } => {
  if (isCreate) {
    if (!input.sku || typeof input.sku !== 'string' || !input.sku.trim()) {
      return { valid: false, error: 'sku is required' };
    }
    if (!input.title || typeof input.title !== 'string' || !input.title.trim()) {
      return { valid: false, error: 'title is required' };
    }
    if (
      input.price_cents === undefined ||
      typeof input.price_cents !== 'number' ||
      !Number.isInteger(input.price_cents) ||
      input.price_cents < 0
    ) {
      return { valid: false, error: 'price_cents must be a non-negative integer' };
    }
    if (
      input.stock_quantity === undefined ||
      typeof input.stock_quantity !== 'number' ||
      !Number.isInteger(input.stock_quantity) ||
      input.stock_quantity < 0
    ) {
      return { valid: false, error: 'stock_quantity must be a non-negative integer' };
    }
  } else {
    if (
      input.price_cents !== undefined &&
      (typeof input.price_cents !== 'number' ||
        input.price_cents < 0 ||
        !Number.isInteger(input.price_cents))
    ) {
      return { valid: false, error: 'price_cents must be a non-negative integer' };
    }
    if (
      input.stock_quantity !== undefined &&
      (typeof input.stock_quantity !== 'number' ||
        input.stock_quantity < 0 ||
        !Number.isInteger(input.stock_quantity))
    ) {
      return { valid: false, error: 'stock_quantity must be a non-negative integer' };
    }
  }

  if (input.image_url !== undefined && input.image_url !== null && input.image_url !== '') {
    try {
      const parsedUrl = new URL(String(input.image_url).trim());
      if (!ALLOWED_IMAGE_PROTOCOLS.has(parsedUrl.protocol)) {
        return {
          valid: false,
          error:
            'image_url must use http: or https: protocol. javascript: and data: URLs are blocked.',
        };
      }
    } catch {
      return { valid: false, error: 'image_url must be a valid URL' };
    }
  }

  if (input.title !== undefined && input.title !== null && String(input.title).length > 255) {
    return { valid: false, error: 'title must not exceed 255 characters' };
  }

  if (input.sku !== undefined && input.sku !== null && String(input.sku).length > 100) {
    return { valid: false, error: 'sku must not exceed 100 characters' };
  }

  return { valid: true };
};

export const listProducts = async (
  tenantId: string,
  filters: { category?: string; query?: string; page?: number; limit?: number }
) => {
  const page = normalizePositiveInt(filters.page, 1);
  const limit = normalizePositiveInt(filters.limit, 10, 100);
  const offset = (page - 1) * limit;

  let sql = 'SELECT * FROM products WHERE tenant_id = $1 AND is_active = true';
  const values: unknown[] = [tenantId];
  let paramIndex = 2;

  if (typeof filters.category === 'string' && filters.category.trim()) {
    sql += ` AND category = $${paramIndex++}`;
    values.push(filters.category.trim());
  }

  if (typeof filters.query === 'string' && filters.query.trim()) {
    const escapedQuery = escapeLikePattern(filters.query.trim());
    sql += ` AND (title ILIKE $${paramIndex} ESCAPE '\\' OR description ILIKE $${paramIndex} ESCAPE '\\')`;
    values.push(`%${escapedQuery}%`);
    paramIndex++;
  }

  sql += ` ORDER BY id ASC LIMIT $${paramIndex++} OFFSET $${paramIndex}`;
  values.push(limit, offset);

  const { rows } = await pool.query(sql, values);
  return rows;
};

export const getProductById = async (tenantId: string, productId: string) => {
  const { rows } = await pool.query(
    'SELECT * FROM products WHERE tenant_id = $1 AND id = $2',
    [tenantId, productId]
  );
  return rows[0] ?? null;
};

export const createProduct = async (
  tenantId: string,
  input: Omit<Product, 'id' | 'tenant_id' | 'is_active'>
) => {
  const validation = validateProductInput(input, true);
  if (!validation.valid) {
    throw createHttpError(validation.error!, 400);
  }

  const {
    sku,
    title,
    description = null,
    price_cents,
    currency = 'UZS',
    stock_quantity,
    category = null,
    image_url = null,
  } = input;

  try {
    const { rows } = await pool.query(
      `INSERT INTO products (
        tenant_id, sku, title, description, price_cents, currency, stock_quantity, category, image_url
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *`,
      [
        tenantId,
        sku.trim(),
        title.trim(),
        description,
        price_cents,
        currency,
        stock_quantity,
        category,
        image_url,
      ]
    );
    return rows[0];
  } catch (err: any) {
    if (err?.code === '23505') {
      throw createHttpError('A product with this SKU already exists for this tenant', 409);
    }
    throw err;
  }
};

export const updateProduct = async (
  tenantId: string,
  productId: string,
  input: Partial<Omit<Product, 'id' | 'tenant_id'>>
) => {
  const validation = validateProductInput(input as Partial<Product>, false);
  if (!validation.valid) {
    throw createHttpError(validation.error!, 400);
  }

  const rawKeys = Object.keys(input ?? {});
  const rejectedKeys = rawKeys.filter(
    (key) => !ALLOWED_UPDATE_FIELDS.includes(key as (typeof ALLOWED_UPDATE_FIELDS)[number])
  );

  if (rejectedKeys.length > 0) {
    throw createHttpError(
      `Rejected update fields: ${rejectedKeys.join(', ')}. Allowed fields: ${ALLOWED_UPDATE_FIELDS.join(', ')}`,
      400
    );
  }

  const updateKeys = rawKeys.filter((key) =>
    ALLOWED_UPDATE_FIELDS.includes(key as (typeof ALLOWED_UPDATE_FIELDS)[number])
  );

  if (updateKeys.length === 0) {
    throw createHttpError('No valid fields to update', 400);
  }

  const setClauses = updateKeys.map((key, i) => `${key} = $${i + 3}`);
  setClauses.push('updated_at = CURRENT_TIMESTAMP');

  const values = [
    tenantId,
    productId,
    ...updateKeys.map((key) => (input as Record<string, unknown>)[key]),
  ];

  try {
    const { rows } = await pool.query(
      `UPDATE products
       SET ${setClauses.join(', ')}
       WHERE tenant_id = $1 AND id = $2
       RETURNING *`,
      values
    );
    return rows[0] ?? null;
  } catch (err: any) {
    if (err?.code === '23505') {
      throw createHttpError('A product with this SKU already exists for this tenant', 409);
    }
    throw err;
  }
};

export const deleteProduct = async (tenantId: string, productId: string): Promise<boolean> => {
  const { rows } = await pool.query(
    `UPDATE products
     SET is_active = false, updated_at = CURRENT_TIMESTAMP
     WHERE tenant_id = $1 AND id = $2
     RETURNING id`,
    [tenantId, productId]
  );
  return rows.length > 0;
};
