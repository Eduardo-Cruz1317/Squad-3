// CAMADA 2 — Negócio / subcamada Domínio | Squad 2 (Quests)
// Validação de quest por terceiro (monitor, ainda não implementado). Sem I/O.

export const VALIDATION_STATUS = Object.freeze({
  NOT_REQUIRED: 'nao_requerida',
  AWAITING: 'aguardando',
  APPROVED: 'aprovada',
  REJECTED: 'rejeitada',
});

export const COMPLEMENTARY_HOURS_CATEGORY = 'Horas Complementares';

/** Estados em que a quest ainda não pode ser concluída. */
export const COMPLETION_BLOCKED_VALIDATION = Object.freeze([VALIDATION_STATUS.AWAITING, VALIDATION_STATUS.REJECTED]);

/** Quest de guilda ou de Horas Complementares nasce aguardando validação. */
export function initialValidationStatus({ isGuild, categoryName }) {
  return isGuild || categoryName === COMPLEMENTARY_HOURS_CATEGORY
    ? VALIDATION_STATUS.AWAITING
    : VALIDATION_STATUS.NOT_REQUIRED;
}
