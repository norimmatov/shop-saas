import pool from '../db/pool.js';

export interface Product {
  id: string;
  tenant_id: string;
  sku: string;
  title: string;
  description?: string;
  price_cents: number;
  currency: string;
  stock_quantity: number;
  category?: string;
  image_url?: string;
  is_active: boolean;
}

const ALLOWED_IMAGE_PROTOCOLS = ['https:', 'http:'];

export const validateProductInput = (input: Partial<Product>): { valid: boolean; error?: string } => {
  if (input.price_cents !== undefined && (input.price_cents < 0 || !Number.isInteger(input.price_cents))) {
    return { valid: false, error: 'price_cents must be a non-negative integer' };
  }
  if (input.stock_quantity !== undefined && (input.stock_quantity < 0 || !Number.isInteger(input.stock_quantity))) {
    return { valid: false, error: 'stock_quantity must be a non-negative integer' };
  }
  if (input.image_url) {
    const url = input.image_url;
    const hasValidProtocol = ALLOWED_IMAGE_PROTOCOLS.some((protocol) => url.startsWith(protocol));
    if (!hasValidProtocol) {
      return { valid: false, error: `image_url must use one of these protocols: ${ALLOWED_IMAGE_PROTOCOLS.join(', ')}. javascript: and data: URLs are blocked for XSS prevention.` };
    }
  }
  if (input.title && input.title.length > 255) {
    return { valid: false, error: 'title must not exceed 255 characters' };
  }
  if (input.sku && input.sku.length > 100) {
    return { valid: false, error: 'sku must not exceed 100 characters' };
  }
  return { valid: true };
};

export const listProducts = async (tenantId: string, filters: { category?: string; query?: string; page?: number; limit?: number }) => {
  const { category, query, page = 1, limit = 10 } = filters;
  const offset = (page - 1) * limit;
  let sql = 'SELECT * FROM products WHERE tenant_id = $1 AND is_active = true';
  const values: any[] = [tenantId];
  let paramCount = 2;

  if (category) {
    sql += ` AND category = $${paramCount++}`;
    values.push(category);
  }
  if (query) {
    sql += ` AND (title ILIKE $${paramCount} OR description ILIKE $${paramCount})`;
    values.push(`%${query}%`);
    paramCount++;
  }

  sql += ` LIMIT $${paramCount++} OFFSET $${paramCount}`;
  values.push(limit, offset);

  const { rows } = await pool.query(sql, values);
  return rows;
};

export const getProductById = async (tenantId: string, productId: string) => {
  const { rows } = await pool.query('SELECT * FROM products WHERE tenant_id = $1 AND id = $2', [tenantId, productId]);
  return rows[0];
};

export const createProduct = async (tenantId: string, input: Omit<Product, 'id' | 'tenant_id' | 'is_active'>) => {
  // Validate input before DB operation
  const validation = validateProductInput(input);
  if (!validation.valid) {
    const error: any = new Error(validation.error!);
    error.status = 400;
    throw error;
  }

  const { sku, title, description, price_cents, currency, stock_quantity, category, image_url } = input;
  const { rows } = await pool.query(
    'INSERT INTO products (tenant_id, sku, title, description, price_cents, currency, stock_quantity, category, image_url) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *',
    [tenantId, sku, title, description, price_cents, currency || 'USD', stock_quantity, category, image_url]
  );
  return rows[0];
};

export const updateProduct = async (tenantId: string, productId: string, input: Partial<Omit<Product, 'id' | 'tenant_id'>>) => {
  // Validate input before DB operation
  const validation = validateProductInput(input as Partial<Product>);
  if (!validation.valid) {
    const error: any = new Error(validation.error!);
    error.status = 400;
    throw error;
  }

  // Whitelist allowed update fields to prevent column manipulation
  const allowedFields = ['sku', 'title', 'description', 'price_cents', 'currency', 'stock_quantity', 'category', 'image_url', 'is_active'];
  const updateKeys = Object.keys(input).filter(key => allowedFields.includes(key));

  if (updateKeys.length === 0) {
    const error: any = new Error('No valid fields to update');
    error.status = 400;
    throw error;
  }

  // Reject unknown fields
  const rejectedKeys = Object.keys(input).filter(key => !allowedFields.includes(key));
  if (rejectedKeys.length > 0) {
    const error: any = new Error(`Rejected update fields: ${rejectedKeys.join(', ')}. Allowed fields: ${allowedFields.join(', ')}`);
    error.status = 400;
    throw error;
  }

  const fields = updateKeys.map((key, i) => `${key} = $${i + 3}`).join(', ');
  const values = [tenantId, productId, ...updateKeys.map((key, i) => (input as any)[key])];
  const { rows } = await pool.query(`UPDATE products SET ${fields} WHERE tenant_id = $1 AND id = $2 RETURNING *`, values);
  return rows[0];
};

export const deleteProduct = async (tenantId: string, productId: string) => {
  // Soft delete
  await pool.query('UPDATE products SET is_active = false WHERE tenant_id = $1 AND id = $2', [tenantId, productId]);
};