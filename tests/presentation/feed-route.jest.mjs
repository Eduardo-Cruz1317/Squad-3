import { describe, test, expect, jest } from '@jest/globals';
import { createRequire } from 'node:module';
import { createFeedRoute } from '../../src/presentation/http/feed-route.js';
import {
  ForbiddenError,
  UnauthenticatedError,
  ValidationError,
} from '../../src/shared/errors.js';

const require = createRequire(import.meta.url);
const { feedRouteOf } = require('../../api/_lib/feed-http.js');

const HEADERS = { authorization: 'Bearer token-de-teste-com-tamanho-ok' };

function makeRoute(overrides = {}) {
  const deps = {
    requireUser: jest.fn().mockResolvedValue(1),
    getFeed: jest.fn().mockResolvedValue({
      items: [], recommendations: null, serverTime: '2026-11-30T15:00:00.000Z', hasMore: false,
    }),
    createPost: jest.fn().mockResolvedValue({ id: 5, content: 'Oi' }),
    ...overrides,
  };
  return { route: createFeedRoute(deps), deps };
}

describe('Route Handler do feed (feed-route)', () => {
  test('GET /api/v1/feed -> 200 repassando since e beforeId ao serviço', async () => {
    const { route, deps } = makeRoute();
    const response = await route.feed({
      method: 'GET',
      headers: HEADERS,
      query: { since: '2026-11-30T12:00:00Z', beforeId: '42' },
    });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      items: [], recommendations: null, serverTime: '2026-11-30T15:00:00.000Z', hasMore: false,
    });
    expect(deps.getFeed).toHaveBeenCalledWith(1, { since: '2026-11-30T12:00:00Z', beforeId: '42' });
  });

  test('GET sem sessão -> 401', async () => {
    const { route, deps } = makeRoute({ requireUser: jest.fn().mockRejectedValue(new UnauthenticatedError()) });
    const response = await route.feed({ method: 'GET', headers: {}, query: {} });
    expect(response.status).toBe(401);
    expect(deps.getFeed).not.toHaveBeenCalled();
  });

  test('GET com since inválido -> 400 com fields', async () => {
    const { route } = makeRoute({ getFeed: jest.fn().mockRejectedValue(new ValidationError({ since: 'inválido' })) });
    const response = await route.feed({ method: 'GET', headers: HEADERS, query: { since: 'x' } });
    expect(response).toEqual({ status: 400, body: { code: 'VALIDATION_ERROR', message: 'Dados inválidos.', fields: { since: 'inválido' } } });
  });

  test('erro inesperado -> 500 sem expor detalhes', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { route } = makeRoute({ getFeed: jest.fn().mockRejectedValue(new Error('senha do banco: 123')) });
    const response = await route.feed({ method: 'GET', headers: HEADERS, query: {} });
    expect(response).toEqual({ status: 500, body: { code: 'INTERNAL_ERROR', message: 'Erro interno do servidor.' } });
    spy.mockRestore();
  });

  test('POST /api/v1/feed/posts -> 201', async () => {
    const { route, deps } = makeRoute();
    const response = await route.posts({ method: 'POST', headers: HEADERS, body: { content: 'Oi' } });
    expect(response.status).toBe(201);
    expect(deps.createPost).toHaveBeenCalledWith(1, { content: 'Oi' });
  });

  test('POST com conteúdo acima do limite -> 400', async () => {
    const { route } = makeRoute({ createPost: jest.fn().mockRejectedValue(new ValidationError({ content: 'longo' })) });
    const response = await route.posts({ method: 'POST', headers: HEADERS, body: { content: 'a'.repeat(501) } });
    expect(response.status).toBe(400);
    expect(response.body.fields).toEqual({ content: 'longo' });
  });

  test('POST em guilda sem vínculo -> 403', async () => {
    const forbidden = new ForbiddenError('Você só pode publicar em guildas das quais participa.', 'GUILD_MEMBERSHIP_REQUIRED');
    const { route } = makeRoute({ createPost: jest.fn().mockRejectedValue(forbidden) });
    const response = await route.posts({ method: 'POST', headers: HEADERS, body: { content: 'Oi', guildId: 9 } });
    expect(response).toEqual({
      status: 403,
      body: { code: 'GUILD_MEMBERSHIP_REQUIRED', message: 'Você só pode publicar em guildas das quais participa.' },
    });
  });

  test('POST com JSON inválido ou corpo que não é objeto -> 400; corpo grande -> 413', async () => {
    const { route, deps } = makeRoute();
    expect((await route.posts({ method: 'POST', headers: HEADERS, bodyError: 'invalid_json' })).status).toBe(400);
    expect((await route.posts({ method: 'POST', headers: HEADERS, body: ['x'] })).status).toBe(400);
    expect((await route.posts({ method: 'POST', headers: HEADERS, bodyError: 'too_large' })).status).toBe(413);
    expect(deps.createPost).not.toHaveBeenCalled();
  });

  test('métodos errados -> 405 com Allow', async () => {
    const { route } = makeRoute();
    expect(await route.feed({ method: 'POST', headers: HEADERS })).toMatchObject({ status: 405, headers: { Allow: 'GET' } });
    expect(await route.posts({ method: 'GET', headers: HEADERS })).toMatchObject({ status: 405, headers: { Allow: 'POST' } });
  });
});

describe('Roteamento do feed pela função de guildas (rewrite da vercel.json)', () => {
  test.each([
    [{ url: '/api/v1/feed' }, 'feed'],
    [{ url: '/api/v1/feed?since=2026-11-30T12:00:00Z' }, 'feed'],
    [{ url: '/api/v1/guilds?rota=feed' }, 'feed'],
    [{ url: '/api/v1/guilds', query: { rota: 'feed' } }, 'feed'],
    [{ url: '/api/v1/feed/posts' }, 'feed-posts'],
    [{ url: '/api/v1/guilds?rota=feed-posts' }, 'feed-posts'],
    [{ url: '/api/v1/guilds?member=me' }, null],
    [{ url: '/api/v1/guilds' }, null],
  ])('%j -> %s', (req, expected) => {
    expect(feedRouteOf(req)).toBe(expected);
  });
});
