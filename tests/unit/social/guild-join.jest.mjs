// Squad 3 — caso de uso "Ingressar na guilda" (Camada 2) com repositório falso (Jest).
import { describe, test, expect, jest } from '@jest/globals';
import { createGuildService } from '../../../src/business/application/social/guild.service.js';
import {
  ForeignKeyViolationError,
  UnauthenticatedError,
  UniqueViolationError,
  ValidationError,
} from '../../../src/shared/errors.js';

const GUILD = { id: 5, name: 'Física Básica', active: true, maxMembers: 3 };

function build(overrides = {}) {
  const repository = {
    lockGuildForUpdate: jest.fn().mockResolvedValue(GUILD),
    findMembership: jest.fn().mockResolvedValue(null),
    countActiveMembers: jest.fn().mockResolvedValue(1),
    upsertActiveMembership: jest.fn(async (_tx, data) => ({ ...data })),
    ...overrides,
  };
  const withTransaction = jest.fn(async (work) => work('tx-mock'));
  return { repository, withTransaction, service: createGuildService({ repository, withTransaction }) };
}

describe('joinGuild', () => {
  test('ingresso liberado: cria vínculo member/ATIVO, tudo no mesmo tx', async () => {
    const { service, repository, withTransaction } = build();
    const result = await service.joinGuild('5', 42);

    expect(withTransaction).toHaveBeenCalledTimes(1);
    expect(repository.lockGuildForUpdate).toHaveBeenCalledWith(5, 'tx-mock');
    expect(repository.findMembership).toHaveBeenCalledWith(5, 42, 'tx-mock');
    expect(repository.countActiveMembers).toHaveBeenCalledWith(5, 'tx-mock');
    expect(repository.upsertActiveMembership).toHaveBeenCalledWith('tx-mock', {
      guildId: 5, userId: 42, role: 'member', status: 'ATIVO',
    });
    expect(result).toEqual({
      guildId: 5, userId: 42, role: 'member', status: 'ATIVO', memberCount: 2, maxMembers: 3, isFull: false,
    });
  });

  test('a guilda é bloqueada ANTES de contar as vagas', async () => {
    const { service, repository } = build();
    await service.joinGuild(5, 42);
    const lockOrder = repository.lockGuildForUpdate.mock.invocationCallOrder[0];
    const countOrder = repository.countActiveMembers.mock.invocationCallOrder[0];
    const insertOrder = repository.upsertActiveMembership.mock.invocationCallOrder[0];
    expect(lockOrder).toBeLessThan(countOrder);
    expect(countOrder).toBeLessThan(insertOrder);
  });

  test('ocupar a última vaga devolve isFull = true', async () => {
    const { service } = build({ countActiveMembers: jest.fn().mockResolvedValue(2) });
    expect(await service.joinGuild(5, 42)).toMatchObject({ memberCount: 3, isFull: true });
  });

  test('reingresso: vínculo INATIVO é reativado como member', async () => {
    const { service, repository } = build({
      findMembership: jest.fn().mockResolvedValue({ guildId: 5, userId: 42, role: 'admin', status: 'INATIVO' }),
    });
    const result = await service.joinGuild(5, 42);
    expect(repository.upsertActiveMembership).toHaveBeenCalledWith('tx-mock', expect.objectContaining({ role: 'member', status: 'ATIVO' }));
    expect(result).toMatchObject({ role: 'member', status: 'ATIVO' });
  });

  test('usuário já participante -> 409 ALREADY_MEMBER e nada é gravado', async () => {
    const { service, repository } = build({
      findMembership: jest.fn().mockResolvedValue({ role: 'member', status: 'ATIVO' }),
    });
    await expect(service.joinGuild(5, 42)).rejects.toMatchObject({ code: 'ALREADY_MEMBER', message: 'Você já participa desta guilda.' });
    expect(repository.upsertActiveMembership).not.toHaveBeenCalled();
  });

  test('guilda lotada -> 409 GUILD_FULL e nada é gravado', async () => {
    const { service, repository } = build({ countActiveMembers: jest.fn().mockResolvedValue(3) });
    await expect(service.joinGuild(5, 42)).rejects.toMatchObject({ code: 'GUILD_FULL', message: 'Guilda Lotada' });
    expect(repository.upsertActiveMembership).not.toHaveBeenCalled();
  });

  test('guilda inexistente ou inativa -> GUILD_NOT_FOUND (404)', async () => {
    const missing = build({ lockGuildForUpdate: jest.fn().mockResolvedValue(null) });
    await expect(missing.service.joinGuild(5, 42)).rejects.toMatchObject({ code: 'GUILD_NOT_FOUND' });

    const inactive = build({ lockGuildForUpdate: jest.fn().mockResolvedValue({ ...GUILD, active: false }) });
    await expect(inactive.service.joinGuild(5, 42)).rejects.toMatchObject({ code: 'GUILD_NOT_FOUND' });
    expect(inactive.repository.countActiveMembers).not.toHaveBeenCalled();
  });

  test('usuário não autenticado -> UnauthenticatedError e nenhuma transação', async () => {
    const { service, withTransaction } = build();
    for (const bad of [null, undefined, 0, -1, 'x']) {
      await expect(service.joinGuild(5, bad)).rejects.toBeInstanceOf(UnauthenticatedError);
    }
    expect(withTransaction).not.toHaveBeenCalled();
  });

  test('id da guilda inválido -> ValidationError em id e nenhuma transação', async () => {
    const { service, withTransaction } = build();
    await expect(service.joinGuild('abc', 42)).rejects.toBeInstanceOf(ValidationError);
    await expect(service.joinGuild('abc', 42)).rejects.toMatchObject({ fields: { id: expect.any(String) } });
    expect(withTransaction).not.toHaveBeenCalled();
  });

  test('corrida: UNIQUE do vínculo no banco vira ALREADY_MEMBER; FK de guilda vira GUILD_NOT_FOUND; FK de usuário vira 401', async () => {
    const race = (error) => build({ upsertActiveMembership: jest.fn().mockRejectedValue(error) });
    await expect(race(new UniqueViolationError('membership')).service.joinGuild(5, 42)).rejects.toMatchObject({ code: 'ALREADY_MEMBER' });
    await expect(race(new ForeignKeyViolationError('guildId')).service.joinGuild(5, 42)).rejects.toMatchObject({ code: 'GUILD_NOT_FOUND' });
    await expect(race(new ForeignKeyViolationError('userId')).service.joinGuild(5, 42)).rejects.toBeInstanceOf(UnauthenticatedError);
  });

  test('erro inesperado do repositório passa adiante sem tradução', async () => {
    const original = new Error('db fora do ar');
    const { service } = build({ countActiveMembers: jest.fn().mockRejectedValue(original) });
    await expect(service.joinGuild(5, 42)).rejects.toBe(original);
  });
});

describe('joinGuild — concorrência na última vaga', () => {
  // Repositório em memória + transações em fila: simula o efeito do SELECT ... FOR UPDATE.
  // Os `await` de "latência" abrem a janela da corrida que existiria sem o bloqueio.
  function serialStore({ max, preload = [] }) {
    const members = new Map(preload.map((userId) => [userId, { role: 'member', status: 'ATIVO' }]));
    let queue = Promise.resolve();
    const tick = () => new Promise((resolve) => setImmediate(resolve));
    const withTransaction = (work) => {
      const run = queue.then(() => work('tx'));
      queue = run.catch(() => {});
      return run;
    };
    const repository = {
      lockGuildForUpdate: async () => ({ id: 1, name: 'G', active: true, maxMembers: max }),
      findMembership: async (_guildId, userId) => members.get(userId) ?? null,
      countActiveMembers: async () => {
        const total = [...members.values()].filter((m) => m.status === 'ATIVO').length;
        await tick();
        return total;
      },
      upsertActiveMembership: async (_tx, { userId, role, status }) => {
        await tick();
        members.set(userId, { role, status });
        return { role, status };
      },
    };
    return { members, service: createGuildService({ repository, withTransaction }) };
  }

  test('4 usuários disputam 1 vaga: só um entra, os demais recebem GUILD_FULL', async () => {
    const { service, members } = serialStore({ max: 3, preload: [100, 101] });
    const results = await Promise.allSettled([1, 2, 3, 4].map((userId) => service.joinGuild(1, userId)));

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(rejected).toHaveLength(3);
    for (const r of rejected) expect(r.reason).toMatchObject({ code: 'GUILD_FULL' });
    expect([...members.values()].filter((m) => m.status === 'ATIVO')).toHaveLength(3);
  });

  test('o mesmo usuário clicando duas vezes entra uma única vez', async () => {
    const { service, members } = serialStore({ max: 10 });
    const results = await Promise.allSettled([service.joinGuild(1, 7), service.joinGuild(1, 7)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.find((r) => r.status === 'rejected').reason).toMatchObject({ code: 'ALREADY_MEMBER' });
    expect(members.size).toBe(1);
  });
});
