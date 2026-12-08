const { createServer } = require('node:http');
const { createReadStream, existsSync, statSync } = require('node:fs');
const { extname, resolve, sep } = require('node:path');
const guildsHttp = require('../api/_lib/guilds-http');
const walletHttp = require('../api/_lib/wallet.http');
const activityHistoryHttp = require('../api/_lib/activity-history.http');
const feedHttp = require('../api/_lib/feed-http');
const questsHttp = require('../api/_lib/quests-http');
const redemptionValidationHttp = require('../api/_lib/redemption-validation.http');
const redemptionHttp = require('../api/_lib/redemption.http');
const rewardsHttp = require('../api/_lib/rewards.http');
const currentUserHttp = require('../api/v1/users/me');
const currentUserProgressHttp = require('../api/v1/users/me/progress');
const betterAuthHttp = require('../api/auth');
const healthHttp = require('../api/health');

const backendRoot = __dirname;
const frontendRoot = resolve(backendRoot, '..', 'frontend', 'out');
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 8000);

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname === '/api/health') return healthHttp(req, res);
  if (url.pathname === '/api/auth' || url.pathname.startsWith('/api/auth/')) {
    if (
      req.method === 'POST'
      && (url.pathname === '/api/auth/login' || url.pathname === '/api/auth/register')
    ) {
      try {
        req.body = await readJson(req);
      } catch {
        return sendJson(res, 413, { message: 'A requisição excede o tamanho permitido.' });
      }
    }
    try {
      await betterAuthHttp(req, res);
    } catch (error) {
      console.error('Questify Better Auth request failed:', { code: error.code || 'INTERNAL_ERROR' });
      sendJson(res, 500, { message: 'Erro interno do servidor.' });
    }
    return;
  }
  if (url.pathname === '/api/v1/users/me') return currentUserHttp(req, res);
  if (url.pathname === '/api/v1/users/me/progress') return currentUserProgressHttp(req, res);
  if (url.pathname === '/api/v1/guilds') return guildsHttp.guilds(req, res);
  if (url.pathname === '/api/v1/guild-categories') return guildsHttp.categories(req, res);
  if (url.pathname === '/api/v1/wallet') return walletHttp.wallet(req, res);
  if (url.pathname === '/api/v1/wallet/movements') return walletHttp.movements(req, res);
  if (url.pathname === '/api/v1/activity-history') return activityHistoryHttp.activityHistory(req, res);
  if (url.pathname === '/api/v1/rewards') return rewardsHttp.list(req, res);
  const guildLeave = /^\/api\/v1\/guilds\/([^/]+)\/leave\/?$/.exec(url.pathname);
  if (guildLeave) return guildsHttp.guildLeave(req, res, guildLeave[1]);
  const guildMembership = /^\/api\/v1\/guilds\/([^/]+)\/members\/?$/.exec(url.pathname);
  if (guildMembership) return guildsHttp.guildMembership(req, res, guildMembership[1]);
  const guildById = /^\/api\/v1\/guilds\/([^/]+)\/?$/.exec(url.pathname);
  if (guildById) return guildsHttp.guildById(req, res, guildById[1]);
  if (url.pathname === '/api/v1/feed') return feedHttp.feed(req, res);
  if (url.pathname === '/api/v1/feed/posts') return feedHttp.posts(req, res);
  if (url.pathname === '/api/v1/quests') return questsHttp.quests(req, res);

  if (url.pathname === '/api/v1/quest-modelos') return questsHttp.modelos(req, res);
  const questComplete = /^\/api\/v1\/quests\/([^/]+)\/concluir\/?$/.exec(url.pathname);
  if (questComplete) return questsHttp.complete(req, res, questComplete[1]);
  if (url.pathname === '/api/v1/quest-categories') return questsHttp.categories(req, res);
  if (url.pathname === '/api/v1/quest-validacoes') return questsHttp.validations(req, res);
  if (url.pathname.startsWith('/api/')) return sendJson(res, 404, { message: 'Rota não encontrada.' });
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    return res.end();
  }

  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400);
    return res.end();
  }
  // Links antigos do front em Vite.
  if (pathname === '/index.html' || pathname === '/register.html') {
    res.writeHead(302, { Location: pathname === '/index.html' ? '/login' : '/register' });
    return res.end();
  }

  // Export estático do Next.js: "/" -> index.html, "/login" -> login.html,
  // "/guilds/<id>" -> guilds/_.html (a página lê o id da URL no navegador).
  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  let relativePath;
  if (cleanPath === '/') relativePath = 'index.html';
  else if (/^\/guilds\/[^/]+$/.test(cleanPath)) relativePath = 'guilds/_.html';
  else if (extname(cleanPath)) relativePath = cleanPath.slice(1);
  else relativePath = `${cleanPath.slice(1)}.html`;
  const filePath = resolve(frontendRoot, relativePath);
  if (filePath !== frontendRoot && !filePath.startsWith(frontendRoot + sep)) {
    res.writeHead(403);
    return res.end();
  }
  if (!existsSync(filePath) || !statSync(filePath).isFile()) {
    res.writeHead(404);
    return res.end('Not found');
  }
  res.writeHead(200, { 'Content-Type': contentTypes[extname(filePath)] || 'application/octet-stream' });
  if (req.method === 'HEAD') return res.end();
  createReadStream(filePath).pipe(res);
});

server.listen(port, host, () => console.log(`Questify em http://${host}:${port}`));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
