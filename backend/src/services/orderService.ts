import pool from '../db/pool.js';

const generateUUID = () => crypto.randomUUID();

export interface CreateOrderPayload {
  user_id: string;
  product_ids: string[];
  quantities?: number[];
  customer_note?: string;
}

export interface Order {
  id: string;
  tenant_id: string;
  user_id: string;
  order_number: string;
  status: string;
  total_cents: number;
  currency: string;
  customer_note?: string;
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

export const listOrders = async (tenantId: string, filters: {
  status?: string;
  user_id?: string;
  page?: number;
  limit?: number;
}) => {
  const { status, user_id, page = 1, limit = 20 } = filters;
  const offset = (page - 1) * limit;

  let sql = 'SELECT o.*, u.telegram_id, u.first_name, u.last_name FROM orders o LEFT JOIN users u ON o.user_id = u.id WHERE o.tenant_id = $1';
  const values: any[] = [tenantId];
  let paramCount = 2;

  if (status) {
    sql += ` AND o.status = $${paramCount++}`;
    values.push(status);
  }

  if (user_id) {
    // Validate user_id is a UUID before querying
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(user_id)) {
      const error: any = new Error('Invalid user_id format');
      error.status = 400;
      throw error;
    }
    sql += ` AND o.user_id = $${paramCount++}`;
    values.push(user_id);
  }

  sql += ` ORDER BY o.created_at DESC LIMIT $${paramCount++} OFFSET $${paramCount}`;
  values.push(limit, offset);

  const { rows } = await pool.query(sql, values);
  return rows;
};

export const getOrderById = async (tenantId: string, orderId: string) => {
  // Validate orderId is a UUID before querying
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(orderId)) {
    return null;
  }

  const { rows } = await pool.query(
    `SELECT o.*, u.telegram_id, u.first_name, u.last_name
     FROM orders o
     LEFT JOIN users u ON o.user_id = u.id
     WHERE o.tenant_id = $1 AND o.id = $2`,
    [tenantId, orderId]
  );

  if (rows.length === 0) return null;

  const order = rows[0];

  // Fetch order items with product details
  const { rows: items } = await pool.query(
    `SELECT oi.*, p.sku, p.title, p.image_url, p.category
     FROM order_items oi
     JOIN products p ON oi.product_id = p.id
     WHERE oi.tenant_id = $1 AND oi.order_id = $2`,
    [tenantId, orderId]
  );

  return {
    ...order,
    order_items: items
  };
};

export const updateOrderStatus = async (tenantId: string, orderId: string, status: string) => {
  const allowedStatuses = ['pending', 'confirmed', 'paid', 'shipped', 'cancelled'];
  if (!allowedStatuses.includes(status)) {
    const error: any = new Error(`Invalid status: ${status}. Allowed: ${allowedStatuses.join(', ')}`);
    error.status = 400;
    throw error;
  }

  // Validate orderId is a UUID
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(orderId)) {
    const error: any = new Error('Invalid order ID format');
    error.status = 400;
    throw error;
  }

  const { rows } = await pool.query(
    `UPDATE orders SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE tenant_id = $2 AND id = $3 RETURNING *`,
    [status, tenantId, orderId]
  );

  if (rows.length === 0) {
    const error: any = new Error(`Order not found or not accessible for tenant ${tenantId}`);
    error.status = 404;
    throw error;
  }

  return rows[0];
};

export const createOrder = async (tenantId: string, payload: CreateOrderPayload) => {
  const { user_id, product_ids, quantities = [], customer_note } = payload;

  // Validate: need at least one product
  if (!product_ids || product_ids.length === 0) {
    const error: any = new Error('At least one product is required');
    error.status = 400;
    throw error;
  }

  // Validate product_ids are UUIDs
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  for (const pid of product_ids) {
    if (!uuidRegex.test(pid)) {
      const error: any = new Error(`Invalid product ID format: ${pid}`);
      error.status = 400;
      throw error;
    }
  }

  // If user_id is provided, validate it's a UUID and belongs to this tenant
  if (user_id) {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(user_id)) {
      const error: any = new Error('Invalid user_id format');
      error.status = 400;
      throw error;
    }
    const { rows: userRows } = await pool.query(
      `SELECT id, telegram_id, role, tenant_id FROM users WHERE id = $1 AND tenant_id = $2`,
      [user_id, tenantId]
    );
    if (userRows.length === 0) {
      const error: any = new Error('User not found or does not belong to this tenant');
      error.status = 400;
      throw error;
    }
  }

  // Validate quantities if provided
  if (quantities && quantities.some(q => typeof q !== 'number' || q <= 0)) {
    const error: any = new Error('Quantity must be greater than 0');
    error.status = 400;
    throw error;
  }

  // Use a transaction to ensure atomicity
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // If user_id is provided, validate the user belongs to this tenant
    if (user_id) {
      const { rows: userRows } = await client.query(
        `SELECT id, telegram_id, role, tenant_id FROM users WHERE id = $1 AND tenant_id = $2`,
        [user_id, tenantId]
      );
      if (userRows.length === 0) {
        await client.query('ROLLBACK');
        const error: any = new Error('User not found or does not belong to this tenant');
        error.status = 400;
        throw error;
      }
    }

    // Fetch all products and validate they belong to tenant and are active/in-stock
    const { rows: products } = await client.query(
      `SELECT id, sku, title, price_cents, stock_quantity, is_active FROM products WHERE tenant_id = $1 AND id = ANY($2)`,
      [tenantId, product_ids]
    );

    if (products.length !== product_ids.length) {
      await client.query('ROLLBACK');
      const error: any = new Error('Some products not found or not accessible');
      error.status = 400;
      throw error;
    }

    // Verify each product is active and has sufficient stock
    for (const product of products) {
      const requestedIdx = product_ids.indexOf(product.id);
      if (requestedIdx === -1) continue;

      const qty = quantities ? quantities[requestedIdx] : 1;
      if (qty <= 0) {
        await client.query('ROLLBACK');
        const error: any = new Error(`Quantity must be greater than 0`);
        error.status = 400;
        throw error;
      }

      if (!product.is_active) {
        await client.query('ROLLBACK');
        const error: any = new Error(`Product ${product.title} is not active`);
        error.status = 400;
        throw error;
      }

      if (product.stock_quantity < qty) {
        await client.query('ROLLBACK');
        const error: any = new Error(`Product ${product.title} has insufficient stock (available: ${product.stock_quantity})`);
        error.status = 400;
        throw error;
      }
    }

    // Compute authoritative prices
    const totalCents = products.reduce((sum, product) => {
      const idx = product_ids.indexOf(product.id);
      const qty = quantities ? quantities[idx] : 1;
      return sum + (product.price_cents * qty);
    }, 0);

    // Generate unique order number
    const orderNumber = `ORD-${Date.now()}-${generateUUID().substring(0, 8).toUpperCase()}`;

    // Insert order
    const { rows: orderRows } = await client.query(
      `INSERT INTO orders (tenant_id, user_id, order_number, status, total_cents, currency, customer_note)
       VALUES ($1, $2, $3, 'pending', $4, 'UZS', $5) RETURNING *`,
      [tenantId, user_id || '11111111-1111-4111-8111-111111111111', orderNumber, totalCents, customer_note]
    );

    const order = orderRows[0];

    // Insert order items and decrement stock
    for (let i = 0; i < product_ids.length; i++) {
      const productId = product_ids[i];
      const qty = quantities ? Math.max(1, quantities[i]) : 1;
      const product = products.find(p => p.id === productId)!;
      const unitPrice = product.price_cents;

      await client.query(
        `INSERT INTO order_items (tenant_id, order_id, product_id, quantity, unit_price_cents)
         VALUES ($1, $2, $3, $4, $5)`,
        [tenantId, order.id, productId, qty, unitPrice]
      );

      // Decrement stock
      await client.query(
        `UPDATE products SET stock_quantity = stock_quantity - $1 WHERE id = $2 AND tenant_id = $3`,
        [qty, productId, tenantId]
      );
    }

    await client.query('COMMIT');

    return {
      ...order,
      order_items: products.map((p: any, idx: number) => ({
        id: `item_${order.id}_${idx}`,
        product_id: p.id,
        quantity: quantities ? Math.max(1, quantities[idx]) : 1,
        unit_price_cents: p.price_cents
      }))
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
};