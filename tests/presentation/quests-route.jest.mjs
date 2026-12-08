// Squad 2 — rotas HTTP de quests (Camada 1) sozinhas e ligadas ao serviço real com repositórios em memória (Jest).
import { describe, test, expect, jest, afterEach } from '@jest/globals';
import { createQuestsRoute, isSameOrigin } from '../../src/presentation/http/quests-route.js';
import { createQuestService } from '../../src/business/application/quests/quest.service.js';
import { createValidationService } from '../../src/business/application/quests/validation.service.js';
import { UnauthenticatedError } from '../../src/shared/errors.js';
import { MONITOR_ID, createMemoryStack } from '../helpers/quests-memory.mjs';

const bearer = (userId, extra = {}) => ({ authorization: `Bearer user-${userId}`, host: 'questify.app', ...extra });
const DEADLINE = '2026-12-05T18:00:00-03:00';
const BODY = { templateId: 1, title: 'Estudar cálculo', description: 'Capítulos 1 a 3', deadline: DEADLINE };
const KEY = 'chave-conclusao-0001';

// Sessão falsa: "Bearer user-<id>" vira o id; qualquer outra coisa é 401.
const requireUser = async (headers) => {
  const match = /^Bearer user-(\d+)$/.exec(headers?.authorization ?? '');
  if (!match) throw new UnauthenticatedError();
  return Number(match[1]);
};

function wire({ integrations = {} } = {}) {
  const stack = createMemoryStack();
  const fakes = {
    isActiveMember: jest.fn(async () => true),
    creditGoldForQuest: jest.fn(async () => {}),
    registrarAtividade: jest.fn(async () => {}),
    ...integrations,
  };
  const service = createQuestService({
    repository: stack.repository,
    templates: stack.templates,
    progress: stack.progress,
    integrations: fakes,
    withTransaction: stack.withTransaction,
    now: () => stack.clock.now,
  });
  const validationService = createValidationService({
    validation: stack.validation,
    quests: stack.repository,
    now: () => stack.clock.now,
  });
  const route = createQuestsRoute({
    requireUser,
    ...service,
    ...validationService,
    listActiveModels: () => stack.templates.listActive(),
  });
  return { stack, fakes, route };
}

// Fluxo real do monitor: lê a fila e aprova tudo pela rota /quest-validacoes.
async function approveAll(route, monitorId = MONITOR_ID) {
  const queue = await route.validations({ method: 'GET', headers: bearer(monitorId) });
  for (const quest of queue.body.quests) {
    const res = await route.validations({ method: 'POST', headers: bearer(monitorId), body: { questId: quest.id, decisao: 'aprovada' } });
    if (res.status !== 200) throw new Error(`aprovação falhou: ${res.status}`);
  }
}

const create = (route, userId, body = BODY, headers = {}) =>
  route.quests({ method: 'POST', headers: bearer(userId, headers), body });
const list = (route, userId, query = {}) => route.quests({ method: 'GET', headers: bearer(userId), query });
const complete = (route, userId, id, key = KEY) =>
  route.complete({ method: 'PATCH', headers: bearer(userId, key ? { 'idempotency-key': key } : {}), params: { id: String(id) } });

describe('rotas isoladas (serviços falsos)', () => {
  test('sem sessão -> 401 em todas as rotas do usuário e nenhum serviço é chamado', async () => {
    const services = { createQuest: jest.fn(), listQuests: jest.fn(), completeQuest: jest.fn(), listActiveModels: jest.fn() };
    const route = createQuestsRoute({ requireUser, ...services });
    const results = [
      await route.models({ method: 'GET', headers: {} }),
      await route.quests({ method: 'GET', headers: {} }),
      await route.quests({ method: 'POST', headers: {}, body: BODY }),
      await route.complete({ method: 'PATCH', headers: {}, params: { id: '1' } }),
    ];
    expect(results.map((r) => r.status)).toEqual([401, 401, 401, 401]);
    expect(results.every((r) => r.body.code === 'UNAUTHENTICATED')).toBe(true);
    for (const service of Object.values(services)) expect(service).not.toHaveBeenCalled();
  });

  test.each([
    ['models', ['POST', 'PUT', 'PATCH', 'DELETE'], 'GET'],
    ['quests', ['PUT', 'PATCH', 'DELETE'], 'GET, POST'],
    ['complete', ['GET', 'POST', 'PUT', 'DELETE'], 'PATCH'],
    ['categories', ['POST', 'PUT', 'PATCH', 'DELETE'], 'GET'],
  ])('%s: método errado -> 405 com Allow correto', async (handler, methods, allow) => {
    const route = createQuestsRoute({ requireUser });
    for (const method of methods) {
      const res = await route[handler]({ method, headers: bearer(1), params: { id: '1' } });
      expect(res.status).toBe(405);
      expect(res.headers.Allow).toBe(allow);
      expect(res.body.code).toBe('METHOD_NOT_ALLOWED');
    }
  });

  test('POST: JSON inválido -> 400, corpo grande -> 413, corpo que não é objeto -> 400', async () => {
    const createQuest = jest.fn();
    const route = createQuestsRoute({ requireUser, createQuest });
    expect((await route.quests({ method: 'POST', headers: bearer(1), bodyError: 'invalid_json' })).status).toBe(400);
    expect((await route.quests({ method: 'POST', headers: bearer(1), bodyError: 'too_large' })).status).toBe(413);
    const notObject = await route.quests({ method: 'POST', headers: bearer(1), body: [1] });
    expect(notObject.status).toBe(400);
    expect(notObject.body.code).toBe('INVALID_JSON');
    expect(createQuest).not.toHaveBeenCalled();
  });

  test('POST: tipos errados -> 400 com fields, sem chamar o serviço', async () => {
    const createQuest = jest.fn();
    const route = createQuestsRoute({ requireUser, createQuest });
    const res = await route.quests({ method: 'POST', headers: bearer(1), body: { ...BODY, title: 123, templateId: { x: 1 }, durationHours: true } });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fields).sort()).toEqual(['durationHours', 'templateId', 'title']);
    expect(createQuest).not.toHaveBeenCalled();
  });

  test('o serviço recebe só os campos permitidos e o id da sessão (userId forjado é ignorado)', async () => {
    const createQuest = jest.fn(async () => ({ id: 1 }));
    const route = createQuestsRoute({ requireUser, createQuest });
    await route.quests({
      method: 'POST',
      headers: bearer(42),
      body: { ...BODY, xp: 9999, status: 'concluida', userId: 1, user_id: 1, difficulty: 'facil', categoryId: 7, isGuild: true },
    });
    const [payload, userId] = createQuest.mock.calls[0];
    expect(userId).toBe(42);
    expect(Object.keys(payload).sort()).toEqual(['deadline', 'description', 'durationHours', 'guildId', 'templateId', 'title']);
  });

  test('origem de outro site -> 403 em POST e PATCH; GET não exige origem', async () => {
    const route = createQuestsRoute({ requireUser, createQuest: async () => ({ id: 1 }), completeQuest: jest.fn(), listQuests: async () => [] });
    const evil = { origin: 'https://malicioso.com' };
    expect((await route.quests({ method: 'POST', headers: bearer(1, evil), body: BODY })).body.code).toBe('FORBIDDEN_ORIGIN');
    expect((await route.complete({ method: 'PATCH', headers: bearer(1, { ...evil, 'idempotency-key': KEY }), params: { id: '1' } })).status).toBe(403);
    expect((await route.quests({ method: 'POST', headers: bearer(1, { origin: 'https://questify.app' }), body: BODY })).status).toBe(201);
    expect((await route.quests({ method: 'GET', headers: bearer(1, evil) })).status).toBe(200);
  });

  test.each([
    ['abc', KEY, 'id'],
    ['0', KEY, 'id'],
    ['-3', KEY, 'id'],
    ['1', undefined, 'idempotencyKey'],
    ['1', 'curta', 'idempotencyKey'],
    ['1', 'tem espaco e !!', 'idempotencyKey'],
    ['1', 'a'.repeat(101), 'idempotencyKey'],
  ])('PATCH id=%p chave=%p -> 400 em %s sem chamar o serviço', async (id, key, field) => {
    const completeQuest = jest.fn();
    const route = createQuestsRoute({ requireUser, completeQuest });
    const res = await route.complete({ method: 'PATCH', headers: bearer(1, key ? { 'idempotency-key': key } : {}), params: { id } });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fields)).toEqual([field]);
    expect(completeQuest).not.toHaveBeenCalled();
  });

  test('GET /quests com ?categoria inválida -> 400 sem chamar o serviço', async () => {
    const listQuests = jest.fn();
    const route = createQuestsRoute({ requireUser, listQuests });
    for (const categoria of ['abc', '0', '-1', '1.5']) {
      const res = await route.quests({ method: 'GET', headers: bearer(1), query: { categoria } });
      expect(res.status).toBe(400);
      expect(res.body.fields.categoria).toBeTruthy();
    }
    expect(listQuests).not.toHaveBeenCalled();
  });

  test('erro inesperado do serviço -> 500 genérico, sem detalhes internos', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const route = createQuestsRoute({ requireUser, createQuest: async () => { throw new Error('senha do banco'); } });
    const res = await route.quests({ method: 'POST', headers: bearer(1), body: BODY });
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ code: 'INTERNAL_ERROR', message: 'Erro interno do servidor.' });
    spy.mockRestore();
  });
});

describe('isSameOrigin', () => {
  test.each([
    ['URL malformada', { origin: 'nao-e-url', host: 'questify.app' }, false],
    ['sem Origin', { host: 'questify.app' }, true],
    ['x-forwarded-host vale mais que host', { origin: 'https://questify.app', 'x-forwarded-host': 'questify.app', host: 'interno' }, true],
    ['dev: proxy do Vite com origem e servidor locais', { origin: 'http://localhost:5173', host: '127.0.0.1:8000' }, true],
    ['site externo com servidor local', { origin: 'https://malicioso.com', host: '127.0.0.1:8000' }, false],
    ['origem local em servidor público', { origin: 'http://localhost:5173', host: 'questify.app' }, false],
    ['sem host', { origin: 'https://questify.app' }, false],
  ])('%s -> %p', (_caso, headers, esperado) => {
    expect(isSameOrigin(headers)).toBe(esperado);
  });
});

describe('GET /quest-modelos (rota + serviço)', () => {
  test('lista só os modelos ativos', async () => {
    const { route } = wire();
    const res = await route.models({ method: 'GET', headers: bearer(1) });
    expect(res.status).toBe(200);
    expect(res.body.templates.map((t) => t.code)).not.toContain('DESATIVADO');
    expect(res.body.templates[0]).toMatchObject({ id: 1, code: 'PROVA_ESTUDO', defaultXp: 50, difficulty: 'dificil' });
  });
});

describe('POST /quests (rota + serviço)', () => {
  test('cria pendente, sem validação (quest comum), dono da sessão, com XP, dificuldade e categoria do modelo', async () => {
    const { route, stack } = wire();
    const res = await create(route, 42);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id: 1, userId: 42, templateId: 1, status: 'pendente', xp: 50, difficulty: 'dificil',
      isGuild: false, guildId: null, validationStatus: 'nao_requerida', deadline: '2026-12-05T21:00:00.000Z',
    });
    expect(res.body.category).toMatchObject({ id: 1, name: 'Prova' });
    expect(res.headers['Cache-Control']).toBe('no-store');
    expect(stack.state.quests).toHaveLength(1);
  });

  test('XP, dificuldade, categoria, status, usuário e guilda forjados são ignorados', async () => {
    const { route, stack } = wire();
    const res = await create(route, 42, { ...BODY, templateId: 2, xp: 9999, difficulty: 'facil', categoryId: 7, status: 'concluida', userId: 1, isGuild: true });
    expect(res.status).toBe(201);
    expect(stack.state.quests[0]).toMatchObject({ userId: 42, xp: 25, difficulty: 'media', categoryId: 2, status: 'pendente', isGuild: false, guildId: null });
  });

  test('guilda: XP x3, validação aguardando e participação do criador na mesma transação', async () => {
    const { route, stack, fakes } = wire();
    const res = await create(route, 42, { ...BODY, guildId: 5 });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ xp: 150, isGuild: true, guildId: 5, validationStatus: 'aguardando' });
    expect(fakes.isActiveMember).toHaveBeenCalledWith(42, 5);
    expect(stack.state.participations).toEqual([{ questId: 1, userId: 42, guildId: 5 }]);
  });

  test('guilda sem ser membro ativo -> 403 e nada é gravado', async () => {
    const { route, stack } = wire({ integrations: { isActiveMember: async () => false } });
    const res = await create(route, 42, { ...BODY, guildId: 5 });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('NOT_GUILD_MEMBER');
    expect(stack.state.quests).toHaveLength(0);
  });

  test('falha ao gravar a participação desfaz a quest da guilda (mesma transação)', async () => {
    const { route, stack } = wire();
    stack.repository.insertParticipation = async () => { throw new Error('falha'); };
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    expect((await create(route, 42, { ...BODY, guildId: 5 })).status).toBe(500);
    spy.mockRestore();
    expect(stack.state.quests).toHaveLength(0);
    expect(stack.log.rollbacks).toBe(1);
  });

  test('Horas Complementares individual: exige durationHours e não precisa de validação', async () => {
    const { route } = wire();
    const missing = await create(route, 42, { ...BODY, templateId: 6 });
    expect(missing.status).toBe(400);
    expect(missing.body.fields.durationHours).toBeTruthy();
    const ok = await create(route, 42, { ...BODY, templateId: 6, durationHours: 2.5 });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ validationStatus: 'nao_requerida', durationHours: 2.5, xp: 20 });
  });

  test('durationHours em modelo que não é Horas Complementares é ignorado', async () => {
    const { route, stack } = wire();
    const res = await create(route, 42, { ...BODY, durationHours: 3 });
    expect(res.status).toBe(201);
    expect(res.body.durationHours).toBeNull();
    expect(res.body.validationStatus).toBe('nao_requerida');
    expect(stack.state.quests.at(-1).durationHours).toBeNull();
  });

  test('payload incompleto -> 400 listando os campos e nada é gravado', async () => {
    const { route, stack } = wire();
    const res = await create(route, 42, { description: 'sem o resto' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(res.body.fields).sort()).toEqual(['deadline', 'templateId', 'title']);
    expect(stack.state.quests).toHaveLength(0);
  });

  test.each([
    ['prazo sem fuso', { deadline: '2026-12-05T18:00:00' }],
    ['prazo só com data', { deadline: '2026-12-05' }],
    ['prazo no passado', { deadline: '2026-11-30T10:00:00-03:00' }],
    ['prazo agora', { deadline: '2026-12-01T12:00:00Z' }],
    ['dia inexistente', { deadline: '2026-02-30T10:00:00-03:00' }],
    ['duração zero', { durationHours: 0 }],
    ['duração com 2 casas', { durationHours: 1.25 }],
    ['duração acima do máximo', { durationHours: 1000 }],
    ['guilda inválida', { guildId: 'abc' }],
  ])('%s -> 400', async (_caso, patch) => {
    const { route, stack } = wire();
    const res = await create(route, 42, { ...BODY, ...patch });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.fields)).toHaveLength(1);
    expect(stack.state.quests).toHaveLength(0);
  });

  test('modelo inexistente -> 404; modelo desativado -> 409', async () => {
    const { route, stack } = wire();
    const missing = await create(route, 42, { ...BODY, templateId: 999 });
    expect(missing.status).toBe(404);
    expect(missing.body.code).toBe('TEMPLATE_NOT_FOUND');
    const inactive = await create(route, 42, { ...BODY, templateId: 9 });
    expect(inactive.status).toBe(409);
    expect(inactive.body.message).toBe('Este modelo de quest está desativado.');
    expect(stack.state.quests).toHaveLength(0);
  });

  test('3 envios iguais criam 3 quests distintas (não há regra de unicidade)', async () => {
    const { route, stack } = wire();
    for (let i = 0; i < 3; i += 1) expect((await create(route, 42)).status).toBe(201);
    expect(new Set(stack.state.quests.map((q) => q.id)).size).toBe(3);
  });
});

describe('GET /quests (rota + serviço)', () => {
  test('sem quests -> 200 com lista vazia', async () => {
    const { route } = wire();
    const res = await list(route, 42);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ quests: [] });
    expect(res.headers['Cache-Control']).toBe('no-store');
  });

  test('ordena por prazo (e id no empate) e lista só pendentes no prazo', async () => {
    const { route, stack } = wire();
    await create(route, 42, { ...BODY, title: 'C - depois', deadline: '2026-12-10T10:00:00-03:00' });
    await create(route, 42, { ...BODY, title: 'A - primeiro', deadline: '2026-12-03T10:00:00-03:00' });
    await create(route, 42, { ...BODY, title: 'B - empate', deadline: '2026-12-03T10:00:00-03:00' });
    await create(route, 42, { ...BODY, title: 'D - vence logo', deadline: '2026-12-01T10:00:00-03:00', templateId: 2 });
    // D vence às 13:00Z; relógio 12:00Z -> ainda no prazo. Avança para vencê-la.
    stack.clock.now = new Date('2026-12-01T14:00:00Z');
    const res = await list(route, 42);
    expect(res.body.quests.map((q) => q.title)).toEqual(['A - primeiro', 'B - empate', 'C - depois']);
    stack.state.quests.find((q) => q.title === 'A - primeiro').status = 'concluida';
    expect((await list(route, 42)).body.quests.map((q) => q.title)).toEqual(['B - empate', 'C - depois']);
  });

  test('filtra por categoria; categoria inexistente -> 400', async () => {
    const { route } = wire();
    await create(route, 42, { ...BODY, templateId: 1 });
    await create(route, 42, { ...BODY, templateId: 2 });
    expect((await list(route, 42, { categoria: '2' })).body.quests.map((q) => q.category.name)).toEqual(['Lista']);
    expect((await list(route, 42, { categoria: '1' })).body.quests).toHaveLength(1);
    const unknown = await list(route, 42, { categoria: '99' });
    expect(unknown.status).toBe(400);
    expect(unknown.body.fields.categoria).toBeTruthy();
  });

  test('isola por usuário e inclui quests em que o usuário participa', async () => {
    const { route, stack } = wire();
    await create(route, 1, { ...BODY, title: 'Do usuário 1' });
    await create(route, 2, { ...BODY, title: 'Do usuário 2' });
    expect((await list(route, 1)).body.quests.map((q) => q.title)).toEqual(['Do usuário 1']);
    stack.state.participations.push({ questId: 2, userId: 1, guildId: 5 });
    expect((await list(route, 1)).body.quests.map((q) => q.title).sort()).toEqual(['Do usuário 1', 'Do usuário 2']);
    expect((await list(route, 3)).body.quests).toEqual([]);
  });
});

describe('PATCH /quests/<id>/concluir (rota + serviço)', () => {
  test('conclui: 200 com XP, total e nível; grava conclusão e chama os stubs com o mesmo tx', async () => {
    const { route, stack, fakes } = wire();
    await create(route, 42); // 50 XP
    await approveAll(route);
    const res = await complete(route, 42, 1);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ questId: 1, completionId: 1, status: 'concluida', xpAwarded: 50, goldAwarded: 0, goldBalance: null, totalXp: 50, level: 1 });
    expect(res.headers['Cache-Control']).toBe('no-store');
    expect(stack.state.quests[0].status).toBe('concluida');
    expect(stack.state.completions).toHaveLength(1);
    expect(fakes.creditGoldForQuest).toHaveBeenCalledWith(
      { conclusionId: 1, userId: 42, dificuldade: 'dificil', isGuilda: false, xpAwarded: 50 }, 'TX');
    expect(fakes.registrarAtividade).toHaveBeenCalledWith({ userId: 42, conclusionId: 1 }, 'TX');
  });

  test('XP acumulado sobe de nível (100 XP -> nível 2) e o nível é gravado', async () => {
    const { route, stack } = wire();
    await create(route, 42); // 50
    await create(route, 42); // 50
    await approveAll(route);
    await complete(route, 42, 1, 'chave-numero-0001');
    const res = await complete(route, 42, 2, 'chave-numero-0002');
    expect(res.body).toMatchObject({ totalXp: 100, level: 2 });
    expect(stack.state.progress.get(42)).toEqual({ totalXp: 100, level: 2 });
  });

  test('concluir quest de guilda (validação aprovada) credita XP x3 e avisa isGuilda', async () => {
    const { route, stack, fakes } = wire();
    await create(route, 42, { ...BODY, guildId: 5 });
    expect((await complete(route, 42, 1)).status).toBe(403); // ainda aguardando validação
    await approveAll(route);
    const res = await complete(route, 42, 1);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ xpAwarded: 150, totalXp: 150, level: 2 });
    expect(fakes.creditGoldForQuest.mock.calls[0][0].isGuilda).toBe(true);
  });

  test('quest inexistente -> 404', async () => {
    const { route } = wire();
    const res = await complete(route, 42, 77);
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('QUEST_NOT_FOUND');
  });

  test('terceiro sem participação -> 403 e nada muda; participante consegue', async () => {
    const { route, stack } = wire();
    await create(route, 1);
    await approveAll(route);
    const denied = await complete(route, 2, 1);
    expect(denied.status).toBe(403);
    expect(stack.state.quests[0].status).toBe('pendente');
    expect(stack.state.completions).toHaveLength(0);
    stack.state.participations.push({ questId: 1, userId: 2, guildId: 5 });
    expect((await complete(route, 2, 1)).status).toBe(200);
  });

  test.each(['aguardando', 'rejeitada'])('validação %s -> 403 "Validação pendente"', async (validationStatus) => {
    const { route, stack } = wire();
    await create(route, 42);
    stack.state.quests[0].validationStatus = validationStatus;
    const res = await complete(route, 42, 1);
    expect(res.status).toBe(403);
    expect(res.body.message).toBe('Validação pendente');
    expect(stack.state.completions).toHaveLength(0);
  });

  test('quest comum (inclusive Horas Complementares) conclui direto; só a de guilda espera o monitor', async () => {
    const { route } = wire();
    await create(route, 42);
    await create(route, 42, { ...BODY, templateId: 6, durationHours: 3 });
    await create(route, 42, { ...BODY, guildId: 5 });
    expect((await complete(route, 42, 1, 'chave-numero-0001')).status).toBe(200);
    expect((await complete(route, 42, 2, 'chave-numero-0002')).status).toBe(200);
    expect((await complete(route, 42, 3, 'chave-numero-0003')).status).toBe(403);
    await approveAll(route);
    expect((await complete(route, 42, 3, 'chave-numero-0004')).status).toBe(200);
  });

  test('segunda conclusão -> 409 "Quest já concluída" e o XP não muda', async () => {
    const { route, stack } = wire();
    await create(route, 42);
    await approveAll(route);
    await complete(route, 42, 1);
    const again = await complete(route, 42, 1, 'outra-chave-0002');
    expect(again.status).toBe(409);
    expect(again.body.message).toBe('Quest já concluída');
    expect(stack.state.progress.get(42).totalXp).toBe(50);
    expect(stack.state.completions).toHaveLength(1);
  });

  test('prazo vencido -> 409 "O prazo desta quest expirou" e nada é concedido', async () => {
    const { route, stack } = wire();
    await create(route, 42);
    await approveAll(route);
    stack.clock.now = new Date('2026-12-10T00:00:00Z');
    const res = await complete(route, 42, 1);
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('O prazo desta quest expirou');
    expect(stack.state.quests[0].status).toBe('pendente');
    expect(stack.state.progress.size).toBe(0);
  });

  test('quest já expirada (status) -> 409', async () => {
    const { route, stack } = wire();
    await create(route, 42);
    await approveAll(route);
    stack.state.quests[0].status = 'expirada';
    expect((await complete(route, 42, 1)).status).toBe(409);
  });

  test('mesma Idempotency-Key em outra quest -> 409 e a segunda não é concluída', async () => {
    const { route, stack } = wire();
    await create(route, 42);
    await create(route, 42);
    await approveAll(route);
    expect((await complete(route, 42, 1)).status).toBe(200);
    const res = await complete(route, 42, 2);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(stack.state.quests[1].status).toBe('pendente');
    expect(stack.state.progress.get(42).totalXp).toBe(50);
  });

  test('o mesmo Idempotency-Key de outro usuário não conflita', async () => {
    const { route } = wire();
    await create(route, 1);
    await create(route, 2);
    await approveAll(route);
    expect((await complete(route, 1, 1)).status).toBe(200);
    expect((await complete(route, 2, 2)).status).toBe(200);
  });

  test('rollback: se o crédito de Gold lança erro, a conclusão e o XP são desfeitos', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { route, stack } = wire({ integrations: { creditGoldForQuest: async () => { throw new Error('squad 4 fora'); } } });
    await create(route, 42);
    await approveAll(route);
    const res = await complete(route, 42, 1);
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ code: 'INTERNAL_ERROR', message: 'Erro interno do servidor.' });
    expect(stack.log.rollbacks).toBe(1);
    expect(stack.state.quests[0].status).toBe('pendente');
    expect(stack.state.completions).toHaveLength(0);
    expect(stack.state.progress.size).toBe(0);
    spy.mockRestore();
  });

  test('rollback também quando o registro de atividade falha', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { route, stack } = wire({ integrations: { registrarAtividade: async () => { throw new Error('squad 6 fora'); } } });
    await create(route, 42);
    await approveAll(route);
    expect((await complete(route, 42, 1)).status).toBe(500);
    expect(stack.state.quests[0].status).toBe('pendente');
    expect(stack.state.progress.size).toBe(0);
    spy.mockRestore();
  });
});

describe('GET /quest-categories', () => {
  afterEach(() => jest.restoreAllMocks());

  test('é público (200 sem sessão) com cache de CDN; 500 sem cabeçalho público', async () => {
    const { route } = wire();
    const res = await route.categories({ method: 'GET', headers: {} });
    expect(res.status).toBe(200);
    expect(res.body.categories.length).toBeGreaterThan(0);
    expect(res.headers['Cache-Control']).toBe('public, s-maxage=300, stale-while-revalidate=600');

    jest.spyOn(console, 'error').mockImplementation(() => {});
    const failing = createQuestsRoute({ listQuestCategories: async () => { throw new Error('db fora'); } });
    const res500 = await failing.categories({ method: 'GET', headers: {} });
    expect(res500.status).toBe(500);
    expect(res500.headers['Cache-Control']).toBe('no-store');
  });

  test('todas as rotas do usuário respondem Cache-Control: no-store (200, 400, 401, 403, 404, 405, 409)', async () => {
    const { route } = wire();
    await create(route, 42);
    await approveAll(route);
    const responses = [
      await route.models({ method: 'GET', headers: bearer(42) }),
      await create(route, 42),
      await create(route, 42, { ...BODY, title: 1 }),
      await route.quests({ method: 'GET', headers: {} }),
      await complete(route, 2, 1),
      await complete(route, 42, 99),
      await route.quests({ method: 'PUT', headers: bearer(42) }),
      await complete(route, 42, 1),
      await complete(route, 42, 1, 'outra-chave-0009'),
    ];
    expect(responses.map((r) => r.status)).toEqual([200, 201, 400, 401, 403, 404, 405, 200, 409]);
    for (const res of responses) expect(res.headers['Cache-Control']).toBe('no-store');
  });
});
