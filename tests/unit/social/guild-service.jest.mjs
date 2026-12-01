import { describe, test, expect, jest } from '@jest/globals';
import { createGuildService } from '../../../src/business/application/social/guild.service.js';
import {
  ConflictError,
  UnauthenticatedError,
  ValidationError,
} from '../../../src/shared/errors.js';

describe('Serviço de Guildas (guild.service)', () => {
  test('cria guilda com sucesso quando usuário, categoria e nome são válidos', async () => {
    const repository = {
      findCategoryById: jest.fn().mockResolvedValue({ id: 2, name: 'Exatas' }),
      findByName: jest.fn().mockResolvedValue(null),
      createGuildWithAdmin: jest.fn().mockResolvedValue({
        id: 10,
        name: 'Matemática Discreta',
        categoryId: 2,
      }),
      listCategories: jest.fn(),
    };
    const withTransaction = jest.fn(async (callback) => callback('tx-mock'));
    const service = createGuildService({ repository, withTransaction });

    const result = await service.createGuild(
      { name: '  Matemática   Discreta ', categoryId: 2 },
      99
    );

    expect(repository.findCategoryById).toHaveBeenCalledWith(2, 'tx-mock');
    expect(repository.findByName).toHaveBeenCalledWith('Matemática Discreta', 'tx-mock');
    expect(repository.createGuildWithAdmin).toHaveBeenCalledWith(
      'tx-mock',
      { name: 'Matemática Discreta', categoryId: 2, description: '', adminRole: 'admin' },
      99
    );
    expect(result.membership).toEqual({ userId: 99, role: 'admin' });
  });

  test('lança UnauthenticatedError se userId for inválido', async () => {
    const service = createGuildService({ repository: {}, withTransaction: jest.fn() });
    await expect(service.createGuild({ name: 'Guilda Teste', categoryId: 1 }, null))
      .rejects.toThrow(UnauthenticatedError);
  });

  test('lança ValidationError antes da transação quando os dados da guilda são inválidos', async () => {
    const repository = {
      findCategoryById: jest.fn(),
      findByName: jest.fn(),
      createGuildWithAdmin: jest.fn(),
    };
    const withTransaction = jest.fn();
    const service = createGuildService({ repository, withTransaction });

    await expect(service.createGuild({ name: 'ab', categoryId: 1 }, 7))
      .rejects.toMatchObject({
        name: 'ValidationError',
        fields: { name: expect.any(String) },
      });

    expect(withTransaction).not.toHaveBeenCalled();
    expect(repository.findCategoryById).not.toHaveBeenCalled();
    expect(repository.findByName).not.toHaveBeenCalled();
    expect(repository.createGuildWithAdmin).not.toHaveBeenCalled();
  });

  test('lança ConflictError quando já existe guilda com o mesmo nome', async () => {
    const repository = {
      findCategoryById: jest.fn().mockResolvedValue({ id: 1 }),
      findByName: jest.fn().mockResolvedValue({ id: 5, name: 'Devs JS' }),
      createGuildWithAdmin: jest.fn(),
    };
    const withTransaction = jest.fn(async (callback) => callback('tx-mock'));
    const service = createGuildService({ repository, withTransaction });

    await expect(service.createGuild({ name: 'Devs JS', categoryId: 1 }, 7))
      .rejects.toThrow(ConflictError);
    expect(repository.createGuildWithAdmin).not.toHaveBeenCalled();
  });

  test('lança ValidationError quando a categoria não existe no banco', async () => {
    const repository = {
      findCategoryById: jest.fn().mockResolvedValue(null),
      findByName: jest.fn(),
      createGuildWithAdmin: jest.fn(),
    };
    const withTransaction = jest.fn(async (callback) => callback('tx-mock'));
    const service = createGuildService({ repository, withTransaction });

    await expect(service.createGuild({ name: 'Nova Guilda', categoryId: 999 }, 7))
      .rejects.toThrow(ValidationError);
  });

  test('visitante recebe dados públicos sem consultar publicações', async () => {
    const repository = {
      findGuildDetails: jest.fn().mockResolvedValue({
        id: 12,
        name: 'Matemática',
        description: 'Estudos em grupo',
        categoryId: 2,
        categoryName: 'Exatas',
        active: true,
        closedAt: null,
        memberCount: 4,
      }),
      findMembership: jest.fn(),
      listGuildPublications: jest.fn(),
    };
    const service = createGuildService({ repository, withTransaction: jest.fn() });

    await expect(service.getGuildDetails('12')).resolves.toMatchObject({
      id: 12,
      description: 'Estudos em grupo',
      memberCount: 4,
      isMember: false,
      canEdit: false,
      publications: [],
    });
    expect(repository.findMembership).not.toHaveBeenCalled();
    expect(repository.listGuildPublications).not.toHaveBeenCalled();
  });

  test('membro ativo recebe publicações, mas não pode editar', async () => {
    const publications = [{ id: 1, authorId: 9, content: 'Vamos estudar', createdAt: new Date() }];
    const repository = {
      findGuildDetails: jest.fn().mockResolvedValue({
        id: 12, name: 'Matemática', active: true, closedAt: null, memberCount: 2,
      }),
      lockActiveMembershipForRead: jest.fn().mockResolvedValue({ status: 'ATIVO', role: 'member' }),
      listGuildPublications: jest.fn().mockResolvedValue(publications),
    };
    const withTransaction = async (work) => work('tx-mock');
    const service = createGuildService({ repository, withTransaction });

    await expect(service.getGuildDetails(12, 9)).resolves.toMatchObject({
      isMember: true,
      canEdit: false,
      publications,
    });
    expect(repository.lockActiveMembershipForRead).toHaveBeenCalledWith(12, 9, 'tx-mock');
    expect(repository.listGuildPublications).toHaveBeenCalledWith(12, 'tx-mock');
  });

  test('administrador recebe controles de edição e publicações', async () => {
    const repository = {
      findGuildDetails: jest.fn().mockResolvedValue({
        id: 12, name: 'Matemática', active: true, closedAt: null, memberCount: 1,
      }),
      lockActiveMembershipForRead: jest.fn().mockResolvedValue({ status: 'ATIVO', role: 'admin' }),
      listGuildPublications: jest.fn().mockResolvedValue([]),
    };
    const service = createGuildService({ repository, withTransaction: async (work) => work('tx-mock') });

    await expect(service.getGuildDetails(12, 9)).resolves.toMatchObject({
      isMember: true,
      canEdit: true,
      publications: [],
    });
  });

  test('não expõe publicações sem vínculo ativo e trata guilda encerrada como não encontrada', async () => {
    const repository = {
      findGuildDetails: jest.fn()
        .mockResolvedValueOnce({ id: 12, active: true, closedAt: null, memberCount: 1 })
        .mockResolvedValueOnce({ id: 12, active: true, closedAt: new Date(), memberCount: 0 }),
      lockActiveMembershipForRead: jest.fn().mockResolvedValue(null),
      listGuildPublications: jest.fn(),
    };
    const service = createGuildService({ repository, withTransaction: async (work) => work('tx-mock') });

    await expect(service.getGuildDetails(12, 9)).resolves.toMatchObject({
      isMember: false,
      canEdit: false,
      publications: [],
    });
    expect(repository.listGuildPublications).not.toHaveBeenCalled();
    await expect(service.getGuildDetails(12)).rejects.toMatchObject({ code: 'GUILD_NOT_FOUND' });
    expect(repository.lockActiveMembershipForRead).toHaveBeenCalledTimes(1);
  });

  test('valida o identificador da guilda e a credencial opcional', async () => {
    const repository = { findGuildDetails: jest.fn() };
    const service = createGuildService({ repository, withTransaction: jest.fn() });

    await expect(service.getGuildDetails('abc')).rejects.toThrow(ValidationError);
    await expect(service.getGuildDetails(1, 'abc')).rejects.toThrow(UnauthenticatedError);
    expect(repository.findGuildDetails).not.toHaveBeenCalled();
  });
});
