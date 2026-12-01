// Squad 3 — caso de uso "Sair da guilda" (Camada 2) com repositório falso (Jest).
import { describe, test, expect, jest } from '@jest/globals';
import { createGuildService } from '../../../src/business/application/social/guild.service.js';
import { UnauthenticatedError, ValidationError } from '../../../src/shared/errors.js';

const GUILD = { id: 5, name: 'Física Básica', active: true, maxMembers: 20 };
const ADMIN = { guildId: 5, userId: 1, role: 'admin', status: 'ATIVO' };
const MEMBER = { guildId: 5, userId: 2, role: 'member', status: 'ATIVO' };

function build(overrides = {}) {
  const repository = {
    findGuildById: jest.fn().mockResolvedValue(GUILD),
    findMembership: jest.fn().mockResolvedValue(MEMBER),
    lockGuildForUpdate: jest.fn().mockResolvedValue(GUILD),
    listOtherMembers: jest.fn().mockResolvedValue([]),
    removeMembership: jest.fn().mockResolvedValue(true),
    updateMemberRole: jest.fn().mockResolvedValue(true),
    ...overrides,
  };
  const withTransaction = jest.fn(async (work) => work('tx-mock'));
  return { repository, withTransaction, service: createGuildService({ repository, withTransaction }) };
}

describe('leaveGuild — validação', () => {
  test('usuário inválido -> UnauthenticatedError e nenhuma transação', async () => {
    const { service, withTransaction } = build();
    await expect(service.leaveGuild(5, null)).rejects.toBeInstanceOf(UnauthenticatedError);
    expect(withTransaction).not.toHaveBeenCalled();
  });

  test.each([
    ['guildId inválido', ['abc', 2, undefined], 'id'],
    ['newAdminId inválido', [5, 2, 'xyz'], 'newAdminId'],
    ['newAdminId igual ao solicitante', [5, 2, 2], 'newAdminId'],
  ])('%s -> ValidationError sem abrir transação', async (_caso, [guildId, userId, newAdminId], field) => {
    const { service, withTransaction } = build();
    const promise = service.leaveGuild(guildId, userId, newAdminId);
    await expect(promise).rejects.toBeInstanceOf(ValidationError);
    await expect(promise).rejects.toMatchObject({ fields: { [field]: expect.any(String) } });
    expect(withTransaction).not.toHaveBeenCalled();
  });
});

describe('leaveGuild — existência e permissão', () => {
  test('guilda inexistente -> GUILD_NOT_FOUND (404) e o vínculo nem é consultado', async () => {
    const { service, repository } = build({ findGuildById: jest.fn().mockResolvedValue(null) });
    await expect(service.leaveGuild(5, 2)).rejects.toMatchObject({ code: 'GUILD_NOT_FOUND' });
    expect(repository.findMembership).not.toHaveBeenCalled();
  });

  test('a existência da guilda é verificada ANTES do vínculo', async () => {
    const { service, repository } = build();
    await service.leaveGuild(5, 2);
    expect(repository.findGuildById.mock.invocationCallOrder[0])
      .toBeLessThan(repository.findMembership.mock.invocationCallOrder[0]);
  });

  test.each([
    ['sem vínculo', null],
    ['vínculo INATIVO', { ...MEMBER, status: 'INATIVO' }],
  ])('solicitante %s -> NOT_GUILD_MEMBER (403) e nada é removido', async (_caso, membership) => {
    const { service, repository } = build({ findMembership: jest.fn().mockResolvedValue(membership) });
    await expect(service.leaveGuild(5, 2)).rejects.toMatchObject({ code: 'NOT_GUILD_MEMBER' });
    expect(repository.removeMembership).not.toHaveBeenCalled();
  });
});

describe('leaveGuild — membro comum', () => {
  test('remove o vínculo diretamente, no mesmo tx, sem listar membros nem promover ninguém', async () => {
    const { service, repository } = build();
    const result = await service.leaveGuild('5', 2);
    expect(repository.removeMembership).toHaveBeenCalledWith('tx-mock', { guildId: 5, userId: 2 });
    expect(repository.listOtherMembers).not.toHaveBeenCalled();
    expect(repository.updateMemberRole).not.toHaveBeenCalled();
    expect(result).toEqual({ guildId: 5, left: true });
  });

  test('newAdminId é ignorado para membro comum', async () => {
    const { service, repository } = build();
    await service.leaveGuild(5, 2, 9);
    expect(repository.updateMemberRole).not.toHaveBeenCalled();
    expect(repository.removeMembership).toHaveBeenCalledTimes(1);
  });

  test('vínculo que sumiu durante a operação -> 403', async () => {
    const { service } = build({ removeMembership: jest.fn().mockResolvedValue(false) });
    await expect(service.leaveGuild(5, 2)).rejects.toMatchObject({ code: 'NOT_GUILD_MEMBER' });
  });
});

describe('leaveGuild — administrador', () => {
  const asAdmin = (others, extra = {}) =>
    build({
      findMembership: jest.fn().mockResolvedValue(ADMIN),
      listOtherMembers: jest.fn().mockResolvedValue(others),
      ...extra,
    });

  test('único membro -> SOLE_ADMIN_CANNOT_LEAVE (409) e nada muda', async () => {
    const { service, repository } = asAdmin([]);
    await expect(service.leaveGuild(5, 1)).rejects.toMatchObject({
      code: 'SOLE_ADMIN_CANNOT_LEAVE',
      message: expect.stringContaining('apagá-la'),
    });
    expect(repository.removeMembership).not.toHaveBeenCalled();
    expect(repository.updateMemberRole).not.toHaveBeenCalled();
  });

  test('com outros membros e sem newAdminId -> NEW_ADMIN_REQUIRED (409)', async () => {
    const { service, repository } = asAdmin([{ userId: 2, role: 'member' }]);
    await expect(service.leaveGuild(5, 1)).rejects.toMatchObject({ code: 'NEW_ADMIN_REQUIRED' });
    expect(repository.removeMembership).not.toHaveBeenCalled();
  });

  test('newAdminId que não pertence à guilda -> ValidationError em newAdminId (400)', async () => {
    const { service, repository } = asAdmin([{ userId: 2, role: 'member' }]);
    const promise = service.leaveGuild(5, 1, 99);
    await expect(promise).rejects.toBeInstanceOf(ValidationError);
    await expect(promise).rejects.toMatchObject({ fields: { newAdminId: expect.any(String) } });
    expect(repository.updateMemberRole).not.toHaveBeenCalled();
    expect(repository.removeMembership).not.toHaveBeenCalled();
  });

  test('transferência válida: bloqueia a guilda, promove e remove, tudo no mesmo tx e nessa ordem', async () => {
    const { service, repository, withTransaction } = asAdmin([
      { userId: 2, role: 'member' },
      { userId: 3, role: 'member' },
    ]);
    const result = await service.leaveGuild(5, 1, '3');

    expect(withTransaction).toHaveBeenCalledTimes(1);
    expect(repository.lockGuildForUpdate).toHaveBeenCalledWith(5, 'tx-mock');
    expect(repository.listOtherMembers).toHaveBeenCalledWith(5, 1, 'tx-mock');
    expect(repository.updateMemberRole).toHaveBeenCalledWith('tx-mock', { guildId: 5, userId: 3, role: 'admin' });
    expect(repository.removeMembership).toHaveBeenCalledWith('tx-mock', { guildId: 5, userId: 1 });
    expect(repository.updateMemberRole.mock.invocationCallOrder[0])
      .toBeLessThan(repository.removeMembership.mock.invocationCallOrder[0]);
    expect(repository.lockGuildForUpdate.mock.invocationCallOrder[0])
      .toBeLessThan(repository.listOtherMembers.mock.invocationCallOrder[0]);
    expect(result).toEqual({ guildId: 5, left: true, newAdminId: 3 });
  });

  test('falha ao remover depois de promover propaga o erro (o rollback é da transação)', async () => {
    const boom = new Error('falha');
    const { service } = asAdmin([{ userId: 2, role: 'member' }], { removeMembership: jest.fn().mockRejectedValue(boom) });
    await expect(service.leaveGuild(5, 1, 2)).rejects.toBe(boom);
  });
});
