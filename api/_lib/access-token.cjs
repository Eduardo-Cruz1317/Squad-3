'use strict';

const { createHmac, randomUUID, timingSafeEqual } = require('node:crypto');

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const CLAIM_NAMES = ['sub', 'role', 'iss', 'aud', 'iat', 'exp', 'jti'];

function getConfiguration() {
  const secret = process.env.ACCESS_TOKEN_SECRET;
  if (typeof secret !== 'string' || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error('ACCESS_TOKEN_SECRET_INVALID');
  }

  return {
    secret: Buffer.from(secret, 'utf8'),
    issuer: process.env.JWT_ISSUER || 'questify-api',
    audience: process.env.JWT_AUDIENCE || 'questify-client',
  };
}

function assertAccessTokenConfiguration() {
  getConfiguration();
}

function encodeJson(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function signAccessToken(user, nowSeconds = Math.floor(Date.now() / 1000)) {
  const { secret, issuer, audience } = getConfiguration();
  const subject = String(user.id);
  if (!/^[1-9]\d*$/.test(subject) || !user.role) {
    throw new Error('ACCESS_TOKEN_USER_INVALID');
  }

  const header = encodeJson({ alg: 'HS256', typ: 'JWT' });
  const payload = encodeJson({
    sub: subject,
    role: user.role,
    iss: issuer,
    aud: audience,
    iat: nowSeconds,
    exp: nowSeconds + ACCESS_TOKEN_TTL_SECONDS,
    jti: randomUUID(),
  });
  const signingInput = `${header}.${payload}`;
  const signature = createHmac('sha256', secret).update(signingInput).digest('base64url');
  return `${signingInput}.${signature}`;
}

function decodeSegment(segment) {
  if (!/^[A-Za-z0-9_-]+$/.test(segment)) return null;
  const decoded = Buffer.from(segment, 'base64url');
  if (decoded.toString('base64url') !== segment) return null;
  try {
    return JSON.parse(decoded.toString('utf8'));
  } catch {
    return null;
  }
}

function verifyAccessToken(token, nowSeconds = Math.floor(Date.now() / 1000)) {
  const { secret, issuer, audience } = getConfiguration();
  if (typeof token !== 'string' || token.length > 2048) return null;

  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  const header = decodeSegment(encodedHeader);
  const payload = decodeSegment(encodedPayload);
  if (
    !header
    || header.alg !== 'HS256'
    || header.typ !== 'JWT'
    || Object.keys(header).length !== 2
    || !payload
    || Object.keys(payload).length !== CLAIM_NAMES.length
    || CLAIM_NAMES.some((claim) => !Object.hasOwn(payload, claim))
  ) {
    return null;
  }

  if (!/^[A-Za-z0-9_-]+$/.test(encodedSignature)) return null;
  const actualSignature = Buffer.from(encodedSignature, 'base64url');
  const expectedSignature = createHmac('sha256', secret)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest();
  if (
    actualSignature.toString('base64url') !== encodedSignature
    || actualSignature.length !== expectedSignature.length
    || !timingSafeEqual(actualSignature, expectedSignature)
  ) {
    return null;
  }

  if (
    typeof payload.sub !== 'string'
    || !/^[1-9]\d*$/.test(payload.sub)
    || !Number.isSafeInteger(Number(payload.sub))
    || typeof payload.role !== 'string'
    || payload.role.length === 0
    || payload.iss !== issuer
    || payload.aud !== audience
    || !Number.isSafeInteger(payload.iat)
    || !Number.isSafeInteger(payload.exp)
    || payload.iat > nowSeconds + 60
    || payload.exp <= nowSeconds
    || payload.exp - payload.iat !== ACCESS_TOKEN_TTL_SECONDS
    || typeof payload.jti !== 'string'
    || payload.jti.length === 0
  ) {
    return null;
  }

  return payload;
}

function extractBearerToken(headers) {
  const raw = headers?.authorization ?? headers?.Authorization;
  if (typeof raw !== 'string') return null;
  const match = /^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(raw.trim());
  return match ? match[1] : null;
}

module.exports = {
  ACCESS_TOKEN_TTL_SECONDS,
  assertAccessTokenConfiguration,
  extractBearerToken,
  signAccessToken,
  verifyAccessToken,
};
