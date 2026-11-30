// CAMADA 2 — Negócio / subcamada Aplicação | Squad 2 (Quests)
// Casos de uso: criar quest a partir de um modelo, listar e concluir. Não conhece HTTP, DOM nem SQL.
import {
  ConflictError,
  ForeignKeyViolationError,
  UnauthenticatedError,
  UniqueViolationError,
  ValidationError,
} from '../../../shared/errors.js';
import { QuestForbiddenError as ForbiddenError, QuestNotFoundError as NotFoundError } from './quest-errors.js';
import { COMPLETABLE_STATUSES } from '../../domain/quests/expiration-policy.js';
import { resolveLevel } from '../../domain/quests/level-policy.js';
import {
  QUEST_INITIAL_STATUS,
  parsePositiveId,
  validateQuestInput,
} from '../../domain/quests/quest-policy.js';
import {
  COMPLEMENTARY_HOURS_CATEGORY,
  COMPLETION_BLOCKED_VALIDATION,
  initialValidationStatus,
} from '../../domain/quests/validation-policy.js';
import { computeQuestXp } from '../../domain/quests/xp-policy.js';
import { withTransaction as defaultWithTransaction } from '../../../persistence/postgres/transaction.js';
import * as defaultProgress from '../../../persistence/repositories/quests/progress.repository.js';
import * as defaultQuests from '../../../persistence/repositories/quests/quests.repository.js';
import * as defaultTemplates from '../../../persistence/repositories/quests/modelos.repository.js';
import * as defaultIntegrations from './integrations.js';

export const SERVICE_MESSAGES = Object.freeze({
  TEMPLATE_NOT_FOUND: 'Modelo de quest não encontrado.',
  TEMPLATE_INACTIVE: 'Este modelo de quest está desativado.',
  NOT_GUILD_MEMBER: 'Você não é membro ativo desta guilda.',
  DURATION_REQUIRED: 'Informe a duração em horas para Horas Complementares.',
  CATEGORY_NOT_FOUND: 'Categoria inexistente.',
  QUEST_NOT_FOUND: 'Quest não encontrada.',
  NO_ACCESS: 'Você não tem acesso a esta quest.',
  VALIDATION_PENDING: 'Validação pendente',
  ALREADY_COMPLETED: 'Quest já concluída',
  EXPIRED: 'O prazo desta quest expirou',
  KEY_REUSED: 'Esta chave de idempotência já foi usada.',
});

const templateNotFound = () => new NotFoundError(SERVICE_MESSAGES.TEMPLATE_NOT_FOUND, 'TEMPLATE_NOT_FOUND');

// Corrida entre a checagem e o INSERT: o banco rejeitou pela FK.
function interpretCreationError(error) {
  if (error instanceof ForeignKeyViolationError && error.field === 'templateId') return templateNotFound();
  if (error instanceof ForeignKeyViolationError && error.field === 'userId') return new UnauthenticatedError();
  return error;
}

function interpretCompletionError(error) {
  if (error instanceof UniqueViolationError && error.field === 'quest') {
    return new ConflictError('QUEST_ALREADY_COMPLETED', SERVICE_MESSAGES.ALREADY_COMPLETED);
  }
  if (error instanceof UniqueViolationError && error.field === 'idempotencyKey') {
    return new ConflictError('IDEMPOTENCY_KEY_REUSED', SERVICE_MESSAGES.KEY_REUSED);
  }
  return error;
}

/** Fábrica com dependências injetáveis (permite testar sem banco). */
export function createQuestService({
  repository = defaultQuests,
  templates = defaultTemplates,
  progress = defaultProgress,
  integrations = defaultIntegrations,
  withTransaction = defaultWithTransaction,
  now = () => new Date(),
} = {}) {
  /** Acesso a uma quest: o dono ou quem participa dela. */
  async function assertAccess(quest, userId, db) {
    if (quest.userId === userId) return;
    if (await repository.isParticipant(quest.id, userId, db)) return;
    throw new ForbiddenError(SERVICE_MESSAGES.NO_ACCESS);
  }

  /**
   * Cria uma quest a partir de um modelo. O dono vem da sessão; XP, dificuldade, categoria e validação
   * vêm do modelo e das policies. Guilda: a quest e a participação do criador entram na MESMA transação.
   */
  async function createQuest(payload, userId) {
    const authenticatedUserId = parsePositiveId(userId);
    if (authenticatedUserId === null) throw new UnauthenticatedError();

    const { value, errors } = validateQuestInput(payload, now());
    if (errors) throw new ValidationError(errors);

    const template = await templates.findById(value.templateId);
    if (!template) throw templateNotFound();
    if (!template.active) throw new ConflictError('TEMPLATE_INACTIVE', SERVICE_MESSAGES.TEMPLATE_INACTIVE);

    const isGuild = value.guildId !== null;
    if (isGuild && !(await integrations.isActiveMember(authenticatedUserId, value.guildId))) {
      throw new ForbiddenError(SERVICE_MESSAGES.NOT_GUILD_MEMBER, 'NOT_GUILD_MEMBER');
    }
    const isComplementaryHours = template.category.name === COMPLEMENTARY_HOURS_CATEGORY;
    if (isComplementaryHours && value.durationHours === null) {
      throw new ValidationError({ durationHours: SERVICE_MESSAGES.DURATION_REQUIRED });
    }
    // A duração só tem sentido em Horas Complementares; nas demais categorias é ignorada.
    const durationHours = isComplementaryHours ? value.durationHours : null;

    try {
      return await withTransaction(async (tx) => {
        const quest = await repository.insertQuest(tx, {
          userId: authenticatedUserId,
          templateId: template.id,
          categoryId: template.category.id,
          title: value.title,
          description: value.description,
          deadline: value.deadline,
          difficulty: template.difficulty,
          xp: computeQuestXp({ defaultXp: template.defaultXp, isGuild }),
          guildId: value.guildId,
          isGuild,
          durationHours,
          status: QUEST_INITIAL_STATUS,
          validationStatus: initialValidationStatus({ isGuild, categoryName: template.category.name }),
        });
        if (isGuild) {
          await repository.insertParticipation(tx, {
            questId: quest.id,
            userId: authenticatedUserId,
            guildId: value.guildId,
          });
        }
        return quest;
      });
    } catch (error) {
      throw interpretCreationError(error);
    }
  }

  /** Quests pendentes e no prazo do usuário (próprias e com participação), por prazo. */
  async function listQuests(userId, { categoryId = null } = {}) {
    const authenticatedUserId = parsePositiveId(userId);
    if (authenticatedUserId === null) throw new UnauthenticatedError();

    if (categoryId !== null && !(await repository.categoryExists(categoryId))) {
      throw new ValidationError({ categoria: SERVICE_MESSAGES.CATEGORY_NOT_FOUND });
    }
    return repository.listActive(undefined, { userId: authenticatedUserId, categoryId });
  }

  /**
   * Conclui a quest: tudo em uma transação (conclusão, XP, nível, Gold e atividade) — qualquer falha desfaz tudo.
   * A atualização condicional garante que só uma de duas conclusões simultâneas passe.
   */
  async function completeQuest(userId, questId, idempotencyKey) {
    const authenticatedUserId = parsePositiveId(userId);
    if (authenticatedUserId === null) throw new UnauthenticatedError();

    try {
      return await withTransaction(async (tx) => {
        const quest = await repository.findById(questId, tx);
        if (!quest) throw new NotFoundError(SERVICE_MESSAGES.QUEST_NOT_FOUND, 'QUEST_NOT_FOUND');
        await assertAccess(quest, authenticatedUserId, tx);
        if (COMPLETION_BLOCKED_VALIDATION.includes(quest.validationStatus)) {
          throw new ForbiddenError(SERVICE_MESSAGES.VALIDATION_PENDING, 'VALIDATION_PENDING');
        }

        const updated = await repository.markCompleted(tx, { questId, statuses: COMPLETABLE_STATUSES,
          blockedValidation: COMPLETION_BLOCKED_VALIDATION,
        });
        if (!updated) {
          // Relê: numa disputa, o estado lido no início pode estar velho.
          const current = await repository.findById(questId, tx);
          if (current?.status === 'concluida') {
            throw new ConflictError('QUEST_ALREADY_COMPLETED', SERVICE_MESSAGES.ALREADY_COMPLETED);
          }
          if (COMPLETION_BLOCKED_VALIDATION.includes(current?.validationStatus)) {
            throw new ForbiddenError(SERVICE_MESSAGES.VALIDATION_PENDING, 'VALIDATION_PENDING');
          }
          throw new ConflictError('QUEST_EXPIRED', SERVICE_MESSAGES.EXPIRED);
        }

        const completion = await repository.insertCompletion(tx, {
          questId,
          userId: authenticatedUserId,
          idempotencyKey,
          xpAwarded: quest.xp,
        });
        const { totalXp, level: storedLevel } = await progress.addXp(tx, { userId: authenticatedUserId, xp: quest.xp });
        const level = resolveLevel(totalXp);
        if (level !== storedLevel) await progress.setLevel(tx, { userId: authenticatedUserId, level });

        await integrations.creditGoldForQuest(
          { conclusionId: completion.id, userId: authenticatedUserId, dificuldade: quest.difficulty, isGuilda: quest.isGuild },
          tx,
        );
        await integrations.registrarAtividade({ userId: authenticatedUserId, conclusionId: completion.id }, tx);

        return {
          questId,
          completionId: completion.id,
          status: 'concluida',
          xpAwarded: quest.xp,
          totalXp,
          level,
        };
      });
    } catch (error) {
      throw interpretCompletionError(error);
    }
  }

  /** Categorias para o formulário (dados de referência, sem dado de usuário). */
  async function listQuestCategories() {
    return repository.listCategories();
  }


  async function completeQuest(questId, userId) {
    const authenticatedUserId = parsePositiveId(userId);
    const id = parsePositiveId(questId);
    if (!authenticatedUserId) throw new UnauthenticatedError();
    if (!id) throw new ValidationError({ questId: 'Quest inválida.' });
    return withTransaction((tx) => repository.completeQuest(tx, id, authenticatedUserId));
  }

  async function listXpHistory(userId, period = {}) {
    const authenticatedUserId = parsePositiveId(userId);
    if (!authenticatedUserId) throw new UnauthenticatedError();
    return repository.listXpHistory(authenticatedUserId, period);
  }

  return { createQuest, listQuestCategories, completeQuest, listXpHistory };

}

const defaultService = createQuestService();

export const createQuest = defaultService.createQuest;
export const listQuests = defaultService.listQuests;
export const completeQuest = defaultService.completeQuest;
export const listQuestCategories = defaultService.listQuestCategories;
export const completeQuest = defaultService.completeQuest;
export const listXpHistory = defaultService.listXpHistory;
