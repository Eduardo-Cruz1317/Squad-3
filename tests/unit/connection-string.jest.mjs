// Escolha da connection string do PostgreSQL (api/_lib/db.js e src/persistence/postgres/pool.js) (Jest).
import { describe, test, expect } from '@jest/globals';
import { createRequire } from 'node:module';

const { resolveConnectionString, MISSING_MESSAGE } = createRequire(import.meta.url)(
  '../../src/persistence/postgres/connection-string.cjs',
);

const INTEGRACAO = 'postgres://postgres.ref:nova@aws-0-sa-east-1.pooler.supabase.com:6543/postgres?sslmode=require&supa=base-pooler.x';
const MANUAL = 'postgres://postgres.ref:antiga@aws-0-sa-east-1.pooler.supabase.com:6543/postgres';

describe('resolveConnectionString', () => {
  test('NA VERCEL a da integração (POSTGRES_URL) vence a preenchida à mão, sem a query string', () => {
    expect(resolveConnectionString({ VERCEL: '1', POSTGRES_URL: INTEGRACAO, SUPABASE_DB_URL: MANUAL }))
      .toBe('postgres://postgres.ref:nova@aws-0-sa-east-1.pooler.supabase.com:6543/postgres');
  });

  test('FORA da Vercel a SUPABASE_DB_URL vence: testes que trocam só ela nunca vão para a produção', () => {
    const teste = 'postgres://postgres@127.0.0.1:5434/postgres';
    expect(resolveConnectionString({ POSTGRES_URL: INTEGRACAO, SUPABASE_DB_URL: teste })).toBe(teste);
  });

  test('fora da Vercel, só com POSTGRES_URL (ex.: vercel env pull), ela ainda é usada', () => {
    expect(resolveConnectionString({ POSTGRES_URL: INTEGRACAO }))
      .toBe('postgres://postgres.ref:nova@aws-0-sa-east-1.pooler.supabase.com:6543/postgres');
  });

  test('sem integração continua usando SUPABASE_DB_URL como antes', () => {
    expect(resolveConnectionString({ SUPABASE_DB_URL: MANUAL })).toBe(MANUAL);
  });

  test('DATABASE_URL só vale quando permitido (pool das camadas), e só por último', () => {
    expect(resolveConnectionString({ DATABASE_URL: 'postgres://local/db' })).toBeNull();
    expect(resolveConnectionString({ DATABASE_URL: 'postgres://local/db' }, { allowDatabaseUrl: true })).toBe('postgres://local/db');
    expect(resolveConnectionString({ DATABASE_URL: 'postgres://local/db', SUPABASE_DB_URL: MANUAL }, { allowDatabaseUrl: true })).toBe(MANUAL);
  });

  test('senha com caracteres especiais continua codificada', () => {
    const url = 'postgres://postgres.ref:a%40b%23c@host.supabase.com:6543/postgres?sslmode=require';
    expect(resolveConnectionString({ VERCEL: '1', POSTGRES_URL: url })).toBe('postgres://postgres.ref:a%40b%23c@host.supabase.com:6543/postgres');
  });

  test('nenhuma variável -> null; a mensagem mantém o prefixo que as rotas das outras squads procuram', () => {
    expect(resolveConnectionString({})).toBeNull();
    expect(MISSING_MESSAGE.startsWith('Defina SUPABASE_DB_URL')).toBe(true);
  });
});
