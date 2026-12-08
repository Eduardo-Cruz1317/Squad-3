'use strict';

const { pbkdf2, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');
const argon2 = require('argon2');

const pbkdf2Async = promisify(pbkdf2);
const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
  hashLength: 32,
};

async function hashPassword(password) {
  return argon2.hash(password, ARGON2_OPTIONS);
}

function isStrongPassword(password) {
  return typeof password === 'string'
    && password.length >= 8
    && password.length <= 256
    && /[a-z]/.test(password)
    && /[A-Z]/.test(password)
    && /\d/.test(password)
    && /[^A-Za-z0-9\s]/.test(password);
}

async function verifyLegacyPassword(password, storedHash) {
  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256' || parts[1] !== '310000') return false;
  const [, , saltHex, digestHex] = parts;
  if (!/^[a-f0-9]{32}$/i.test(saltHex) || !/^[a-f0-9]{64}$/i.test(digestHex)) return false;

  const expected = Buffer.from(digestHex, 'hex');
  const actual = await pbkdf2Async(password, Buffer.from(saltHex, 'hex'), 310_000, 32, 'sha256');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

async function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || typeof storedHash !== 'string') {
    return { valid: false, needsRehash: false };
  }

  if (storedHash.startsWith('$argon2id$')) {
    try {
      return { valid: await argon2.verify(storedHash, password), needsRehash: false };
    } catch {
      return { valid: false, needsRehash: false };
    }
  }

  if (storedHash.startsWith('pbkdf2_sha256$')) {
    try {
      return {
        valid: await verifyLegacyPassword(password, storedHash),
        needsRehash: true,
      };
    } catch {
      return { valid: false, needsRehash: false };
    }
  }

  return { valid: false, needsRehash: false };
}

module.exports = { hashPassword, isStrongPassword, verifyPassword };
