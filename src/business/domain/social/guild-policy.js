// CAMADA 2 — Negócio / subcamada Domínio | Squad 3
// Regras puras: sem I/O, sem SQL, sem HTTP.

export const GUILD_NAME_MIN_LENGTH = 3;
export const GUILD_NAME_MAX_LENGTH = 30;
export const GUILD_DESCRIPTION_MAX_LENGTH = 200;

export const GUILD_ROLES = Object.freeze({ ADMIN: 'admin', MEMBER: 'member' });
/** Regra: o criador da guilda torna-se Administrador. */
export const GUILD_CREATOR_ROLE = GUILD_ROLES.ADMIN;
/** Regra: quem ingressa entra como membro comum. */
export const GUILD_JOINER_ROLE = GUILD_ROLES.MEMBER;

export const GUILD_MEMBERSHIP_STATUS = Object.freeze({ ACTIVE: 'ATIVO', INACTIVE: 'INATIVO' });

export const GUILD_ERROR_CODES = Object.freeze({
  NAME_ALREADY_USED: 'GUILD_NAME_ALREADY_USED',
  GUILD_NOT_FOUND: 'GUILD_NOT_FOUND',
  ALREADY_MEMBER: 'ALREADY_MEMBER',
  GUILD_FULL: 'GUILD_FULL',
  NOT_GUILD_MEMBER: 'NOT_GUILD_MEMBER',
  SOLE_ADMIN_CANNOT_LEAVE: 'SOLE_ADMIN_CANNOT_LEAVE',
  NEW_ADMIN_REQUIRED: 'NEW_ADMIN_REQUIRED',
});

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
  GUILD_ID_INVALID: 'O identificador da guilda deve ser um número inteiro positivo.',
  GUILD_NOT_FOUND: 'Guilda não encontrada.',
  ALREADY_MEMBER: 'Você já participa desta guilda.',
  GUILD_FULL: 'Guilda Lotada',
  NOT_GUILD_MEMBER: 'Você não é membro desta guilda.',
  SOLE_ADMIN_CANNOT_LEAVE:
    'Você é o único membro e administrador. Para encerrar a guilda, é preciso apagá-la.',
  NEW_ADMIN_REQUIRED: 'Escolha o novo administrador antes de sair da guilda.',
  NEW_ADMIN_INVALID: 'O novo administrador deve ser um identificador numérico positivo.',
  NEW_ADMIN_SELF: 'O novo administrador deve ser outra pessoa.',
  NEW_ADMIN_NOT_MEMBER: 'O novo administrador deve ser um membro desta guilda.',
  MEMBER_INVALID: `O filtro member aceita somente "${GUILD_MEMBER_FILTER_ME}".`,
  GUILD_NOT_FOUND_OR_CLOSED: 'Guilda não encontrada ou encerrada.',
  DELETE_FORBIDDEN: 'Apenas o administrador da guilda pode apagá-la.',
  DESCRIPTION_INVALID: `A descrição deve ter no máximo ${GUILD_DESCRIPTION_MAX_LENGTH} caracteres.`,
});

/** Issue "Apagar guilda": somente o administrador ATIVO da guilda pode encerrá-la. */
export function canDeleteGuild(membership) {
  return membership?.role === GUILD_ROLES.ADMIN && membership?.status === GUILD_MEMBERSHIP_STATUS.ACTIVE;
}

/** Guilda encerrada logicamente (`closed_at` preenchido). */
export function isGuildClosed(guild) {
  return Boolean(guild?.closedAt);
}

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

  const description = input.description === undefined ? '' : input.description;
  if (typeof description !== 'string' || description.length > GUILD_DESCRIPTION_MAX_LENGTH) {
    errors.description = GUILD_MESSAGES.DESCRIPTION_INVALID;
  }

  if (Object.keys(errors).length > 0) return { value: null, errors };
  return {
    value: { name: normalizeGuildName(input.name), categoryId, description: description.trim() },
    errors: null,
  };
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

// ---------------------------------------------------------------------------
// Ingressar na guilda
// ---------------------------------------------------------------------------

/** Id da guilda vindo da URL. Retorna { value, errors }. */
export function parseGuildId(raw) {
  const guildId = parsePositiveId(raw);
  return guildId === null
    ? { value: null, errors: { id: GUILD_MESSAGES.GUILD_ID_INVALID } }
    : { value: guildId, errors: null };
}

/** Regra: o ingresso é bloqueado quando o limite de membros ATIVOS é atingido. */
export function isGuildFull(activeMemberCount, maxMembers) {
  return activeMemberCount >= maxMembers;
}

// ---------------------------------------------------------------------------
// Sair da guilda
// ---------------------------------------------------------------------------

/**
 * Valida `{ guildId, newAdminId? }` da saída. `newAdminId` é opcional; se vier, precisa ser um id
 * positivo e diferente de quem está saindo. Retorna { value, errors }.
 */
export function validateLeaveGuildInput({ guildId, newAdminId } = {}, userId) {
  const errors = {};

  const parsedGuildId = parsePositiveId(guildId);
  if (parsedGuildId === null) errors.id = GUILD_MESSAGES.GUILD_ID_INVALID;

  let parsedNewAdminId = null;
  if (newAdminId !== undefined && newAdminId !== null) {
    parsedNewAdminId = parsePositiveId(newAdminId);
    if (parsedNewAdminId === null) errors.newAdminId = GUILD_MESSAGES.NEW_ADMIN_INVALID;
    else if (parsedNewAdminId === userId) errors.newAdminId = GUILD_MESSAGES.NEW_ADMIN_SELF;
  }

  if (Object.keys(errors).length > 0) return { value: null, errors };
  return { value: { guildId: parsedGuildId, newAdminId: parsedNewAdminId }, errors: null };
}

export const ADMIN_LEAVE_DECISION = Object.freeze({
  BLOCK_SOLE_ADMIN: 'BLOCK_SOLE_ADMIN',
  REQUIRE_NEW_ADMIN: 'REQUIRE_NEW_ADMIN',
  INVALID_NEW_ADMIN: 'INVALID_NEW_ADMIN',
  TRANSFER: 'TRANSFER',
});

/**
 * Regra: o Administrador não pode sair sem passar a liderança ou apagar a guilda.
 * `otherMemberIds` = ids dos demais membros ATIVOS; `newAdminId` = escolha de quem sai (ou null).
 */
export function decideAdminLeave({ otherMemberIds, newAdminId }) {
  if (otherMemberIds.length === 0) return ADMIN_LEAVE_DECISION.BLOCK_SOLE_ADMIN;
  if (newAdminId === null || newAdminId === undefined) return ADMIN_LEAVE_DECISION.REQUIRE_NEW_ADMIN;
  if (!otherMemberIds.includes(newAdminId)) return ADMIN_LEAVE_DECISION.INVALID_NEW_ADMIN;
  return ADMIN_LEAVE_DECISION.TRANSFER;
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
