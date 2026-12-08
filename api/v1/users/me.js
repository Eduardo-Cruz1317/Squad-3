'use strict';
// /api/v1/users/me
//   GET   -> dados da pessoa logada (inclui a foto e se a conta tem senha)
//   PATCH -> edita o perfil: { name?, email?, image? (data URL | null), currentPassword?, newPassword? }
// As regras de validação ficam em src/business/domain/users/profile-policy.js (funções puras).

const getDatabase = require('../../_lib/db');
const { extractBearerToken, verifyAccessToken } = require('../../_lib/access-token.cjs');

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  return res.end(body);
}

module.exports = async function currentUser(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return json(res, 405, { message: 'Método não permitido.' });
  }
  const token = extractBearerToken(req.headers);
  const claims = token ? verifyAccessToken(token) : null;
  if (!claims) return json(res, 401, { message: 'Autenticação necessária.' });

/** Mutação só da mesma origem (mesma regra das rotas de quests). Sem Origin: cliente que não é navegador. */
function isSameOrigin(headers = {}) {
  const origin = headers.origin ?? headers.Origin;
  if (origin === undefined) return true;
  const rawHost = headers['x-forwarded-host'] ?? headers.host ?? headers.Host;
  if (!rawHost) return false;
  try {
    const sql = getDatabase();
    const rows = await sql`
      SELECT users.id, users.name, users.email, users.created_at, users.role
      FROM public.users AS users
      WHERE users.id = ${claims.sub}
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
