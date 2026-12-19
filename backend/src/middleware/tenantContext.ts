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

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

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

export type TenantResolver = (identifier: {
  id?: string;
  slug?: string;
}) => Promise<TenantLookup | null>;

export const createTenantContextMiddleware = (resolveTenant?: TenantResolver) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (req.path === '/health' || req.path === '/api/v1/health') {
      return next();
    }

    const rawId =
      getFirstString(req.headers['x-tenant-id']) ??
      getFirstString(req.query.tenant_id);
    const rawSlug = getFirstString(req.headers['x-tenant-slug']) ??
      getFirstString(req.query.tenant_slug);
    const normalizedSlug = rawSlug ? rawSlug.toLowerCase() : undefined;

    if (!rawId && !normalizedSlug) {
      return res.status(400).json({
        error: 'TENANT_CONTEXT_MISSING',
        message:
          'X-Tenant-ID / X-Tenant-Slug header or tenant_id / tenant_slug query parameter is required.',
      });
    }

    if (rawId && !isValidUuid(rawId)) {
      return res.status(400).json({
        error: 'INVALID_TENANT_ID',
        message: 'Tenant ID must be a valid UUID.',
      });
    }

    if (normalizedSlug && !SLUG_REGEX.test(normalizedSlug)) {
      return res.status(400).json({
        error: 'INVALID_TENANT_SLUG',
        message: 'Tenant slug must contain lowercase letters, numbers, and hyphens.',
      });
    }

    if (!resolveTenant && !rawId) {
      return res.status(500).json({
        error: 'TENANT_RESOLVER_NOT_CONFIGURED',
        message: 'Tenant resolver is required to resolve tenant_slug to UUID.',
      });
    }

    if (resolveTenant) {
      try {
        const tenant = await resolveTenant({ id: rawId, slug: normalizedSlug });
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
        if (rawId && tenant.id !== rawId) {
          return res.status(400).json({
            error: 'TENANT_MISMATCH',
            message: 'Tenant ID and slug do not match the same tenant.',
          });
        }

        req.tenantId = tenant.id;
        req.tenantSlug = tenant.slug ?? normalizedSlug;
        res.setHeader('X-Tenant-ID', tenant.id);
        return next();
      } catch (err) {
        return next(err);
      }
    }

    req.tenantId = rawId;
    req.tenantSlug = normalizedSlug;
    if (rawId) {
      res.setHeader('X-Tenant-ID', rawId);
    }
    return next();
  };
};
