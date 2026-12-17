import { Router, Request, Response } from 'express';
import pool from '../db/pool.js';
import { validateUUID, validateUUIDorSlug } from '../middleware/uuidValidator.js';

const router = Router();

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ALLOWED_PLANS = new Set(['free', 'starter', 'pro', 'enterprise']);

const isPlainObject = (val: unknown): val is Record<string, unknown> =>
  typeof val === 'object' && val !== null && !Array.isArray(val);

// POST /api/v1/tenants - Create a new store/tenant
router.post('/', validateUUID, async (req: Request, res: Response) => {
  try {
    const {
      name,
      slug,
      owner_telegram_id,
      plan = 'free',
      settings_json = {},
    } = req.body ?? {};

    if (typeof name !== 'string' || !name.trim() || !slug || owner_telegram_id === undefined) {
      return res.status(400).json({
        error: 'MISSING_REQUIRED_FIELDS',
        message: 'name, slug, and owner_telegram_id are required',
      });
    }

    const normalizedSlug = typeof slug === 'string' ? slug.trim().toLowerCase() : '';
    if (!SLUG_REGEX.test(normalizedSlug) || normalizedSlug.length > 100) {
      return res.status(400).json({
        error: 'INVALID_SLUG',
        message: 'slug must contain lowercase letters, numbers, and hyphens (max 100 chars)',
      });
    }

    const ownerIdNum = Number(owner_telegram_id);
    if (!Number.isSafeInteger(ownerIdNum) || ownerIdNum <= 0) {
      return res.status(400).json({
        error: 'INVALID_OWNER_TELEGRAM_ID',
        message: 'owner_telegram_id must be a positive integer',
      });
    }

    if (typeof plan !== 'string' || !ALLOWED_PLANS.has(plan)) {
      return res.status(400).json({
        error: 'INVALID_PLAN',
        message: `plan must be one of: ${Array.from(ALLOWED_PLANS).join(', ')}`,
      });
    }

    if (!isPlainObject(settings_json)) {
      return res.status(400).json({
        error: 'INVALID_SETTINGS_JSON',
        message: 'settings_json must be a JSON object',
      });
    }

    const { rows: existing } = await pool.query(
      'SELECT id FROM tenants WHERE slug = $1',
      [normalizedSlug]
    );

    if (existing.length > 0) {
      return res.status(409).json({
        error: 'TENANT_SLUG_EXISTS',
        message: 'A tenant with this slug already exists',
      });
    }

    const { rows } = await pool.query(
      `INSERT INTO tenants (slug, name, owner_telegram_id, plan, settings_json)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       RETURNING id, slug, name, plan, status, settings_json, created_at, updated_at`,
      [normalizedSlug, name.trim(), ownerIdNum, plan, JSON.stringify(settings_json)]
    );

    return res.status(201).json({
      data: rows[0],
      message: 'Tenant created successfully',
    });
  } catch (err: any) {
    if (err?.code === '23505') {
      return res.status(409).json({
        error: 'TENANT_SLUG_EXISTS',
        message: 'A tenant with this slug already exists',
      });
    }

    console.error('Create tenant error:', err);
    return res.status(500).json({
      error: 'Failed to create tenant',
      message: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
    });
  }
});

// GET /api/v1/tenants/:slugOrId - Fetch store info by UUID or slug
router.get('/:slugOrId', validateUUIDorSlug, async (req: Request, res: Response) => {
  try {
    const slugOrId = String(req.params.slugOrId || '').trim();
    const isUuid = UUID_REGEX.test(slugOrId);

    const { rows: bySlug } = await pool.query(
      'SELECT id, slug, name, plan, status, settings_json, created_at, updated_at FROM tenants WHERE slug = $1',
      [slugOrId.toLowerCase()]
    );

    let tenant = bySlug[0];

    if (!tenant && isUuid) {
      const { rows: byId } = await pool.query(
        'SELECT id, slug, name, plan, status, settings_json, created_at, updated_at FROM tenants WHERE id = $1',
        [slugOrId]
      );
      tenant = byId[0];
    }

    if (!tenant) {
      return res.status(404).json({
        error: 'TENANT_NOT_FOUND',
        message: 'Tenant not found with the given slug or ID',
      });
    }

    return res.json({
      data: tenant,
    });
  } catch (err: any) {
    console.error('Fetch tenant error:', err);
    return res.status(500).json({
      error: 'Failed to fetch tenant',
      message: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
    });
  }
});

export default router;
