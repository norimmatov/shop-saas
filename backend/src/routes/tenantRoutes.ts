import { Router, Request, Response } from 'express';
import pool from '../db/pool.js';
import { validateUUID, validateUUIDorSlug } from '../middleware/uuidValidator.js';

const router = Router();

// POST /api/v1/tenants - Create a new store/tenant
// Validates UUID format for body fields before processing
router.post('/', validateUUID, async (req: Request, res: Response) => {
  try {
    const { name, slug, owner_telegram_id, plan = 'free', settings_json = {} } = req.body;

    if (!name || !slug || !owner_telegram_id) {
      return res.status(400).json({
        error: 'MISSING_REQUIRED_FIELDS',
        message: 'name, slug, and owner_telegram_id are required'
      });
    }

    // Check if tenant with this slug already exists
    const { rows: existing } = await pool.query(
      'SELECT id FROM tenants WHERE slug = $1',
      [slug]
    );

    if (existing.length > 0) {
      return res.status(409).json({
        error: 'TENANT_SLUG_EXISTS',
        message: 'A tenant with this slug already exists'
      });
    }

    const { rows } = await pool.query(
      `INSERT INTO tenants (slug, name, owner_telegram_id, plan, settings_json)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       RETURNING id, slug, name, plan, status, settings_json, created_at, updated_at`,
      [slug, name, owner_telegram_id, plan, settings_json]
    );

    res.status(201).json({
      data: rows[0],
      message: 'Tenant created successfully'
    });
  } catch (err: any) {
    console.error('Create tenant error:', err);
    res.status(500).json({
      error: 'Failed to create tenant',
      message: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message
    });
  }
});

// GET /api/v1/tenants/:slugOrId - Fetch store info by UUID or slug
router.get('/:slugOrId', validateUUIDorSlug, async (req: Request, res: Response) => {
  try {
    const { slugOrId } = req.params;

    // Try to find by slug first, then by UUID
    let tenant;

    const { rows: bySlug } = await pool.query(
      'SELECT id, slug, name, plan, status, settings_json, created_at, updated_at FROM tenants WHERE slug = $1',
      [slugOrId]
    );

    if (bySlug.length > 0) {
      tenant = bySlug[0];
    } else {
      // Try by UUID
      const { rows: byId } = await pool.query(
        'SELECT id, slug, name, plan, status, settings_json, created_at, updated_at FROM tenants WHERE id = $1',
        [slugOrId]
      );

      if (byId.length > 0) {
        tenant = byId[0];
      }
    }

    if (!tenant) {
      return res.status(404).json({
        error: 'TENANT_NOT_FOUND',
        message: 'Tenant not found with the given slug or ID'
      });
    }

    res.json({
      data: tenant
    });
  } catch (err: any) {
    console.error('Fetch tenant error:', err);
    res.status(500).json({
      error: 'Failed to fetch tenant',
      message: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message
    });
  }
});

export default router;