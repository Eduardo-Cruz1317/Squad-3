// Cliente HTTP compartilhado pelos serviços. As telas nunca chamam fetch diretamente.

let accessToken = null;
let refreshPromise = null;
let authGeneration = 0;

export class ApiError extends Error {
  constructor(message, status, data = {}) {
    super(message);
    this.status = status;
    this.code = data.code;
    this.fields = data.fields;
  }
}

export function setAccessToken(token) {
  if (typeof token !== 'string' || token.length === 0) {
    throw new TypeError('Access token inválido.');
  }
  accessToken = token;
  authGeneration += 1;
}

export function getAccessToken() {
  return accessToken;
}

export function clearAccessToken() {
  accessToken = null;
  authGeneration += 1;
}

export async function readApiResponse(response) {
  if (response.status === 204) return null;

  let data;
  try {
    data = await response.json();
  } catch {
    throw new ApiError(
      `A API retornou uma resposta inválida (HTTP ${response.status}).`,
      response.status,
    );
  }

  if (!response.ok) {
    throw new ApiError(data.message || `Erro da API (HTTP ${response.status}).`, response.status, data);
  }

  return data;
}

function refreshAccessToken() {
  if (!refreshPromise) {
    const generation = authGeneration;
    refreshPromise = fetch('/api/auth/refresh', {
      method: 'POST',
      credentials: 'include',
    })
      .then(readApiResponse)
      .then((data) => {
        if (generation !== authGeneration) {
          throw new Error('A sessão mudou durante a renovação.');
        }
        setAccessToken(data.accessToken);
        return data.accessToken;
      })
      .catch((error) => {
        if (generation === authGeneration) clearAccessToken();
        throw error;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export async function initializeSession() {
  if (accessToken) return true;
  try {
    await refreshAccessToken();
    return true;
  } catch {
    return false;
  }
}

async function sendRequest(path, {
  method,
  payload,
  headers,
  authenticated,
}, retryUnauthorized) {
  const requestOptions = {
    method,
    credentials: 'include',
    headers: {
      ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(authenticated && accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...headers,
    },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  };
  const tokenSent = accessToken;
  const response = await fetch(path, requestOptions);

  if (response.status === 401 && authenticated && retryUnauthorized) {
    if (accessToken && tokenSent !== accessToken) {
      return sendRequest(path, { method, payload, headers, authenticated }, false);
    }

    try {
      await refreshAccessToken();
    } catch {
      return readApiResponse(response);
    }
    return sendRequest(path, { method, payload, headers, authenticated }, false);
  }

  return readApiResponse(response);
}

export function apiRequest(path, {
  method = 'GET',
  payload,
  headers = {},
  authenticated = true,
} = {}) {
  return sendRequest(path, { method, payload, headers, authenticated }, true);
}

export function apiGet(path) {
  return apiRequest(path);
}

export function apiPost(path, payload, { authenticated = true } = {}) {
  return apiRequest(path, { method: 'POST', payload, authenticated });
}

export function apiPatch(path, payload, { authenticated = true } = {}) {
  return apiRequest(path, { method: 'PATCH', payload, authenticated });
}

export function apiDelete(path, { payload, headers = {}, authenticated = true } = {}) {
  return apiRequest(path, { method: 'DELETE', payload, headers, authenticated });
}
