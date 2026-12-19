import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { config } from './config/index.js';
import pool from './db/pool.js';
import tenantRoutes from './routes/tenantRoutes.js';
import { createTenantContextMiddleware } from './middleware/tenantContext.js';
import productRoutes from './routes/productRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import { initBot, startBot, stopBot } from './bot/botService.js';
import { attachTelegramUser } from './middleware/telegramAuth.js';

const app = express();

const allowedOrigins = config.frontendUrl
  ? config.frontendUrl === 'http://localhost:3000'
    ? ['http://localhost:3000', 'http://localhost:3001']
    : [config.frontendUrl]
  : [];

app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; frame-ancestors 'none'"
  );
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.removeHeader('X-Powered-By');
  next();
});

app.use(
  cors({
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: [
      'Content-Type',
      'X-Tenant-ID',
      'X-Tenant-Slug',
      'X-Telegram-Init-Data',
      'Authorization',
    ],
    credentials: true,
    maxAge: 86400,
  })
);

app.use(express.json({ limit: '100kb' }));

// Global (module-level) in-memory rate limit store with periodic cleanup
const rateLimitStore = new Map<string, { count: number; timestamp: number }>();
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 100;

const cleanupInterval = setInterval(() => {
  const cutoff = Date.now() - RATE_LIMIT_WINDOW_MS;
  for (const [key, entry] of rateLimitStore.entries()) {
    if (entry.timestamp <= cutoff) {
      rateLimitStore.delete(key);
    }
  }
}, RATE_LIMIT_WINDOW_MS);
cleanupInterval.unref?.();

const rateLimitMiddleware = (req: Request, res: Response, next: NextFunction) => {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const key = `rate_limit_${ip}`;
  const entry = rateLimitStore.get(key);

  if (!entry || now - entry.timestamp > RATE_LIMIT_WINDOW_MS) {
    rateLimitStore.set(key, { count: 1, timestamp: now });
    return next();
  }

  if (entry.count >= RATE_LIMIT_MAX_REQUESTS) {
    return res.status(429).json({
      error: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests from this IP address. Please try again later.',
    });
  }

  entry.count += 1;
  return next();
};

const tenantContextMiddleware = createTenantContextMiddleware(async ({ id, slug }) => {
  if (id) {
    const { rows } = await pool.query<{ id: string; slug: string; status: string }>(
      'SELECT id, slug, status FROM tenants WHERE id = $1 LIMIT 1',
      [id]
    );
    const tenant = rows[0];
    return tenant
      ? { id: tenant.id, slug: tenant.slug, isActive: tenant.status === 'active' }
      : null;
  }

  if (slug) {
    const { rows } = await pool.query<{ id: string; slug: string; status: string }>(
      'SELECT id, slug, status FROM tenants WHERE slug = $1 LIMIT 1',
      [slug]
    );
    const tenant = rows[0];
    return tenant
      ? { id: tenant.id, slug: tenant.slug, isActive: tenant.status === 'active' }
      : null;
  }

  return null;
});

app.get('/health', (req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'telegram-shop-saas-backend', timestamp: new Date() });
});

app.use('/api/v1', rateLimitMiddleware);
app.use('/api/v1', attachTelegramUser({ skipPaths: ['/health'] }));

// Tenant routes do not require an existing X-Tenant-ID header
app.use('/api/v1/tenants', tenantRoutes);

// Tenant-scoped routes require a valid tenant context
app.use('/api/v1/products', tenantContextMiddleware, productRoutes);
app.use('/api/v1/orders', tenantContextMiddleware, orderRoutes);

const server = app.listen(config.port, async () => {
  console.log(`Server running on port ${config.port} [${config.nodeEnv}]`);
  try {
    await initBot();
    await startBot();
  } catch (err) {
    console.error('Failed to start Telegram bot:', err);
  }
});

const shutdown = async () => {
  clearInterval(cleanupInterval);
  try {
    await stopBot();
  } finally {
    server.close(() => process.exit(0));
  }
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

export default app;
