import assert from 'node:assert/strict';
import test from 'node:test';
import authHandler from '../../api/auth.js';

test('restores nested Better Auth path and preserves provider callback query parameters', () => {
  const req = {
    url: '/api/auth?__better_auth_path=callback%2Fgoogle&code=oauth-code&state=oauth-state',
  };

  const pathname = authHandler.restoreAuthPath(req);

  assert.equal(pathname, '/api/auth/callback/google');
  assert.equal(req.url, '/api/auth/callback/google?code=oauth-code&state=oauth-state');
});

test('leaves direct auth requests unchanged when no rewrite path is present', () => {
  const req = { url: '/api/auth/get-session?disableCookieCache=true' };

  const pathname = authHandler.restoreAuthPath(req);

  assert.equal(pathname, '/api/auth/get-session');
  assert.equal(req.url, '/api/auth/get-session?disableCookieCache=true');
});
