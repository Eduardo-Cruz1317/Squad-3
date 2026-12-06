'use strict';
// /api/v1/users/me
//   GET   -> dados da pessoa logada (inclui a foto e se a conta tem senha)
//   PATCH -> edita o perfil: { name?, email?, image? (data URL | null), currentPassword?, newPassword? }
// As regras de validação ficam em src/business/domain/users/profile-policy.js (funções puras).

const { createHash } = require('node:crypto');
const getDatabaseDefault = require('../../_lib/db');
const authHandler = require('../../_lib/auth-handler');

const MAX_BODY_BYTES = 400_000; // a foto chega já reduzida (≈30 KB); folga para JSON
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

let policyPromise;
const loadPolicy = () => {
  policyPromise ??= import('../../../src/business/domain/users/profile-policy.js').catch((error) => {
    policyPromise = undefined;
    throw error;
  });
  return policyPromise;
};

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  return res.end(body);
}

function bearerToken(req) {
  const raw = req.headers?.authorization ?? req.headers?.Authorization;
  const match = typeof raw === 'string' && /^Bearer\s+([A-Za-z0-9_-]{20,200})$/i.exec(raw.trim());
  return match ? match[1] : null;
}

/** Mutação só da mesma origem (mesma regra das rotas de quests). Sem Origin: cliente que não é navegador. */
function isSameOrigin(headers = {}) {
  const origin = headers.origin ?? headers.Origin;
  if (origin === undefined) return true;
  const rawHost = headers['x-forwarded-host'] ?? headers.host ?? headers.Host;
  if (!rawHost) return false;
  try {
    const host = String(rawHost).split(',')[0].trim();
    const originUrl = new URL(origin);
    if (originUrl.host === host) return true;
    return LOOPBACK.has(originUrl.hostname) && LOOPBACK.has(new URL(`http://${host}`).hostname);
  } catch {
    return false;
  }
}

async function readBody(req) {
  let raw = req.body;
  if (raw === undefined) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) return { tooLarge: true };
      chunks.push(chunk);
    }
    raw = Buffer.concat(chunks).toString('utf8');
  }
  if (Buffer.isBuffer(raw)) raw = raw.toString('utf8');
  if (typeof raw === 'string') {
    if (Buffer.byteLength(raw) > MAX_BODY_BYTES) return { tooLarge: true };
    try {
      return { body: JSON.parse(raw) };
    } catch {
      return { invalid: true };
    }
  }
  if (Buffer.byteLength(JSON.stringify(raw ?? null)) > MAX_BODY_BYTES) return { tooLarge: true };
  return { body: raw };
}

const toUser = (row) => ({
  id: Number(row.id),
  name: row.name,
  email: row.email,
  createdAt: row.created_at,
  role: row.role,
  image: row.image ?? null,
  hasPassword: Boolean(row.has_password),
});

function serverError(res, error, label) {
  const code = error.message?.startsWith('Defina SUPABASE_DB_URL') ? 'MISSING_SUPABASE_DB_URL' : error.code || 'INTERNAL_ERROR';
  console.error(`Questify ${label} request failed:`, { code, error });
  return json(res, code === 'MISSING_SUPABASE_DB_URL' ? 503 : 500, {
    message: code === 'MISSING_SUPABASE_DB_URL' ? 'Configure SUPABASE_DB_URL no ambiente da Vercel.' : 'Erro interno do servidor.',
  });
}

/** Fábrica com dependências injetáveis (permite testar sem banco). */
function createCurrentUserHandler({
  getDatabase = getDatabaseDefault,
  passwordHash = authHandler.passwordHash,
  verifyPassword = authHandler.verifyPassword,
  now = () => Date.now(),
} = {}) {
  // `to_jsonb(users) ->> 'image'`: lê a foto sem quebrar caso a coluna ainda não exista no banco.
  async function findUser(sql, tokenHash) {
    const rows = await sql`
      SELECT users.id, users.name, users.email, users.created_at, users.role,
             to_jsonb(users) ->> 'image' AS image,
             (users.password_hash IS NOT NULL) AS has_password,
             users.password_hash
      FROM sessions
      JOIN users ON users.id = sessions.user_id
      WHERE sessions.token_hash = ${tokenHash} AND sessions.expires_at > ${Math.floor(now() / 1000)}
      LIMIT 1
    `;
    return rows[0] ?? null;
  }

  async function get(req, res) {
    const token = bearerToken(req);
    if (!token) return json(res, 401, { message: 'Autenticação necessária.' });
    try {
      const row = await findUser(getDatabase(), createHash('sha256').update(token).digest('hex'));
      if (!row) return json(res, 401, { message: 'Sessão inválida ou expirada.' });
      return json(res, 200, toUser(row));
    } catch (error) {
      return serverError(res, error, 'current-user');
    }
  }

  async function patch(req, res) {
    const token = bearerToken(req);
    if (!token) return json(res, 401, { message: 'Autenticação necessária.' });
    if (!isSameOrigin(req.headers)) return json(res, 403, { code: 'FORBIDDEN_ORIGIN', message: 'Origem da requisição não permitida.' });
    try {
      const sql = getDatabase();
      const tokenHash = createHash('sha256').update(token).digest('hex');
      const row = await findUser(sql, tokenHash);
      if (!row) return json(res, 401, { message: 'Sessão inválida ou expirada.' });

      const read = await readBody(req);
      if (read.tooLarge) return json(res, 413, { code: 'PAYLOAD_TOO_LARGE', message: 'A requisição excede o tamanho permitido.' });
      if (read.invalid) return json(res, 400, { code: 'INVALID_JSON', message: 'Requisição JSON inválida.' });

      const { parseProfileUpdate } = await loadPolicy();
      const { value, errors } = parseProfileUpdate(read.body);
      if (errors) return json(res, 400, { code: 'VALIDATION_ERROR', message: 'Dados inválidos.', fields: errors });

      const changes = {};
      if ('name' in value) changes.name = value.name;
      if ('email' in value) changes.email = value.email;
      if ('image' in value) changes.image = value.image;
      if (value.newPassword) {
        if (!row.password_hash) {
          return json(res, 409, {
            code: 'NO_PASSWORD',
            message: 'Sua conta entra pelo Google e não tem senha para trocar.',
          });
        }
        if (!verifyPassword(value.currentPassword, row.password_hash)) {
          return json(res, 400, { code: 'VALIDATION_ERROR', message: 'Dados inválidos.', fields: { currentPassword: 'Senha atual incorreta.' } });
        }
        changes.password_hash = passwordHash(value.newPassword);
      }

      let updated;
      try {
        const rows = await sql`
          UPDATE users SET ${sql(changes)} WHERE id = ${row.id}
          RETURNING id, name, email, created_at, role,
                    to_jsonb(users) ->> 'image' AS image,
                    (password_hash IS NOT NULL) AS has_password
        `;
        updated = rows[0];
      } catch (error) {
        if (error.code === '23505') {
          return json(res, 409, { code: 'EMAIL_IN_USE', message: 'Este e-mail já está em uso.', fields: { email: 'Este e-mail já está em uso.' } });
        }
        if (error.code === '42703' && 'image' in changes) {
          return json(res, 503, { code: 'PROFILE_IMAGE_UNAVAILABLE', message: 'A foto ainda não pode ser salva: falta aplicar a migração 012 no banco.' });
        }
        throw error;
      }

      // Trocou a senha: encerra as outras sessões (outros aparelhos); esta continua.
      if (changes.password_hash) {
        await sql`DELETE FROM sessions WHERE user_id = ${row.id} AND token_hash <> ${tokenHash}`;
      }
      return json(res, 200, toUser(updated));
    } catch (error) {
      return serverError(res, error, 'profile-update');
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
