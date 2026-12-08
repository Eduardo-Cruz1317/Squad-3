'use strict';

const COOKIE_NAME = 'questify_refresh';
const COOKIE_PATH = '/api/auth';
const REFRESH_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

function appendCookie(response, cookie) {
  const existing = response.getHeader('Set-Cookie');
  const cookies = existing
    ? (Array.isArray(existing) ? existing : [existing])
    : [];
  response.setHeader('Set-Cookie', [...cookies, cookie]);
}

function readRefreshCookie(headers) {
  const cookieHeader = headers?.cookie ?? headers?.Cookie;
  if (typeof cookieHeader !== 'string') return null;

  for (const pair of cookieHeader.split(';')) {
    const separator = pair.indexOf('=');
    if (separator < 0 || pair.slice(0, separator).trim() !== COOKIE_NAME) continue;
    const value = pair.slice(separator + 1).trim();
    return REFRESH_TOKEN_PATTERN.test(value) ? value : null;
  }
  return null;
}

function setRefreshCookie(response, token) {
  appendCookie(
    response,
    `${COOKIE_NAME}=${token}; HttpOnly; Secure; SameSite=Strict; Path=${COOKIE_PATH}; Max-Age=${MAX_AGE_SECONDS}`,
  );
}

function clearRefreshCookie(response) {
  appendCookie(
    response,
    `${COOKIE_NAME}=; HttpOnly; Secure; SameSite=Strict; Path=${COOKIE_PATH}; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`,
  );
}

module.exports = { clearRefreshCookie, readRefreshCookie, setRefreshCookie };
