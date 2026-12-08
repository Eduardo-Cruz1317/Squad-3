'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { test } = require('node:test');
const { rotateRefreshSession } = require('../../api/_lib/refresh-token-store.cjs');

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

function makeStore(currentToken) {
  const state = {
    current: {
      id: 'old-token-id',
      family_id: 'family-id',
      token_hash: sha256(currentToken),
      expires_at: new Date(Date.now() + 60_000),
      used_at: null,
      revoked_at: null,
      user_id: 23,
      family_revoked_at: null,
      role: 'aluno',
    },
    family: { revoked_at: null },
    familyRevoked: false,
    replacement: null,
  };

  const transaction = async (strings, ...values) => {
    const query = strings.join('?');
    if (query.includes('SELECT refresh_tokens.id')) {
      assert.equal(values[0], state.current.token_hash);
      return [{ ...state.current }];
    }
    if (query.includes('SELECT revoked_at')) return [{ ...state.family }];
    if (query.includes('UPDATE public.refresh_token_families')) {
      state.familyRevoked = true;
      state.family.revoked_at = new Date();
      return [];
    }
    if (query.includes('UPDATE public.refresh_tokens') && query.includes('WHERE family_id')) {
      state.current.revoked_at = state.current.revoked_at || new Date();
      return [];
    }
    if (query.includes('SET used_at = NOW()')) {
      state.current.used_at = new Date();
      state.current.revoked_at = new Date();
      return [];
    }
    if (query.includes('INSERT INTO public.refresh_tokens')) {
      state.replacement = {
        id: values[0],
        familyId: values[1],
        tokenHash: values[2],
        expiresAt: values[3],
      };
      return [];
    }
    assert.fail(`Unexpected SQL in refresh token test: ${query}`);
  };

  const sql = {
    begin: (callback) => callback(transaction),
  };
  return { sql, state };
}

test('rotates a refresh token within its existing family', async () => {
  const store = makeStore('original-secret-refresh-token');
  const result = await rotateRefreshSession(store.sql, 'original-secret-refresh-token');

  assert.equal(result.status, 'rotated');
  assert.deepEqual(result.user, { id: 23, role: 'aluno' });
  assert.equal(result.refreshToken.length, 43);
  assert.equal(store.state.current.used_at instanceof Date, true);
  assert.equal(store.state.replacement.familyId, 'family-id');
  assert.equal(store.state.replacement.tokenHash, sha256(result.refreshToken));
});

test('revokes the complete family when a rotated refresh token is reused', async () => {
  const store = makeStore('original-secret-refresh-token');
  store.state.current.used_at = new Date();
  store.state.current.revoked_at = new Date();

  const result = await rotateRefreshSession(store.sql, 'original-secret-refresh-token');
  assert.equal(result.status, 'reused');
  assert.equal(store.state.familyRevoked, true);
  assert.equal(store.state.replacement, null);
});
