// CAMADA 1 — Apresentação | Squad 2 (Quests)
// Núcleo dos Route Handlers de quests, independente de framework (mesmo padrão de guilds-route.js):
// recebe { method, headers, body, bodyError, query, params } e devolve { status, headers?, body }.
// Os adaptadores (api/_lib/quests-http.js) ligam isto ao Node/Vercel.
//
// Responsabilidade desta camada: sessão -> origem -> formato da entrada -> serviço ->
// tradução de `error.code` em status HTTP. Não repete as regras de domínio.
import { listActiveModels as defaultListActiveModels } from '../../business/application/quests/modelo.service.js';
import {
  completeQuest as defaultCompleteQuest,
  createQuest as defaultCreateQuest,
  listQuestCategories as defaultListQuestCategories,
  listQuests as defaultListQuests,
} from '../../business/application/quests/quest.service.js';
import {
  decideValidation as defaultDecideValidation,
  listPendingValidations as defaultListPendingValidations,
} from '../../business/application/quests/validation.service.js';
import { parseIdempotencyKey, parseListQuery, parseQuestId } from '../../business/domain/quests/quest-policy.js';
import { requireUser as defaultRequireUser } from '../../security/require-user.js';
import { parseCreateQuestPayload } from '../validation/quests.js';

const STATUS_BY_CODE = Object.freeze({
  VALIDATION_ERROR: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_GUILD_MEMBER: 403,
  VALIDATION_PENDING: 403,
  NOT_MONITOR: 403,
  OWN_QUEST: 403,
  NOT_FOUND: 404,
  TEMPLATE_NOT_FOUND: 404,
  QUEST_NOT_FOUND: 404,
  TEMPLATE_INACTIVE: 409,
  QUEST_ALREADY_COMPLETED: 409,
  QUEST_EXPIRED: 409,
  IDEMPOTENCY_KEY_REUSED: 409,
  VALIDATION_ALREADY_DECIDED: 409,
  VALIDATION_NOT_AWAITING: 409,
});

const BODY_ERRORS = Object.freeze({
  invalid_json: { status: 400, code: 'INVALID_JSON', message: 'Requisição JSON inválida.' },
  too_large: { status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'A requisição excede o tamanho permitido.' },
});

// Lista pública de referência: a CDN guarda 5 min e pode servir a cópia velha por mais 10 min enquanto revalida.
const CATEGORIES_CACHE_CONTROL = 'public, s-maxage=300, stale-while-revalidate=600';
// Tudo que é do usuário (ou depende da sessão) nunca vai para cache compartilhado.
const NO_STORE = Object.freeze({ 'Cache-Control': 'no-store' });

const json = (status, body, headers = NO_STORE) => ({ status, body, headers });

const methodNotAllowed = (allow) =>
  json(405, { code: 'METHOD_NOT_ALLOWED', message: 'Método não permitido.' }, { ...NO_STORE, Allow: allow });

const bodyErrorResponse = (key) => {
  const known = BODY_ERRORS[key] ?? BODY_ERRORS.invalid_json;
  return json(known.status, { code: known.code, message: known.message });
};

const validationResponse = (fields) =>
  json(400, { code: 'VALIDATION_ERROR', message: 'Dados inválidos.', fields });

function errorResponse(error) {
  const status = STATUS_BY_CODE[error?.code];
  if (!status) {
    console.error('Questify quests request failed:', error);
    return json(500, { code: 'INTERNAL_ERROR', message: 'Erro interno do servidor.' });
  }
  const body = { code: error.code, message: error.message };
  if (status === 400 && error.fields) body.fields = error.fields;
  return json(status, body);
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const hostnameOf = (host) => new URL(`http://${host}`).hostname;

/**
 * Mutação só da mesma origem: se o navegador mandar `Origin`, o host precisa ser o do próprio site.
 * Em desenvolvimento o proxy do Vite troca o Host (localhost:5173 -> 127.0.0.1:8000): origem e servidor
 * ambos locais também são aceitos. Sem `Origin` (clientes que não são navegador, testes) a requisição
 * segue; o token Bearer continua obrigatório.
 */
export function isSameOrigin(headers = {}) {
  const origin = headers.origin ?? headers.Origin;
  if (origin === undefined) return true;
  const rawHost = headers['x-forwarded-host'] ?? headers.host ?? headers.Host;
  if (!rawHost) return false;
  try {
    const host = String(rawHost).split(',')[0].trim();
    const originUrl = new URL(origin);
    if (originUrl.host === host) return true;
    return LOOPBACK_HOSTS.has(originUrl.hostname) && LOOPBACK_HOSTS.has(hostnameOf(host));
  } catch {
    return false;
  }
}

const forbiddenOrigin = () => json(403, { code: 'FORBIDDEN_ORIGIN', message: 'Origem da requisição não permitida.' });

export function createQuestsRoute({
  requireUser = defaultRequireUser,
  createQuest = defaultCreateQuest,
  listQuests = defaultListQuests,
  listCompletedQuests = async (userId) => (await import('../../business/application/quests/quest.service.js')).listCompletedQuests(userId),
  completeQuest = defaultCompleteQuest,
  listActiveModels = defaultListActiveModels,
  listQuestCategories = defaultListQuestCategories,
  listPendingValidations = defaultListPendingValidations,
  decideValidation = defaultDecideValidation,
} = {}) {
  /** GET /api/v1/quest-modelos -> 200 | 401 | 405 */
  async function models({ method, headers } = {}) {
    if (method !== 'GET') return methodNotAllowed('GET');
    try {
      await requireUser(headers);
      return json(200, { templates: await listActiveModels() });
    } catch (error) {
      return errorResponse(error);
    }
  }

  /**
   * /api/v1/quests: GET lista as quests ativas do usuário (?categoria=<id>) | POST cria a partir de um modelo.
   * 200/201 | 400 | 401 | 403 | 404 | 405 | 409 | 413
   */
  async function quests({ method, headers, body, bodyError, query } = {}) {
    if (method !== 'GET' && method !== 'POST') return methodNotAllowed('GET, POST');
    try {
      const userId = await requireUser(headers); // 401 antes de olhar o corpo ou a query

      if (method === 'GET') {
        if (String(query?.rota ?? '') === 'concluidas') {
          const requestedUserId = query?.usuario === undefined ? userId : Number(query.usuario);
          if (!Number.isSafeInteger(requestedUserId) || requestedUserId < 1) {
            return json(400, { message: 'Usuário inválido.' });
          }
          return json(200, { quests: await listCompletedQuests(requestedUserId) });
        }
        const parsed = parseListQuery(query);
        if (parsed.errors) return validationResponse(parsed.errors);
        return json(200, { quests: await listQuests(userId, parsed.value) });
      }

      if (!isSameOrigin(headers)) return forbiddenOrigin();
      if (bodyError) return bodyErrorResponse(bodyError);
      const parsed = parseCreateQuestPayload(body);
      if (parsed.invalidJson) return bodyErrorResponse('invalid_json');
      if (parsed.errors) return validationResponse(parsed.errors);

      return json(201, await createQuest(parsed.value, userId));
    } catch (error) {
      return errorResponse(error);
    }
  }

  /** PATCH /api/v1/quests/<id>/concluir (header Idempotency-Key) -> 200 | 400 | 401 | 403 | 404 | 405 | 409 */
  async function complete({ method, headers, params } = {}) {
    if (method !== 'PATCH') return methodNotAllowed('PATCH');
    try {
      const userId = await requireUser(headers);
      if (!isSameOrigin(headers)) return forbiddenOrigin();

      const id = parseQuestId(params?.id);
      if (id.errors) return validationResponse(id.errors);
      const key = parseIdempotencyKey(headers?.['idempotency-key'] ?? headers?.['Idempotency-Key']);
      if (key.errors) return validationResponse(key.errors);

      return json(200, await completeQuest(userId, id.value, key.value));
    } catch (error) {
      return errorResponse(error);
    }
  }

  /**
   * GET /api/v1/quest-categories -> 200 (alimenta a seleção de categoria da tela).
   * Público: são só dados de referência, sem dado de usuário.
   */
  async function categories({ method } = {}) {
    if (method !== 'GET') return methodNotAllowed('GET');
    try {
      return json(200, { categories: await listQuestCategories() }, { 'Cache-Control': CATEGORIES_CACHE_CONTROL });
    } catch (error) {
      return errorResponse(error);
    }
  }

  /**
   * /api/v1/quest-validacoes (só monitor/admin):
   *   GET  -> fila de quests aguardando validação
   *   POST { questId, decisao: 'aprovada' | 'rejeitada', motivo? } -> grava a decisão
   * 200 | 400 | 401 | 403 | 404 | 405 | 409 | 413
   */
  async function validations({ method, headers, body, bodyError } = {}) {
    if (method !== 'GET' && method !== 'POST') return methodNotAllowed('GET, POST');
    try {
      const userId = await requireUser(headers);

      if (method === 'GET') return json(200, { quests: await listPendingValidations(userId) });

      if (!isSameOrigin(headers)) return forbiddenOrigin();
      if (bodyError) return bodyErrorResponse(bodyError);
      if (body === null || typeof body !== 'object' || Array.isArray(body)) return bodyErrorResponse('invalid_json');
      return json(200, { quest: await decideValidation(userId, body) });
    } catch (error) {
      return errorResponse(error);
    }
  }

  return { models, quests, complete, categories, validations };
}
