import { mkdir, readFile, writeFile } from 'node:fs/promises';

// Preserve the already-applied local SQL; Supabase gets byte-identical baseline files.
const mappings = [
  ['001_initial.sql', '20261102184323_initial.sql'],
  ['002_rules.sql', '20261102184332_rules.sql'],
];
await mkdir(new URL('../supabase/migrations/', import.meta.url), { recursive: true });
for (const [source, destination] of mappings) {
  const sql = await readFile(new URL(`../db/migrations/${source}`, import.meta.url), 'utf8');
  const target = new URL(`../supabase/migrations/${destination}`, import.meta.url);
  if (process.argv.includes('--check')) {
    if (await readFile(target, 'utf8') !== sql) throw new Error(`Baseline mismatch: ${destination}`);
  } else {
    await writeFile(target, sql);
  }
}
console.log('Supabaseの初期SQLと既存DB設計の一致を確認しました。');
