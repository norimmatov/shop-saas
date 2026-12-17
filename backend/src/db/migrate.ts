import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import pool from './pool.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveMigrationsDir(): string {
  const candidates = [
    path.resolve(__dirname, '../../../database/migrations'),
    path.resolve(__dirname, '../../database/migrations'),
    path.resolve(process.cwd(), 'database/migrations'),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
      return candidate;
    }
  }

  return candidates[0];
}

function compareMigrationFiles(a: string, b: string): number {
  const numA = Number.parseInt(a, 10);
  const numB = Number.parseInt(b, 10);

  if (Number.isFinite(numA) && Number.isFinite(numB) && numA !== numB) {
    return numA - numB;
  }

  return a.localeCompare(b);
}

async function migrate() {
  const client = await pool.connect();
  let inTransaction = false;
  let exitCode = 0;

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS migrations (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL UNIQUE,
        applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    const migrationDir = resolveMigrationsDir();
    const files = fs
      .readdirSync(migrationDir)
      .filter((file) => file.endsWith('.sql'))
      .sort(compareMigrationFiles);

    for (const file of files) {
      const res = await client.query('SELECT 1 FROM migrations WHERE name = $1', [file]);
      if ((res.rowCount ?? 0) === 0) {
        console.log(`Applying migration: ${file}`);
        const sql = fs.readFileSync(path.join(migrationDir, file), 'utf8');

        await client.query('BEGIN');
        inTransaction = true;
        await client.query(sql);
        await client.query('INSERT INTO migrations (name) VALUES ($1)', [file]);
        await client.query('COMMIT');
        inTransaction = false;

        console.log(`Applied: ${file}`);
      }
    }
  } catch (err) {
    exitCode = 1;
    if (inTransaction) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackErr) {
        console.error('Migration rollback failed', rollbackErr);
      }
    }
    console.error('Migration failed', err);
  } finally {
    client.release();
    try {
      await pool.end();
    } catch (poolErr) {
      console.error('Failed to close DB pool', poolErr);
      exitCode = 1;
    }
    if (exitCode !== 0) {
      process.exit(exitCode);
    }
  }
}

migrate();
