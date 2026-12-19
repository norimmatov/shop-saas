import crypto from 'crypto';
import type { PoolClient } from 'pg';
import pool from '../db/pool.js';

export interface CreateOrderPayload {
  user_id?: string;
  telegram_id?: string | number;
  product_ids: string[];
  quantities?: number[];
  customer_note?: string;
}

export interface Order {
  id: string;
  tenant_id: string;
  user_id: string | null;
  order_number: string;
  status: string;
  total_cents: number;
  currency: string;
  customer_note?: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: string;
  tenant_id: string;
  order_id: string;
  product_id: string;
  quantity: number;
  unit_price_cents: number;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ALLOWED_ORDER_STATUSES = new Set([
  'pending',
  'confirmed',
  'paid',
  'shipped',
  'cancelled',
]);

const ALLOWED_STATUS_TRANSITIONS: Record<string, Set<string>> = {
  pending: new Set(['confirmed', 'paid', 'cancelled']),
  confirmed: new Set(['paid', 'shipped', 'cancelled']),
  paid: new Set(['shipped', 'cancelled']),
  shipped: new Set([]),
  cancelled: new Set([]),
};

function createHttpError(message: string, status: number): Error & { status: number } {
  const err = new Error(message) as Error & { status: number };
  err.status = status;
  return err;
}

async function setTenantLocalConfig(client: PoolClient, tenantId: string): Promise<void> {
  if (!UUID_REGEX.test(tenantId)) {
    throw createHttpError('Invalid tenantId format', 400);
  }
  await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantId]);
}

async function withTenantTx<T>(
  tenantId: string,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await setTenantLocalConfig(client, tenantId);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Ignore rollback errors
    }
    throw err;
  } finally {
    client.release();
  }
}

export const listOrders = async (
  tenantId: string,
  filters: {
    status?: string;
    user_id?: string;
    page?: number;
    limit?: number;
  }
) => {
  const { status, user_id, page = 1, limit = 20 } = filters;
  const safePage = Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
  const safeLimit =
    Number.isFinite(limit) && limit > 0 ? Math.min(Math.floor(limit), 100) : 20;
  const offset = (safePage - 1) * safeLimit;

  let sql = `
    SELECT o.*, u.telegram_id, u.first_name, u.last_name
    FROM orders o
    LEFT JOIN users u ON o.user_id = u.id AND u.tenant_id = o.tenant_id
    WHERE o.tenant_id = $1
  `;
  const values: unknown[] = [tenantId];
  let paramIndex = 2;

  if (status) {
    if (!ALLOWED_ORDER_STATUSES.has(status)) {
      throw createHttpError(`Invalid status filter: ${status}`, 400);
    }
    sql += ` AND o.status = $${paramIndex++}`;
    values.push(status);
  }

  if (user_id) {
    if (!UUID_REGEX.test(user_id)) {
      throw createHttpError('Invalid user_id format', 400);
    }
    sql += ` AND o.user_id = $${paramIndex++}`;
    values.push(user_id);
  }

  sql += ` ORDER BY o.created_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex}`;
  values.push(safeLimit, offset);

  return withTenantTx(tenantId, async (client) => {
    const { rows } = await client.query(sql, values);
    return rows;
  });
};

export const getOrderById = async (tenantId: string, orderId: string) => {
  if (!UUID_REGEX.test(orderId)) {
    return null;
  }

  return withTenantTx(tenantId, async (client) => {
    const { rows } = await client.query(
      `SELECT o.*, u.telegram_id, u.first_name, u.last_name
       FROM orders o
       LEFT JOIN users u ON o.user_id = u.id AND u.tenant_id = o.tenant_id
       WHERE o.tenant_id = $1 AND o.id = $2`,
      [tenantId, orderId]
    );

    if (rows.length === 0) return null;

    const { rows: items } = await client.query(
      `SELECT oi.*, p.sku, p.title, p.image_url, p.category
       FROM order_items oi
       JOIN products p ON oi.product_id = p.id AND p.tenant_id = oi.tenant_id
       WHERE oi.tenant_id = $1 AND oi.order_id = $2`,
      [tenantId, orderId]
    );

    return {
      ...rows[0],
      order_items: items,
    };
  });
};

export const updateOrderStatus = async (
  tenantId: string,
  orderId: string,
  status: string
) => {
  if (!ALLOWED_ORDER_STATUSES.has(status)) {
    throw createHttpError(
      `Invalid status: ${status}. Allowed: ${Array.from(ALLOWED_ORDER_STATUSES).join(', ')}`,
      400
    );
  }

  if (!UUID_REGEX.test(orderId)) {
    throw createHttpError('Invalid order ID format', 400);
  }

  return withTenantTx(tenantId, async (client) => {
    const { rows: existingRows } = await client.query<{ status: string }>(
      `SELECT status FROM orders WHERE tenant_id = $1 AND id = $2 FOR UPDATE`,
      [tenantId, orderId]
    );

    if (existingRows.length === 0) {
      throw createHttpError(
        `Order not found or not accessible for tenant ${tenantId}`,
        404
      );
    }

    const currentStatus = existingRows[0].status;
    if (currentStatus !== status) {
      const allowedNext = ALLOWED_STATUS_TRANSITIONS[currentStatus] ?? new Set();
      if (!allowedNext.has(status)) {
        throw createHttpError(
          `Invalid status transition: ${currentStatus} -> ${status}`,
          409
        );
      }
    }

    const { rows } = await client.query(
      `UPDATE orders
       SET status = $1, updated_at = CURRENT_TIMESTAMP
       WHERE tenant_id = $2 AND id = $3
       RETURNING *`,
      [status, tenantId, orderId]
    );

    return rows[0];
  });
};

export const createOrder = async (tenantId: string, payload: CreateOrderPayload) => {
  const { user_id, telegram_id, product_ids, quantities = [], customer_note } = payload;

  if (!Array.isArray(product_ids) || product_ids.length === 0) {
    throw createHttpError('At least one product is required', 400);
  }

  for (const pid of product_ids) {
    if (typeof pid !== 'string' || !UUID_REGEX.test(pid)) {
      throw createHttpError(`Invalid product ID format: ${String(pid)}`, 400);
    }
  }

  if (quantities.length > 0 && quantities.length !== product_ids.length) {
    throw createHttpError('quantities length must match product_ids length', 400);
  }

  const qtyByProductId = new Map<string, number>();
  for (let i = 0; i < product_ids.length; i++) {
    const pid = product_ids[i];
    const qty = quantities.length > 0 ? quantities[i] : 1;
    if (typeof qty !== 'number' || !Number.isInteger(qty) || qty <= 0) {
      throw createHttpError('Quantity must be a positive integer', 400);
    }
    qtyByProductId.set(pid, (qtyByProductId.get(pid) ?? 0) + qty);
  }

  if (user_id !== undefined && user_id !== null && user_id !== '') {
    if (typeof user_id !== 'string' || !UUID_REGEX.test(user_id)) {
      throw createHttpError('Invalid user_id format', 400);
    }
  }

  const uniqueProductIds = Array.from(qtyByProductId.keys());

  return withTenantTx(tenantId, async (client) => {
    let resolvedUserId: string | null = null;

    if (telegram_id !== undefined && telegram_id !== null) {
      const { rows: tgUserRows } = await client.query<{ id: string }>(
        `SELECT id FROM users WHERE telegram_id = $1 AND tenant_id = $2`,
        [String(telegram_id), tenantId]
      );
      if (tgUserRows.length === 0) {
        throw createHttpError('Authenticated Telegram user is not registered in this tenant', 400);
      }
      resolvedUserId = tgUserRows[0].id;
    } else if (user_id) {
      const { rows: userRows } = await client.query<{ id: string }>(
        `SELECT id FROM users WHERE id = $1 AND tenant_id = $2`,
        [user_id, tenantId]
      );
      if (userRows.length === 0) {
        throw createHttpError('User not found or does not belong to this tenant', 400);
      }
      resolvedUserId = userRows[0].id;
    }

    const { rows: products } = await client.query(
      `SELECT id, sku, title, price_cents, stock_quantity, is_active
       FROM products
       WHERE tenant_id = $1 AND id = ANY($2::uuid[])
       FOR UPDATE`,
      [tenantId, uniqueProductIds]
    );

    if (products.length !== uniqueProductIds.length) {
      throw createHttpError('Some products not found or not accessible', 400);
    }

    const productMap = new Map(products.map((p) => [p.id, p]));
    let totalCents = 0;

    for (const [pid, totalQty] of qtyByProductId.entries()) {
      const product = productMap.get(pid)!;
      if (!product.is_active) {
        throw createHttpError(`Product ${product.title} is not active`, 400);
      }
      if (product.stock_quantity < totalQty) {
        throw createHttpError(
          `Product ${product.title} has insufficient stock (available: ${product.stock_quantity})`,
          400
        );
      }
      totalCents += Number(product.price_cents) * totalQty;
    }

    const orderNumber = `ORD-${Date.now()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    const { rows: orderRows } = await client.query(
      `INSERT INTO orders (tenant_id, user_id, order_number, status, total_cents, currency, customer_note)
       VALUES ($1, $2, $3, 'pending', $4, 'UZS', $5)
       RETURNING *`,
      [tenantId, resolvedUserId, orderNumber, totalCents, customer_note ?? null]
    );

    const order = orderRows[0];
    const insertedItems: OrderItem[] = [];

    for (const [pid, totalQty] of qtyByProductId.entries()) {
      const product = productMap.get(pid)!;
      const unitPrice = Number(product.price_cents);

      const { rows: itemRows } = await client.query(
        `INSERT INTO order_items (tenant_id, order_id, product_id, quantity, unit_price_cents)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [tenantId, order.id, pid, totalQty, unitPrice]
      );
      insertedItems.push(itemRows[0]);

      await client.query(
        `UPDATE products
         SET stock_quantity = stock_quantity - $1, updated_at = CURRENT_TIMESTAMP
         WHERE id = $2 AND tenant_id = $3`,
        [totalQty, pid, tenantId]
      );
    }

    return {
      ...order,
      order_items: insertedItems,
    };
  });
};
