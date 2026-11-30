// CAMADA 2 — Negócio / subcamada Domínio | Squad 2 (Quests)
// Regras puras da entrada de quests: sem I/O, sem SQL, sem HTTP.

export const QUEST_TITLE_MIN_LENGTH = 3;
export const QUEST_TITLE_MAX_LENGTH = 100;
export const QUEST_DESCRIPTION_MAX_LENGTH = 1000;
export const QUEST_DURATION_MAX_HOURS = 999.9;
export const IDEMPOTENCY_KEY_MIN_LENGTH = 8;
export const IDEMPOTENCY_KEY_MAX_LENGTH = 100;

/** Toda quest nasce "pendente". */
export const QUEST_INITIAL_STATUS = 'pendente';

export const QUEST_MESSAGES = Object.freeze({
  TEMPLATE_REQUIRED: 'Selecione um modelo de quest.',
  TEMPLATE_INVALID: 'Selecione um modelo de quest válido.',
  TITLE_REQUIRED: 'Informe o título da quest.',
  TITLE_LENGTH: `O título deve ter entre ${QUEST_TITLE_MIN_LENGTH} e ${QUEST_TITLE_MAX_LENGTH} caracteres.`,
  DESCRIPTION_LENGTH: `A descrição deve ter no máximo ${QUEST_DESCRIPTION_MAX_LENGTH} caracteres.`,
  DEADLINE_REQUIRED: 'Informe o prazo da quest.',
  DEADLINE_INVALID: 'Informe o prazo em ISO 8601 com fuso, por exemplo 2026-12-05T18:00:00-03:00.',
  DEADLINE_PAST: 'O prazo deve ser uma data futura.',
  GUILD_INVALID: 'Selecione uma guilda válida.',
  DURATION_INVALID: `A duração deve ser maior que zero, com no máximo 1 casa decimal e até ${QUEST_DURATION_MAX_HOURS} horas.`,
  CATEGORY_INVALID: 'A categoria deve ser um número inteiro positivo.',
  QUEST_ID_INVALID: 'O identificador da quest deve ser um número inteiro positivo.',
  IDEMPOTENCY_REQUIRED: 'Informe o cabeçalho Idempotency-Key.',
  IDEMPOTENCY_INVALID: `O Idempotency-Key deve ter de ${IDEMPOTENCY_KEY_MIN_LENGTH} a ${IDEMPOTENCY_KEY_MAX_LENGTH} caracteres (letras, números, "_" e "-").`,
});

/** NFC + sem caracteres invisíveis/de controle + espaços colapsados + trim. */
export function normalizeText(raw) {
  if (typeof raw !== 'string') return '';
  return raw.normalize('NFC').replace(/[\p{Cf}\p{Cc}]/gu, ' ').replace(/\s+/g, ' ').trim();
}

/** Aceita inteiro positivo (number ou string numérica). Retorna number ou null. */
export function parsePositiveId(raw) {
  if (typeof raw === 'number') return Number.isSafeInteger(raw) && raw > 0 ? raw : null;
  if (typeof raw === 'string' && /^\d{1,15}$/.test(raw.trim())) {
    const value = Number(raw.trim());
    return value > 0 ? value : null;
  }
  return null;
}

const countChars = (text) => Array.from(text).length;
const isProvided = (value) => value !== undefined && value !== null && value !== '';

// AAAA-MM-DDTHH:MM[:SS[.fff]] seguido de Z ou ±HH:MM (o fuso é obrigatório).
const ISO_WITH_ZONE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-](\d{2}):(\d{2}))$/;

/** Converte ISO 8601 com fuso em Date; null se o formato ou o calendário forem inválidos. */
export function parseIsoDateTimeWithZone(raw) {
  if (typeof raw !== 'string') return null;
  const match = ISO_WITH_ZONE.exec(raw.trim());
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1, 6).map(Number);
  const second = Number(match[6] ?? 0);
  const offsetHour = Number(match[8] ?? 0);
  const offsetMinute = Number(match[9] ?? 0);
  const calendar = new Date(Date.UTC(year, month - 1, day));
  const validCalendar =
    calendar.getUTCFullYear() === year && calendar.getUTCMonth() === month - 1 && calendar.getUTCDate() === day;
  if (!validCalendar || hour > 23 || minute > 59 || second > 59 || offsetHour > 23 || offsetMinute > 59) return null;
  const parsed = new Date(raw.trim());
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function parseDurationHours(raw) {
  const value = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw;
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const oneDecimal = Math.abs(value * 10 - Math.round(value * 10)) < 1e-9;
  return value > 0 && value <= QUEST_DURATION_MAX_HOURS && oneDecimal ? Math.round(value * 10) / 10 : null;
}

/**
 * Valida e normaliza a criação de quest a partir de um modelo.
 * `now` é o instante atual (o serviço informa) para exigir prazo futuro.
 * Só lê os campos personalizáveis: XP, dificuldade, categoria, status e usuário enviados pelo cliente são ignorados.
 * Retorna { value, errors }; `errors` é null quando válido.
 */
export function validateQuestInput(payload, now = new Date()) {
  const input = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
  const errors = {};

  const templateId = parsePositiveId(input.templateId);
  if (!isProvided(input.templateId)) errors.templateId = QUEST_MESSAGES.TEMPLATE_REQUIRED;
  else if (templateId === null) errors.templateId = QUEST_MESSAGES.TEMPLATE_INVALID;

  const title = normalizeText(input.title);
  if (!title) errors.title = QUEST_MESSAGES.TITLE_REQUIRED;
  else if (countChars(title) < QUEST_TITLE_MIN_LENGTH || countChars(title) > QUEST_TITLE_MAX_LENGTH) {
    errors.title = QUEST_MESSAGES.TITLE_LENGTH;
  }

  const description = typeof input.description === 'string' ? input.description.normalize('NFC').trim() : '';
  if (countChars(description) > QUEST_DESCRIPTION_MAX_LENGTH) errors.description = QUEST_MESSAGES.DESCRIPTION_LENGTH;

  let deadline = null;
  if (!isProvided(input.deadline)) errors.deadline = QUEST_MESSAGES.DEADLINE_REQUIRED;
  else {
    const parsed = parseIsoDateTimeWithZone(input.deadline);
    if (!parsed) errors.deadline = QUEST_MESSAGES.DEADLINE_INVALID;
    else if (parsed.getTime() <= now.getTime()) errors.deadline = QUEST_MESSAGES.DEADLINE_PAST;
    else deadline = parsed.toISOString();
  }

  let guildId = null;
  if (isProvided(input.guildId)) {
    guildId = parsePositiveId(input.guildId);
    if (guildId === null) errors.guildId = QUEST_MESSAGES.GUILD_INVALID;
  }

  let durationHours = null;
  if (isProvided(input.durationHours)) {
    durationHours = parseDurationHours(input.durationHours);
    if (durationHours === null) errors.durationHours = QUEST_MESSAGES.DURATION_INVALID;
  }

  if (Object.keys(errors).length > 0) return { value: null, errors };
  return {
    value: { templateId, title, description: description || null, deadline, guildId, durationHours },
    errors: null,
  };
}

/** Filtros da listagem (?categoria=<id>, opcional). */
export function parseListQuery(query) {
  const raw = query?.categoria;
  if (!isProvided(raw)) return { value: { categoryId: null }, errors: null };
  const categoryId = parsePositiveId(raw);
  if (categoryId === null) return { value: null, errors: { categoria: QUEST_MESSAGES.CATEGORY_INVALID } };
  return { value: { categoryId }, errors: null };
}

/** Cabeçalho Idempotency-Key (obrigatório na conclusão). */
export function parseIdempotencyKey(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') {
    return { value: null, errors: { idempotencyKey: QUEST_MESSAGES.IDEMPOTENCY_REQUIRED } };
  }
  const key = raw.trim();
  const valid =
    key.length >= IDEMPOTENCY_KEY_MIN_LENGTH && key.length <= IDEMPOTENCY_KEY_MAX_LENGTH && /^[A-Za-z0-9_-]+$/.test(key);
  return valid
    ? { value: key, errors: null }
    : { value: null, errors: { idempotencyKey: QUEST_MESSAGES.IDEMPOTENCY_INVALID } };
}

/** Id de quest vindo da URL. */
export function parseQuestId(raw) {
  const questId = parsePositiveId(raw);
  return questId === null
    ? { value: null, errors: { id: QUEST_MESSAGES.QUEST_ID_INVALID } }
    : { value: questId, errors: null };
}
