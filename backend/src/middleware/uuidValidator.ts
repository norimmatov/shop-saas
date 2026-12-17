import { Request, Response, NextFunction } from 'express';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/i;

export const isValidUUID = (value: unknown): value is string =>
  typeof value === 'string' && UUID_REGEX.test(value.trim());

const extractSingleValue = (raw: unknown): string | undefined => {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (Array.isArray(raw) && typeof raw[0] === 'string') {
    const trimmed = raw[0].trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  return undefined;
};

export const validateUUID = (req: Request, res: Response, next: NextFunction) => {
  const candidates: Array<{ field: string; value: unknown }> = [
    { field: 'params.id', value: req.params.id },
    { field: 'params.productId', value: req.params.productId },
    { field: 'params.orderId', value: req.params.orderId },
    { field: 'query.tenant_id', value: req.query.tenant_id },
    { field: 'query.user_id', value: req.query.user_id },
    { field: 'query.product_id', value: req.query.product_id },
    { field: 'query.order_id', value: req.query.order_id },
    { field: 'body.user_id', value: req.body?.user_id },
    { field: 'body.tenantId', value: req.body?.tenantId },
    { field: 'body.tenant_id', value: req.body?.tenant_id },
  ];

  for (const { field, value } of candidates) {
    const strVal = extractSingleValue(value);
    if (strVal !== undefined && !UUID_REGEX.test(strVal)) {
      return res.status(400).json({
        error: 'INVALID_UUID_FORMAT',
        message: `The value for ${field} must be a valid UUID. Received: ${strVal.slice(0, 50)}`,
      });
    }
  }

  return next();
};

export const validateUUIDorSlug = (req: Request, res: Response, next: NextFunction) => {
  const slugOrId = extractSingleValue(req.params.slugOrId);

  if (req.params.slugOrId !== undefined) {
    if (!slugOrId || slugOrId.length > 100) {
      return res.status(400).json({
        error: 'INVALID_SLUG_OR_ID',
        message: 'Parameter slugOrId must be a non-empty string with max 100 characters',
      });
    }

    if (!UUID_REGEX.test(slugOrId) && !SLUG_REGEX.test(slugOrId)) {
      return res.status(400).json({
        error: 'INVALID_SLUG_OR_ID',
        message: 'Parameter slugOrId must be a valid UUID or slug (letters, numbers, hyphens)',
      });
    }
  }

  return next();
};
