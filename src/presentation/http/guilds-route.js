// CAMADA 1 — Apresentação | Squad 3 (Domínio Social)
// Núcleo dos Route Handlers de guildas, independente de framework: recebe
// { method, headers, body, bodyError } e devolve { status, headers?, body }.
// Os adaptadores (api/_lib/guilds-http.js) ligam isto ao Node/Vercel.
//
// Responsabilidade desta camada: sessão -> payload -> serviço -> tradução de
// `error.code` em status HTTP. NÃO repete regras de domínio (nome 3–30, categoria):
// quem valida é a Camada 2 e o erro volta como VALIDATION_ERROR.
import {
  createGuild as defaultCreateGuild,
  deleteGuild as defaultDeleteGuild,
  getGuildDetails as defaultGetGuildDetails,
  joinGuild as defaultJoinGuild,
  leaveGuild as defaultLeaveGuild,
  listGuildMembers as defaultListGuildMembers,
  listAvailableGuilds as defaultListAvailableGuilds,
  listGuildCategories as defaultListGuildCategories,
  listMyGuilds as defaultListMyGuilds,
} from '../../business/application/social/guild.service.js';
import { requireUser as defaultRequireUser } from '../../security/require-user.js';

// Tradução código de erro -> status. Usa `code` (não instanceof) para não depender de módulo duplicado.
const STATUS_BY_CODE = Object.freeze({
  VALIDATION_ERROR: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  GUILD_NOT_FOUND: 404,
  GUILD_NAME_ALREADY_USED: 409,
  ALREADY_MEMBER: 409,
  GUILD_FULL: 409,
  SOLE_ADMIN_CANNOT_LEAVE: 409,
  NEW_ADMIN_REQUIRED: 409,
});

const BODY_ERRORS = Object.freeze({
  invalid_json: { status: 400, code: 'INVALID_JSON', message: 'Requisição JSON inválida.' },
  too_large: { status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'A requisição excede o tamanho permitido.' },
});

const json = (status, body, headers) => ({ status, body, ...(headers ? { headers } : {}) });

const methodNotAllowed = (allow) =>
  json(405, { code: 'METHOD_NOT_ALLOWED', message: 'Método não permitido.' }, { Allow: allow });

function errorResponse(error) {
  const status = STATUS_BY_CODE[error?.code];
  if (!status) {
    console.error('Questify guilds request failed:', error);
    return json(500, { code: 'INTERNAL_ERROR', message: 'Erro interno do servidor.' });
  }
  const body = { code: error.code, message: error.message };
  if (status === 400 && error.fields) body.fields = error.fields;
  return json(status, body);
}

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export function createGuildsRoute({
  requireUser = defaultRequireUser,
  createGuild = defaultCreateGuild,
  listGuildCategories = defaultListGuildCategories,
  listAvailableGuilds = defaultListAvailableGuilds,
  listMyGuilds = defaultListMyGuilds,
  deleteGuild = defaultDeleteGuild,
  getGuildDetails = defaultGetGuildDetails,
  joinGuild = defaultJoinGuild,
  leaveGuild = defaultLeaveGuild,
  listGuildMembers = defaultListGuildMembers,
} = {}) {
  /** POST /api/v1/guilds -> 201 | 400 | 401 | 409 */
  async function create({ method, headers, body, bodyError } = {}) {
    if (method !== 'POST') return methodNotAllowed('POST');
    try {
      const userId = await requireUser(headers); // 401 antes de olhar o corpo

      if (bodyError) {
        const known = BODY_ERRORS[bodyError] ?? BODY_ERRORS.invalid_json;
        return json(known.status, { code: known.code, message: known.message });
      }
      if (!isPlainObject(body)) {
        return json(400, { code: BODY_ERRORS.invalid_json.code, message: BODY_ERRORS.invalid_json.message });
      }

      const guild = await createGuild(body, userId);
      return json(201, guild);
    } catch (error) {
      return errorResponse(error);
    }
  }

  /** GET /api/v1/guild-categories -> 200 | 401 (alimenta o select de categorias da tela) */
  async function categories({ method, headers } = {}) {
    if (method !== 'GET') return methodNotAllowed('GET');
    try {
      const userId = await requireUser(headers);
      return json(200, { categories: await listGuildCategories(userId) });
    } catch (error) {
      return errorResponse(error);
    }
  }

  /**
   * GET /api/v1/guilds -> 200 | 400 | 401 | 500 (Issue "Visualizar guildas disponíveis")
   * `query` aceita `search`, `limit` e `offset`, todos opcionais.
   * Com `member` presente (`?member=me`) lista as guildas do usuário ("Suas guildas" do
   * Início) — fica na mesma rota para não criar outra função da Vercel (limite de 12).
   */
  async function list({ method, headers, query } = {}) {
    if (method !== 'GET') return methodNotAllowed('GET');
    try {
      const userId = await requireUser(headers);
      const params = query ?? {};
      const result = params.member !== undefined
        ? await listMyGuilds(params, userId)
        : await listAvailableGuilds(params, userId);
      return json(200, result);
    } catch (error) {
      return errorResponse(error);
    }
  }

  /** POST /api/v1/guilds/{id}/members -> 201 | 400 | 401 | 404 | 409 */
  async function join({ method, headers, params } = {}) {
    if (method !== 'POST') return methodNotAllowed('POST');
    try {
      const userId = await requireUser(headers);
      return json(201, await joinGuild(params?.id, userId));
    } catch (error) {
      return errorResponse(error);
    }
  }

  /** GET /api/v1/guilds/{id}/members -> 200 | 400 | 401 | 404 */
  async function members({ method, headers, params } = {}) {
    if (method !== 'GET') return methodNotAllowed('GET');
    try {
      const userId = await requireUser(headers);
      return json(200, await listGuildMembers(params?.id, userId));
    } catch (error) {
      return errorResponse(error);
    }
  }

  /** POST /api/v1/guilds/{id}/leave -> 200 | 400 | 401 | 403 | 404 | 409 */
  async function leave({ method, headers, params, body, bodyError } = {}) {
    if (method !== 'POST') return methodNotAllowed('POST');
    try {
      const userId = await requireUser(headers);
      if (bodyError) {
        const known = BODY_ERRORS[bodyError] ?? BODY_ERRORS.invalid_json;
        return json(known.status, { code: known.code, message: known.message });
      }
      if (body !== undefined && !isPlainObject(body)) {
        return json(400, { code: BODY_ERRORS.invalid_json.code, message: BODY_ERRORS.invalid_json.message });
      }
      return json(200, await leaveGuild(params?.id, userId, body?.newAdminId));
    } catch (error) {
      return errorResponse(error);
    }
  }

  /** GET /api/v1/guilds/{id} -> 200 | 400 | 401 | 404 | 500 */
  async function details({ method, headers, params } = {}) {
    if (method !== 'GET') return methodNotAllowed('GET');
    try {
      const authorization = headers?.authorization ?? headers?.Authorization;
      const userId = authorization === undefined || authorization === null
        ? null
        : await requireUser(headers);
      const result = await getGuildDetails(params?.id, userId);
      return json(200, result, { 'Cache-Control': 'no-store' });
    } catch (error) {
      return errorResponse(error);
    }
  }

  /**
   * DELETE /api/v1/guilds/{id} -> 204 | 400 | 401 | 403 | 404 | 500 (Issue "Apagar guilda")
   * O id vem de `params.id`; formato do id e papel de admin são validados pela Camada 2.
   */
  async function remove({ method, headers, params } = {}) {
    if (method !== 'DELETE') return methodNotAllowed('DELETE');
    try {
      const userId = await requireUser(headers);
      await deleteGuild(params?.id, userId);
      return { status: 204 }; // sem corpo
    } catch (error) {
      return errorResponse(error);
    }
  }

  return { create, categories, list, join, members, leave, details, remove };
}
