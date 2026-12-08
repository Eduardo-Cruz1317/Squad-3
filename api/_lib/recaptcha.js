
module.exports = async function verifyRecaptcha(token) {
  const secretKey = process.env.RECAPTCHA_SECRET_KEY;

  if (!secretKey) {
    throw new Error('RECAPTCHA_SECRET_MISSING');
  }

  if (!token) {
    return false;
  }

  try {
    const response = await fetch(
      'https://www.google.com/recaptcha/api/siteverify',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          secret: secretKey,
          response: token,
        }),
      }
    );

    if (!response.ok) {
      throw new Error('RECAPTCHA_SERVICE_UNAVAILABLE');
    }

    const result = await response.json();
    return result.success === true;
  } catch (error) {
    if (
      error.message === 'RECAPTCHA_SERVICE_UNAVAILABLE'
    ) {
      throw error;
    }

    throw new Error('RECAPTCHA_SERVICE_UNAVAILABLE');
  }
};
