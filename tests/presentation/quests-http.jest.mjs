// Squad 2 — adaptador HTTP da Vercel/servidor local (api/_lib/quests-http.js) (Jest).
// Serviços e sessão falsos: sem banco. Confere cabeçalhos, query string, id da URL e corpo.
import { describe, test, expect, jest, beforeEach, afterEach } from '@jest/globals';
import { createRequire } from 'node:module';

// ESM: os mocks precisam ser registrados antes de carregar quem usa os módulos.
jest.unstable_mockModule('../../src/business/application/quests/quest.service.js', () => ({
  createQuest: jest.fn(),
  listQuests: jest.fn(),
  completeQuest: jest.fn(),
  listQuestCategories: jest.fn(),
}));
jest.unstable_mockModule('../../src/business/application/quests/modelo.service.js', () => ({
  listActiveModels: jest.fn(),
}));
jest.unstable_mockModule('../../src/business/application/quests/validation.service.js', () => ({
  listPendingValidations: jest.fn(),
  decideValidation: jest.fn(),
}));
jest.unstable_mockModule('../../src/security/require-user.js', () => ({
  requireUser: jest.fn(),
}));
const service = await import('../../src/business/application/quests/quest.service.js');
const modelService = await import('../../src/business/application/quests/modelo.service.js');
const { requireUser } = await import('../../src/security/require-user.js');
const validationService = await import('../../src/business/application/quests/validation.service.js');
// O adaptador é CommonJS (usado pelas funções da Vercel).
const { quests, categories, modelos, complete } = createRequire(import.meta.url)('../../api/_lib/quests-http.js');

function fakeResponse() {
  const res = { headers: {}, statusCode: 0, body: undefined };
  res.setHeader = (name, value) => { res.headers[name.toLowerCase()] = value; };
  res.end = (payload) => { res.body = JSON.parse(payload); return res; };
  return res;
}

const PUBLICO = 'public, s-maxage=300, stale-while-revalidate=600';
const AUTH = { authorization: `Bearer ${'A'.repeat(43)}` };

describe('quests-http (adaptador)', () => {
  let errorSpy;
  beforeEach(() => {
    jest.resetAllMocks();
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => errorSpy.mockRestore());

  test('respostas são JSON, com Content-Length correto', async () => {
    const res = fakeResponse();
    await quests({ method: 'PUT', url: '/api/v1/quests', headers: {} }, res);
    expect(res.statusCode).toBe(405);
    expect(res.headers['content-type']).toBe('application/json; charset=utf-8');
    expect(res.headers['content-length']).toBe(Buffer.byteLength(JSON.stringify(res.body)));
  });

  test.each([
    ['quests', quests, 'DELETE', 'GET, POST'],
    ['quest-modelos', modelos, 'POST', 'GET'],
    ['concluir', complete, 'GET', 'PATCH'],
    ['quest-categories', categories, 'POST', 'GET'],
  ])('%s: método %s errado -> 405 com Allow e no-store', async (_nome, handler, method, allow) => {
    const res = fakeResponse();
    await handler({ method, url: '/x', headers: {} }, res);
    expect(res.statusCode).toBe(405);
    expect(res.headers.allow).toBe(allow);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  test('sem token -> 401 no-store, sem chamar o serviço', async () => {
    requireUser.mockRejectedValue(Object.assign(new Error('x'), { code: 'UNAUTHENTICATED' }));
    const res = fakeResponse();
    await quests({ method: 'POST', url: '/api/v1/quests', headers: {}, body: {} }, res);
    expect(res.statusCode).toBe(401);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(service.createQuest).not.toHaveBeenCalled();
  });

  test('GET /quests repassa ?categoria da URL e responde 200 no-store', async () => {
    requireUser.mockResolvedValue(42);
    service.listQuests.mockResolvedValue([{ id: 1 }]);
    const res = fakeResponse();
    await quests({ method: 'GET', url: '/api/v1/quests?categoria=3', headers: AUTH }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ quests: [{ id: 1 }] });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(service.listQuests).toHaveBeenCalledWith(42, { categoryId: 3 });
  });

  test('POST /quests lê o corpo (objeto já parseado da Vercel) e usa o id da sessão', async () => {
    requireUser.mockResolvedValue(42);
    service.createQuest.mockResolvedValue({ id: 9 });
    const res = fakeResponse();
    await quests({ method: 'POST', url: '/api/v1/quests', headers: AUTH, body: { templateId: 1, title: 'Estudar', deadline: 'x', userId: 1 } }, res);
    expect(res.statusCode).toBe(201);
    expect(service.createQuest).toHaveBeenCalledTimes(1);
    expect(service.createQuest.mock.calls[0][1]).toBe(42);
    expect(service.createQuest.mock.calls[0][0]).not.toHaveProperty('userId');
  });

  test('POST /quests com JSON em texto inválido -> 400 e com corpo grande -> 413', async () => {
    requireUser.mockResolvedValue(42);
    const bad = fakeResponse();
    await quests({ method: 'POST', url: '/api/v1/quests', headers: AUTH, body: '{nao-e-json' }, bad);
    expect(bad.statusCode).toBe(400);
    const big = fakeResponse();
    await quests({ method: 'POST', url: '/api/v1/quests', headers: AUTH, body: JSON.stringify({ title: 'a'.repeat(20000) }) }, big);
    expect(big.statusCode).toBe(413);
  });

  test('GET /quest-modelos -> 200 { templates } no-store', async () => {
    requireUser.mockResolvedValue(42);
    modelService.listActiveModels.mockResolvedValue([{ id: 1 }]);
    const res = fakeResponse();
    await modelos({ method: 'GET', url: '/api/v1/quest-modelos', headers: AUTH }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ templates: [{ id: 1 }] });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  describe('PATCH concluir: de onde vem o id', () => {
    const headers = { ...AUTH, 'idempotency-key': 'chave-0001-abc' };
    beforeEach(() => {
      requireUser.mockResolvedValue(42);
      service.completeQuest.mockResolvedValue({ questId: 5, status: 'concluida' });
    });

    test.each([
      ['req.query.id (rota dinâmica da Vercel)', { url: '/api/v1/quests/5/concluir', query: { id: '5' } }, undefined],
      ['3º argumento (servidor local)', { url: '/api/v1/quests/5/concluir' }, '5'],
      ['caminho da URL', { url: '/api/v1/quests/5/concluir' }, undefined],
    ])('%s', async (_origem, req, id) => {
      const res = fakeResponse();
      await complete({ method: 'PATCH', headers, ...req }, res, id);
      expect(res.statusCode).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(service.completeQuest).toHaveBeenCalledWith(42, 5, 'chave-0001-abc');
    });

    test('id inválido -> 400 e sem Idempotency-Key -> 400', async () => {
      const badId = fakeResponse();
      await complete({ method: 'PATCH', headers, url: '/api/v1/quests/abc/concluir' }, badId, 'abc');
      expect(badId.statusCode).toBe(400);
      const noKey = fakeResponse();
      await complete({ method: 'PATCH', headers: AUTH, url: '/api/v1/quests/5/concluir' }, noKey, '5');
      expect(noKey.statusCode).toBe(400);
      expect(service.completeQuest).not.toHaveBeenCalled();
    });
  });

  describe('Cache-Control das categorias', () => {
    test('GET 200 -> público; serviço lançando erro -> 500 no-store; 405 -> no-store', async () => {
      service.listQuestCategories.mockResolvedValue([{ id: 1 }]);
      const ok = fakeResponse();
      await categories({ method: 'GET', url: '/api/v1/quest-categories', headers: {} }, ok);
      expect(ok.statusCode).toBe(200);
      expect(ok.headers['cache-control']).toBe(PUBLICO);

      service.listQuestCategories.mockRejectedValue(new Error('falha'));
      const fail = fakeResponse();
      await categories({ method: 'GET', url: '/api/v1/quest-categories', headers: {} }, fail);
      expect(fail.statusCode).toBe(500);
      expect(fail.headers['cache-control']).toBe('no-store');
    });
  });

  // Limite de 12 funções da Vercel: /api/v1/quest-validacoes é reescrita para /api/v1/quests?rota=validacoes.
  test.each([
    ['rewrite da Vercel (req.query)', { url: '/api/v1/quest-validacoes', query: { rota: 'validacoes' } }],
    ['rewrite da Vercel (query na URL)', { url: '/api/v1/quests?rota=validacoes' }],
    ['servidor local (caminho)', { url: '/api/v1/quest-validacoes' }],
  ])('a função de quests atende a fila do monitor: %s', async (_caso, extra) => {
    requireUser.mockResolvedValue(9);
    validationService.listPendingValidations.mockResolvedValue([{ id: 1 }]);
    const res = fakeResponse();
    await quests({ method: 'GET', headers: AUTH, ...extra }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ quests: [{ id: 1 }] });
    expect(validationService.listPendingValidations).toHaveBeenCalledWith(9);
    expect(service.listQuests).not.toHaveBeenCalled();
  });

  test('POST pelo rewrite chega à decisão com o corpo; sem rota vai para criar quest', async () => {
    requireUser.mockResolvedValue(9);
    validationService.decideValidation.mockResolvedValue({ id: 1, validationStatus: 'aprovada' });
    const res = fakeResponse();
    const body = JSON.stringify({ questId: 1, decisao: 'aprovada' });
    await quests({ method: 'POST', url: '/api/v1/quests?rota=validacoes', headers: AUTH, body }, res);
    expect(res.statusCode).toBe(200);
    expect(validationService.decideValidation).toHaveBeenCalledWith(9, { questId: 1, decisao: 'aprovada' });
    expect(service.createQuest).not.toHaveBeenCalled();

    service.listQuests.mockResolvedValue([]);
    const normal = fakeResponse();
    await quests({ method: 'GET', url: '/api/v1/quests', headers: AUTH }, normal);
    expect(normal.body).toEqual({ quests: [] });
    expect(validationService.listPendingValidations).toHaveBeenCalledTimes(0);
  });

  // Função única do Squad 2: modelos, categorias e concluir também chegam por rewrite em /api/v1/quests.
  test.each([
    ['req.query (Vercel)', { url: '/api/v1/quest-modelos', query: { rota: 'modelos' } }],
    ['query na URL', { url: '/api/v1/quests?rota=modelos' }],
    ['caminho (servidor local)', { url: '/api/v1/quest-modelos' }],
  ])('modelos pela função de quests: %s', async (_caso, extra) => {
    requireUser.mockResolvedValue(1);
    modelService.listActiveModels.mockResolvedValue([{ id: 7 }]);
    const res = fakeResponse();
    await quests({ method: 'GET', headers: AUTH, ...extra }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ templates: [{ id: 7 }] });
    expect(service.listQuests).not.toHaveBeenCalled();
  });

  test('categorias pela função de quests mantém o cache público', async () => {
    service.listQuestCategories.mockResolvedValue([{ id: 1, name: 'Prova' }]);
    const res = fakeResponse();
    await quests({ method: 'GET', url: '/api/v1/quests?rota=categorias', headers: {} }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ categories: [{ id: 1, name: 'Prova' }] });
    expect(res.headers['cache-control']).toBe(PUBLICO);
  });

  test.each([
    ['rewrite com req.query', { url: '/api/v1/quests/55/concluir', query: { rota: 'concluir', id: '55' } }],
    ['rewrite com id na URL', { url: '/api/v1/quests?rota=concluir&id=55' }],
    ['caminho (servidor local)', { url: '/api/v1/quests/55/concluir' }],
  ])('concluir pela função de quests recebe o id certo: %s', async (_caso, extra) => {
    requireUser.mockResolvedValue(3);
    service.completeQuest.mockResolvedValue({ questId: 55, status: 'concluida' });
    const res = fakeResponse();
    await quests({ method: 'PATCH', headers: { ...AUTH, 'idempotency-key': 'chave-teste-0001' }, ...extra }, res);
    expect(res.statusCode).toBe(200);
    expect(service.completeQuest).toHaveBeenCalledWith(3, 55, 'chave-teste-0001');
  });
});
