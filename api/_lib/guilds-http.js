'use strict';
// Adaptador HTTP (Node/Vercel) para o núcleo da Camada 1 em src/presentation/http/guilds-route.js.
// Serve tanto as funções da Vercel (api/v1/*) quanto o backend/server.js local.
// O núcleo é ESM; aqui (CommonJS) ele é carregado com import() dinâmico.

const feedHttp = require('./feed-http');

const MAX_BODY_BYTES = 16_384; // mesmo limite do auth-handler

let routePromise;
function getRoute() {
  routePromise ??= import('../../src/presentation/http/guilds-route.js')
    .then((module) => module.createGuildsRoute())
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

// req.url é só path+query (local e Vercel); o host da base é descartado, não importa qual seja.
function parseQuery(req) {
  return Object.fromEntries(new URL(req.url, 'http://localhost').searchParams);
}

function send(res, { status, headers = {}, body }) {
  if (status === 204) {
    // 204 No Content: sem corpo, sem Content-Type/Content-Length.
    res.statusCode = 204;
    res.setHeader('Cache-Control', 'no-store');
    for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
    return res.end();
  }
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
    console.error('Questify guilds adapter failed:', error);
    return send(res, { status: 500, body: { code: 'INTERNAL_ERROR', message: 'Erro interno do servidor.' } });
  }
}

/**
 * GET (listar, Issue "Visualizar guildas disponíveis") ou POST (criar) /api/v1/guilds.
 * Também atende o feed (/api/v1/feed e /api/v1/feed/posts) via rewrite da vercel.json,
 * para não criar outra função da Vercel (limite de 12) — ver api/_lib/feed-http.js.
 */
exports.guilds = (req, res) => {
  const feedRoute = feedHttp.feedRouteOf(req);
  if (feedRoute === 'feed') return feedHttp.feed(req, res);
  if (feedRoute === 'feed-posts') return feedHttp.posts(req, res);
  // GET/DELETE /api/v1/guilds/{id} chega aqui pelo rewrite da vercel.json (?rota=guild&id=...).
  if ((req.query?.rota ?? new URL(req.url || '/', 'http://localhost').searchParams.get('rota')) === 'guild') {
    return exports.guildById(req, res);
  }
  if ((req.query?.rota ?? new URL(req.url || '/', 'http://localhost').searchParams.get('rota')) === 'join') {
    return exports.guildMembership(req, res);
  }
  if ((req.query?.rota ?? new URL(req.url || '/', 'http://localhost').searchParams.get('rota')) === 'leave') {
    return exports.guildLeave(req, res);
  }
  return run(res, async (route) => {
    if (req.method === 'GET') {
      return route.list({ method: req.method, headers: req.headers, query: parseQuery(req) });
    }
    if (req.method === 'POST') {
      return route.create({ method: req.method, headers: req.headers, ...(await readBody(req)) });
    }
    return { status: 405, headers: { Allow: 'GET, POST' }, body: { code: 'METHOD_NOT_ALLOWED', message: 'Método não permitido.' } };
  });
};

/** GET /api/v1/guild-categories */
exports.categories = (req, res) =>
  run(res, (route) => route.categories({ method: req.method, headers: req.headers }));

/**
 * DELETE /api/v1/guilds/{id} (Issue "Apagar guilda").
 * O id vem do 3º argumento (servidor local) ou de `id` na query (rewrite da Vercel).
 */
exports.guildById = (req, res, id) =>
  run(res, (route) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const guildId = id ?? req.query?.id ?? url.searchParams.get('id');
    if (req.method === 'GET') {
      return route.details({ method: req.method, headers: req.headers, params: { id: guildId } });
    }
    return route.remove({ method: req.method, headers: req.headers, params: { id: guildId } });
  });

/** POST /api/v1/guilds/{id}/members (id via local route or Vercel rewrite). */
exports.guildMembership = (req, res, id) =>
  run(res, (route) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const guildId = id ?? req.query?.id ?? url.searchParams.get('id');
    const handle = req.method === 'GET' ? route.members : route.join;
    return handle({ method: req.method, headers: req.headers, params: { id: guildId } });
  });

/** POST /api/v1/guilds/{id}/leave (id via local route or Vercel rewrite). */
exports.guildLeave = (req, res, id) =>
  run(res, async (route) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const guildId = id ?? req.query?.id ?? url.searchParams.get('id');
    return route.leave({
      method: req.method,
      headers: req.headers,
      params: { id: guildId },
      ...(await readBody(req)),
    });
  });
