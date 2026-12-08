const postgres = require('postgres');
// POSTGRES_URL (integração Supabase da Vercel) tem prioridade sobre SUPABASE_DB_URL.
const { resolveConnectionString, MISSING_MESSAGE } = require('../../src/persistence/postgres/connection-string.cjs');

let client;

module.exports = function getDatabase() {
  if (client) return client;

  const connectionString = resolveConnectionString(process.env, { allowDatabaseUrl: true });
  if (!connectionString) {
    throw new Error(MISSING_MESSAGE);
  }

  client = postgres(connectionString, {
    ssl: process.env.DATABASE_SSL === 'disable' ? false : { rejectUnauthorized: false },
    prepare: false,
    max: 1,
    connect_timeout: 10,
    idle_timeout: 20,
  });
  return client;
};
