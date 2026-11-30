import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';

export async function connectDatabase() {
  if (process.env.DATABASE_URL) {
    const { Client } = await import('pg');
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    return { query: (sql, values) => client.query(sql, values), close: () => client.end() };
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const dataDir = fileURLToPath(new URL('../.data/postgres/', import.meta.url));
  await mkdir(dataDir, { recursive: true });
  const db = new PGlite(dataDir);
  await db.waitReady;
  return { query: (sql, values) => values ? db.query(sql, values) : db.exec(sql), close: () => db.close() };
}
