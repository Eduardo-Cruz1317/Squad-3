import { describe, test, expect, jest } from '@jest/globals';
import { createGuildService } from '../../../src/business/application/social/guild.service.js';
import {
  ConflictError,
  UnauthenticatedError,
  ValidationError,
} from '../../../src/shared/errors.js';
import { GuildNotFoundError } from '../../../src/business/application/social/guild-errors.js';
import { ForbiddenError } from '../../../src/shared/errors.js';

describe('Serviço de Guildas (guild.service)', () => {
  test('lista guildas com o estado de associação do usuário autenticado', async () => {
    const repository = {
      findAvailableGuilds: jest.fn().mockResolvedValue({
        guilds: [{ id: 5, isMember: true }],
        hasMore: false,
      }),
    };
    const service = createGuildService({ repository, withTransaction: jest.fn() });

    const result = await service.listAvailableGuilds({}, 42);

    expect(repository.findAvailableGuilds).toHaveBeenCalledWith({
      search: null,
      limit: 20,
      offset: 0,
      userId: 42,
    });
    expect(result.guilds[0].isMember).toBe(true);
  });

  test('lista as categorias para um usuário autenticado', async () => {
    const repository = {
      listCategories: jest.fn().mockResolvedValue([{ id: 2, name: 'Exatas' }]),
    };
    const service = createGuildService({ repository, withTransaction: jest.fn() });

    await expect(service.listGuildCategories('42')).resolves.toEqual([{ id: 2, name: 'Exatas' }]);
    expect(repository.listCategories).toHaveBeenCalledTimes(1);
  });

  test('lista as guildas do usuário com busca, paginação e limite de integrantes para preview', async () => {
    const repository = {
      findMemberGuilds: jest.fn().mockResolvedValue({
        guilds: [{ id: 5, name: 'Física', members: [{ id: 2, name: 'Ana' }] }],
        hasMore: true,
      }),
    };
    const service = createGuildService({ repository, withTransaction: jest.fn() });

    await expect(service.listMyGuilds({
      member: 'me',
      search: '  Física  ',
      limit: '3',
      offset: '6',
    }, 42)).resolves.toEqual({
      guilds: [{ id: 5, name: 'Física', members: [{ id: 2, name: 'Ana' }] }],
      hasMore: true,
      limit: 3,
      offset: 6,
    });
    expect(repository.findMemberGuilds).toHaveBeenCalledWith({
      userId: 42,
      search: 'Física',
      limit: 3,
      offset: 6,
      membersPreviewLimit: 3,
    });
  });

  test('recusa usuário não autenticado e filtro inválido antes de consultar repositórios', async () => {
    const repository = {
      listCategories: jest.fn(),
      findMemberGuilds: jest.fn(),
    };
    const service = createGuildService({ repository, withTransaction: jest.fn() });

    await expect(service.listGuildCategories(null)).rejects.toThrow(UnauthenticatedError);
    await expect(service.listMyGuilds({ member: 'all' }, 42)).rejects.toMatchObject({
      name: 'ValidationError',
      fields: { member: expect.any(String) },
    });
    expect(repository.listCategories).not.toHaveBeenCalled();
    expect(repository.findMemberGuilds).not.toHaveBeenCalled();
  });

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
      { name: '  Matemática   Discreta ', categoryId: 2, description: '  Grupo de estudos  ' },
      99
    );

    expect(repository.findCategoryById).toHaveBeenCalledWith(2, 'tx-mock');
    expect(repository.findByName).toHaveBeenCalledWith('Matemática Discreta', 'tx-mock');
    expect(repository.createGuildWithAdmin).toHaveBeenCalledWith(
      'tx-mock',
      { name: 'Matemática Discreta', categoryId: 2, description: 'Grupo de estudos', adminRole: 'admin' },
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
});

describe('Serviço de Guildas — getGuildDetails (Visualizar detalhes)', () => {
  const activeGuild = {
    id: 12,
    name: 'Matemática',
    description: 'Estudos avançados',
    categoryId: 2,
    categoryName: 'Exatas',
    active: true,
    closedAt: null,
    createdAt: new Date('2026-11-30T12:00:00Z'),
    memberCount: 2,
  };
  const posts = [{
    id: 3,
    authorId: 9,
    content: 'Vamos revisar integrais',
    createdAt: new Date('2026-11-30T13:00:00Z'),
  }];
  const buildService = ({ guild = activeGuild, membership = null } = {}) => {
    const repository = {
      findGuildDetails: jest.fn().mockResolvedValue(guild),
      lockActiveMembershipForRead: jest.fn().mockResolvedValue(membership),
      listGuildPublications: jest.fn().mockResolvedValue(posts),
    };
    const userDirectory = {
      getPublicProfiles: jest.fn().mockResolvedValue(new Map([[9, { id: 9, name: 'Carlos Lima' }]])),
    };
    const withTransaction = jest.fn(async (work) => work('tx-mock'));
    return {
      repository,
      userDirectory,
      withTransaction,
      service: createGuildService({ repository, userDirectory, withTransaction }),
    };
  };

  test('visitante recebe detalhes públicos sem consultar vínculo ou publicações', async () => {
    const { service, repository, withTransaction } = buildService();
    const result = await service.getGuildDetails('12');

    expect(result).toMatchObject({
      id: 12,
      name: 'Matemática',
      description: 'Estudos avançados',
      memberCount: 2,
      isMember: false,
      canEdit: false,
      publications: [],
    });
    expect(withTransaction).not.toHaveBeenCalled();
    expect(repository.lockActiveMembershipForRead).not.toHaveBeenCalled();
    expect(repository.listGuildPublications).not.toHaveBeenCalled();
  });

  test('membro ativo recebe publicações e perfil público do autor na mesma transação', async () => {
    const membership = { role: 'member', status: 'ATIVO' };
    const { service, repository, userDirectory } = buildService({ membership });
    const result = await service.getGuildDetails(12, 9);

    expect(result).toMatchObject({
      isMember: true,
      canEdit: false,
      publications: [{
        id: 3,
        content: 'Vamos revisar integrais',
        author: { id: 9, name: 'Carlos Lima' },
      }],
    });
    expect(repository.findGuildDetails).toHaveBeenCalledWith(12, 'tx-mock');
    expect(repository.lockActiveMembershipForRead).toHaveBeenCalledWith(12, 9, 'tx-mock');
    expect(repository.listGuildPublications).toHaveBeenCalledWith(12, 'tx-mock');
    expect(userDirectory.getPublicProfiles).toHaveBeenCalledWith([9]);
  });

  test('administrador ativo recebe canEdit; vínculo inativo nunca consulta as publicações', async () => {
    const admin = buildService({ membership: { role: 'admin', status: 'ATIVO' } });
    await expect(admin.service.getGuildDetails(12, 9)).resolves.toMatchObject({
      isMember: true,
      canEdit: true,
    });

    const inactive = buildService({ membership: null });
    await expect(inactive.service.getGuildDetails(12, 9)).resolves.toMatchObject({
      isMember: false,
      canEdit: false,
      publications: [],
    });
    expect(inactive.repository.listGuildPublications).not.toHaveBeenCalled();
  });

  test('guilda encerrada/inativa retorna 404 e ids ou userId inválidos são rejeitados', async () => {
    const closed = buildService({ guild: { ...activeGuild, closedAt: new Date() } });
    await expect(closed.service.getGuildDetails(12)).rejects.toThrow(GuildNotFoundError);

    const inactive = buildService({ guild: { ...activeGuild, active: false } });
    await expect(inactive.service.getGuildDetails(12)).rejects.toThrow(GuildNotFoundError);

    const { service, repository } = buildService();
    await expect(service.getGuildDetails('abc')).rejects.toThrow(ValidationError);
    await expect(service.getGuildDetails(12, 'abc')).rejects.toThrow(UnauthenticatedError);
    expect(repository.findGuildDetails).not.toHaveBeenCalled();
  });
});

describe('Serviço de Guildas — deleteGuild (Apagar guilda)', () => {
  const adminMembership = { guildId: 10, userId: 7, role: 'admin', status: 'ATIVO' };
  const buildService = ({ guild, membership } = {}) => {
    const repository = {
      lockGuildForClosure: jest.fn().mockResolvedValue(guild === undefined ? { id: 10, name: 'Física', closedAt: null } : guild),
      findMembership: jest.fn().mockResolvedValue(membership === undefined ? adminMembership : membership),
      closeGuild: jest.fn().mockResolvedValue(undefined),
      deleteMembershipsByGuild: jest.fn().mockResolvedValue(undefined),
    };
    const withTransaction = jest.fn(async (callback) => callback('tx-mock'));
    return { repository, withTransaction, service: createGuildService({ repository, withTransaction }) };
  };
  const expectNothingChanged = (repository) => {
    expect(repository.closeGuild).not.toHaveBeenCalled();
    expect(repository.deleteMembershipsByGuild).not.toHaveBeenCalled();
  };

  test('administrador encerra a guilda e remove os vínculos usando o MESMO tx', async () => {
    const { repository, withTransaction, service } = buildService();

    await expect(service.deleteGuild(10, 7)).resolves.toBeUndefined();

    expect(withTransaction).toHaveBeenCalledTimes(1);
    expect(repository.lockGuildForClosure).toHaveBeenCalledWith(10, 'tx-mock');
    expect(repository.findMembership).toHaveBeenCalledWith(10, 7, 'tx-mock');
    expect(repository.closeGuild).toHaveBeenCalledWith(10, 'tx-mock');
    expect(repository.deleteMembershipsByGuild).toHaveBeenCalledWith(10, 'tx-mock');
  });

  describe('Serviço de Guildas — listGuildMembers', () => {
    test('lista integrantes ativos com nomes públicos e função', async () => {
      const repository = {
        findGuildById: jest.fn().mockResolvedValue({
          id: 12,
          active: true,
          closedAt: null,
        }),
        listActiveMembers: jest.fn().mockResolvedValue([
          { userId: 7, role: 'admin', joinedAt: new Date(0) },
          { userId: 8, role: 'member', joinedAt: new Date(1) },
        ]),
      };
      const userDirectory = {
        getPublicProfiles: jest.fn().mockResolvedValue(new Map([
          [7, { id: 7, name: 'Ana Silva' }],
          [8, { id: 8, name: 'Bruno Lima' }],
        ])),
      };
      const service = createGuildService({
        repository,
        withTransaction: async (work) => work('tx-mock'),
        userDirectory,
      });

      await expect(service.listGuildMembers('12', 99)).resolves.toEqual({
        guildId: 12,
        members: [
          { id: 7, name: 'Ana Silva', role: 'admin', joinedAt: new Date(0) },
          { id: 8, name: 'Bruno Lima', role: 'member', joinedAt: new Date(1) },
        ],
      });
      expect(repository.findGuildById).toHaveBeenCalledWith(12, 'tx-mock');
      expect(repository.listActiveMembers).toHaveBeenCalledWith(12, 'tx-mock');
      expect(userDirectory.getPublicProfiles).toHaveBeenCalledWith([7, 8]);
    });

    test('recusa sessão inválida e guilda encerrada', async () => {
      const repository = {
        findGuildById: jest.fn().mockResolvedValue({ id: 12, active: true, closedAt: new Date() }),
        listActiveMembers: jest.fn(),
      };
      const withTransaction = jest.fn(async (work) => work('tx-mock'));
      const service = createGuildService({ repository, withTransaction });

      await expect(service.listGuildMembers(12, null)).rejects.toThrow(UnauthenticatedError);
      await expect(service.listGuildMembers(12, 99)).rejects.toThrow(GuildNotFoundError);
      expect(repository.listActiveMembers).not.toHaveBeenCalled();
    });
  });

  test('aceita ids numéricos em string (vindos da URL)', async () => {
    const { repository, service } = buildService();
    await service.deleteGuild('10', '7');
    expect(repository.closeGuild).toHaveBeenCalledWith(10, 'tx-mock');
  });

  test.each([[null], [undefined], ['abc'], [0], [-1], [1.5]])(
    'guildId inválido (%p) -> ValidationError, sem abrir transação',
    async (badId) => {
      const { withTransaction, service } = buildService();
      await expect(service.deleteGuild(badId, 7)).rejects.toThrow(ValidationError);
      expect(withTransaction).not.toHaveBeenCalled();
    },
  );

  test.each([[null], [undefined], ['x'], [0]])('userId inválido (%p) -> UnauthenticatedError', async (badUser) => {
    const { withTransaction, service } = buildService();
    await expect(service.deleteGuild(10, badUser)).rejects.toThrow(UnauthenticatedError);
    expect(withTransaction).not.toHaveBeenCalled();
  });

  test('guilda inexistente -> GuildNotFoundError e nada é alterado', async () => {
    const { repository, service } = buildService({ guild: null });
    await expect(service.deleteGuild(10, 7)).rejects.toThrow(GuildNotFoundError);
    expect(repository.findMembership).not.toHaveBeenCalled();
    expectNothingChanged(repository);
  });

  test('guilda já encerrada -> GuildNotFoundError e nada é alterado', async () => {
    const { repository, service } = buildService({ guild: { id: 10, name: 'Física', closedAt: new Date() } });
    await expect(service.deleteGuild(10, 7)).rejects.toThrow(GuildNotFoundError);
    expectNothingChanged(repository);
  });

  test('membro comum -> ForbiddenError e nada é alterado', async () => {
    const { repository, service } = buildService({ membership: { ...adminMembership, role: 'member' } });
    await expect(service.deleteGuild(10, 7)).rejects.toThrow(ForbiddenError);
    expectNothingChanged(repository);
  });

  test('admin com vínculo INATIVO -> ForbiddenError', async () => {
    const { repository, service } = buildService({ membership: { ...adminMembership, status: 'INATIVO' } });
    await expect(service.deleteGuild(10, 7)).rejects.toThrow(ForbiddenError);
    expectNothingChanged(repository);
  });

  test('visitante (sem vínculo) -> ForbiddenError e nada é alterado', async () => {
    const { repository, service } = buildService({ membership: null });
    await expect(service.deleteGuild(10, 7)).rejects.toThrow(ForbiddenError);
    expectNothingChanged(repository);
  });

  test('falha ao remover os vínculos propaga o erro (a transação faz rollback)', async () => {
    const { repository, service } = buildService();
    repository.deleteMembershipsByGuild.mockRejectedValue(new Error('db fora do ar'));
    await expect(service.deleteGuild(10, 7)).rejects.toThrow('db fora do ar');
  });
});
