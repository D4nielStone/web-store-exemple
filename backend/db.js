import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const here = path.dirname(fileURLToPath(import.meta.url));
export const dist = path.resolve(here, '../storefront/dist');
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });

export async function initialize(client = pool) {
  await client.query('BEGIN');
  try {
    await client.query('SELECT pg_advisory_xact_lock(721563720)');
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY)');
    const files = (await fs.readdir(path.join(here, 'migrations'))).filter((name) => name.endsWith('.sql')).sort();
    for (const name of files) {
      const exists = await client.query('SELECT 1 FROM schema_migrations WHERE version=$1', [name]);
      if (!exists.rowCount) {
        await client.query(await fs.readFile(path.join(here, 'migrations', name), 'utf8'));
        await client.query('INSERT INTO schema_migrations VALUES ($1)', [name]);
      }
    }
    const seed = 'seed_001_catalog';
    const seeded = await client.query('SELECT 1 FROM schema_migrations WHERE version=$1', [seed]);
    if (!seeded.rowCount) {
      await client.query("INSERT INTO markets VALUES ('US','USD'), ('BR','BRL') ON CONFLICT DO NOTHING");
      const catalog = JSON.parse(await fs.readFile(path.join(dist, 'catalog.json'), 'utf8'));
      const brazil = JSON.parse(await fs.readFile(path.join(dist, 'market_seed.json'), 'utf8'));
      for (const [index, book] of catalog.books.entries()) {
        const [ptTitle, ptDescription, brPrice] = brazil[book.id];
        await client.query('INSERT INTO books VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [book.id, book.author, book.genre, index]);
        for (const [lang, title, description] of [['en', book.title, book.description], ['pt-BR', ptTitle, ptDescription]]) {
          await client.query('INSERT INTO book_translations VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [book.id, lang, title, description]);
        }
        for (const [country, cents] of [['US', book.cents], ['BR', brPrice]]) {
          if (cents !== null) await client.query('INSERT INTO offers VALUES ($1,$2,$3,12) ON CONFLICT DO NOTHING', [country, book.id, cents]);
        }
      }
      await client.query('INSERT INTO schema_migrations VALUES ($1)', [seed]);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  initialize().then(() => pool.end()).catch(async (error) => { console.error(error); await pool.end(); process.exitCode = 1; });
}
