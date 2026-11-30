// CAMADA 1 — Apresentação | Squad 2 (Quests)
// Contrato do payload de POST /api/v1/quests: só o FORMATO da requisição (tipos).
// As regras (obrigatoriedade, limites, prazo) ficam na Camada 2 (quest-policy.js).

const STRING_FIELDS = ['title', 'description', 'deadline'];
const NUMBER_OR_STRING_FIELDS = ['templateId', 'guildId', 'durationHours'];

export const CONTRACT_MESSAGES = Object.freeze({
  templateId: 'O modelo deve ser um número.',
  guildId: 'A guilda deve ser um número.',
  durationHours: 'A duração deve ser um número.',
  title: 'O título deve ser um texto.',
  description: 'A descrição deve ser um texto.',
  deadline: 'O prazo deve ser um texto no formato ISO 8601 com fuso.',
});

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isAbsent = (value) => value === undefined || value === null;

/**
 * Confere os tipos e copia SÓ os campos que o estudante pode informar.
 * Retorna { value, errors }; `errors` é null quando o formato está correto.
 * `value` sem campos extras: xp, difficulty, categoryId, status, userId etc. nunca passam daqui.
 */
export function parseCreateQuestPayload(body) {
  if (!isPlainObject(body)) return { value: null, errors: null, invalidJson: true };

  const errors = {};
  for (const field of NUMBER_OR_STRING_FIELDS) {
    if (!isAbsent(body[field]) && typeof body[field] !== 'number' && typeof body[field] !== 'string') {
      errors[field] = CONTRACT_MESSAGES[field];
    }
  }
  for (const field of STRING_FIELDS) {
    if (!isAbsent(body[field]) && typeof body[field] !== 'string') errors[field] = CONTRACT_MESSAGES[field];
  }

  if (Object.keys(errors).length > 0) return { value: null, errors };
  return {
    value: {
      templateId: body.templateId,
      title: body.title,
      description: body.description,
      deadline: body.deadline,
      guildId: body.guildId,
      durationHours: body.durationHours,
    },
    errors: null,
  };
}
