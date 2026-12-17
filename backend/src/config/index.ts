import dotenv from 'dotenv';

dotenv.config();

const parsePort = (raw: string | undefined, fallback: number): number => {
  const parsed = Number.parseInt(raw || '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const nodeEnv = process.env.NODE_ENV || 'development';
const encryptionKey = process.env.ENCRYPTION_KEY?.trim() || undefined;
const jwtSecret = process.env.JWT_SECRET?.trim() || undefined;

if (nodeEnv === 'production') {
  if (!encryptionKey) {
    throw new Error('ENCRYPTION_KEY environment variable is required in production');
  }
  if (!jwtSecret) {
    throw new Error('JWT_SECRET environment variable is required in production');
  }
}

export const config = {
  port: parsePort(process.env.PORT, 5000),
  nodeEnv,
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: parsePort(process.env.DB_PORT, 5432),
    name: process.env.DB_NAME || 'telegram_shop_saas',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    ssl: process.env.DB_SSL === 'true',
  },
  security: {
    encryptionKey,
    jwtSecret,
  },
  telegram: {
    botToken: process.env.BOT_TOKEN?.trim() || '',
    masterBotToken: process.env.TELEGRAM_BOT_TOKEN?.trim() || '',
  },
};
