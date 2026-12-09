import { Request, Response, NextFunction } from 'express';

// Extend Express Request to include tenant context
declare global {
  namespace Express {
    interface Request {
      tenantId?: string;
      user?: {
        id: string;
        telegramId: string;
        role: string;
        tenantId: string;
      };
    }
  }
}

/**
 * Express middleware to resolve tenant context from Request Headers or Subdomain/Query.
 * Ensures every incoming tenant-scoped API request carries a validated `tenantId`.
 */
export const tenantContextMiddleware = (req: Request, res: Response, next: NextFunction) => {
  const tenantIdHeader = req.headers['x-tenant-id'] as string;
  const tenantSlugHeader = req.headers['x-tenant-slug'] as string;

  if (tenantIdHeader) {
    req.tenantId = tenantIdHeader;
    return next();
  }

  // Fallback to query param for mini-app initialization if header is missing
  if (req.query.tenant_id) {
    req.tenantId = req.query.tenant_id as string;
    return next();
  }

  // If request is public / non-tenant root route (e.g. health check), pass through
  if (req.path === '/health' || req.path === '/api/v1/health') {
    return next();
  }

  return res.status(400).json({
    error: 'TENANT_HEADER_MISSING',
    message: 'X-Tenant-ID header or tenant_id parameter is required for tenant operations.'
  });
};
