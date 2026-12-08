'use strict';

const assert = require('node:assert/strict');
const { after, test } = require('node:test');
const {
  ACCESS_TOKEN_TTL_SECONDS,
  signAccessToken,
  verifyAccessToken,
} = require('../../api/_lib/access-token.cjs');

const previous = {
  secret: process.env.ACCESS_TOKEN_SECRET,
  issuer: process.env.JWT_ISSUER,
  audience: process.env.JWT_AUDIENCE,
};
process.env.ACCESS_TOKEN_SECRET = 'test-secret-with-at-least-32-bytes-long';
process.env.JWT_ISSUER = 'questify-test';
process.env.JWT_AUDIENCE = 'questify-web-test';

after(() => {
  if (previous.secret === undefined) delete process.env.ACCESS_TOKEN_SECRET;
  else process.env.ACCESS_TOKEN_SECRET = previous.secret;
  if (previous.issuer === undefined) delete process.env.JWT_ISSUER;
  else process.env.JWT_ISSUER = previous.issuer;
  if (previous.audience === undefined) delete process.env.JWT_AUDIENCE;
  else process.env.JWT_AUDIENCE = previous.audience;
});

test('signs short-lived HS256 JWTs with only the required claims', () => {
  const now = 1_800_000_000;
  const token = signAccessToken({ id: 17, role: 'aluno' }, now);
  const [encodedHeader, encodedPayload] = token.split('.');
  const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8'));
  const claims = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));

  assert.deepEqual(header, { alg: 'HS256', typ: 'JWT' });
  assert.deepEqual(Object.keys(claims).sort(), ['aud', 'exp', 'iat', 'iss', 'jti', 'role', 'sub']);
  assert.equal(claims.sub, '17');
  assert.equal(claims.role, 'aluno');
  assert.equal(claims.iss, 'questify-test');
  assert.equal(claims.aud, 'questify-web-test');
  assert.equal(claims.exp - claims.iat, ACCESS_TOKEN_TTL_SECONDS);
  assert.equal(verifyAccessToken(token, now).sub, '17');
  assert.equal(verifyAccessToken(token, now + ACCESS_TOKEN_TTL_SECONDS), null);
});

test('rejects altered signatures, wrong issuer, wrong audience, and alg none', () => {
  const now = 1_800_000_000;
  const token = signAccessToken({ id: 17, role: 'aluno' }, now);
  const [header, payload, signature] = token.split('.');
  const alteredSignature = `${header}.${payload}.${`${signature[0] === 'A' ? 'B' : 'A'}${signature.slice(1)}`}`;
  assert.equal(verifyAccessToken(alteredSignature, now), null);

  const unsignedHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  assert.equal(verifyAccessToken(`${unsignedHeader}.${payload}.x`, now), null);

  process.env.JWT_ISSUER = 'wrong-issuer';
  assert.equal(verifyAccessToken(token, now), null);
  process.env.JWT_ISSUER = 'questify-test';
  process.env.JWT_AUDIENCE = 'wrong-audience';
  assert.equal(verifyAccessToken(token, now), null);
  process.env.JWT_AUDIENCE = 'questify-web-test';
});
