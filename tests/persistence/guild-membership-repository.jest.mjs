// Squad 3 — repositório de guildas, ingresso e saída (Camada 3) com banco falso (Jest). Sem banco real.
import { describe, test, expect, jest } from '@jest/globals';
import * as repo from '../../src/persistence/repositories/social/guilds.repository.js';
import { ForeignKeyViolationError, UniqueViolationError } from '../../src/shared/errors.js';

const fakeDb = (rows = []) => ({ unsafe: jest.fn(async () => rows) });
const dbError = (code, constraint_name) => Object.assign(new Error('db'), { code, constraint_name });
const sqlOf = (db, call = 0) => db.unsafe.mock.calls[call][0];
const paramsOf = (db, call = 0) => db.unsafe.mock.calls[call][1];

describe('findGuildById / lockGuildForUpdate', () => {
  const ROW = { id: '5', name: 'Física', active: true, max_members: 20 };

  test('findGuildById converte a linha e usa parâmetro', async () => {
    const db = fakeDb([ROW]);
    expect(await repo.findGuildById(5, db)).toEqual({ id: 5, name: 'Física', active: true, maxMembers: 20 });
    expect(sqlOf(db)).toContain('WHERE id = $1');
    expect(sqlOf(db)).not.toContain('FOR UPDATE');
    expect(paramsOf(db)).toEqual([5]);
  });

  test('guilda inexistente -> null', async () => {
    expect(await repo.findGuildById(9, fakeDb([]))).toBeNull();
    expect(await repo.lockGuildForUpdate(9, fakeDb([]))).toBeNull();
  });

  test('lockGuildForUpdate usa SELECT ... FOR UPDATE no tx recebido', async () => {
    const tx = fakeDb([ROW]);
    expect(await repo.lockGuildForUpdate(5, tx)).toMatchObject({ id: 5, maxMembers: 20 });
    expect(sqlOf(tx)).toMatch(/SELECT id, name, active, max_members\s+FROM guilds WHERE id = \$1 FOR UPDATE/);
    expect(paramsOf(tx)).toEqual([5]);
  });
});

describe('findMembership / countActiveMembers / listOtherMembers', () => {
  test('findMembership devolve o vínculo (qualquer status) ou null', async () => {
    const db = fakeDb([{ guild_id: '5', user_id: '7', role: 'member', status: 'INATIVO', joined_at: new Date(0) }]);
    expect(await repo.findMembership(5, 7, db)).toMatchObject({ guildId: 5, userId: 7, role: 'member', status: 'INATIVO' });
    expect(paramsOf(db)).toEqual([5, 7]);
    expect(await repo.findMembership(5, 8, fakeDb([]))).toBeNull();
  });

  test('countActiveMembers conta só ATIVO e devolve número', async () => {
    const db = fakeDb([{ total: 3 }]);
    expect(await repo.countActiveMembers(5, db)).toBe(3);
    expect(sqlOf(db)).toContain("status = 'ATIVO'");
    expect(paramsOf(db)).toEqual([5]);
  });

  test('listOtherMembers exclui o solicitante, só ATIVOS, com parâmetros', async () => {
    const db = fakeDb([{ user_id: '2', role: 'member' }, { user_id: '3', role: 'admin' }]);
    expect(await repo.listOtherMembers(5, 1, db)).toEqual([
      { userId: 2, role: 'member' },
      { userId: 3, role: 'admin' },
    ]);
    expect(sqlOf(db)).toContain('guild_id = $1 AND user_id <> $2');
    expect(sqlOf(db)).toContain("status = 'ATIVO'");
    expect(paramsOf(db)).toEqual([5, 1]);
  });
});

describe('upsertActiveMembership', () => {
  const ROW = { guild_id: '5', user_id: '7', role: 'member', status: 'ATIVO', joined_at: new Date(0) };

  test('INSERT ... ON CONFLICT (guild_id, user_id) DO UPDATE, parametrizado', async () => {
    const tx = fakeDb([ROW]);
    const saved = await repo.upsertActiveMembership(tx, { guildId: 5, userId: 7, role: 'member', status: 'ATIVO' });
    expect(sqlOf(tx)).toContain('INSERT INTO guild_memberships (guild_id, user_id, role, status)');
    expect(sqlOf(tx)).toContain('ON CONFLICT (guild_id, user_id)');
    expect(sqlOf(tx)).toContain('DO UPDATE SET status = EXCLUDED.status, role = EXCLUDED.role');
    expect(paramsOf(tx)).toEqual([5, 7, 'member', 'ATIVO']);
    expect(saved).toMatchObject({ guildId: 5, userId: 7, role: 'member', status: 'ATIVO' });
  });

  test('exige role e status vindos da Camada 2', async () => {
    const tx = fakeDb([ROW]);
    await expect(repo.upsertActiveMembership(tx, { guildId: 5, userId: 7 })).rejects.toThrow(TypeError);
    expect(tx.unsafe).not.toHaveBeenCalled();
  });

  test.each([
    ['23505', 'guild_memberships_pkey', UniqueViolationError, 'membership'],
    ['23503', 'guild_memberships_guild_id_fkey', ForeignKeyViolationError, 'guildId'],
    ['23503', 'guild_memberships_user_id_fkey', ForeignKeyViolationError, 'userId'],
  ])('violação %s (%s) vira erro lógico', async (code, constraint, ErrorClass, field) => {
    const tx = { unsafe: jest.fn(async () => { throw dbError(code, constraint); }) };
    const promise = repo.upsertActiveMembership(tx, { guildId: 5, userId: 7, role: 'member', status: 'ATIVO' });
    await expect(promise).rejects.toBeInstanceOf(ErrorClass);
    await expect(promise).rejects.toMatchObject({ field });
  });

  test('outros erros do banco passam sem tradução', async () => {
    const original = dbError('57014');
    const tx = { unsafe: jest.fn(async () => { throw original; }) };
    await expect(repo.upsertActiveMembership(tx, { guildId: 5, userId: 7, role: 'member', status: 'ATIVO' })).rejects.toBe(original);
  });
});

describe('removeMembership / updateMemberRole', () => {
  test('removeMembership faz DELETE por (guild_id, user_id) e devolve true/false', async () => {
    const tx = fakeDb([{ user_id: '7' }]);
    expect(await repo.removeMembership(tx, { guildId: 5, userId: 7 })).toBe(true);
    expect(sqlOf(tx)).toContain('DELETE FROM guild_memberships WHERE guild_id = $1 AND user_id = $2');
    expect(paramsOf(tx)).toEqual([5, 7]);
    expect(await repo.removeMembership(fakeDb([]), { guildId: 5, userId: 7 })).toBe(false);
  });

  test('updateMemberRole atualiza o papel de um membro ATIVO e devolve true/false', async () => {
    const tx = fakeDb([{ user_id: '3' }]);
    expect(await repo.updateMemberRole(tx, { guildId: 5, userId: 3, role: 'admin' })).toBe(true);
    expect(sqlOf(tx)).toContain('SET role = $3 WHERE guild_id = $1 AND user_id = $2');
    expect(sqlOf(tx)).toContain("status = 'ATIVO'");
    expect(paramsOf(tx)).toEqual([5, 3, 'admin']);
    expect(await repo.updateMemberRole(fakeDb([]), { guildId: 5, userId: 3, role: 'admin' })).toBe(false);
  });
});

describe('findAvailableGuilds após a coluna status', () => {
  test('o total de membros conta só vínculos ATIVOS', async () => {
    const db = fakeDb([]);
    await repo.findAvailableGuilds({ search: null, limit: 20, offset: 0 }, db);
    expect(sqlOf(db)).toContain("m.guild_id = g.id AND m.status = 'ATIVO'");
  });
});
