// CAMADA 2 — Negócio / subcamada Domínio | Squad 2 (Quests)
// Validação de quest por monitor: só a quest de GUILDA nasce aguardando validação e só pode ser
// concluída depois que um monitor aprova. Quest comum (individual) é concluída direto. Sem I/O.
import { normalizeText, parsePositiveId } from './quest-policy.js';

export const VALIDATION_STATUS = Object.freeze({
  NOT_REQUIRED: 'nao_requerida',
  AWAITING: 'aguardando',
  APPROVED: 'aprovada',
  REJECTED: 'rejeitada',
});

export const COMPLEMENTARY_HOURS_CATEGORY = 'Horas Complementares';

/** Estados em que a quest ainda não pode ser concluída. */
export const COMPLETION_BLOCKED_VALIDATION = Object.freeze([VALIDATION_STATUS.AWAITING, VALIDATION_STATUS.REJECTED]);

/**
 * Só quest vinculada a uma guilda espera o monitor; quest comum não precisa de validação
 * (a categoria, inclusive Horas Complementares, não muda isso).
 */
export function initialValidationStatus({ isGuild = false } = {}) {
  return isGuild ? VALIDATION_STATUS.AWAITING : VALIDATION_STATUS.NOT_REQUIRED;
}

/** Papéis de conta (users.role). */
export const USER_ROLES = Object.freeze({ STUDENT: 'aluno', MONITOR: 'monitor', ADMIN: 'admin' });

/** Quem pode validar quests: monitor e administrador. */
export function canValidate(role) {
  return role === USER_ROLES.MONITOR || role === USER_ROLES.ADMIN;
}

/** Decisões possíveis do monitor (gravadas em quests.validation_status). */
export const VALIDATION_DECISIONS = Object.freeze([VALIDATION_STATUS.APPROVED, VALIDATION_STATUS.REJECTED]);

export const VALIDATION_NOTE_MAX_LENGTH = 500;

export const VALIDATION_MESSAGES = Object.freeze({
  QUEST_REQUIRED: 'Informe a quest a ser validada.',
  DECISION_INVALID: 'A decisão deve ser "aprovada" ou "rejeitada".',
  NOTE_REQUIRED: 'Informe o motivo da recusa.',
  NOTE_LENGTH: `O motivo deve ter no máximo ${VALIDATION_NOTE_MAX_LENGTH} caracteres.`,
});

/**
 * Entrada da decisão: { questId, decisao: 'aprovada' | 'rejeitada', motivo? }.
 * O motivo é obrigatório ao recusar e opcional ao aprovar.
 */
export function parseValidationDecision(payload) {
  const errors = {};
  const source = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};

  const questId = parsePositiveId(source.questId);
  if (questId === null) errors.questId = VALIDATION_MESSAGES.QUEST_REQUIRED;

  const decision = typeof source.decisao === 'string' ? source.decisao.trim() : '';
  if (!VALIDATION_DECISIONS.includes(decision)) errors.decisao = VALIDATION_MESSAGES.DECISION_INVALID;

  const note = normalizeText(source.motivo);
  if (Array.from(note).length > VALIDATION_NOTE_MAX_LENGTH) errors.motivo = VALIDATION_MESSAGES.NOTE_LENGTH;
  else if (decision === VALIDATION_STATUS.REJECTED && !note) errors.motivo = VALIDATION_MESSAGES.NOTE_REQUIRED;

  if (Object.keys(errors).length) return { errors };
  return { value: { questId, decision, note: note || null } };
}
