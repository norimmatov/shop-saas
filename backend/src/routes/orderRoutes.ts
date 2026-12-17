import { Router, Request, Response, NextFunction } from 'express';
import * as orderService from '../services/orderService.js';
import { notifyOrderCreated } from '../bot/botService.js';

const router = Router();

const requireTenantId = (req: Request, res: Response): string | null => {
  if (!req.tenantId) {
    res.status(400).json({
      error: 'TENANT_HEADER_MISSING',
      message: 'Tenant ID required',
    });
    return null;
  }
  return req.tenantId;
};

const parsePositiveInt = (raw: unknown, fallback: number, max?: number): number => {
  const parsed = Number.parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return max ? Math.min(parsed, max) : parsed;
};

const handleOrderStatusUpdate = async (req: Request, res: Response) => {
  try {
    const tenantId = requireTenantId(req, res);
    if (!tenantId) return;

    const { status } = req.body ?? {};
    if (typeof status !== 'string' || status.trim().length === 0) {
      return res.status(400).json({
        error: 'INVALID_ORDER_STATUS',
        message: 'Order status must be a non-empty string',
      });
    }

    const order = await orderService.updateOrderStatus(tenantId, req.params.id, status.trim());
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    return res.json(order);
  } catch (err: any) {
    console.error('Update order status error:', err);
    const httpStatus =
      typeof err?.status === 'number' && err.status >= 400 && err.status < 600
        ? err.status
        : 500;
    return res.status(httpStatus).json({
      error: httpStatus >= 500 ? 'Failed to update order status' : err.message,
    });
  }
};

// GET /api/v1/orders - List orders for a tenant with optional filtering
router.get('/', async (req: Request, res: Response) => {
  try {
    const tenantId = requireTenantId(req, res);
    if (!tenantId) return;

    const filters = {
      status: typeof req.query.status === 'string' && req.query.status.trim()
        ? req.query.status.trim()
        : undefined,
      user_id: typeof req.query.user_id === 'string' && req.query.user_id.trim()
        ? req.query.user_id.trim()
        : undefined,
      page: parsePositiveInt(req.query.page, 1),
      limit: parsePositiveInt(req.query.limit, 20, 100),
    };

    const orders = await orderService.listOrders(tenantId, filters);
    return res.json(orders);
  } catch (err) {
    console.error('List orders error:', err);
    return res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

// GET /api/v1/orders/:id - Get order by ID with items
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const tenantId = requireTenantId(req, res);
    if (!tenantId) return;

    const order = await orderService.getOrderById(tenantId, req.params.id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    return res.json(order);
  } catch (err) {
    console.error('Get order by ID error:', err);
    return res.status(500).json({ error: 'Failed to fetch order' });
  }
});

// POST /api/v1/orders - Create order (checkout)
router.post('/', async (req: Request, res: Response) => {
  try {
    const tenantId = requireTenantId(req, res);
    if (!tenantId) return;

    const { user_id, product_ids, quantities, customer_note } = req.body ?? {};

    if (!Array.isArray(product_ids) || !Array.isArray(quantities) || product_ids.length === 0) {
      return res.status(400).json({
        error: 'INVALID_ORDER_ITEMS',
        message: 'product_ids and quantities must be non-empty arrays',
      });
    }

    if (product_ids.length !== quantities.length) {
      return res.status(400).json({
        error: 'ITEMS_LENGTH_MISMATCH',
        message: 'product_ids and quantities must have the same length',
      });
    }

    const hasInvalidQty = quantities.some(
      (q: unknown) => typeof q !== 'number' || !Number.isInteger(q) || q <= 0
    );
    if (hasInvalidQty) {
      return res.status(400).json({
        error: 'INVALID_QUANTITY',
        message: 'All quantities must be positive integers',
      });
    }

    const payload = {
      user_id,
      product_ids,
      quantities,
      customer_note: typeof customer_note === 'string' ? customer_note.trim() : undefined,
    };

    const order = await orderService.createOrder(tenantId, payload);

    // Fire-and-forget notification; never break order creation
    Promise.resolve()
      .then(() => notifyOrderCreated(tenantId, order))
      .catch((err) => console.error('notifyOrderCreated failed:', err));

    return res.status(201).json(order);
  } catch (err: any) {
    console.error('Create order error:', err);
    const httpStatus =
      typeof err?.status === 'number' && err.status >= 400 && err.status < 600
        ? err.status
        : 500;
    return res.status(httpStatus).json({
      error: httpStatus >= 500 ? 'Failed to create order' : err.message,
    });
  }
});

// PUT & PATCH /api/v1/orders/:id/status - Update order status
router.put('/:id/status', handleOrderStatusUpdate);
router.patch('/:id/status', handleOrderStatusUpdate);

export default router;
