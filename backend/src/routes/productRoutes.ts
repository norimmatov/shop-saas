import path from 'path';
import { Router, Request, Response } from 'express';
import multer from 'multer';
import * as productService from '../services/productService.js';
import * as catalogImportService from '../services/catalogImportService.js';
import { validateUUID } from '../middleware/uuidValidator.js';

const router = Router();

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set(['.csv', '.xlsx', '.xls']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
});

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

const sendError = (
  res: Response,
  err: unknown,
  fallbackError: string,
  defaultStatus = 500
) => {
  const anyErr = err as { status?: number; message?: string };
  const status =
    typeof anyErr?.status === 'number' && anyErr.status >= 400 && anyErr.status < 600
      ? anyErr.status
      : defaultStatus;

  const isProd = process.env.NODE_ENV === 'production';
  const message =
    status >= 500 && isProd
      ? 'Internal server error'
      : anyErr?.message || fallbackError;

  return res.status(status).json({
    error: status >= 500 && isProd ? fallbackError : anyErr?.message || fallbackError,
    message,
  });
};

router.get('/', async (req: Request, res: Response) => {
  try {
    const tenantId = requireTenantId(req, res);
    if (!tenantId) return;

    const products = await productService.listProducts(tenantId, req.query as any);
    return res.json(products);
  } catch (err) {
    console.error('List products error:', err);
    return sendError(res, err, 'Failed to fetch products', 500);
  }
});

router.post('/import', upload.single('file'), async (req: Request, res: Response) => {
  try {
    const tenantId = requireTenantId(req, res);
    if (!tenantId) return;

    if (!req.file) {
      return res.status(400).json({
        error: 'FILE_MISSING',
        message: 'Please upload a CSV or Excel file',
      });
    }

    if (req.file.size > MAX_FILE_SIZE_BYTES) {
      return res.status(400).json({
        error: 'FILE_TOO_LARGE',
        message: 'File size must not exceed 5MB',
      });
    }

    const ext = path.extname(req.file.originalname || '').toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return res.status(400).json({
        error: 'INVALID_FILE_TYPE',
        message: 'Only CSV and Excel files are allowed',
      });
    }

    const result = await catalogImportService.importCatalogFromBuffer(
      tenantId,
      req.file.buffer,
      ext
    );
    return res.json(result);
  } catch (err) {
    console.error('Import error:', err);
    return sendError(res, err, 'Failed to import catalog', 500);
  }
});

router.get('/:id', validateUUID, async (req: Request, res: Response) => {
  try {
    const tenantId = requireTenantId(req, res);
    if (!tenantId) return;

    const product = await productService.getProductById(tenantId, req.params.id);
    if (!product) {
      return res.status(404).json({ error: 'Product not found' });
    }
    return res.json(product);
  } catch (err) {
    console.error('Get product error:', err);
    return sendError(res, err, 'Failed to fetch product', 500);
  }
});

router.post('/', validateUUID, async (req: Request, res: Response) => {
  try {
    const tenantId = requireTenantId(req, res);
    if (!tenantId) return;

    const product = await productService.createProduct(tenantId, req.body);
    return res.status(201).json(product);
  } catch (err) {
    console.error('Create product error:', err);
    return sendError(res, err, 'Failed to create product', 400);
  }
});

router.put('/:id', validateUUID, async (req: Request, res: Response) => {
  try {
    const tenantId = requireTenantId(req, res);
    if (!tenantId) return;

    const product = await productService.updateProduct(tenantId, req.params.id, req.body);
    if (!product) {
      return res.status(404).json({ error: 'Product not found' });
    }
    return res.json(product);
  } catch (err) {
    console.error('Update product error:', err);
    return sendError(res, err, 'Failed to update product', 400);
  }
});

router.delete('/:id', validateUUID, async (req: Request, res: Response) => {
  try {
    const tenantId = requireTenantId(req, res);
    if (!tenantId) return;

    const deleted = await productService.deleteProduct(tenantId, req.params.id);
    if (deleted === false || deleted === null) {
      return res.status(404).json({ error: 'Product not found' });
    }
    return res.status(204).send();
  } catch (err) {
    console.error('Delete product error:', err);
    return sendError(res, err, 'Failed to delete product', 500);
  }
});

export default router;
