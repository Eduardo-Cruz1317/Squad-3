// Squad 3 — ingresso e saída de guilda com banco REAL de teste: constraints, transações e concorrência.
//
// Só roda se existir DATABASE_URL_TEST apontando para um PostgreSQL LOCAL já migrado
// (auth + 003 + 004 + 005), por exemplo o PGlite em memória:
//   DATABASE_URL_TEST=postgres://postgres@127.0.0.1:5434/postgres npm run test:jest -- tests/integration/guild-join-leave
// (com PGlite use também DATABASE_POOL_MAX=1; com PostgreSQL de verdade deixe o padrão para a corrida ser real.)
// Nunca usa SUPABASE_DB_URL/DATABASE_URL: elas são trocadas pela URL de teste antes de importar o pool.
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

async function newUser(label = 'u') {
  const rows = await sql('INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id', [
    label, `${label}-${unique()}@integracao.local`, 'x',
  ]);
  return Number(rows[0].id);
}

async function addMember(guildId, userId, role = 'member', status = 'ATIVO') {
  await sql('INSERT INTO guild_memberships (guild_id, user_id, role, status) VALUES ($1, $2, $3, $4)', [guildId, userId, role, status]);
}

/** Guilda com um administrador ativo. */
async function newGuild({ max = 20, active = true } = {}) {
  const rows = await sql('INSERT INTO guilds (name, category_id, max_members, active) VALUES ($1, $2, $3, $4) RETURNING id', [
    `Guilda ${unique()}`, categoryId, max, active,
  ]);
  const guildId = Number(rows[0].id);
  const adminId = await newUser('admin');
  await addMember(guildId, adminId, 'admin');
  return { guildId, adminId };
}

const rowsOf = (guildId) => sql('SELECT user_id, role, status FROM guild_memberships WHERE guild_id = $1 ORDER BY user_id', [guildId]);
const activeCount = async (guildId) =>
  Number((await sql("SELECT COUNT(*)::int AS n FROM guild_memberships WHERE guild_id = $1 AND status = 'ATIVO'", [guildId]))[0].n);

suite('Guildas: ingresso e saída — banco real', () => {
  beforeAll(async () => {
    const rows = await sql(
      "INSERT INTO categories (name) VALUES ('Integração') ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id",
    );
    categoryId = Number(rows[0].id);
  });

  afterAll(async () => {
    await getPool().end({ timeout: 2 });
  });

  describe('constraints da migration 005', () => {
    test('status fora de ATIVO/INATIVO e max_members <= 0 violam CHECK', async () => {
      const { guildId } = await newGuild();
      const user = await newUser();
      await expect(addMember(guildId, user, 'member', 'PENDENTE')).rejects.toMatchObject({ code: '23514' });
      await expect(sql('UPDATE guilds SET max_members = 0 WHERE id = $1', [guildId])).rejects.toMatchObject({ code: '23514' });
    });

    test('o mesmo usuário não pode ter dois vínculos na mesma guilda', async () => {
      const { guildId } = await newGuild();
      const user = await newUser();
      await addMember(guildId, user);
      await expect(addMember(guildId, user)).rejects.toMatchObject({ code: '23505' });
    });

    test('guildas novas nascem com limite 20 e vínculos novos com status ATIVO', async () => {
      const rows = await sql('INSERT INTO guilds (name, category_id) VALUES ($1, $2) RETURNING id, max_members', [`Padrão ${unique()}`, categoryId]);
      expect(Number(rows[0].max_members)).toBe(20);
      const user = await newUser();
      await sql('INSERT INTO guild_memberships (guild_id, user_id, role) VALUES ($1, $2, $3)', [rows[0].id, user, 'member']);
      expect((await rowsOf(rows[0].id))[0].status).toBe('ATIVO');
    });
  });

  describe('ingressar', () => {
    test('sucesso: vínculo member/ATIVO e contagem atualizada', async () => {
      const { guildId } = await newGuild({ max: 5 });
      const user = await newUser();
      const result = await service.joinGuild(guildId, user);
      expect(result).toMatchObject({ guildId, userId: user, role: 'member', status: 'ATIVO', memberCount: 2, maxMembers: 5, isFull: false });
      expect((await rowsOf(guildId)).find((r) => Number(r.user_id) === user)).toMatchObject({ role: 'member', status: 'ATIVO' });
    });

    test('guilda lotada -> GUILD_FULL e nenhum vínculo criado', async () => {
      const { guildId } = await newGuild({ max: 2 });
      await addMember(guildId, await newUser());
      const user = await newUser();
      await expect(service.joinGuild(guildId, user)).rejects.toMatchObject({ code: 'GUILD_FULL' });
      expect(await activeCount(guildId)).toBe(2);
    });

    test('vínculos INATIVOS não ocupam vaga', async () => {
      const { guildId } = await newGuild({ max: 2 });
      await addMember(guildId, await newUser(), 'member', 'INATIVO');
      await expect(service.joinGuild(guildId, await newUser())).resolves.toMatchObject({ memberCount: 2, isFull: true });
    });

    test('já participante -> ALREADY_MEMBER, sem duplicar o vínculo', async () => {
      const { guildId } = await newGuild();
      const user = await newUser();
      await service.joinGuild(guildId, user);
      await expect(service.joinGuild(guildId, user)).rejects.toMatchObject({ code: 'ALREADY_MEMBER' });
      expect((await rowsOf(guildId)).filter((r) => Number(r.user_id) === user)).toHaveLength(1);
    });

    test('reingresso: INATIVO volta como member/ATIVO sem criar outra linha', async () => {
      const { guildId } = await newGuild();
      const user = await newUser();
      await addMember(guildId, user, 'admin', 'INATIVO');
      await expect(service.joinGuild(guildId, user)).resolves.toMatchObject({ role: 'member', status: 'ATIVO' });
      expect((await rowsOf(guildId)).filter((r) => Number(r.user_id) === user)).toEqual([
        expect.objectContaining({ role: 'member', status: 'ATIVO' }),
      ]);
    });

    test('guilda inativa ou inexistente -> GUILD_NOT_FOUND', async () => {
      const { guildId } = await newGuild({ active: false });
      const user = await newUser();
      await expect(service.joinGuild(guildId, user)).rejects.toMatchObject({ code: 'GUILD_NOT_FOUND' });
      await expect(service.joinGuild(999999999, user)).rejects.toMatchObject({ code: 'GUILD_NOT_FOUND' });
    });

    test('concorrência na última vaga: 4 tentativas, 1 vaga -> só uma passa', async () => {
      const { guildId } = await newGuild({ max: 3 });
      await addMember(guildId, await newUser());
      const users = await Promise.all([newUser(), newUser(), newUser(), newUser()]);
      const results = await Promise.allSettled(users.map((id) => service.joinGuild(guildId, id)));
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      for (const r of results.filter((x) => x.status === 'rejected')) expect(r.reason).toMatchObject({ code: 'GUILD_FULL' });
      expect(await activeCount(guildId)).toBe(3);
    });
  });

  describe('sair', () => {
    test('membro comum: o vínculo é removido (DELETE) e os demais ficam', async () => {
      const { guildId, adminId } = await newGuild();
      const user = await newUser();
      await addMember(guildId, user);
      await expect(service.leaveGuild(guildId, user)).resolves.toEqual({ guildId, left: true });
      expect((await rowsOf(guildId)).map((r) => Number(r.user_id))).toEqual([adminId]);
    });

    test('quem não é membro -> NOT_GUILD_MEMBER; guilda inexistente -> GUILD_NOT_FOUND', async () => {
      const { guildId } = await newGuild();
      await expect(service.leaveGuild(guildId, await newUser())).rejects.toMatchObject({ code: 'NOT_GUILD_MEMBER' });
      await expect(service.leaveGuild(999999999, await newUser())).rejects.toMatchObject({ code: 'GUILD_NOT_FOUND' });
    });

    test('administrador único -> bloqueado e vínculo preservado', async () => {
      const { guildId, adminId } = await newGuild();
      await expect(service.leaveGuild(guildId, adminId)).rejects.toMatchObject({ code: 'SOLE_ADMIN_CANNOT_LEAVE' });
      expect(await rowsOf(guildId)).toHaveLength(1);
    });

    test('administrador com outros membros sem newAdminId -> NEW_ADMIN_REQUIRED', async () => {
      const { guildId, adminId } = await newGuild();
      await addMember(guildId, await newUser());
      await expect(service.leaveGuild(guildId, adminId)).rejects.toMatchObject({ code: 'NEW_ADMIN_REQUIRED' });
      expect(await rowsOf(guildId)).toHaveLength(2);
    });

    test('newAdminId de fora da guilda -> ValidationError e nada muda', async () => {
      const { guildId, adminId } = await newGuild();
      await addMember(guildId, await newUser());
      const outsider = await newUser();
      await expect(service.leaveGuild(guildId, adminId, outsider)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
      expect((await rowsOf(guildId)).filter((r) => r.role === 'admin').map((r) => Number(r.user_id))).toEqual([adminId]);
    });

    test('transferência: novo admin promovido e admin antigo removido na mesma transação', async () => {
      const { guildId, adminId } = await newGuild();
      const heir = await newUser();
      await addMember(guildId, heir);
      await expect(service.leaveGuild(guildId, adminId, heir)).resolves.toMatchObject({ left: true, newAdminId: heir });
      expect((await rowsOf(guildId)).map((r) => [Number(r.user_id), r.role])).toEqual([[heir, 'admin']]);
    });

    test('depois de sair, o usuário pode ingressar de novo como member', async () => {
      const { guildId } = await newGuild();
      const user = await newUser();
      await addMember(guildId, user);
      await service.leaveGuild(guildId, user);
      await expect(service.joinGuild(guildId, user)).resolves.toMatchObject({ role: 'member', status: 'ATIVO' });
    });
  });
});
