const { createHash, pbkdf2Sync, randomBytes, timingSafeEqual } = require('node:crypto');
const getDatabaseDefault = require('./db');
const verifyRecaptchaDefault = require('./recaptcha');

const iterations = 310_000;
const MAX_BODY_BYTES = 16_384;

function isStrongPassword(password) {
  return (
    typeof password === 'string' &&
    password.length >= 8 &&
    password.length <= 256 &&
    /[a-z]/.test(password) &&
    /[A-Z]/.test(password) &&
    /\d/.test(password) &&
    /[^A-Za-z0-9\s]/.test(password)
  );
}

function passwordHash(password, salt = randomBytes(16)) {
  const digest = pbkdf2Sync(password, salt, iterations, 32, 'sha256');
  return `pbkdf2_sha256$${iterations}$${salt.toString('hex')}$${digest.toString('hex')}`;
}

function verifyPassword(password, stored) {
  try {
    if (typeof stored !== 'string' || !stored) return false;
    const [algorithm, rounds, saltHex, expectedHex] = stored.split('$');
    if (algorithm !== 'pbkdf2_sha256') return false;
    const expected = Buffer.from(expectedHex, 'hex');
    const actual = pbkdf2Sync(password, Buffer.from(saltHex, 'hex'), Number(rounds), expected.length, 'sha256');
    return expected.length === actual.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function json(response, status, payload) {
  const body = JSON.stringify(payload);
  response.statusCode = status;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('Content-Length', Buffer.byteLength(body));
  return response.end(body);
}

async function readJsonPayload(request) {
  let raw = request.body;
  if (raw === undefined) {
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) return { tooLarge: true };
      chunks.push(chunk);
    }
    raw = Buffer.concat(chunks).toString('utf8');
  }

  if (Buffer.isBuffer(raw)) {
    raw = raw.toString('utf8');
  }

  let payload;
  if (typeof raw === 'string') {
    if (Buffer.byteLength(raw) > MAX_BODY_BYTES) return { tooLarge: true };
    try {
      payload = JSON.parse(raw);
    } catch {
      return { invalid: true };
    }
  } else {
    if (Buffer.byteLength(JSON.stringify(raw ?? {})) > MAX_BODY_BYTES) {
      return { tooLarge: true };
    }
    payload = raw;
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { invalid: true };
  }

  return { payload };
}

async function ensureSchema(sql) {
  await sql`CREATE TABLE IF NOT EXISTS users (
    id BIGSERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT,
    role TEXT NOT NULL DEFAULT 'aluno',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`;
  await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'aluno'`;
  await sql`CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at BIGINT NOT NULL
  )`;
  await sql`ALTER TABLE users ENABLE ROW LEVEL SECURITY`;
  await sql`ALTER TABLE sessions ENABLE ROW LEVEL SECURITY`;
  await sql`REVOKE ALL ON TABLE users, sessions FROM anon, authenticated`;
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

    const bodyResult = await readJsonPayload(request);
    if (bodyResult.tooLarge) {
      return json(response, 413, { message: 'A requisição excede o tamanho permitido.' });
    }
    if (bodyResult.invalid) {
      return json(response, 400, { message: 'Requisição JSON inválida.' });
    }

    const { payload } = bodyResult;

    try {
      const captchaValid = await verifyRecaptcha(payload.captchaToken);
      if (!captchaValid) {
        return json(response, 400, {
          error: 'RECAPTCHA_INVALID',
          message: 'Confirme que você não é um robô.',
        });
      }

      const sql = getDatabase();
      await ensureSchema(sql);

      if (action === 'register') {
        const name = typeof payload.name === 'string' ? payload.name.trim() : '';
        const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
        const password = payload.password;
        if (!name || name.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
          return json(response, 400, { message: 'Informe nome e e-mail válidos.' });
        }
        if (!isStrongPassword(password)) {
          return json(response, 400, {
            message: 'A senha deve ter entre 8 e 256 caracteres, incluindo maiúsculas, minúsculas, número e caractere especial.',
          });
        }
        try {
          const users = await sql`
            INSERT INTO users (name, email, password_hash)
            VALUES (${name}, ${email}, ${passwordHash(password)})
            RETURNING id, name, email, role
          `;
          const user = users[0];
          return json(response, 201, { id: Number(user.id), name: user.name, email: user.email });
        } catch (error) {
          if (error.code === '23505') return json(response, 409, { message: 'Este e-mail já está cadastrado.' });
          throw error;
        }
      }

      const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
      const password = payload.password;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || typeof password !== 'string' || !password) {
        return json(response, 401, { message: 'E-mail ou senha inválidos.' });
      }

      const users = await sql`SELECT id, name, email, password_hash, role FROM users WHERE email = ${email} LIMIT 1`;
      const user = users[0];
      if (!user || !verifyPassword(password, user.password_hash)) {
        return json(response, 401, { message: 'E-mail ou senha inválidos.' });
      }

      const token = randomBytes(32).toString('base64url');
      const tokenHash = createHash('sha256').update(token).digest('hex');
      const expiresAt = Math.floor(Date.now() / 1000) + 7 * 24 * 60 * 60;
      await sql`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (${tokenHash}, ${user.id}, ${expiresAt})`;
      return json(response, 200, {
        accessToken: token,
        refreshToken: token,
        user: { id: Number(user.id), name: user.name, email: user.email, role: user.role },
      });
    } catch (error) {
      const code = error.message === 'RECAPTCHA_SECRET_MISSING'
        ? 'RECAPTCHA_SECRET_MISSING'
        : error.message === 'RECAPTCHA_SERVICE_UNAVAILABLE'
          ? 'RECAPTCHA_SERVICE_UNAVAILABLE'
          : error.message?.startsWith('Defina SUPABASE_DB_URL')
            ? 'MISSING_SUPABASE_DB_URL'
            : error.code || 'INTERNAL_ERROR';

      console.error('Questify auth request failed:', { code, error });

      const status = [
        'MISSING_SUPABASE_DB_URL',
        'RECAPTCHA_SECRET_MISSING',
        'RECAPTCHA_SERVICE_UNAVAILABLE',
      ].includes(code) ? 503 : 500;

      const messages = {
        MISSING_SUPABASE_DB_URL: 'Configure SUPABASE_DB_URL no ambiente da Vercel.',
        RECAPTCHA_SECRET_MISSING: 'Configure RECAPTCHA_SECRET_KEY no ambiente do servidor.',
        RECAPTCHA_SERVICE_UNAVAILABLE: 'Não foi possível verificar o reCAPTCHA. Tente novamente.',
      };

      const message = messages[code] || `Erro interno do servidor (código ${code}).`;
      return json(response, status, { message });
    }
  };
};

// Usados também pela edição de perfil (api/v1/users/me.js) para trocar a senha.
module.exports.passwordHash = passwordHash;
module.exports.verifyPassword = verifyPassword;
module.exports.isStrongPassword = isStrongPassword;
