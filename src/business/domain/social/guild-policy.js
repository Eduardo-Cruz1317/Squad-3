// CAMADA 2 — Negócio / subcamada Domínio | Squad 3
// Regras puras: sem I/O, sem SQL, sem HTTP.

export const GUILD_NAME_MIN_LENGTH = 3;
export const GUILD_NAME_MAX_LENGTH = 30;

export const GUILD_ROLES = Object.freeze({ ADMIN: 'admin', MEMBER: 'member' });
/** Regra: o criador da guilda torna-se Administrador. */
export const GUILD_CREATOR_ROLE = GUILD_ROLES.ADMIN;

export const GUILD_ERROR_CODES = Object.freeze({ NAME_ALREADY_USED: 'GUILD_NAME_ALREADY_USED' });

// Issue "Visualizar guildas disponíveis": página de até 20 guildas por vez.
export const GUILD_LISTING_DEFAULT_LIMIT = 20;
export const GUILD_LISTING_MAX_LIMIT = 20;
/** Valor aceito em `?member=` (por enquanto só as guildas do próprio usuário). */
export const GUILD_MEMBER_FILTER_ME = 'me';
/** Quantos membros cada guilda de "Suas guildas" traz para os avatares do card. */
export const GUILD_MEMBERS_PREVIEW_LIMIT = 3;

export const GUILD_MESSAGES = Object.freeze({
  NAME_LENGTH: `O nome da guilda deve ter entre ${GUILD_NAME_MIN_LENGTH} e ${GUILD_NAME_MAX_LENGTH} caracteres.`,
  CATEGORY_REQUIRED: 'Selecione uma categoria válida.',
  CATEGORY_INVALID: 'Selecione uma categoria válida.',
  NAME_ALREADY_USED: 'Este nome de guilda já está em uso, escolha outro.',
  LIMIT_INVALID: `O limite deve ser um número inteiro entre 1 e ${GUILD_LISTING_MAX_LIMIT}.`,
  OFFSET_INVALID: 'O offset deve ser um número inteiro maior ou igual a 0.',
  MEMBER_INVALID: `O filtro member aceita somente "${GUILD_MEMBER_FILTER_ME}".`,
});

/** NFC + espaços colapsados + trim, para que "Física  Básica " e "Física Básica" sejam o mesmo nome. */
export function normalizeGuildName(rawName) {
  if (typeof rawName !== 'string') return '';
  return rawName.normalize('NFC').replace(/\s+/g, ' ').trim();
}

/** Retorna mensagem de erro ou null. Conta caracteres (code points), não bytes. */
export function validateGuildName(rawName) {
  const length = Array.from(normalizeGuildName(rawName)).length;
  if (length < GUILD_NAME_MIN_LENGTH || length > GUILD_NAME_MAX_LENGTH) return GUILD_MESSAGES.NAME_LENGTH;
  return null;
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

/** Valida e normaliza a entrada. Retorna { value, errors }; `errors` é null quando válido. */
export function validateGuildInput(payload) {
  const input = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
  const errors = {};

  const nameError = validateGuildName(input.name);
  if (nameError) errors.name = nameError;

  const categoryId = parsePositiveId(input.categoryId);
  if (categoryId === null) errors.categoryId = GUILD_MESSAGES.CATEGORY_REQUIRED;

  if (Object.keys(errors).length > 0) return { value: null, errors };
  return { value: { name: normalizeGuildName(input.name), categoryId }, errors: null };
}

/**
 * Valida e normaliza `{ search, limit, offset }` da listagem de guildas disponíveis.
 * `search`/`limit`/`offset` chegam como texto (query string) ou ausentes; ausentes ou
 * vazios usam o padrão (sem busca, limite 20, offset 0). Presentes e inválidos são erro.
 */
export function validateListAvailableGuildsInput(params) {
  const input = params && typeof params === 'object' && !Array.isArray(params) ? params : {};
  const errors = {};

  let limit = GUILD_LISTING_DEFAULT_LIMIT;
  if (input.limit !== undefined && input.limit !== '') {
    const parsedLimit = Number(input.limit);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > GUILD_LISTING_MAX_LIMIT) {
      errors.limit = GUILD_MESSAGES.LIMIT_INVALID;
    } else {
      limit = parsedLimit;
    }
  }

  let offset = 0;
  if (input.offset !== undefined && input.offset !== '') {
    const parsedOffset = Number(input.offset);
    if (!Number.isInteger(parsedOffset) || parsedOffset < 0) {
      errors.offset = GUILD_MESSAGES.OFFSET_INVALID;
    } else {
      offset = parsedOffset;
    }
  }

  if (Object.keys(errors).length > 0) return { value: null, errors };

  const search = typeof input.search === 'string' ? normalizeGuildName(input.search) || null : null;
  return { value: { search, limit, offset }, errors: null };
}

/**
 * Valida `{ member, search, limit, offset }` da listagem "Suas guildas".
 * `member` precisa ser "me"; os demais seguem as mesmas regras da listagem de disponíveis.
 */
export function validateListMyGuildsInput(params) {
  const input = params && typeof params === 'object' && !Array.isArray(params) ? params : {};
  const { value, errors } = validateListAvailableGuildsInput(input);
  const memberError = input.member === GUILD_MEMBER_FILTER_ME ? null : GUILD_MESSAGES.MEMBER_INVALID;
  if (errors || memberError) {
    return { value: null, errors: { ...errors, ...(memberError ? { member: memberError } : {}) } };
  }
  return { value, errors: null };
}
