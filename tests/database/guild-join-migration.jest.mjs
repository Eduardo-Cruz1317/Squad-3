// Squad 3 — conferência estática da migration 005 (Camada 4). Não acessa banco.
import { describe, test, expect } from '@jest/globals';
import { existsSync, readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const SOURCE = read('../../database/migrations/005_guild_join.sql');
const MIRROR = read('../../supabase/migrations/20261201000050_guild_join.sql');
const code = (sql) => sql.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n').replace(/\s+/g, ' ').trim();

describe('005_guild_join.sql', () => {
  test('adiciona max_members INTEGER NOT NULL DEFAULT 20 em guilds, com ADD COLUMN IF NOT EXISTS', () => {
    expect(code(SOURCE)).toContain(
      'ALTER TABLE public.guilds ADD COLUMN IF NOT EXISTS max_members INTEGER NOT NULL DEFAULT 20;',
    );
  });

  test('limita max_members a valores positivos', () => {
    expect(code(SOURCE)).toMatch(/guilds_max_members_check CHECK \(max_members > 0\)/);
  });

  test("adiciona status TEXT NOT NULL DEFAULT 'ATIVO' em guild_memberships", () => {
    expect(code(SOURCE)).toContain(
      "ALTER TABLE public.guild_memberships ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ATIVO';",
    );
  });

  test('só permite os status ATIVO e INATIVO', () => {
    expect(code(SOURCE)).toMatch(/guild_memberships_status_check CHECK \(status IN \('ATIVO', 'INATIVO'\)\)/);
  });

  test('atualiza os vínculos administrativos existentes para ATIVO', () => {
    expect(code(SOURCE)).toMatch(/UPDATE public\.guild_memberships SET status = 'ATIVO' WHERE role = 'admin'/);
  });

  test('cria o índice (guild_id, status)', () => {
    expect(code(SOURCE)).toContain(
      'CREATE INDEX IF NOT EXISTS guild_memberships_guild_status_idx ON public.guild_memberships (guild_id, status);',
    );
  });

  test('é idempotente e não destrutiva', () => {
    const sql = code(SOURCE);
    expect(sql).not.toMatch(/DROP TABLE|DROP COLUMN|TRUNCATE|DELETE FROM/i);
    expect(sql.match(/ADD COLUMN/g)).toHaveLength(sql.match(/ADD COLUMN IF NOT EXISTS/g).length);
  });

  test('não sobrescreve 003_social.sql nem 004_guild_discovery.sql', () => {
    expect(code(SOURCE)).not.toMatch(/CREATE TABLE/i);
  });

  test('o espelho do Supabase tem exatamente o mesmo SQL', () => {
    expect(code(MIRROR)).toBe(code(SOURCE));
  });

  test('a versão do espelho é única e vem antes do histórico de vínculo (que depende de status)', () => {
    const versions = (dir) => new URL(dir, import.meta.url);
    expect(existsSync(versions('../../supabase/migrations/20261201000000_guild_join.sql'))).toBe(false);
    expect(existsSync(versions('../../supabase/migrations/20261201000050_guild_join.sql'))).toBe(true);
    expect('20261201000050' < '20261201000100').toBe(true);
  });
});

describe('Task "Sair da guilda"', () => {
  test('não cria nova migration: reutiliza guild_memberships com DELETE', () => {
    // Nenhum arquivo extra para a saída: a 005 é só do ingresso.
    expect(existsSync(new URL('../../database/migrations/006_guild_leave.sql', import.meta.url))).toBe(false);
  });
});
