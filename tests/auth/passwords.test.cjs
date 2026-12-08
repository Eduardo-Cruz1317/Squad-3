'use strict';

const assert = require('node:assert/strict');
const { pbkdf2Sync, randomBytes } = require('node:crypto');
const { test } = require('node:test');
const { hashPassword, verifyPassword } = require('../../api/_lib/passwords.cjs');

test('stores new passwords as Argon2id and rejects incorrect passwords', async () => {
  const stored = await hashPassword('Correct-Horse-123!');
  assert.match(stored, /^\$argon2id\$/);
  assert.deepEqual(await verifyPassword('Correct-Horse-123!', stored), {
    valid: true,
    needsRehash: false,
  });
  assert.deepEqual(await verifyPassword('incorrect', stored), {
    valid: false,
    needsRehash: false,
  });
});

test('accepts legacy PBKDF2 hashes for upgrade on successful login', async () => {
  const password = 'Legacy-Password-123!';
  const salt = randomBytes(16);
  const digest = pbkdf2Sync(password, salt, 310_000, 32, 'sha256');
  const stored = `pbkdf2_sha256$310000$${salt.toString('hex')}$${digest.toString('hex')}`;

  assert.deepEqual(await verifyPassword(password, stored), {
    valid: true,
    needsRehash: true,
  });
  assert.deepEqual(await verifyPassword('wrong', stored), {
    valid: false,
    needsRehash: true,
  });
});
