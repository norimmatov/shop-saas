import { Request, Response, NextFunction } from 'express';

// UUID v4 regex pattern (RFC 4122)
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]-[89ab][0-9a-f]-[0-9a-f]{12}$/i;

export const validateUUID = (req: Request, res: Response, next: NextFunction) => {
  const { params, query, body } = req;

  // Check common parameter sources for UUIDs
  const checkFields: string[] = [];

  // Route params that might be UUIDs
  if (params.id) checkFields.push('params.id');
  if (params.slugOrId) checkFields.push('params.slugOrId');
  if (params.productId) checkFields.push('params.productId');
  if (params.orderId) checkFields.push('params.orderId');

  // Query params that might be UUIDs
  if (query.tenant_id) checkFields.push('query.tenant_id');
  if (query.user_id) checkFields.push('query.user_id');
  if (query.product_id) checkFields.push('query.product_id');
  if (query.order_id) checkFields.push('query.order_id');

  // Body fields that might be UUIDs
  if (body.user_id) checkFields.push('body.user_id');
  if (body.tenantId) checkFields.push('body.tenantId');

  for (const field of checkFields) {
    const value = String(params[field] || query[field] || body[field] || '');
    if (value && !UUID_REGEX.test(value)) {
      return res.status(400).json({
        error: 'INVALID_UUID_FORMAT',
        message: `The value for ${field} must be a valid UUID v4. Received: ${value.substring(0, 50)}`,
      });
    }
  }

  next();
};

export const validateUUIDorSlug = (req: Request, res: Response, next: NextFunction) => {
  // For routes that accept either slug or UUID, validate format if it looks like a UUID
  if (req.params.slugOrId) {
    // If it matches UUID pattern, validate it's a proper UUID
    if (UUID_REGEX.test(req.params.slugOrId)) {
      return next(); // Valid UUID, proceed
    }
    // Otherwise, it should be a slug - validate it's not empty and has reasonable length
    if (!req.params.slugOrId || req.params.slugOrId.length > 100) {
      return res.status(400).json({
        error: 'INVALID_SLUG',
        message: 'Slug must be a non-empty string with max 100 characters',
      });
    }
  }
  next();
};
