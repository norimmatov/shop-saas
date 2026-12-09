import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import pool from './pool.js';

dotenv.config();

async function migrate() {
  const client = await pool.connect();
  try {
    await client.query('CREATE TABLE IF NOT EXISTS migrations (id SERIAL PRIMARY KEY, name VARCHAR(255) NOT NULL, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)');

    const migrationDir = path.join(__dirname, '../../../database/migrations');
    const files = fs.readdirSync(migrationDir).sort();

    for (const file of files) {
      if (!file.endsWith('.sql')) continue;

      const res = await client.query('SELECT 1 FROM migrations WHERE name = $1', [file]);
      if (res.rowCount === 0) {
        console.log(`Applying migration: ${file}`);
        const sql = fs.readFileSync(path.join(migrationDir, file), 'utf8');
        await client.query('BEGIN');
        await client.query(sql);
        await client.query('INSERT INTO migrations (name) VALUES ($1)', [file]);
        await client.query('COMMIT');
        console.log(`Applied: ${file}`);
      }
    }
  } catch (err) {
    console.error('Migration failed', err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

migrate();

