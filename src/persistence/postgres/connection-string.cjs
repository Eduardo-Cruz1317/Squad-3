'use strict';
// Qual connection string do PostgreSQL usar (compartilhado por api/_lib/db.js e src/persistence/postgres/pool.js).
//
// Ordem NA VERCEL (variável VERCEL definida):
//   1. POSTGRES_URL: criada e mantida pela integração Supabase da Vercel (pooler de transações).
//      Se a senha do banco for trocada ou a integração for reconectada, a Vercel atualiza esta
//      variável sozinha — foi o que derrubou a produção em 30/11/2026: a integração trocou a senha
//      e a SUPABASE_DB_URL (preenchida à mão) ficou com a antiga.
//   2. SUPABASE_DB_URL.
// FORA DA VERCEL (máquina local, testes): SUPABASE_DB_URL primeiro, como sempre foi. Os testes de
// integração das squads trocam só a SUPABASE_DB_URL pelo banco de teste; se a POSTGRES_URL de um
// `vercel env pull` tivesse prioridade aqui, eles iriam parar no banco de PRODUÇÃO.
// DATABASE_URL: alternativa genérica, por último (só quando `allowDatabaseUrl`).
//
// A URL da integração vem com parâmetros como `?sslmode=require&supa=base-pooler.x`. O driver `postgres`
// repassaria os desconhecidos ao servidor como parâmetros de sessão e a conexão falharia; o TLS já é
// configurado em código. Por isso a query string é removida.

const MISSING_MESSAGE = 'Defina SUPABASE_DB_URL com a connection string do Supabase (Connect → Transaction pooler).';

function stripQuery(raw) {
  try {
    const url = new URL(raw);
    url.search = '';
    return url.toString();
  } catch {
    return raw; // formato inesperado: deixa o driver reportar o erro original
  }
}

function resolveConnectionString(env = process.env, { allowDatabaseUrl = false } = {}) {
  const onVercel = Boolean(env.VERCEL);
  if (onVercel && env.POSTGRES_URL) return stripQuery(env.POSTGRES_URL);
  if (env.SUPABASE_DB_URL) return env.SUPABASE_DB_URL;
  if (env.POSTGRES_URL) return stripQuery(env.POSTGRES_URL);
  if (allowDatabaseUrl && env.DATABASE_URL) return env.DATABASE_URL;
  return null;
}

module.exports = { resolveConnectionString, MISSING_MESSAGE };
