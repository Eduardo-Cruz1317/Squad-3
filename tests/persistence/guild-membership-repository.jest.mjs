// Squad 3 — repositório de guildas, ingresso e saída (Camada 3) com banco falso (Jest). Sem banco real.
import { describe, test, expect, jest } from '@jest/globals';
import * as repo from '../../src/persistence/repositories/social/guilds.repository.js';
import { ForeignKeyViolationError, UniqueViolationError } from '../../src/shared/errors.js';

const fakeDb = (rows = []) => ({ unsafe: jest.fn(async () => rows) });
const dbError = (code, constraint_name) => Object.assign(new Error('db'), { code, constraint_name });
const sqlOf = (db, call = 0) => db.unsafe.mock.calls[call][0];
const paramsOf = (db, call = 0) => db.unsafe.mock.calls[call][1];

describe('findGuildById / lockGuildForUpdate', () => {
  const ROW = { id: '5', name: 'Física', active: true, closed_at: null, max_members: 20 };

  test('findGuildById converte a linha e usa parâmetro', async () => {
    const db = fakeDb([ROW]);
    expect(await repo.findGuildById(5, db)).toEqual({
      id: 5,
      name: 'Física',
      active: true,
      closedAt: null,
      maxMembers: 20,
    });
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
    expect(sqlOf(tx)).toMatch(/SELECT id, name, active, closed_at, max_members\s+FROM guilds WHERE id = \$1 FOR UPDATE/);
    expect(paramsOf(tx)).toEqual([5]);
  });
});

describe('Guild details repository reads', () => {
  test('findGuildDetails returns public fields and counts only active memberships', async () => {
    const db = fakeDb([{
      id: '5',
      name: 'Física',
      description: 'Estudos de física',
      category_id: '2',
      category_name: 'Ciências',
      active: true,
      closed_at: null,
      created_at: new Date(0),
      member_count: 2,
    }]);

    expect(await repo.findGuildDetails(5, db)).toEqual({
      id: 5,
      name: 'Física',
      description: 'Estudos de física',
      categoryId: 2,
      categoryName: 'Ciências',
      active: true,
      closedAt: null,
      createdAt: new Date(0),
      memberCount: 2,
    });
    expect(sqlOf(db)).toContain("m.status = 'ATIVO'");
    expect(paramsOf(db)).toEqual([5]);
  });

  test('listGuildPublications returns ordered post fields without joining users', async () => {
    const db = fakeDb([{
      id: '8',
      author_id: '12',
      content: 'Revisão para a prova',
      created_at: new Date(0),
    }]);

    expect(await repo.listGuildPublications(5, db)).toEqual([{
      id: 8,
      authorId: 12,
      content: 'Revisão para a prova',
      createdAt: new Date(0),
    }]);
    expect(sqlOf(db)).toContain('WHERE guild_id = $1');
    expect(sqlOf(db)).not.toContain('JOIN users');
    expect(paramsOf(db)).toEqual([5]);
  });

  test('lockActiveMembershipForRead uses the transaction and locks only active membership', async () => {
    const tx = fakeDb([{
      guild_id: '5',
      user_id: '12',
      role: 'member',
      status: 'ATIVO',
      joined_at: new Date(0),
    }]);

    expect(await repo.lockActiveMembershipForRead(5, 12, tx)).toMatchObject({
      guildId: 5,
      userId: 12,
      role: 'member',
      status: 'ATIVO',
    });
    expect(sqlOf(tx)).toContain("status = 'ATIVO'");
    expect(sqlOf(tx)).toContain('FOR SHARE');
    expect(paramsOf(tx)).toEqual([5, 12]);
  });
});

test('createGuildWithAdmin persists the optional description on the same transaction', async () => {
  const tx = {
    unsafe: jest.fn()
      .mockResolvedValueOnce([{
        id: '5',
        name: 'Física',
        category_id: '2',
        description: 'Estudos de física',
        created_at: new Date(0),
      }])
      .mockResolvedValueOnce([]),
  };

  await expect(repo.createGuildWithAdmin(tx, {
    name: 'Física',
    categoryId: 2,
    description: 'Estudos de física',
    adminRole: 'admin',
  }, 7)).resolves.toMatchObject({ description: 'Estudos de física' });
  expect(sqlOf(tx)).toContain('INSERT INTO guilds (name, category_id, description)');
  expect(paramsOf(tx)).toEqual(['Física', 2, 'Estudos de física']);
  expect(sqlOf(tx, 1)).toContain('INSERT INTO guild_memberships');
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

  test('listActiveMembers retorna todos os integrantes ativos na ordem de entrada', async () => {
    const joinedAt = new Date(0);
    const db = fakeDb([
      { user_id: '2', role: 'admin', joined_at: joinedAt },
      { user_id: '3', role: 'member', joined_at: new Date(1) },
    ]);

    expect(await repo.listActiveMembers(5, db)).toEqual([
      { userId: 2, role: 'admin', joinedAt },
      { userId: 3, role: 'member', joinedAt: new Date(1) },
    ]);
    expect(sqlOf(db)).toContain("WHERE guild_id = $1 AND status = 'ATIVO'");
    expect(sqlOf(db)).toContain('ORDER BY joined_at ASC, user_id ASC');
    expect(paramsOf(db)).toEqual([5]);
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
  test('o total de membros conta só vínculos ATIVOS e informa o vínculo ativo do usuário', async () => {
    const db = fakeDb([{
      id: '5',
      name: 'Física',
      category_id: '2',
      category_name: 'Ciências',
      member_count: 2,
      is_member: true,
      created_at: new Date(0),
    }]);
    const result = await repo.findAvailableGuilds({ search: null, limit: 20, offset: 0, userId: 42 }, db);

    expect(result.guilds[0]).toMatchObject({ id: 5, memberCount: 2, isMember: true });
    expect(sqlOf(db)).toContain("m.guild_id = g.id AND m.status = 'ATIVO'");
    expect(sqlOf(db)).toContain('me.user_id = $4 AND me.status = \'ATIVO\'');
    expect(paramsOf(db)).toEqual([null, 21, 0, 42]);
  });
});
