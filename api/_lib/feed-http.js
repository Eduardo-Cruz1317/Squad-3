'use strict';
// Adaptador HTTP (Node/Vercel) para o núcleo da Camada 1 em src/presentation/http/feed-route.js.
// Serve o backend/server.js local e a Vercel.
//
// O plano Hobby da Vercel aceita no máximo 12 funções e a pasta api/ já está no limite, e o
// frontend é um export estático (sem Route Handlers do Next em produção). Por isso o feed não
// tem arquivo próprio em api/: a vercel.json reescreve
//   /api/v1/feed       -> /api/v1/guilds?rota=feed
//   /api/v1/feed/posts -> /api/v1/guilds?rota=feed-posts
// e a função de guildas (mesmo domínio social) delega para cá — mesmo padrão de quest-validacoes.

const MAX_BODY_BYTES = 16_384; // mesmo limite do auth-handler e das guildas

let routePromise;
function getRoute() {
  routePromise ??= import('../../src/presentation/http/feed-route.js')
    .then((module) => module.createFeedRoute())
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

// Junta a query da URL com `req.query` da Vercel (que inclui os parâmetros do rewrite).
function queryOf(req) {
  const fromUrl = Object.fromEntries(new URL(req.url || '/', 'http://localhost').searchParams);
  const fromVercel = req.query && typeof req.query === 'object' ? req.query : {};
  const merged = { ...fromUrl };
  for (const [key, value] of Object.entries(fromVercel)) {
    merged[key] = Array.isArray(value) ? value[value.length - 1] : value;
  }
  delete merged.rota;
  return merged;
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
    console.error('Questify feed adapter failed:', error);
    return send(res, { status: 500, body: { code: 'INTERNAL_ERROR', message: 'Erro interno do servidor.' } });
  }
}

const FEED_PATH = /^\/api\/v1\/feed\/?$/;
const FEED_POSTS_PATH = /^\/api\/v1\/feed\/posts\/?$/;

/**
 * Qual rota do feed o request pede: 'feed', 'feed-posts' ou null.
 * Na Vercel, conforme o rewrite, a indicação chega em `req.query.rota`, na query da URL
 * ou no próprio caminho original — as três formas são aceitas.
 */
function feedRouteOf(req) {
  const url = new URL(req.url || '/', 'http://localhost');
  const rota = req.query?.rota ?? url.searchParams.get('rota');
  if (rota === 'feed' || FEED_PATH.test(url.pathname)) return 'feed';
  if (rota === 'feed-posts' || FEED_POSTS_PATH.test(url.pathname)) return 'feed-posts';
  return null;
}

/** GET /api/v1/feed */
function feed(req, res) {
  return run(res, (route) => route.feed({ method: req.method, headers: req.headers, query: queryOf(req) }));
}

/** POST /api/v1/feed/posts */
function posts(req, res) {
  return run(res, async (route) => {
    const parsed = req.method === 'POST' ? await readBody(req) : {};
    return route.posts({ method: req.method, headers: req.headers, ...parsed });
  });
}

module.exports = { feed, posts, feedRouteOf };
