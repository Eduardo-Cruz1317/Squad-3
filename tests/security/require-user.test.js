import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequireUser } from '../../src/security/require-user.js';
import accessTokenModule from '../../api/_lib/access-token.cjs';

const { extractBearerToken } = accessTokenModule;
const TOKEN = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI3In0.signature';

test('extractBearerToken accepts only a compact bearer JWT', () => {
  assert.equal(extractBearerToken({ authorization: `Bearer ${TOKEN}` }), TOKEN);
  assert.equal(extractBearerToken({ authorization: `bearer ${TOKEN}` }), TOKEN);
  assert.equal(extractBearerToken({}), null);
  assert.equal(extractBearerToken(undefined), null);
  assert.equal(extractBearerToken({ authorization: 'Bearer token-plain' }), null);
  assert.equal(extractBearerToken({ authorization: `Basic ${TOKEN}` }), null);
});

test('returns the subject from verified claims', async () => {
  const calls = [];
  const requireUser = createRequireUser({
    verifyToken: (token) => {
      calls.push(token);
      return { sub: '7' };
    },
  });
  assert.equal(await requireUser({ authorization: `Bearer ${TOKEN}` }), 7);
  assert.deepEqual(calls, [TOKEN]);
});

test('rejects missing, invalid, and unsafe subject claims', async () => {
  const headers = { authorization: `Bearer ${TOKEN}` };
  for (const claims of [null, { sub: '0' }, { sub: '9007199254740992' }]) {
    const requireUser = createRequireUser({ verifyToken: () => claims });
    await assert.rejects(() => requireUser(headers), { code: 'UNAUTHENTICATED' });
  }
  await assert.rejects(
    () => createRequireUser()({}),
    { code: 'UNAUTHENTICATED' },
  );
});

test('propagates token configuration failures instead of treating them as invalid credentials', async () => {
  const requireUser = createRequireUser({
    verifyToken: () => {
      throw new Error('ACCESS_TOKEN_SECRET_INVALID');
    },
  });
  await assert.rejects(
    () => requireUser({ authorization: `Bearer ${TOKEN}` }),
    /ACCESS_TOKEN_SECRET_INVALID/,
  );
});
