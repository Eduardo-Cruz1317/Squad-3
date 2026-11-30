// CAMADA 2 — Negócio / subcamada Aplicação | Squad 2 (Quests)
// Casos de uso da validação por monitor: listar a fila e aprovar/recusar uma quest.
// Enquanto a quest não for aprovada, a conclusão continua bloqueada (quest.service.js).
import { ConflictError, UnauthenticatedError, ValidationError } from '../../../shared/errors.js';
import { QuestForbiddenError as ForbiddenError, QuestNotFoundError as NotFoundError } from './quest-errors.js';
import { parsePositiveId } from '../../domain/quests/quest-policy.js';
import { VALIDATION_STATUS, canValidate, parseValidationDecision } from '../../domain/quests/validation-policy.js';
import * as defaultQuests from '../../../persistence/repositories/quests/quests.repository.js';
import * as defaultValidation from '../../../persistence/repositories/quests/validation.repository.js';

export const VALIDATION_SERVICE_MESSAGES = Object.freeze({
  NOT_MONITOR: 'Apenas monitores podem validar quests.',
  QUEST_NOT_FOUND: 'Quest não encontrada.',
  OWN_QUEST: 'Você não pode validar uma quest sua ou da qual participa.',
  ALREADY_DECIDED: 'Esta quest já foi validada.',
  NOT_AWAITING: 'Esta quest não está aguardando validação.',
  EXPIRED: 'O prazo desta quest expirou.',
});

/** Fábrica com dependências injetáveis (permite testar sem banco). */
export function createValidationService({
  validation = defaultValidation,
  quests = defaultQuests,
  now = () => new Date(),
} = {}) {
  async function assertMonitor(userId) {
    const validatorId = parsePositiveId(userId);
    if (validatorId === null) throw new UnauthenticatedError();
    const role = await validation.findUserRole(validatorId);
    if (role === null) throw new UnauthenticatedError();
    if (!canValidate(role)) throw new ForbiddenError(VALIDATION_SERVICE_MESSAGES.NOT_MONITOR, 'NOT_MONITOR');
    return validatorId;
  }

  /** Fila do monitor: quests aguardando validação (sem as dele). */
  async function listPendingValidations(userId) {
    const validatorId = await assertMonitor(userId);
    return validation.listAwaiting(undefined, { validatorId });
  }

  /** Aprova ou recusa (com motivo) uma quest que está aguardando validação. */
  async function decideValidation(userId, payload) {
    const validatorId = await assertMonitor(userId);

    const { value, errors } = parseValidationDecision(payload);
    if (errors) throw new ValidationError(errors);

    const quest = await quests.findById(value.questId);
    if (!quest) throw new NotFoundError(VALIDATION_SERVICE_MESSAGES.QUEST_NOT_FOUND, 'QUEST_NOT_FOUND');
    if (quest.userId === validatorId || (await quests.isParticipant(quest.id, validatorId))) {
      throw new ForbiddenError(VALIDATION_SERVICE_MESSAGES.OWN_QUEST, 'OWN_QUEST');
    }

    const updated = await validation.recordDecision(undefined, { ...value, validatorId });
    if (updated) return updated;

    // A atualização condicional não pegou: relê para dizer o motivo (outro monitor pode ter decidido antes).
    const current = (await quests.findById(value.questId)) ?? quest;
    if (current.validationStatus === VALIDATION_STATUS.APPROVED || current.validationStatus === VALIDATION_STATUS.REJECTED) {
      throw new ConflictError('VALIDATION_ALREADY_DECIDED', VALIDATION_SERVICE_MESSAGES.ALREADY_DECIDED);
    }
    if (current.status === 'pendente' && new Date(current.deadline) <= now()) {
      throw new ConflictError('QUEST_EXPIRED', VALIDATION_SERVICE_MESSAGES.EXPIRED);
    }
    throw new ConflictError('VALIDATION_NOT_AWAITING', VALIDATION_SERVICE_MESSAGES.NOT_AWAITING);
  }

  return { listPendingValidations, decideValidation };
}

const defaultService = createValidationService();

export const listPendingValidations = defaultService.listPendingValidations;
export const decideValidation = defaultService.decideValidation;
