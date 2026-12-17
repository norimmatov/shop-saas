import { Pool, PoolConfig } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const nodeEnv = process.env.NODE_ENV || 'development';
const encryptionKey = (process.env.ENCRYPTION_KEY || '').trim();
const jwtSecret = (process.env.JWT_SECRET || '').trim();

if (nodeEnv === 'production') {
  const invalidEncryption =
    !encryptionKey || encryptionKey === 'default_32_byte_secret_key_change_me';
  const invalidJwt =
    !jwtSecret || jwtSecret === 'default_jwt_secret_key_change_me';

  if (invalidEncryption) {
    throw new Error('Invalid or missing ENCRYPTION_KEY in production environment');
  }
  if (invalidJwt) {
    throw new Error('Invalid or missing JWT_SECRET in production environment');
  }
}

const useSsl = process.env.DB_SSL === 'true';
const rejectUnauthorized = process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false';

const sslConfig: PoolConfig['ssl'] = useSsl
  ? { rejectUnauthorized }
  : false;

const parsedPort = Number.parseInt(process.env.DB_PORT || '5432', 10);
const dbPort = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 5432;

const poolConfig: PoolConfig = process.env.DATABASE_URL
  ? {
      connectionString: process.env.DATABASE_URL,
      ssl: sslConfig,
    }
  : {
      host: process.env.DB_HOST || 'localhost',
      port: dbPort,
      database: process.env.DB_NAME || 'telegram_shop_saas',
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD || 'postgres',
      ssl: sslConfig,
    };

const pool = new Pool(poolConfig);

pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL pool error:', err);
});

export default pool;
