// Squad 3 — histórico de vínculo com banco REAL de teste (auth + 003 + 004 + 005 + 009).
// Só roda com DATABASE_URL_TEST local (mesmo padrão de guild-join-leave.jest.mjs).
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';

const TEST_URL = process.env.DATABASE_URL_TEST;
if (TEST_URL && !/@(127\.0\.0\.1|localhost|\[::1\])(:|\/)/.test(TEST_URL)) {
  throw new Error('DATABASE_URL_TEST precisa apontar para um banco local (127.0.0.1/localhost): recusado.');
}
const suite = TEST_URL ? describe : describe.skip;

let getPool;
let service;
let categoryId;

if (TEST_URL) {
  delete process.env.DATABASE_URL;
  process.env.SUPABASE_DB_URL = TEST_URL;
  process.env.DATABASE_SSL = 'disable';
  ({ getPool } = await import('../../src/persistence/postgres/pool.js'));
  service = await import('../../src/business/application/social/guild.service.js');
}

const sql = (query, params = []) => getPool().unsafe(query, params);
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const newUser = async () =>
  Number((await sql('INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id', ['u', `u-${unique()}@integracao.local`, 'x']))[0].id);
const history = (guildId, userId) =>
  sql('SELECT role, started_at, ended_at FROM guild_membership_history WHERE guild_id = $1 AND user_id = $2 ORDER BY id', [guildId, userId]);

suite('Histórico de vínculo — banco real', () => {
  beforeAll(async () => {
    categoryId = Number((await sql(
      "INSERT INTO categories (name) VALUES ('Histórico') ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id",
    ))[0].id);
  });
  afterAll(async () => getPool().end({ timeout: 2 }));

  test('criar guilda abre período do admin; entrar, sair e reentrar geram períodos separados', async () => {
    const admin = await newUser();
    const student = await newUser();
    const guild = await service.createGuild({ name: `Hist ${unique()}`, categoryId }, admin);
    expect(await history(guild.id, admin)).toMatchObject([{ role: 'admin', ended_at: null }]);

    await service.joinGuild(guild.id, student);
    await service.leaveGuild(guild.id, student);
    await service.joinGuild(guild.id, student);
    await sql("UPDATE guild_memberships SET status = 'INATIVO' WHERE guild_id = $1 AND user_id = $2", [guild.id, student]);

    const rows = await history(guild.id, student);
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.role === 'member' && row.ended_at !== null)).toBe(true);
  });

  test('transferência de liderança fecha o período de admin e abre o do novo admin; saída fecha o do antigo', async () => {
    const admin = await newUser();
    const next = await newUser();
    const guild = await service.createGuild({ name: `Hist ${unique()}`, categoryId }, admin);
    await service.joinGuild(guild.id, next);
    await service.leaveGuild(guild.id, admin, next);

    expect((await history(guild.id, admin))[0].ended_at).not.toBeNull();
    const rows = await history(guild.id, next);
    expect(rows.map((row) => [row.role, row.ended_at === null])).toEqual([['member', false], ['admin', true]]);
  });

  test('rollback da transação não deixa histórico; só há um período aberto por vínculo', async () => {
    const admin = await newUser();
    const guild = await service.createGuild({ name: `Hist ${unique()}`, categoryId }, admin);
    const user = await newUser();
    await expect(getPool().begin(async (tx) => {
      await tx.unsafe("INSERT INTO guild_memberships (guild_id, user_id, role) VALUES ($1, $2, 'member')", [guild.id, user]);
      throw new Error('desfaz');
    })).rejects.toThrow('desfaz');
    expect(await history(guild.id, user)).toEqual([]);
    await expect(sql(
      "INSERT INTO guild_membership_history (guild_id, user_id, role, started_at) VALUES ($1, $2, 'admin', NOW())", [guild.id, admin],
    )).rejects.toMatchObject({ code: '23505' });
  });
});
