// Squad 3 — conferência estática da migration 009 (histórico de vínculo). Não acessa banco.
import { describe, test, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const SOURCE = read('../../database/migrations/009_guild_membership_history.sql');
const MIRROR = read('../../supabase/migrations/20261201000100_guild_membership_history.sql');
const code = (sql) => sql.split('\n').filter((line) => !line.trim().startsWith('--')).join('\n').replace(/\s+/g, ' ').trim();

describe('009_guild_membership_history.sql', () => {
  test('cria a tabela de períodos sem FK em guild_id e com FK de usuário', () => {
    const sql = code(SOURCE);
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS public.guild_membership_history');
    expect(sql).toContain('FOREIGN KEY (user_id) REFERENCES public.users (id) ON DELETE CASCADE');
    expect(sql).not.toMatch(/REFERENCES public\.guilds/);
  });

  test('garante período coerente e um único período aberto por (guilda, aluno)', () => {
    const sql = code(SOURCE);
    expect(sql).toContain('CHECK (ended_at IS NULL OR ended_at >= started_at)');
    expect(sql).toContain('(guild_id, user_id) WHERE ended_at IS NULL');
  });

  test('trigger cobre INSERT, UPDATE de status/role e DELETE em guild_memberships', () => {
    expect(code(SOURCE)).toContain(
      'AFTER INSERT OR UPDATE OF status, role OR DELETE ON public.guild_memberships',
    );
  });

  test('é idempotente e não destrutiva', () => {
    const sql = code(SOURCE);
    expect(sql).not.toMatch(/DROP TABLE|DROP COLUMN|TRUNCATE|DELETE FROM/i);
    expect(sql).toContain('DROP TRIGGER IF EXISTS');
    expect(sql).toContain('CREATE OR REPLACE FUNCTION');
  });

  test('RLS ligado e acesso revogado de anon/authenticated', () => {
    const sql = code(SOURCE);
    expect(sql).toContain('ALTER TABLE public.guild_membership_history ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain('REVOKE ALL ON TABLE public.guild_membership_history FROM anon, authenticated');
  });

  test('o espelho do Supabase tem exatamente o mesmo SQL', () => {
    expect(code(MIRROR)).toBe(code(SOURCE));
  });
});
