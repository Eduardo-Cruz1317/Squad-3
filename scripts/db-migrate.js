import { readdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPool } from '../src/persistence/postgres/pool.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const migrationsDir = resolve(root, 'supabase', 'migrations');
const rolesFile = resolve(root, 'database', 'local', '000_roles.sql');

function sleep(ms) {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

async function waitForDatabase(sql, attempts = 30) {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await sql.unsafe('select 1');
      return;
    } catch (error) {
      if (attempt === attempts) throw error;
      console.log(`Aguardando o PostgreSQL local (${attempt}/${attempts})...`);
      await sleep(1000);
    }
  }
}

async function main() {
  const sql = getPool();
  try {
    await waitForDatabase(sql);

    await sql.unsafe(await readFile(rolesFile, 'utf8'));
    console.log('Roles anon/authenticated garantidas.');

    const trackingTable = await sql.unsafe(
      "SELECT to_regclass('public.schema_migrations') AS name",
    );
    if (!trackingTable[0].name) {
      await sql.unsafe(`
        CREATE TABLE public.schema_migrations (
          filename TEXT PRIMARY KEY,
          applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
    }

    const files = (await readdir(migrationsDir))
      .filter((file) => file.endsWith('.sql'))
      .sort();
    const applied = new Set(
      (await sql.unsafe('SELECT filename FROM public.schema_migrations')).map((row) => row.filename),
    );

    let count = 0;
    for (const file of files) {
      if (applied.has(file)) continue;
      const content = await readFile(resolve(migrationsDir, file), 'utf8');
      await sql.begin(async (tx) => {
        await tx.unsafe(content);
        await tx.unsafe('INSERT INTO public.schema_migrations (filename) VALUES ($1)', [file]);
      });
      count += 1;
      console.log(`Aplicada: ${file}`);
    }

    console.log(count === 0 ? 'Banco já estava atualizado.' : `${count} migration(s) aplicada(s).`);
  } finally {
    await sql.end();
  }
}

main().catch((error) => {
  console.error(`Falha ao aplicar migrations: ${error.message}`);
  process.exitCode = 1;
});
