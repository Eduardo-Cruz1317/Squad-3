'use strict';
// Adaptador HTTP (Node/Vercel) para o núcleo da Camada 1 em src/presentation/http/quests-route.js.
// Serve tanto as funções da Vercel (api/v1/*) quanto o backend/server.js local.
// O núcleo é ESM; aqui (CommonJS) ele é carregado com import() dinâmico.

const MAX_BODY_BYTES = 16_384; // mesmo limite do auth-handler e das guildas

let routePromise;
function getRoute() {
  routePromise ??= import('../../src/presentation/http/quests-route.js')
    .then((module) => module.createQuestsRoute())
    .catch((error) => {
      routePromise = undefined; // permite nova tentativa
      throw error;
    });
  return routePromise;
}

// Vercel entrega `req.body` já parseado (objeto) ou string/Buffer; o servidor local entrega o stream cru.
async function readBody(req) {
  let raw = req.body;
  if (raw === undefined) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) return { bodyError: 'too_large' };
      chunks.push(chunk);
    }
    raw = Buffer.concat(chunks).toString('utf8');
  }
  if (Buffer.isBuffer(raw)) raw = raw.toString('utf8');
  if (typeof raw === 'string') {
    if (Buffer.byteLength(raw) > MAX_BODY_BYTES) return { bodyError: 'too_large' };
    try {
      return { body: JSON.parse(raw) };
    } catch {
      return { bodyError: 'invalid_json' };
    }
  }
  if (Buffer.byteLength(JSON.stringify(raw ?? null)) > MAX_BODY_BYTES) return { bodyError: 'too_large' };
  return { body: raw };
}

function send(res, { status, headers = {}, body }) {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Length', Buffer.byteLength(payload));
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
  return res.end(payload);
}

async function run(res, handle) {
  try {
    return send(res, await handle(await getRoute()));
  } catch (error) {
    console.error('Questify quests adapter failed:', error);
    return send(res, { status: 500, body: { code: 'INTERNAL_ERROR', message: 'Erro interno do servidor.' } });
  }
}

// Query string da URL (funciona na Vercel e no servidor local; em ambos `req.url` traz o "?categoria=...").
function queryOf(req) {
  const url = new URL(req.url || '/', 'http://localhost');
  return Object.fromEntries(url.searchParams);
}

const QUEST_ID_IN_PATH = /^\/api\/v1\/quests\/([^/]+)\/concluir\/?$/;

// O plano Hobby da Vercel aceita no máximo 12 funções no projeto inteiro (todas as squads).
// Por isso as rotas do Squad 2 não têm arquivo próprio: a vercel.json reescreve cada uma para
// /api/v1/quests?rota=<nome> e esta função (api/v1/quests.js) despacha. As URLs públicas não mudam:
//   /api/v1/quest-modelos           -> rota=modelos
//   /api/v1/quest-categories        -> rota=categorias
//   /api/v1/quests/<id>/concluir    -> rota=concluir&id=<id>
//   /api/v1/quest-validacoes        -> rota=validacoes
// No servidor local (backend/server.js) cada caminho chama o handler direto; o despacho por caminho
// abaixo também cobre esse caso.
const ROUTE_BY_PATH = [
  [/^\/api\/v1\/quest-modelos\/?$/, 'modelos'],
  [/^\/api\/v1\/quest-categories\/?$/, 'categorias'],
  [/^\/api\/v1\/quest-validacoes\/?$/, 'validacoes'],
  [/^\/api\/v1\/quests\/[^/]+\/concluir\/?$/, 'concluir'],
];

function routeOf(req) {
  const url = new URL(req.url || '/', 'http://localhost');
  const fromQuery = req.query?.rota ?? url.searchParams.get('rota');
  if (fromQuery) return String(fromQuery);
  return ROUTE_BY_PATH.find(([pattern]) => pattern.test(url.pathname))?.[1] ?? 'quests';
}

/**
 * Função única do Squad 2 na Vercel (api/v1/quests.js).
 * GET (lista) e POST (cria) em /api/v1/quests; as demais rotas chegam pelo rewrite.
 */
exports.quests = (req, res) => {
  const route = routeOf(req);
  if (route === 'modelos') return exports.modelos(req, res);
  if (route === 'categorias') return exports.categories(req, res);
  if (route === 'validacoes') return exports.validations(req, res);
  if (route === 'concluir') return exports.complete(req, res);
  return run(res, async (core) => {
    const parsed = req.method === 'POST' ? await readBody(req) : {};
    return core.quests({ method: req.method, headers: req.headers, query: queryOf(req), ...parsed });
  });
};

/** GET /api/v1/quest-modelos */
exports.modelos = (req, res) =>
  run(res, (route) => route.models({ method: req.method, headers: req.headers }));

/**
 * PATCH /api/v1/quests/<id>/concluir
 * O id vem do 3º argumento (servidor local), de `id` na query (rewrite da Vercel) ou do caminho.
 */
exports.complete = (req, res, id) =>
  run(res, (route) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const pathId = QUEST_ID_IN_PATH.exec(url.pathname)?.[1];
    const questId = id ?? req.query?.id ?? url.searchParams.get('id') ?? pathId;
    return route.complete({ method: req.method, headers: req.headers, params: { id: questId } });
  });

/** GET /api/v1/quest-categories */
exports.categories = (req, res) =>
  run(res, (route) => route.categories({ method: req.method, headers: req.headers }));

/** GET (fila) e POST (decisão) em /api/v1/quest-validacoes — só monitor/admin (servido pela função de quests). */
exports.validations = (req, res) =>
  run(res, async (route) => {
    const parsed = req.method === 'POST' ? await readBody(req) : {};
    return route.validations({ method: req.method, headers: req.headers, ...parsed });
  });
