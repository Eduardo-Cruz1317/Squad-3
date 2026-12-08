import { apiPost, clearAccessToken, readApiResponse, setAccessToken } from './http';

function acceptAccessToken(data) {
  if (typeof data.accessToken !== 'string' || data.accessToken.length === 0) {
    throw new Error('A API não retornou um access token válido.');
  }
  setAccessToken(data.accessToken);
  return data;
}

/** POST /api/auth/login — mantém o access token somente em memória. */
export async function login({ email, password, captchaToken }) {
  const data = await apiPost(
    '/api/auth/login',
    { email, password, captchaToken },
    { authenticated: false },
  );
  return acceptAccessToken(data);
}

export async function exchangeBetterAuthSession() {
  const response = await fetch('/api/auth/exchange', {
    method: 'POST',
    credentials: 'include',
  });
  return acceptAccessToken(await readApiResponse(response));
}

/** POST /api/auth/register */
export function register({ name, email, password, captchaToken }) {
  return apiPost('/api/auth/register', { name, email, password, captchaToken }, { authenticated: false });
}

export async function logoutSession() {
  try {
    const response = await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
    });
    await readApiResponse(response);
  } finally {
    clearAccessToken();
  }
}

export { clearAccessToken };
export const clearSession = clearAccessToken;
