import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const createAuthHandler = require('../../api/_lib/auth-handler.js');
const verifyRecaptcha = require('../../api/_lib/recaptcha.js');

function createMockResponse() {
  const headers = {};
  let rawBody = '';
  return {
    statusCode: 200,
    setHeader(name, value) {
      headers[name.toLowerCase()] = value;
    },
    end(chunk = '') {
      rawBody += chunk;
      return this;
    },
    get headers() {
      return headers;
    },
    json() {
      return rawBody ? JSON.parse(rawBody) : null;
    },
  };
}

function createFakeSql(handler) {
  const queries = [];
  const sql = async (strings, ...values) => {
    const query = strings.join('?').replace(/\s+/g, ' ').trim();
    queries.push({ query, values });
    if (query.startsWith('CREATE TABLE') || query.startsWith('ALTER TABLE') || query.startsWith('REVOKE ALL')) {
      return [];
    }
    return handler(query, values);
  };
  sql.queries = queries;
  return sql;
}

test('verifyRecaptcha throws when RECAPTCHA_SECRET_KEY is missing', async () => {
  const previous = process.env.RECAPTCHA_SECRET_KEY;
  delete process.env.RECAPTCHA_SECRET_KEY;
  try {
    await assert.rejects(() => verifyRecaptcha('valid-token'), /RECAPTCHA_SECRET_MISSING/);
  } finally {
    if (previous !== undefined) process.env.RECAPTCHA_SECRET_KEY = previous;
  }
});

test('verifyRecaptcha returns false for empty tokens without calling fetch', async () => {
  const previous = process.env.RECAPTCHA_SECRET_KEY;
  process.env.RECAPTCHA_SECRET_KEY = 'test-secret';
  let called = false;
  try {
    const result = await verifyRecaptcha('   ', {
      fetchImpl: async () => {
        called = true;
        return { ok: true, json: async () => ({ success: true }) };
      },
    });
    assert.equal(result, false);
    assert.equal(called, false);
  } finally {
    if (previous === undefined) delete process.env.RECAPTCHA_SECRET_KEY;
    else process.env.RECAPTCHA_SECRET_KEY = previous;
  }
});

test('verifyRecaptcha verifies token against Google siteverify and handles unavailable responses', async () => {
  const previous = process.env.RECAPTCHA_SECRET_KEY;
  process.env.RECAPTCHA_SECRET_KEY = 'test-secret';
  try {
    let capturedBody;
    const valid = await verifyRecaptcha('token-123', {
      fetchImpl: async (url, init) => {
        assert.equal(url, 'https://www.google.com/recaptcha/api/siteverify');
        capturedBody = init.body.toString();
        return { ok: true, json: async () => ({ success: true }) };
      },
    });
    assert.equal(valid, true);
    assert.equal(capturedBody, 'secret=test-secret&response=token-123');

    const rejected = await verifyRecaptcha('bad-token', {
      fetchImpl: async () => ({ ok: true, json: async () => ({ success: false }) }),
    });
    assert.equal(rejected, false);

    await assert.rejects(
      () => verifyRecaptcha('token-123', { fetchImpl: async () => ({ ok: false, status: 502 }) }),
      /RECAPTCHA_SERVICE_UNAVAILABLE/,
    );
  } finally {
    if (previous === undefined) delete process.env.RECAPTCHA_SECRET_KEY;
    else process.env.RECAPTCHA_SECRET_KEY = previous;
  }
});

test('auth handler rejects missing or invalid reCAPTCHA before touching the database', async () => {
  let dbCalled = false;
  const handler = createAuthHandler('login', {
    verifyRecaptcha: async () => false,
    getDatabase: () => {
      dbCalled = true;
      return createFakeSql(() => []);
    },
  });

  const res = createMockResponse();
  await handler(
    { method: 'POST', body: { email: 'aluno@questify.com', password: 'SenhaForte@123', captchaToken: '' } },
    res,
  );

  assert.equal(res.statusCode, 400);
  assert.deepEqual(res.json(), {
    error: 'RECAPTCHA_INVALID',
    message: 'Confirme que você não é um robô.',
  });
  assert.equal(dbCalled, false);
});

test('auth handler maps reCAPTCHA configuration and service errors to 503', async () => {
  const missingSecretHandler = createAuthHandler('login', {
    verifyRecaptcha: async () => {
      throw new Error('RECAPTCHA_SECRET_MISSING');
    },
  });
  const resMissing = createMockResponse();
  await missingSecretHandler({ method: 'POST', body: { captchaToken: 't' } }, resMissing);
  assert.equal(resMissing.statusCode, 503);
  assert.match(resMissing.json().message, /RECAPTCHA_SECRET_KEY/);

  const unavailableHandler = createAuthHandler('register', {
    verifyRecaptcha: async () => {
      throw new Error('RECAPTCHA_SERVICE_UNAVAILABLE');
    },
  });
  const resUnavailable = createMockResponse();
  await unavailableHandler({ method: 'POST', body: { captchaToken: 't' } }, resUnavailable);
  assert.equal(resUnavailable.statusCode, 503);
  assert.match(resUnavailable.json().message, /reCAPTCHA/);
});

test('register validates strong password, handles duplicate emails, and hashes password with pbkdf2_sha256', async () => {
  const sql = createFakeSql((query, values) => {
    if (query.startsWith('INSERT INTO users')) {
      if (values[1] === 'duplicado@questify.com') {
        const err = new Error('duplicate key');
        err.code = '23505';
        throw err;
      }
      return [{ id: '15', name: values[0], email: values[1], role: 'aluno' }];
    }
    return [];
  });

  const handler = createAuthHandler('register', {
    verifyRecaptcha: async (token) => token === 'ok-token',
    getDatabase: () => sql,
  });

  const weakRes = createMockResponse();
  await handler(
    {
      method: 'POST',
      body: { name: 'Ana', email: 'ana@questify.com', password: 'password123', captchaToken: 'ok-token' },
    },
    weakRes,
  );
  assert.equal(weakRes.statusCode, 400);

  const dupRes = createMockResponse();
  await handler(
    {
      method: 'POST',
      body: { name: 'Ana', email: 'duplicado@questify.com', password: 'SenhaForte@123', captchaToken: 'ok-token' },
    },
    dupRes,
  );
  assert.equal(dupRes.statusCode, 409);

  const okRes = createMockResponse();
  await handler(
    {
      method: 'POST',
      body: { name: 'Ana Silva', email: 'ANA@questify.com', password: 'SenhaForte@123', captchaToken: 'ok-token' },
    },
    okRes,
  );
  assert.equal(okRes.statusCode, 201);
  assert.deepEqual(okRes.json(), { id: 15, name: 'Ana Silva', email: 'ana@questify.com' });
  const insertCall = sql.queries.find((item) => item.query.startsWith('INSERT INTO users'));
  assert.match(insertCall.values[2], /^pbkdf2_sha256\$310000\$/);
});

test('login verifies PostgreSQL credentials, rejects Google-only users without password, and reads raw HTTP streams', async () => {
  const storedHash = createAuthHandler.passwordHash('SenhaForte@123');
  const sql = createFakeSql((query, values) => {
    if (query.startsWith('SELECT id, name, email, password_hash, role FROM users')) {
      if (values[0] === 'aluno@questify.com') {
        return [{ id: 7, name: 'Aluno DB', email: 'aluno@questify.com', password_hash: storedHash, role: 'aluno' }];
      }
      if (values[0] === 'google@questify.com') {
        return [{ id: 8, name: 'Google User', email: 'google@questify.com', password_hash: null, role: 'aluno' }];
      }
      return [];
    }
    return [];
  });

  const handler = createAuthHandler('login', {
    verifyRecaptcha: async (token) => token === 'ok-token',
    getDatabase: () => sql,
  });

  const wrongRes = createMockResponse();
  await handler(
    { method: 'POST', body: { email: 'aluno@questify.com', password: 'Errada@123', captchaToken: 'ok-token' } },
    wrongRes,
  );
  assert.equal(wrongRes.statusCode, 401);

  const googleOnlyRes = createMockResponse();
  await handler(
    { method: 'POST', body: { email: 'google@questify.com', password: 'SenhaForte@123', captchaToken: 'ok-token' } },
    googleOnlyRes,
  );
  assert.equal(googleOnlyRes.statusCode, 401);

  const streamReq = Readable.from([
    Buffer.from(JSON.stringify({ email: 'ALUNO@questify.com', password: 'SenhaForte@123', captchaToken: 'ok-token' })),
  ]);
  streamReq.method = 'POST';

  const okRes = createMockResponse();
  await handler(streamReq, okRes);
  assert.equal(okRes.statusCode, 200);
  const body = okRes.json();
  assert.equal(typeof body.accessToken, 'string');
  assert.equal(body.accessToken, body.refreshToken);
  assert.deepEqual(body.user, { id: 7, name: 'Aluno DB', email: 'aluno@questify.com', role: 'aluno' });
  const sessionInsert = sql.queries.find((item) => item.query.startsWith('INSERT INTO sessions'));
  assert.equal(sessionInsert.values[1], 7);
});
