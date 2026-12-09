import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { config } from './config/index.js';
import tenantRoutes from './routes/tenantRoutes.js';
import { tenantContextMiddleware } from './middleware/tenantContext.js';
import productRoutes from './routes/productRoutes.js';
import orderRoutes from './routes/orderRoutes.js';
import { initBot, startBot, stopBot } from './bot/botService.js';
import { attachTelegramUser } from './middleware/telegramAuth.js';

const app = express();

// CORS configuration: use FRONTEND_URL in production, restrict origins
const allowedOrigins = config.frontendUrl
  ? config.frontendUrl === 'http://localhost:3000'
    ? ['http://localhost:3000', 'http://localhost:3001']
    : [config.frontendUrl]
  : [];

// Custom security headers implementation
app.use((req: Request, res: Response, next: NextFunction) => {
  // Content Security Policy
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; frame-ancestors 'none'");

  // HTTP Strict Transport Security
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');

  // XSS Protection
  res.setHeader('X-XSS-Protection', '1; mode=block');

  // MIME Sniffing Prevention
  res.setHeader('X-Content-Type-Options', 'nosniff');

  // Frame Busting
  res.setHeader('X-Frame-Options', 'DENY');

  // Referrer Policy
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  // Remove Powered-By header
  res.removeHeader('X-Powered-By');

  next();
});

// CORS configuration
app.use(cors({
  origin: allowedOrigins,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'X-Tenant-ID', 'X-Telegram-Init-Data'],
  credentials: true,
  maxAge: 86400,
}));

// JSON body size limit - 100kb for regular JSON payloads
app.use(express.json({ limit: '100kb' }));

// Health Check — no tenant initData required
app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'telegram-shop-saas-backend', timestamp: new Date() });
});

// Soft Telegram initData attachment — parses user info when initData is provided,
// but does not break local development when omitted. Controlled by ENFORCE_TELEGRAM_AUTH flag.
// When ENFORCE_TELEGRAM_AUTH=true, validates initData and requires it.
// When false/unset, falls through gracefully for local development.
app.use('/api/v1', attachTelegramUser({ skipPaths: ['/health'] }));

// Tenant Scoped Middleware for API v1 - applied AFTER tenant routes so that
// tenant creation/listing can occur without an existing tenant context
// This is mounted after attachTelegramUser so it can rely on req.tenantId being set
// when initData was provided, but still works for routes that use X-Tenant-ID header.
app.use('/api/v1', tenantContextMiddleware);

// Lightweight in-memory rate limiting for /api/ routes
// Limits to 100 requests per minute per IP address
const rateLimitMiddleware = (req: Request, res: Response, next: NextFunction) => {
  // Extract IP address from various possible sources
  let ip = req.ip;
  if (!ip) {
    ip = req.connection?.remoteAddress || req.socket?.remoteAddress || 'unknown';
  }

  const now = Date.now();
  const windowMs = 60 * 1000; // 1 minute
  const maxRequests = 100;

  // Use a local store instead of global to avoid type issues
  const rateLimitStore = (req as any).rateLimitStore || new Map<string, { count: number; timestamp: number }>();
  (req as any).rateLimitStore = rateLimitStore;

  const key = `rate_limit_${ip}`;
  const entry = rateLimitStore.get(key);

  if (entry) {
    // Reset counter if window has passed
    if (now - entry.timestamp > windowMs) {
      rateLimitStore.set(key, { count: 1, timestamp: now });
    } else if (entry.count >= maxRequests) {
      return res.status(429).json({
        error: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many requests from this IP address. Please try again later.'
      });
    } else {
      // Increment counter
      rateLimitStore.set(key, { count: entry.count + 1, timestamp: entry.timestamp });
    }
  } else {
    // Create new entry
    rateLimitStore.set(key, { count: 1, timestamp: now });
  }

  next();
};

// Apply rate limiting to all /api/v1 routes
app.use('/api/v1', rateLimitMiddleware);

app.use('/api/v1/products', productRoutes);
app.use('/api/v1/orders', orderRoutes);

const server = app.listen(config.port, () => {
  console.log(`Server running on port ${config.port} [${config.nodeEnv}]`);
  initBot();
  startBot();
});

const shutdown = async () => {
  await stopBot();
  server.close(() => process.exit(0));
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

export default app;