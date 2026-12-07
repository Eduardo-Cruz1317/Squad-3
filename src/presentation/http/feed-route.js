// CAMADA 1 — Apresentação | Squad 3 (Domínio Social)
// Núcleo dos Route Handlers do feed, independente de framework: recebe
// { method, headers, query | body, bodyError } e devolve { status, headers?, body }.
// O adaptador (api/_lib/feed-http.js) liga isto ao Node/Vercel.
//
// Responsabilidade desta camada: sessão -> payload -> serviço -> tradução de
// `error.code` em status HTTP. NÃO repete regras de domínio (500 caracteres, vínculo
// com a guilda, formato de `since`): quem valida é a Camada 2.
import {
  createPost as defaultCreatePost,
  getFeed as defaultGetFeed,
} from '../../business/application/social/feed.service.js';
import { requireUser as defaultRequireUser } from '../../security/require-user.js';

// Tradução código de erro -> status. Usa `code` (não instanceof) para não depender de módulo duplicado.
const STATUS_BY_CODE = Object.freeze({
  VALIDATION_ERROR: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  GUILD_MEMBERSHIP_REQUIRED: 403,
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
    console.error('Questify feed request failed:', error);
    return json(500, { code: 'INTERNAL_ERROR', message: 'Erro interno do servidor.' });
  }
  const body = { code: error.code, message: error.message };
  if (status === 400 && error.fields) body.fields = error.fields;
  return json(status, body);
}

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export function createFeedRoute({
  requireUser = defaultRequireUser,
  getFeed = defaultGetFeed,
  createPost = defaultCreatePost,
} = {}) {
  /** GET /api/v1/feed[?since=<ISO 8601>|&beforeId=<id>] -> 200 { items, recommendations, serverTime, hasMore } | 400 | 401 | 500 */
  async function feed({ method, headers, query } = {}) {
    if (method !== 'GET') return methodNotAllowed('GET');
    try {
      const userId = await requireUser(headers);
      return json(200, await getFeed(userId, { since: query?.since, beforeId: query?.beforeId }));
    } catch (error) {
      return errorResponse(error);
    }
  }

  /** POST /api/v1/feed/posts { content, guildId? } -> 201 | 400 | 401 | 403 | 413 | 500 */
  async function posts({ method, headers, body, bodyError } = {}) {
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

      return json(201, await createPost(userId, body));
    } catch (error) {
      return errorResponse(error);
    }
  }

  return { feed, posts };
}
