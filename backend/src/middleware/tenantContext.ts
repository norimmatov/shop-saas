import { Request, Response, NextFunction } from 'express';

declare global {
  namespace Express {
    interface Request {
      tenantId?: string;
      tenantSlug?: string;
      user?: {
        id: string;
        telegramId: string;
        role: string;
        tenantId: string;
      };
    }
  }
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const isValidUuid = (value: string): boolean => UUID_REGEX.test(value);

const getFirstString = (val: unknown): string | undefined => {
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (Array.isArray(val) && typeof val[0] === 'string') {
    const trimmed = val[0].trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  return undefined;
};

export interface TenantLookup {
  id: string;
  slug?: string;
  isActive?: boolean;
}

export const createTenantContextMiddleware = (
  resolveTenant?: (identifier: { id?: string; slug?: string }) => Promise<TenantLookup | null>
) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (req.path === '/health' || req.path === '/api/v1/health') {
      return next();
    }

    const rawId =
      getFirstString(req.headers['x-tenant-id']) ??
      getFirstString(req.query.tenant_id);
    const rawSlug =
      getFirstString(req.headers['x-tenant-slug']) ??
      getFirstString(req.query.tenant_slug);

    if (!rawId && !rawSlug) {
      return res.status(400).json({
        error: 'TENANT_CONTEXT_MISSING',
        message: 'X-Tenant-ID / X-Tenant-Slug header or tenant_id query parameter is required.',
      });
    }

    if (rawId && !isValidUuid(rawId)) {
      return res.status(400).json({
        error: 'INVALID_TENANT_ID',
        message: 'Tenant ID must be a valid UUID.',
      });
    }

    if (resolveTenant) {
      try {
        const tenant = await resolveTenant({ id: rawId, slug: rawSlug });
        if (!tenant) {
          return res.status(404).json({
            error: 'TENANT_NOT_FOUND',
            message: 'Tenant not found.',
          });
        }
        if (tenant.isActive === false) {
          return res.status(403).json({
            error: 'TENANT_INACTIVE',
            message: 'Tenant is inactive.',
          });
        }
        req.tenantId = tenant.id;
        req.tenantSlug = tenant.slug ?? rawSlug;
        return next();
      } catch (err) {
        return next(err);
      }
    }

    if (rawId) {
      req.tenantId = rawId;
    }
    if (rawSlug) {
      req.tenantSlug = rawSlug;
    }

    return next();
  };
};

export const tenantContextMiddleware = createTenantContextMiddleware();
