import { Router, Request, Response } from 'express';
import * as orderService from '../services/orderService.js';
import { notifyOrderCreated } from '../bot/botService.js';

const router = Router();

// GET /api/v1/orders - List orders for a tenant with optional filtering
router.get('/', async (req: Request, res: Response) => {
  try {
    const tenantId = req.tenantId;
    if (!tenantId) {
      return res.status(400).json({ error: 'TENANT_HEADER_MISSING', message: 'Tenant ID required' });
    }

    const filters = {
      status: req.query.status as string,
      user_id: req.query.user_id as string,
      page: parseInt(req.query.page as string) || 1,
      limit: parseInt(req.query.limit as string) || 20
    };

    const orders = await orderService.listOrders(tenantId, filters);
    res.json(orders);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

// GET /api/v1/orders/:id - Get order by ID with items
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const tenantId = req.tenantId;
    if (!tenantId) {
      return res.status(400).json({ error: 'TENANT_HEADER_MISSING', message: 'Tenant ID required' });
    }

    const order = await orderService.getOrderById(tenantId, req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    res.json(order);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch order' });
  }
});

// POST /api/v1/orders - Create order (checkout)
router.post('/', async (req: Request, res: Response) => {
  try {
    const tenantId = req.tenantId;
    if (!tenantId) {
      return res.status(400).json({ error: 'TENANT_HEADER_MISSING', message: 'Tenant ID required' });
    }

    const payload = {
      user_id: req.body.user_id,
      product_ids: req.body.product_ids,
      quantities: req.body.quantities,
      customer_note: req.body.customer_note
    };

    const order = await orderService.createOrder(tenantId, payload);
    // Fire-and-forget notification; never break order creation
    notifyOrderCreated(tenantId, order).catch((err) => console.error('notifyOrderCreated failed:', err));
    res.status(201).json(order);
  } catch (err: any) {
    console.error('Create order error:', err);
    const status = err.status || 500;
    res.status(status).json({ error: err.message || 'Failed to create order' });
  }
});

// PUT /api/v1/orders/:id/status - Update order status
router.put('/:id/status', async (req: Request, res: Response) => {
  try {
    const tenantId = req.tenantId;
    if (!tenantId) {
      return res.status(400).json({ error: 'TENANT_HEADER_MISSING', message: 'Tenant ID required' });
    }

    const { status } = req.body;
    const order = await orderService.updateOrderStatus(tenantId, req.params.id, status);
    res.json(order);
  } catch (err: any) {
    const status = err.status || 500;
    res.status(status).json({ error: err.message || 'Failed to update order status' });
  }
});

// PATCH /api/v1/orders/:id/status - Update order status (alternative HTTP method)
router.patch('/:id/status', async (req: Request, res: Response) => {
  try {
    const tenantId = req.tenantId;
    if (!tenantId) {
      return res.status(400).json({ error: 'TENANT_HEADER_MISSING', message: 'Tenant ID required' });
    }

    const { status } = req.body;
    const order = await orderService.updateOrderStatus(tenantId, req.params.id, status);
    res.json(order);
  } catch (err: any) {
    const status = err.status || 500;
    res.status(status).json({ error: err.message || 'Failed to update order status' });
  }
});

export default router;