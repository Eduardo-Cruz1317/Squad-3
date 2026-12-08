'use strict';

const defaultGetDatabase = require('./db');
const defaultVerifyRecaptcha = require('./recaptcha');
const { signAccessToken, assertAccessTokenConfiguration } = require('./access-token.cjs');
const {
  hashPassword,
  isStrongPassword,
  verifyPassword,
} = require('./passwords.cjs');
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

const MAX_BODY_BYTES = 16_384;

function json(response, status, payload) {
  const body = JSON.stringify(payload);
  response.statusCode = status;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Content-Length', Buffer.byteLength(body));
  return response.end(body);
}

function parseJson(text) {
  try {
    const payload = JSON.parse(text);
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
    return payload;
  } catch {
    return null;
  }
}

async function readPayload(request) {
  if (request.body !== undefined) {
    const raw = Buffer.isBuffer(request.body)
      ? request.body.toString('utf8')
      : typeof request.body === 'string'
        ? request.body
        : JSON.stringify(request.body);
    if (Buffer.byteLength(raw) > MAX_BODY_BYTES) return { status: 413 };
    const payload = parseJson(raw);
    return payload ? { payload } : { status: 400 };
  }

  if (typeof request[Symbol.asyncIterator] !== 'function') return { status: 400 };

  const chunks = [];
  let bytes = 0;
  let tooLarge = false;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    bytes += buffer.length;
    if (bytes > MAX_BODY_BYTES) {
      tooLarge = true;
      continue;
    }
    chunks.push(buffer);
  }
  if (tooLarge) return { status: 413 };

  const payload = parseJson(Buffer.concat(chunks).toString('utf8'));
  return payload ? { payload } : { status: 400 };
}

async function handleRegister(sql, payload, response) {
  const name = typeof payload.name === 'string' ? payload.name.trim() : '';
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const password = payload.password;
  if (!name || name.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return json(response, 400, { message: 'Informe nome e e-mail válidos.' });
  }
  if (!isStrongPassword(password)) {
    return json(response, 400, { message: 'A senha deve cumprir os requisitos de segurança indicados.' });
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
  if (typeof password !== 'string' || password.length === 0 || password.length > 256) {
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

  assertAccessTokenConfiguration();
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
  {
    getDatabase = defaultGetDatabase,
    verifyRecaptcha = defaultVerifyRecaptcha,
  } = {},
) {
  return async function handler(request, response) {
    if (request.method !== 'POST') {
      response.setHeader('Allow', 'POST');
      return json(response, 405, { message: 'Método não permitido.' });
    }

    try {
      if (action === 'logout') {
        if (readRefreshCookie(request.headers)) {
          await handleLogout(getDatabase(), request, response);
        } else {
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

      if (action !== 'login' && action !== 'register') {
        return json(response, 404, { message: 'Rota não encontrada.' });
      }

      const body = await readPayload(request);
      if (body.status === 413) {
        return json(response, 413, { message: 'A requisição excede o tamanho permitido.' });
      }
      if (!body.payload) return json(response, 400, { message: 'Requisição JSON inválida.' });

      const captchaValid = await verifyRecaptcha(body.payload.captchaToken);
      if (!captchaValid) {
        return json(response, 400, {
          error: 'RECAPTCHA_INVALID',
          message: 'Confirme que você não é um robô.',
        });
      }

      const sql = getDatabase();
      if (action === 'login') return await handleLogin(sql, body.payload, response);
      return await handleRegister(sql, body.payload, response);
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

module.exports.passwordHash = hashPassword;
module.exports.verifyPassword = verifyPassword;
module.exports.isStrongPassword = isStrongPassword;
