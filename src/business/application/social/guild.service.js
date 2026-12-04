// CAMADA 2 — Negócio / subcamada Aplicação | Squad 3
// Orquestra os casos de uso de guilda. Não conhece HTTP, DOM nem SQL.
import {
  ConflictError,
  ForbiddenError,
  ForeignKeyViolationError,
  UnauthenticatedError,
  UniqueViolationError,
  ValidationError,
} from '../../../shared/errors.js';
import {
  ADMIN_LEAVE_DECISION,
  GUILD_CREATOR_ROLE,
  GUILD_ERROR_CODES,
  GUILD_JOINER_ROLE,
  GUILD_MEMBERSHIP_STATUS,
  GUILD_MEMBERS_PREVIEW_LIMIT,
  GUILD_MESSAGES,
  GUILD_ROLES,
  canDeleteGuild,
  decideAdminLeave,
  isGuildClosed,
  isGuildFull,
  parseGuildId,
  parsePositiveId,
  validateGuildInput,
  validateLeaveGuildInput,
  validateListAvailableGuildsInput,
  validateListMyGuildsInput,
} from '../../domain/social/guild-policy.js';
import { withTransaction as defaultWithTransaction } from '../../../persistence/postgres/transaction.js';
import * as defaultRepository from '../../../persistence/repositories/social/guilds.repository.js';
import * as defaultUserDirectory from '../users/user-directory.service.js';
import { GuildForbiddenError, GuildNotFoundError } from './guild-errors.js';

const nameAlreadyUsed = () =>
  new ConflictError(GUILD_ERROR_CODES.NAME_ALREADY_USED, GUILD_MESSAGES.NAME_ALREADY_USED);

const alreadyMember = () => new ConflictError(GUILD_ERROR_CODES.ALREADY_MEMBER, GUILD_MESSAGES.ALREADY_MEMBER);
const guildFull = () => new ConflictError(GUILD_ERROR_CODES.GUILD_FULL, GUILD_MESSAGES.GUILD_FULL);

const invalidCategory = () => new ValidationError({ categoryId: GUILD_MESSAGES.CATEGORY_INVALID });

// Corrida entre duas operações: o banco rejeitou (UNIQUE/FK) depois das pré-verificações.
function interpretPersistenceError(error) {
  if (error instanceof UniqueViolationError && error.field === 'name') return nameAlreadyUsed();
  if (error instanceof UniqueViolationError && error.field === 'membership') return alreadyMember();
  if (error instanceof ForeignKeyViolationError && error.field === 'categoryId') return invalidCategory();
  if (error instanceof ForeignKeyViolationError && error.field === 'guildId') return new GuildNotFoundError();
  if (error instanceof ForeignKeyViolationError && error.field === 'userId') return new UnauthenticatedError();
  return error;
}

/** Fábrica com dependências injetáveis (permite testar sem banco). */
export function createGuildService({
  repository,
  withTransaction,
  userDirectory = defaultUserDirectory,
}) {
  async function createGuild(payload, userId) {
    // 1. Autenticação/identidade
    const authenticatedUserId = parsePositiveId(userId);
    if (authenticatedUserId === null) throw new UnauthenticatedError();

    // 2. Regras de domínio (nome 3–30, categoria informada)
    const { value, errors } = validateGuildInput(payload);
    if (errors) throw new ValidationError(errors);

    // 3. Caso de uso atômico: categoria existe, nome livre, guilda + vínculo admin
    try {
      return await withTransaction(async (tx) => {
        const category = await repository.findCategoryById(value.categoryId, tx);
        if (!category) throw invalidCategory();

        if (await repository.findByName(value.name, tx)) throw nameAlreadyUsed();

        const guild = await repository.createGuildWithAdmin(
          tx,
          {
            name: value.name,
            categoryId: value.categoryId,
            description: value.description,
            adminRole: GUILD_CREATOR_ROLE,
          },
          authenticatedUserId,
        );
        return { ...guild, membership: { userId: authenticatedUserId, role: GUILD_CREATOR_ROLE } };
      });
    } catch (error) {
      throw interpretPersistenceError(error);
    }
  }

  /** Categorias para o formulário (exige usuário autenticado). */
  async function listGuildCategories(userId) {
    if (parsePositiveId(userId) === null) throw new UnauthenticatedError();
    return repository.listCategories();
  }

  /**
   * Issue "Visualizar guildas disponíveis": só ativas e públicas (garantido pela
   * Camada 3), em páginas de até 20, com busca opcional por nome.
   */
  async function listAvailableGuilds(params, userId) {
    const authenticatedUserId = parsePositiveId(userId);
    if (authenticatedUserId === null) throw new UnauthenticatedError();

    const { value, errors } = validateListAvailableGuildsInput(params);
    if (errors) throw new ValidationError(errors);

    const { guilds, hasMore } = await repository.findAvailableGuilds({
      ...value,
      userId: authenticatedUserId,
    });
    return { guilds, hasMore, limit: value.limit, offset: value.offset };
  }

  /**
   * "Suas guildas" (Início): guildas ativas das quais o usuário é membro (inclusive as
   * que criou), da entrada mais recente para a mais antiga, com até 3 membros para os avatares.
   */
  async function listMyGuilds(params, userId) {
    const authenticatedUserId = parsePositiveId(userId);
    if (authenticatedUserId === null) throw new UnauthenticatedError();

    const { value, errors } = validateListMyGuildsInput(params);
    if (errors) throw new ValidationError(errors);

    const { guilds, hasMore } = await repository.findMemberGuilds({
      userId: authenticatedUserId,
      search: value.search,
      limit: value.limit,
      offset: value.offset,
      membersPreviewLimit: GUILD_MEMBERS_PREVIEW_LIMIT,
    });
    return { guilds, hasMore, limit: value.limit, offset: value.offset };
  }

  /**
   * Issue "Ingressar estudante na guilda".
   * Verificação de vagas e inclusão do vínculo na MESMA transação, com a linha da guilda
   * bloqueada (FOR UPDATE): dois ingressos simultâneos na última vaga são serializados.
   * Erros: 400 (id) · 401 · 404 (inexistente/inativa) · 409 (já participa / lotada).
   */
  async function joinGuild(guildId, userId) {
    const authenticatedUserId = parsePositiveId(userId);
    if (authenticatedUserId === null) throw new UnauthenticatedError();

    const parsed = parseGuildId(guildId);
    if (parsed.errors) throw new ValidationError(parsed.errors);
    const id = parsed.value;

    try {
      return await withTransaction(async (tx) => {
        const guild = await repository.lockGuildForUpdate(id, tx);
        if (!guild || !guild.active || isGuildClosed(guild)) throw new GuildNotFoundError();

        const membership = await repository.findMembership(id, authenticatedUserId, tx);
        if (membership?.status === GUILD_MEMBERSHIP_STATUS.ACTIVE) throw alreadyMember();

        // Contagem só DEPOIS do bloqueio: ninguém mais altera as vagas desta guilda até o commit.
        const memberCount = await repository.countActiveMembers(id, tx);
        if (isGuildFull(memberCount, guild.maxMembers)) throw guildFull();

        // Cria o vínculo ou reativa um INATIVO (sempre como membro comum).
        const saved = await repository.upsertActiveMembership(tx, {
          guildId: id,
          userId: authenticatedUserId,
          role: GUILD_JOINER_ROLE,
          status: GUILD_MEMBERSHIP_STATUS.ACTIVE,
        });

        const newCount = memberCount + 1;
        return {
          guildId: id,
          userId: authenticatedUserId,
          role: saved.role,
          status: saved.status,
          memberCount: newCount,
          maxMembers: guild.maxMembers,
          isFull: isGuildFull(newCount, guild.maxMembers),
        };
      });
    } catch (error) {
      throw interpretPersistenceError(error);
    }
  }

  /**
   * Task "Sair da guilda na plataforma".
   * Membro comum: remove o vínculo. Administrador: só sai se houver outro membro e ele
   * indicar `newAdminId` (promoção + remoção na mesma transação).
   * Erros: 400 · 401 · 403 (não é membro) · 404 (guilda inexistente) · 409 (admin único / sem novo admin).
   */
  async function leaveGuild(guildId, userId, newAdminId) {
    const authenticatedUserId = parsePositiveId(userId);
    if (authenticatedUserId === null) throw new UnauthenticatedError();

    const { value, errors } = validateLeaveGuildInput({ guildId, newAdminId }, authenticatedUserId);
    if (errors) throw new ValidationError(errors);

    try {
      return await withTransaction(async (tx) => {
        // 1º a guilda (404), 2º o vínculo do solicitante (403).
        const guild = await repository.findGuildById(value.guildId, tx);
        if (!guild) throw new GuildNotFoundError();

        const membership = await repository.findMembership(value.guildId, authenticatedUserId, tx);
        if (!membership || membership.status !== GUILD_MEMBERSHIP_STATUS.ACTIVE) {
          throw new GuildForbiddenError();
        }

        if (membership.role !== GUILD_ROLES.ADMIN) {
          const removed = await repository.removeMembership(tx, {
            guildId: value.guildId,
            userId: authenticatedUserId,
          });
          if (!removed) throw new GuildForbiddenError();
          return { guildId: value.guildId, left: true };
        }

        // Administrador: bloqueia a guilda para que ninguém entre/saia durante a decisão.
        await repository.lockGuildForUpdate(value.guildId, tx);
        const others = await repository.listOtherMembers(value.guildId, authenticatedUserId, tx);

        const decision = decideAdminLeave({
          otherMemberIds: others.map((member) => member.userId),
          newAdminId: value.newAdminId,
        });

        if (decision === ADMIN_LEAVE_DECISION.BLOCK_SOLE_ADMIN) {
          throw new ConflictError(
            GUILD_ERROR_CODES.SOLE_ADMIN_CANNOT_LEAVE,
            GUILD_MESSAGES.SOLE_ADMIN_CANNOT_LEAVE,
          );
        }
        if (decision === ADMIN_LEAVE_DECISION.REQUIRE_NEW_ADMIN) {
          throw new ConflictError(GUILD_ERROR_CODES.NEW_ADMIN_REQUIRED, GUILD_MESSAGES.NEW_ADMIN_REQUIRED);
        }
        if (decision === ADMIN_LEAVE_DECISION.INVALID_NEW_ADMIN) {
          throw new ValidationError({ newAdminId: GUILD_MESSAGES.NEW_ADMIN_NOT_MEMBER });
        }

        // TRANSFER: promove o novo administrador e remove o vínculo anterior, na mesma transação.
        await repository.updateMemberRole(tx, {
          guildId: value.guildId,
          userId: value.newAdminId,
          role: GUILD_ROLES.ADMIN,
        });
        await repository.removeMembership(tx, { guildId: value.guildId, userId: authenticatedUserId });
        return { guildId: value.guildId, left: true, newAdminId: value.newAdminId };
      });
    } catch (error) {
      throw interpretPersistenceError(error);
    }
  }

  /** Lista os participantes ativos para a tela de detalhes e transferência de administração. */
  async function listGuildMembers(guildId, userId) {
    const authenticatedUserId = parsePositiveId(userId);
    if (authenticatedUserId === null) throw new UnauthenticatedError();

    const parsed = parseGuildId(guildId);
    if (parsed.errors) throw new ValidationError(parsed.errors);

    return withTransaction(async (tx) => {
      const guild = await repository.findGuildById(parsed.value, tx);
      if (!guild || !guild.active || isGuildClosed(guild)) {
        throw new GuildNotFoundError(GUILD_MESSAGES.GUILD_NOT_FOUND_OR_CLOSED);
      }

      const members = await repository.listActiveMembers(parsed.value, tx);
      const profiles = await userDirectory.getPublicProfiles(members.map((member) => member.userId));
      return {
        guildId: parsed.value,
        members: members.map((member) => ({
          id: member.userId,
          name: profiles.get(member.userId)?.name ?? 'Usuário',
          role: member.role,
          joinedAt: member.joinedAt,
        })),
      };
    });
  }

  /** Detalhes públicos da guilda; conteúdo do feed é retornado apenas a membros ATIVOS. */
  async function getGuildDetails(guildId, userId = null) {
    const parsedGuildId = parseGuildId(guildId);
    if (parsedGuildId.errors) throw new ValidationError(parsedGuildId.errors);

    let authenticatedUserId = null;
    if (userId !== null && userId !== undefined) {
      authenticatedUserId = parsePositiveId(userId);
      if (authenticatedUserId === null) throw new UnauthenticatedError();
    }

    async function readDetails(db, membership, guild = null) {
      const currentGuild = guild ?? await repository.findGuildDetails(parsedGuildId.value, db);
      if (!currentGuild || !currentGuild.active || isGuildClosed(currentGuild)) {
        throw new GuildNotFoundError(GUILD_MESSAGES.GUILD_NOT_FOUND_OR_CLOSED);
      }

      const posts = membership
        ? await repository.listGuildPublications(parsedGuildId.value, db)
        : [];
      const profiles = await userDirectory.getPublicProfiles(posts.map((post) => post.authorId));

      return {
        id: currentGuild.id,
        name: currentGuild.name,
        description: currentGuild.description,
        categoryId: currentGuild.categoryId,
        categoryName: currentGuild.categoryName,
        memberCount: currentGuild.memberCount,
        createdAt: currentGuild.createdAt,
        isMember: membership !== null,
        canEdit: membership?.role === GUILD_ROLES.ADMIN,
        publications: posts.map((post) => ({
          id: post.id,
          content: post.content,
          createdAt: post.createdAt,
          author: {
            id: post.authorId,
            name: profiles.get(post.authorId)?.name ?? 'Usuário',
          },
        })),
      };
    }

    if (authenticatedUserId === null) return readDetails(undefined, null);

    return withTransaction(async (tx) => {
      const guild = await repository.findGuildDetails(parsedGuildId.value, tx);
      if (!guild || !guild.active || isGuildClosed(guild)) {
        throw new GuildNotFoundError(GUILD_MESSAGES.GUILD_NOT_FOUND_OR_CLOSED);
      }
      const membership = await repository.lockActiveMembershipForRead(
        parsedGuildId.value,
        authenticatedUserId,
        tx,
      );
      return readDetails(tx, membership, guild);
    });
  }

  /**
   * Issue "Apagar guilda": só o administrador encerra a guilda. Encerramento lógico
   * (`closed_at`) + remoção dos vínculos na MESMA transação, com a linha da guilda bloqueada.
   * Erros: 400 (id) · 401 · 403 (não é admin) · 404 (inexistente ou já encerrada).
   */
  async function deleteGuild(guildId, userId) {
    const requesterId = parsePositiveId(userId);
    if (requesterId === null) throw new UnauthenticatedError();

    const id = parsePositiveId(guildId);
    if (id === null) throw new ValidationError({ id: GUILD_MESSAGES.GUILD_ID_INVALID });

    await withTransaction(async (tx) => {
      const guild = await repository.lockGuildForClosure(id, tx);
      if (!guild || isGuildClosed(guild)) {
        throw new GuildNotFoundError(GUILD_MESSAGES.GUILD_NOT_FOUND_OR_CLOSED);
      }

      const membership = await repository.findMembership(id, requesterId, tx);
      if (!canDeleteGuild(membership)) throw new ForbiddenError(GUILD_MESSAGES.DELETE_FORBIDDEN);

      await repository.closeGuild(id, tx);
      await repository.deleteMembershipsByGuild(id, tx);
    });
  }

  return {
    createGuild,
    listGuildCategories,
    listAvailableGuilds,
    listMyGuilds,
    joinGuild,
    leaveGuild,
    listGuildMembers,
    deleteGuild,
    getGuildDetails,
  };
}

const defaultService = createGuildService({
  repository: defaultRepository,
  withTransaction: defaultWithTransaction,
});

export const createGuild = defaultService.createGuild;
export const listGuildCategories = defaultService.listGuildCategories;
export const listAvailableGuilds = defaultService.listAvailableGuilds;
export const joinGuild = defaultService.joinGuild;
export const leaveGuild = defaultService.leaveGuild;
export const listGuildMembers = defaultService.listGuildMembers;
export const listMyGuilds = defaultService.listMyGuilds;
export const deleteGuild = defaultService.deleteGuild;
export const getGuildDetails = defaultService.getGuildDetails;