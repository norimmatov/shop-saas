import { Router, Request, Response } from 'express';
import multer from 'multer';
import * as productService from '../services/productService.js';
import * as catalogImportService from '../services/catalogImportService.js';
import { validateUUID } from '../middleware/uuidValidator.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage() });

router.get('/', async (req: Request, res: Response) => {
  try {
    const tenantId = req.tenantId;
    if (!tenantId) {
      return res.status(400).json({ error: 'TENANT_HEADER_MISSING', message: 'Tenant ID required' });
    }
    const products = await productService.listProducts(tenantId, req.query as any);
    res.json(products);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch products', message: process.env.NODE_ENV === 'production' ? 'Internal server error' : (err as Error).message });
  }
});

router.post('/import', upload.single('file'), async (req: Request, res: Response) => {
  try {
    const tenantId = req.tenantId;
    if (!tenantId) {
      return res.status(400).json({ error: 'TENANT_HEADER_MISSING', message: 'Tenant ID required' });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'FILE_MISSING', message: 'Please upload a CSV or Excel file' });
    }

    // Validate file size (max 5MB)
    if (req.file.size > 5 * 1024 * 1024) {
      return res.status(400).json({ error: 'FILE_TOO_LARGE', message: 'File size must not exceed 5MB' });
    }

    // Validate file extension
    const allowedExtensions = ['.csv', '.xlsx', '.xls'];
    const filename = req.file.originalname || '';
    const ext = filename.substring(filename.lastIndexOf('.')).toLowerCase();
    if (!allowedExtensions.includes(ext)) {
      return res.status(400).json({ error: 'INVALID_FILE_TYPE', message: 'Only CSV and Excel files are allowed' });
    }

    const result = await catalogImportService.importCatalogFromBuffer(tenantId, req.file.buffer);
    res.json(result);
  } catch (err: any) {
    console.error('Import error:', err);
    res.status(500).json({ error: 'Failed to import catalog', message: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message });
  }
});

router.get('/:id', validateUUID, async (req: Request, res: Response) => {
  try {
    const tenantId = req.tenantId;
    if (!tenantId) {
      return res.status(400).json({ error: 'TENANT_HEADER_MISSING', message: 'Tenant ID required' });
    }
    const product = await productService.getProductById(tenantId, req.params.id);
    if (!product) return res.status(404).json({ error: 'Product not found' });
    res.json(product);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch product', message: process.env.NODE_ENV === 'production' ? 'Internal server error' : (err as Error).message });
  }
});

router.post('/', validateUUID, async (req: Request, res: Response) => {
  try {
    const tenantId = req.tenantId;
    if (!tenantId) {
      return res.status(400).json({ error: 'TENANT_HEADER_MISSING', message: 'Tenant ID required' });
    }
    const product = await productService.createProduct(tenantId, req.body);
    res.status(201).json(product);
  } catch (err: any) {
    console.error('Create product error:', err);
    res.status(400).json({ error: 'Failed to create product', message: process.env.NODE_ENV === 'production' ? 'Invalid input data' : err.message });
  }
});

router.put('/:id', validateUUID, async (req: Request, res: Response) => {
  try {
    const tenantId = req.tenantId;
    if (!tenantId) {
      return res.status(400).json({ error: 'TENANT_HEADER_MISSING', message: 'Tenant ID required' });
    }
    const product = await productService.updateProduct(tenantId, req.params.id, req.body);
    if (!product) return res.status(404).json({ error: 'Product not found' });
    res.json(product);
  } catch (err: any) {
    console.error('Update product error:', err);
    res.status(400).json({ error: 'Failed to update product', message: process.env.NODE_ENV === 'production' ? 'Invalid input data' : err.message });
  }
});

router.delete('/:id', validateUUID, async (req: Request, res: Response) => {
  try {
    const tenantId = req.tenantId;
    if (!tenantId) {
      return res.status(400).json({ error: 'TENANT_HEADER_MISSING', message: 'Tenant ID required' });
    }
    await productService.deleteProduct(tenantId, req.params.id);
    res.status(204).send();
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete product', message: process.env.NODE_ENV === 'production' ? 'Internal server error' : (err as Error).message });
  }
});

export default router;