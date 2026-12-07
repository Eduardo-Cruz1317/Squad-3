const RECAPTCHA_VERIFY_URL = 'https://www.google.com/recaptcha/api/siteverify';
const RECAPTCHA_TIMEOUT_MS = 8000;

/**
 * Verifies a Google reCAPTCHA v2 token on the server.
 * Accepts an optional fetch implementation so unit tests can mock Google's API.
 */
module.exports = async function verifyRecaptcha(token, { fetchImpl = fetch } = {}) {
  const secretKey = process.env.RECAPTCHA_SECRET_KEY;

  if (!secretKey) {
    throw new Error('RECAPTCHA_SECRET_MISSING');
  }

  if (typeof token !== 'string' || !token.trim()) {
    return false;
  }

  try {
    const response = await fetchImpl(RECAPTCHA_VERIFY_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        secret: secretKey,
        response: token.trim(),
      }),
      signal: AbortSignal.timeout(RECAPTCHA_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new Error('RECAPTCHA_SERVICE_UNAVAILABLE');
    }

    const result = await response.json();
    return result?.success === true;
  } catch (error) {
    if (error?.message === 'RECAPTCHA_SERVICE_UNAVAILABLE') {
      throw error;
    }

    throw new Error('RECAPTCHA_SERVICE_UNAVAILABLE');
  }
};
