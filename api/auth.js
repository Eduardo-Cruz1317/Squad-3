const { createHash, randomBytes } = require('node:crypto');
const getDatabase = require('./_lib/db');
const createAuthHandler = require('./_lib/auth-handler');

const legacyAuthHandlers = {
  '/api/auth/login': createAuthHandler('login'),
  '/api/auth/register': createAuthHandler('register'),
};

let authModulePromise;

function getAuthModule() {
  if (!authModulePromise) authModulePromise = import('./_lib/better-auth.mjs');
  return authModulePromise;
}

function restoreAuthPath(req) {
  const requestUrl = new URL(req.url, 'http://localhost');
  const path = requestUrl.searchParams.get('__better_auth_path');
  if (path === null) return requestUrl.pathname;

  requestUrl.searchParams.delete('__better_auth_path');
  const restoredPath = path.replace(/^\/+/, '');
  req.url = `/api/auth/${restoredPath}${requestUrl.search}`;
  return `/api/auth/${restoredPath}`;
}

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Length', Buffer.byteLength(body));
  return res.end(body);
}

async function exchangeSession(req, res, authModule) {
  const current = await authModule.auth.api.getSession({
    headers: authModule.fromNodeHeaders(req.headers),
  });
  if (!current) return json(res, 401, { message: 'Autenticação necessária.' });

  const userId = Number(current.user.id);
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    return json(res, 500, { message: 'Identificador de usuário inválido.' });
  }

  const sql = getDatabase();
  const users = await sql`
    SELECT id, name, email, role
    FROM public.users
    WHERE id = ${userId}
    LIMIT 1
  `;
  const user = users[0];
  if (!user) return json(res, 401, { message: 'A conta autenticada não existe mais.' });

  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const expiresAtMs = new Date(current.session.expiresAt).getTime();
  const expiresAt = Number.isFinite(expiresAtMs)
    ? Math.floor(expiresAtMs / 1000)
    : Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60;
  await sql`
    INSERT INTO public.sessions (token_hash, user_id, expires_at)
    VALUES (${tokenHash}, ${user.id}, ${expiresAt})
  `;

  return json(res, 200, {
    accessToken: token,
    refreshToken: token,
    user: {
      id: Number(user.id),
      name: user.name,
      email: user.email,
      role: user.role,
    },
  });
}

async function handler(req, res) {
  const pathname = restoreAuthPath(req);

  if (req.method === 'POST' && legacyAuthHandlers[pathname]) {
    return legacyAuthHandlers[pathname](req, res);
  }

  if (req.method === 'POST' && pathname === '/api/auth/exchange') {
    try {
      const authModule = await getAuthModule();
      return await exchangeSession(req, res, authModule);
    } catch (error) {
      console.error('Questify OAuth session exchange failed:', { code: error.code || 'INTERNAL_ERROR', error });
      return json(res, 500, { message: 'Não foi possível concluir o login com Google.' });
    }
  }

  const authModule = await getAuthModule();
  return authModule.authHandler(req, res);
}

module.exports = handler;
module.exports.restoreAuthPath = restoreAuthPath;
