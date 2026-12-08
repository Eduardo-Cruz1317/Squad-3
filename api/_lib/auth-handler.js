'use strict';

const getDatabase = require('./db');
const verifyRecaptcha = require('./recaptcha');
const { signAccessToken, assertAccessTokenConfiguration } = require('./access-token.cjs');
const { hashPassword, verifyPassword } = require('./passwords.cjs');
const {
  createRefreshSession,
  revokeRefreshSession,
  rotateRefreshSession,
} = require('./refresh-token-store.cjs');
const {
  clearRefreshCookie,
  readRefreshCookie,
  setRefreshCookie,
} = require('./refresh-cookie.cjs');

function json(response, status, payload) {
  const body = JSON.stringify(payload);
  response.statusCode = status;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Content-Length', Buffer.byteLength(body));
  return response.end(body);
}

function parsePayload(request) {
  if (Buffer.byteLength(JSON.stringify(request.body ?? {})) > 16_384) {
    return { error: { status: 413, message: 'A requisição excede o tamanho permitido.' } };
  }

  try {
    const payload = typeof request.body === 'string' ? JSON.parse(request.body) : request.body;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('invalid_json');
    return { payload };
  } catch {
    return { error: { status: 400, message: 'Requisição JSON inválida.' } };
  }
}

async function handleRegister(sql, payload, response) {
  const name = typeof payload.name === 'string' ? payload.name.trim() : '';
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const password = payload.password;
  if (!name || name.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return json(response, 400, { message: 'Informe nome e e-mail válidos.' });
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 256) {
    return json(response, 400, { message: 'A senha deve ter entre 8 e 256 caracteres.' });
  }

  try {
    const passwordHash = await hashPassword(password);
    const users = await sql`
      INSERT INTO public.users (name, email, password_hash)
      VALUES (${name}, ${email}, ${passwordHash})
      RETURNING id, name, email, role
    `;
    const user = users[0];
    return json(response, 201, {
      id: Number(user.id),
      name: user.name,
      email: user.email,
    });
  } catch (error) {
    if (error.code === '23505') return json(response, 409, { message: 'Este e-mail já está cadastrado.' });
    throw error;
  }
}

async function handleLogin(sql, payload, response) {
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const password = payload.password;
  if (typeof password !== 'string' || password.length > 256) {
    return json(response, 401, { message: 'E-mail ou senha inválidos.' });
  }
  const users = await sql`
    SELECT id, name, email, password_hash, role
    FROM public.users
    WHERE email = ${email}
    LIMIT 1
  `;
  const user = users[0];
  const verification = user
    ? await verifyPassword(password, user.password_hash)
    : { valid: false, needsRehash: false };
  if (!user || !verification.valid) {
    return json(response, 401, { message: 'E-mail ou senha inválidos.' });
  }

  if (verification.needsRehash) {
    const passwordHash = await hashPassword(password);
    await sql`UPDATE public.users SET password_hash = ${passwordHash} WHERE id = ${user.id}`;
  }

  const accessToken = signAccessToken(user);
  const refreshToken = await createRefreshSession(sql, user.id);
  setRefreshCookie(response, refreshToken);
  return json(response, 200, {
    accessToken,
    user: {
      id: Number(user.id),
      name: user.name,
      email: user.email,
      role: user.role,
    },
  });
}

async function handleRefresh(sql, request, response) {
  const refreshToken = readRefreshCookie(request.headers);
  if (!refreshToken) {
    clearRefreshCookie(response);
    return json(response, 401, { message: 'Sessão inválida ou expirada.' });
  }

  assertAccessTokenConfiguration();
  const result = await rotateRefreshSession(sql, refreshToken);
  if (result.status !== 'rotated') {
    clearRefreshCookie(response);
    return json(response, 401, { message: 'Sessão inválida ou expirada.' });
  }

  const accessToken = signAccessToken(result.user);
  setRefreshCookie(response, result.refreshToken);
  return json(response, 200, { accessToken });
}

async function handleLogout(sql, request, response) {
  const refreshToken = readRefreshCookie(request.headers);
  if (refreshToken) await revokeRefreshSession(sql, refreshToken);
  clearRefreshCookie(response);
  response.statusCode = 204;
  response.setHeader('Cache-Control', 'no-store');
  return response.end();
}

module.exports = function createAuthHandler(
  action,
  { getDatabase = getDatabaseDefault, verifyRecaptcha = verifyRecaptchaDefault } = {},
) {
  return async function handler(request, response) {
    if (request.method !== 'POST') {
      response.setHeader('Allow', 'POST');
      return json(response, 405, { message: 'Método não permitido.' });
    }

    const { payload } = bodyResult;

    try {
      if (action === 'logout') {
        const refreshToken = readRefreshCookie(request.headers);
        if (refreshToken) await handleLogout(getDatabase(), request, response);
        else {
          clearRefreshCookie(response);
          response.statusCode = 204;
          response.setHeader('Cache-Control', 'no-store');
          return response.end();
        }
        return;
      }
      if (action === 'refresh') {
        if (!readRefreshCookie(request.headers)) {
          clearRefreshCookie(response);
          return json(response, 401, { message: 'Sessão inválida ou expirada.' });
        }
        return await handleRefresh(getDatabase(), request, response);
      }

      const sql = getDatabase();
      const parsed = parsePayload(request);
      if (parsed.error) return json(response, parsed.error.status, { message: parsed.error.message });
      const { payload } = parsed;
      if (action === 'login') {
        const captchaValid = await verifyRecaptcha(payload.captchaToken);
        if (!captchaValid) {
          return json(response, 400, {
            error: 'RECAPTCHA_INVALID',
            message: 'Confirme que você não é um robô.',
          });
        }
        return await handleLogin(sql, payload, response);
      }
      if (action === 'register') return await handleRegister(sql, payload, response);
      return json(response, 404, { message: 'Rota não encontrada.' });
    } catch (error) {
      const code = error.message === 'RECAPTCHA_SECRET_MISSING'
        ? 'RECAPTCHA_SECRET_MISSING'
        : error.message === 'RECAPTCHA_SERVICE_UNAVAILABLE'
          ? 'RECAPTCHA_SERVICE_UNAVAILABLE'
          : error.message === 'ACCESS_TOKEN_SECRET_INVALID'
            ? 'ACCESS_TOKEN_SECRET_INVALID'
            : error.message?.startsWith('Defina SUPABASE_DB_URL')
              ? 'MISSING_SUPABASE_DB_URL'
              : error.code || 'INTERNAL_ERROR';

      console.error('Questify auth request failed:', { code });

      const status = [
        'MISSING_SUPABASE_DB_URL',
        'RECAPTCHA_SECRET_MISSING',
        'RECAPTCHA_SERVICE_UNAVAILABLE',
        'ACCESS_TOKEN_SECRET_INVALID',
      ].includes(code) ? 503 : 500;
      const messages = {
        MISSING_SUPABASE_DB_URL: 'Configure SUPABASE_DB_URL no ambiente da Vercel.',
        RECAPTCHA_SECRET_MISSING: 'Configure RECAPTCHA_SECRET_KEY no ambiente do servidor.',
        RECAPTCHA_SERVICE_UNAVAILABLE: 'Não foi possível verificar o reCAPTCHA. Tente novamente.',
        ACCESS_TOKEN_SECRET_INVALID: 'Configure ACCESS_TOKEN_SECRET com pelo menos 32 bytes.',
      };
      return json(response, status, {
        message: messages[code] || `Erro interno do servidor (código ${code}).`,
      });
    }
  };
};

// Usados também pela edição de perfil (api/v1/users/me.js) para trocar a senha.
module.exports.passwordHash = passwordHash;
module.exports.verifyPassword = verifyPassword;
module.exports.isStrongPassword = isStrongPassword;
