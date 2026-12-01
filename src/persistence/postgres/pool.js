// CAMADA 3 — Persistência | cliente `postgres` para o PostgreSQL do Supabase
// (somente servidor, runtime Node.js).
//
// Variáveis (ordem em connection-string.cjs): POSTGRES_URL (integração Supabase da Vercel, atualizada
// sozinha quando a senha muda) > SUPABASE_DB_URL (Supabase → Connect → Transaction pooler)
//   postgres://postgres.PROJECT_REF:SENHA@aws-0-REGIAO.pooler.supabase.com:6543/postgres
// > DATABASE_URL. A query string é removida: o TLS é configurado abaixo.
// DATABASE_SSL=disable serve para PostgreSQL local sem TLS.
import postgres from 'postgres';
import connectionString_ from './connection-string.cjs';

const { resolveConnectionString, MISSING_MESSAGE } = connectionString_;

const POOL_KEY = Symbol.for('questify.postgres.client');

export function getPool() {
  if (!globalThis[POOL_KEY]) {
    const connectionString = resolveConnectionString(process.env, { allowDatabaseUrl: true });
    if (!connectionString) throw new Error(MISSING_MESSAGE);
    const pool = postgres(connectionString, {
      ssl: process.env.DATABASE_SSL === 'disable' ? false : { rejectUnauthorized: false },
      max: Number(process.env.DATABASE_POOL_MAX || 5),
      connect_timeout: 10,
      idle_timeout: 20,
      prepare: false,
    });
    globalThis[POOL_KEY] = pool;
  }
  return globalThis[POOL_KEY];
}
