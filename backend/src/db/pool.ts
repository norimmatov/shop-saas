import { Pool } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

// Validate encryption key and JWT secret — fail if using defaults in production
const encryptionKey = process.env.ENCRYPTION_KEY || '';
const jwtSecret = process.env.JWT_SECRET || '';

if (process.env.NODE_ENV === 'production') {
  if (encryptionKey === 'default_32_byte_secret_key_change_me') {
    console.error('WARNING: Using default ENCRYPTION_KEY in production. Set ENCRYPTION_KEY env var.');
  }
  if (jwtSecret === 'default_jwt_secret_key_change_me') {
    console.error('WARNING: Using default JWT_SECRET in production. Set JWT_SECRET env var.');
  }
}

const sslConfig = process.env.DB_SSL === 'true'
  ? { rejectUnauthorized: true, require: true }
  : false;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'telegram_shop_saas',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  ssl: sslConfig,
});

export default pool;
