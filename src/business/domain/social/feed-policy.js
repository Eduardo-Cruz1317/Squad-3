// CAMADA 2 — Negócio / subcamada Domínio | Squad 3
// Regras puras do feed de atividades: sem I/O, sem SQL, sem HTTP.

/** Mesmo limite do campo do PostComposer (frontend). */
export const POST_CONTENT_MAX_LENGTH = 500;
/** Quantas publicações o feed devolve por vez (carga inicial e atualização incremental). */
export const FEED_PAGE_LIMIT = 50;
/** Quantas sugestões de cada tipo aparecem no feed vazio. */
export const FEED_RECOMMENDATIONS_LIMIT = 5;

export const FEED_ERROR_CODES = Object.freeze({
  GUILD_MEMBERSHIP_REQUIRED: 'GUILD_MEMBERSHIP_REQUIRED',
});

export const FEED_MESSAGES = Object.freeze({
  SINCE_INVALID: 'O parâmetro since deve ser uma data ISO 8601 com fuso horário (ex.: 2026-11-30T12:00:00.000Z).',
  BEFORE_ID_INVALID: 'O parâmetro beforeId deve ser um identificador positivo.',
  CONTENT_REQUIRED: 'Escreva algo antes de publicar.',
  CONTENT_TOO_LONG: `A publicação deve ter no máximo ${POST_CONTENT_MAX_LENGTH} caracteres.`,
  GUILD_INVALID: 'Guilda inválida.',
  GUILD_MEMBERSHIP_REQUIRED: 'Você só pode publicar em guildas das quais participa.',
});

// Data e hora com fuso obrigatório: "Z" ou "+hh:mm"/"-hh:mm". Até microssegundos.
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:\d{2})$/;

/**
 * Valida `since` (texto da query string). Ausente/vazio -> { value: null }.
 * Válido -> { value: string ISO normalizada em UTC }. Inválido -> { error }.
 */
export function parseSince(raw) {
  if (raw === undefined || raw === null || raw === '') return { value: null, error: null };
  if (typeof raw !== 'string' || !ISO_TIMESTAMP.test(raw.trim())) {
    return { value: null, error: FEED_MESSAGES.SINCE_INVALID };
  }
  const date = new Date(raw.trim());
  if (Number.isNaN(date.getTime())) return { value: null, error: FEED_MESSAGES.SINCE_INVALID };
  return { value: date.toISOString(), error: null };
}

/** NFC + trim. Quebras de linha internas são mantidas (texto livre). */
export function normalizePostContent(raw) {
  if (typeof raw !== 'string') return '';
  return raw.normalize('NFC').trim();
}

/**
 * Valida o texto da publicação: obrigatório e com até 500 caracteres (conta code points;
 * o `maxLength` do campo conta unidades UTF-16, então tudo o que o campo aceita passa aqui).
 * Retorna mensagem ou null.
 */
export function validatePostContent(raw) {
  const content = normalizePostContent(raw);
  if (!content) return FEED_MESSAGES.CONTENT_REQUIRED;
  if (Array.from(content).length > POST_CONTENT_MAX_LENGTH) return FEED_MESSAGES.CONTENT_TOO_LONG;
  return null;
}
