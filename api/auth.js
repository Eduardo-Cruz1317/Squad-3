const getDatabase = require('./_lib/db');
const createAuthHandler = require('./_lib/auth-handler');
const { signAccessToken, assertAccessTokenConfiguration } = require('./_lib/access-token.cjs');
const { createRefreshSession } = require('./_lib/refresh-token-store.cjs');
const { setRefreshCookie } = require('./_lib/refresh-cookie.cjs');

const legacyAuthHandlers = {
  '/api/auth/login': createAuthHandler('login'),
  '/api/auth/register': createAuthHandler('register'),
  '/api/auth/refresh': createAuthHandler('refresh'),
  '/api/auth/logout': createAuthHandler('logout'),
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

  assertAccessTokenConfiguration();
  const accessToken = signAccessToken(user);
  const refreshToken = await createRefreshSession(sql, user.id);
  setRefreshCookie(res, refreshToken);

  return json(res, 200, {
    accessToken,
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

  if (req.method === 'POST' && pathname === '/api/auth/logout') {
    try {
      const authModule = await getAuthModule();
      const baseURL = process.env.BETTER_AUTH_URL || 'http://localhost:3000';
      const betterAuthResponse = await authModule.auth.handler(new Request(
        new URL('/api/auth/sign-out', baseURL),
        {
          method: 'POST',
          headers: authModule.fromNodeHeaders(req.headers),
        },
      ));
      if (!betterAuthResponse.ok) {
        throw new Error('BETTER_AUTH_SIGN_OUT_FAILED');
      }
      const cookies = betterAuthResponse.headers.getSetCookie();
      if (cookies.length > 0) res.setHeader('Set-Cookie', cookies);
      return legacyAuthHandlers[pathname](req, res);
    } catch (error) {
      console.error('Questify logout failed:', { code: error.code || 'INTERNAL_ERROR' });
      return json(res, 500, { message: 'Não foi possível encerrar a sessão.' });
    }
  }

  if (req.method === 'POST' && legacyAuthHandlers[pathname]) {
    return legacyAuthHandlers[pathname](req, res);
  }

  if (req.method === 'POST' && pathname === '/api/auth/exchange') {
    try {
      const authModule = await getAuthModule();
      return await exchangeSession(req, res, authModule);
    } catch (error) {
      console.error('Questify OAuth session exchange failed:', { code: error.code || 'INTERNAL_ERROR' });
      return json(res, 500, { message: 'Não foi possível concluir o login com Google.' });
    }
  }

  const authModule = await getAuthModule();
  return authModule.authHandler(req, res);
}

module.exports = handler;
module.exports.restoreAuthPath = restoreAuthPath;
