import { connectDatabase } from '../db/connection.mjs';
import { migrate } from '../db/migrate.mjs';

if (process.env.DATABASE_URL) {
  throw new Error('このコマンドは旧ローカル検証専用です。Supabaseへの適用は公式CLIのdb pushを使用してください。');
}
const db = await connectDatabase();
try {
  const applied = await migrate(db);
  console.log(applied.length ? `DB更新完了: ${applied.join(', ')}` : 'DBは最新です。');
} finally {
  await db.close();
}
