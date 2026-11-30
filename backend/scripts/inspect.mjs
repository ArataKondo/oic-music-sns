import { connectDatabase } from '../db/connection.mjs';

const db = await connectDatabase();
try {
  const { rows } = await db.query(`SELECT table_name FROM information_schema.tables
    WHERE table_schema = 'app' ORDER BY table_name`, []);
  console.table(rows);
} finally {
  await db.close();
}
