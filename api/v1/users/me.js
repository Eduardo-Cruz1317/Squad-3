'use strict';

const getDatabaseDefault = require('../../_lib/db');
const { extractBearerToken, verifyAccessToken } = require('../../_lib/access-token.cjs');
const {
  passwordHash: hashPasswordDefault,
  verifyPassword: verifyPasswordDefault,
} = require('../../_lib/auth-handler');

const MAX_BODY_BYTES = 500_000;
let profilePolicyPromise;

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Length', Buffer.byteLength(body));
  return res.end(body);
}

function toUser(row) {
  return {
    id: Number(row.id),
    name: row.name,
    email: row.email,
    createdAt: row.created_at,
    role: row.role,
    image: row.image ?? null,
    hasPassword: row.has_password === true,
  };
}

function isSameOrigin(headers = {}, request = {}) {
  const origin = headers.origin ?? headers.Origin;
  if (origin === undefined) return true;

  const host = headers['x-forwarded-host'] ?? headers.host ?? headers.Host;
  if (typeof host !== 'string' || !host) return false;
  const forwardedProto = headers['x-forwarded-proto'];
  const protocol = typeof forwardedProto === 'string'
    ? forwardedProto.split(',')[0].trim()
    : request.socket?.encrypted
      ? 'https'
      : 'http';

  try {
    return new URL(origin).origin === new URL(`${protocol}://${host}`).origin;
  } catch {
    return false;
  }
}

function parseJson(text) {
  try {
    const body = JSON.parse(text);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
    return body;
  } catch {
    return null;
  }
}

async function readBody(req) {
  if (req.body !== undefined) {
    const raw = Buffer.isBuffer(req.body)
      ? req.body.toString('utf8')
      : typeof req.body === 'string'
        ? req.body
        : JSON.stringify(req.body);
    if (Buffer.byteLength(raw) > MAX_BODY_BYTES) return { tooLarge: true };
    const body = parseJson(raw);
    return body ? { body } : { invalid: true };
  }

  if (typeof req[Symbol.asyncIterator] !== 'function') return { invalid: true };
  const chunks = [];
  let bytes = 0;
  let tooLarge = false;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    bytes += buffer.length;
    if (bytes > MAX_BODY_BYTES) {
      tooLarge = true;
      continue;
    }
    chunks.push(buffer);
  }
  if (tooLarge) return { tooLarge: true };
  const body = parseJson(Buffer.concat(chunks).toString('utf8'));
  return body ? { body } : { invalid: true };
}

async function getProfilePolicy() {
  if (!profilePolicyPromise) {
    profilePolicyPromise = import('../../../src/business/domain/users/profile-policy.js');
  }
  return profilePolicyPromise;
}

function serverError(res, error) {
  const missingDatabase = error.message?.startsWith('Defina SUPABASE_DB_URL');
  const invalidSecret = error.message === 'ACCESS_TOKEN_SECRET_INVALID';
  const code = missingDatabase
    ? 'MISSING_SUPABASE_DB_URL'
    : invalidSecret
      ? 'ACCESS_TOKEN_SECRET_INVALID'
      : error.code || 'INTERNAL_ERROR';
  console.error('Questify profile request failed:', { code });
  return json(res, missingDatabase || invalidSecret ? 503 : 500, {
    code,
    message: missingDatabase
      ? 'Configure SUPABASE_DB_URL no ambiente do servidor.'
      : invalidSecret
        ? 'Configure ACCESS_TOKEN_SECRET com pelo menos 32 bytes.'
        : 'Erro interno do servidor.',
  });
}

function createCurrentUserHandler({
  getDatabase = getDatabaseDefault,
  verifyToken = verifyAccessToken,
  passwordHash = hashPasswordDefault,
  verifyPassword = verifyPasswordDefault,
  parseProfileUpdate,
} = {}) {
  async function get(req, res) {
    const token = extractBearerToken(req.headers);
    if (!token) return json(res, 401, { message: 'Autenticação necessária.' });

    try {
      const claims = verifyToken(token);
      if (!claims) return json(res, 401, { message: 'Autenticação necessária.' });

      const sql = getDatabase();
      const rows = await sql`
        SELECT id, name, email, created_at, role, image,
               (password_hash IS NOT NULL) AS has_password
        FROM public.users
        WHERE id = ${claims.sub}
        LIMIT 1
      `;
      if (!rows[0]) return json(res, 401, { message: 'Conta não encontrada.' });
      return json(res, 200, toUser(rows[0]));
    } catch (error) {
      return serverError(res, error);
    }
  }

  async function patch(req, res) {
    const token = extractBearerToken(req.headers);
    if (!token) return json(res, 401, { message: 'Autenticação necessária.' });
    if (!isSameOrigin(req.headers, req)) {
      return json(res, 403, {
        code: 'FORBIDDEN_ORIGIN',
        message: 'Origem da requisição não permitida.',
      });
    }

    try {
      const claims = verifyToken(token);
      if (!claims) return json(res, 401, { message: 'Autenticação necessária.' });

      const read = await readBody(req);
      if (read.tooLarge) {
        return json(res, 413, { code: 'PAYLOAD_TOO_LARGE', message: 'A requisição excede o tamanho permitido.' });
      }
      if (read.invalid) return json(res, 400, { code: 'INVALID_JSON', message: 'Requisição JSON inválida.' });

      const policy = parseProfileUpdate ? { parseProfileUpdate } : await getProfilePolicy();
      const { value, errors } = policy.parseProfileUpdate(read.body);
      if (errors) {
        return json(res, 400, { code: 'VALIDATION_ERROR', message: 'Dados inválidos.', fields: errors });
      }

      const sql = getDatabase();
      const currentRows = await sql`
        SELECT id, name, email, created_at, role, image, password_hash,
               (password_hash IS NOT NULL) AS has_password
        FROM public.users
        WHERE id = ${claims.sub}
        LIMIT 1
      `;
      const current = currentRows[0];
      if (!current) return json(res, 401, { message: 'Conta não encontrada.' });

      const changes = {};
      if ('name' in value) changes.name = value.name;
      if ('email' in value) changes.email = value.email;
      if ('image' in value) changes.image = value.image;
      if (value.newPassword) {
        if (!current.password_hash) {
          return json(res, 409, {
            code: 'NO_PASSWORD',
            message: 'Sua conta entra pelo Google e não tem senha para trocar.',
          });
        }
        const verification = await verifyPassword(value.currentPassword, current.password_hash);
        const passwordValid = typeof verification === 'boolean' ? verification : verification.valid;
        if (!passwordValid) {
          return json(res, 400, {
            code: 'VALIDATION_ERROR',
            message: 'Dados inválidos.',
            fields: { currentPassword: 'Senha atual incorreta.' },
          });
        }
        changes.password_hash = await passwordHash(value.newPassword);
      }

      let updated;
      try {
        const rows = await sql`
          UPDATE public.users SET ${sql(changes)}, updated_at = NOW()
          WHERE id = ${claims.sub}
          RETURNING id, name, email, created_at, role, image,
                    (password_hash IS NOT NULL) AS has_password
        `;
        updated = rows[0];
      } catch (error) {
        if (error.code === '23505') {
          return json(res, 409, {
            code: 'EMAIL_IN_USE',
            message: 'Este e-mail já está em uso.',
            fields: { email: 'Este e-mail já está em uso.' },
          });
        }
        if (error.code === '42703' && 'image' in changes) {
          return json(res, 503, {
            code: 'PROFILE_IMAGE_UNAVAILABLE',
            message: 'A foto ainda não pode ser salva: falta aplicar a migration de perfil.',
          });
        }
        throw error;
      }

      if (changes.password_hash) {
        await sql`
          UPDATE public.refresh_token_families
          SET revoked_at = COALESCE(revoked_at, NOW())
          WHERE user_id = ${claims.sub} AND revoked_at IS NULL
        `;
      }
      return json(res, 200, toUser(updated));
    } catch (error) {
      return serverError(res, error);
    }
  }

  return async function currentUser(req, res) {
    if (req.method === 'GET') return get(req, res);
    if (req.method === 'PATCH') return patch(req, res);
    res.setHeader('Allow', 'GET, PATCH');
    return json(res, 405, { message: 'Método não permitido.' });
  };
}

module.exports = createCurrentUserHandler();
module.exports.createCurrentUserHandler = createCurrentUserHandler;
