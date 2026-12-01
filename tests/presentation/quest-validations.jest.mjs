// Squad 2 — validação de quest por monitor: rota /api/v1/quest-validacoes ligada ao serviço real
// com repositórios em memória (Jest). Regra: a quest de GUILDA só pode ser concluída depois que um monitor aprova;
// a quest comum é concluída direto.
import { describe, test, expect, jest } from '@jest/globals';
import { createQuestsRoute } from '../../src/presentation/http/quests-route.js';
import { createQuestService } from '../../src/business/application/quests/quest.service.js';
import { createValidationService } from '../../src/business/application/quests/validation.service.js';
import { UnauthenticatedError } from '../../src/shared/errors.js';
import { MONITOR_ID, createMemoryStack } from '../helpers/quests-memory.mjs';

const ALUNO = 42;
const OUTRO_ALUNO = 43;
const ADMIN = 98;
const bearer = (userId, extra = {}) => ({ authorization: `Bearer user-${userId}`, host: 'questify.app', ...extra });
// Quest de guilda (a que precisa de validação); COMUM é a individual.
const BODY = { templateId: 1, title: 'Estudar cálculo', deadline: '2026-12-05T18:00:00-03:00', guildId: 5 };
const COMUM = { templateId: 1, title: 'Estudar cálculo', deadline: '2026-12-05T18:00:00-03:00' };

const requireUser = async (headers) => {
  const match = /^Bearer user-(\d+)$/.exec(headers?.authorization ?? '');
  if (!match) throw new UnauthenticatedError();
  return Number(match[1]);
};

function wire() {
  const stack = createMemoryStack();
  stack.roles.set(ADMIN, 'admin');
  const service = createQuestService({
    repository: stack.repository,
    templates: stack.templates,
    progress: stack.progress,
    integrations: { isActiveMember: async () => true, creditGoldForQuest: async () => {}, registrarAtividade: async () => {} },
    withTransaction: stack.withTransaction,
    now: () => stack.clock.now,
  });
  const validation = createValidationService({ validation: stack.validation, quests: stack.repository, now: () => stack.clock.now });
  const route = createQuestsRoute({ requireUser, ...service, ...validation });
  return { stack, route };
}

const create = (route, userId, body = BODY) => route.quests({ method: 'POST', headers: bearer(userId), body });
const queue = (route, userId) => route.validations({ method: 'GET', headers: bearer(userId) });
const decide = (route, userId, body, headers = {}) =>
  route.validations({ method: 'POST', headers: bearer(userId, headers), body });
let keySeq = 0;
const complete = (route, userId, id) =>
  route.complete({ method: 'PATCH', headers: bearer(userId, { 'idempotency-key': `chave-validacao-${++keySeq}` }), params: { id: String(id) } });

describe('quest de guilda: conclusão bloqueada até o monitor aprovar', () => {
  test('fluxo completo: cria -> aguardando (403 ao concluir) -> monitor aprova -> conclui com XP', async () => {
    const { route, stack } = wire();
    const created = await create(route, ALUNO);
    expect(created.body.validationStatus).toBe('aguardando');

    const blocked = await complete(route, ALUNO, 1);
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('VALIDATION_PENDING');
    expect(stack.state.completions).toHaveLength(0);

    const approved = await decide(route, MONITOR_ID, { questId: 1, decisao: 'aprovada' });
    expect(approved.status).toBe(200);
    expect(approved.body.quest).toMatchObject({ id: 1, validationStatus: 'aprovada', validationNote: null });
    expect(stack.state.quests[0]).toMatchObject({ validatedBy: MONITOR_ID });

    const done = await complete(route, ALUNO, 1);
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ xpAwarded: 150, status: 'concluida' }); // guilda: XP x3
  });

  test('recusada continua bloqueada e o aluno vê o motivo na lista', async () => {
    const { route } = wire();
    await create(route, ALUNO);
    const rejected = await decide(route, MONITOR_ID, { questId: 1, decisao: 'rejeitada', motivo: 'Faltou anexar a lista resolvida' });
    expect(rejected.status).toBe(200);
    expect(rejected.body.quest).toMatchObject({ validationStatus: 'rejeitada', validationNote: 'Faltou anexar a lista resolvida' });

    expect((await complete(route, ALUNO, 1)).status).toBe(403);
    const list = await route.quests({ method: 'GET', headers: bearer(ALUNO), query: {} });
    expect(list.body.quests[0]).toMatchObject({ validationStatus: 'rejeitada', validationNote: 'Faltou anexar a lista resolvida' });
  });

  test('quest comum e de Horas Complementares individual não esperam o monitor nem entram na fila', async () => {
    const { route } = wire();
    await create(route, ALUNO, COMUM);
    await create(route, ALUNO, { ...COMUM, templateId: 6, durationHours: 2 });
    await create(route, ALUNO, { ...BODY, templateId: 6, durationHours: 2 }); // HC de guilda espera
    expect((await queue(route, MONITOR_ID)).body.quests.map((q) => q.id)).toEqual([3]);
    expect((await complete(route, ALUNO, 1)).status).toBe(200);
    expect((await complete(route, ALUNO, 2)).status).toBe(200);
    expect((await complete(route, ALUNO, 3)).status).toBe(403);
    const comum = await decide(route, MONITOR_ID, { questId: 1, decisao: 'aprovada' });
    expect(comum.status).toBe(409);
    expect(comum.body.code).toBe('VALIDATION_NOT_AWAITING');
  });
});

describe('quem pode validar', () => {
  test('aluno não vê a fila nem decide (403 NOT_MONITOR) e nada muda', async () => {
    const { route, stack } = wire();
    await create(route, ALUNO);
    const list = await queue(route, OUTRO_ALUNO);
    expect(list.status).toBe(403);
    expect(list.body).toEqual({ code: 'NOT_MONITOR', message: 'Apenas monitores podem validar quests.' });
    const res = await decide(route, OUTRO_ALUNO, { questId: 1, decisao: 'aprovada' });
    expect(res.status).toBe(403);
    expect(stack.state.quests[0].validationStatus).toBe('aguardando');
  });

  test('o próprio aluno não consegue aprovar a sua quest pela rota', async () => {
    const { route, stack } = wire();
    await create(route, ALUNO);
    expect((await decide(route, ALUNO, { questId: 1, decisao: 'aprovada' })).status).toBe(403);
    expect(stack.state.quests[0].validationStatus).toBe('aguardando');
  });

  test('admin também valida', async () => {
    const { route } = wire();
    await create(route, ALUNO);
    expect((await decide(route, ADMIN, { questId: 1, decisao: 'aprovada' })).status).toBe(200);
  });

  test('monitor não valida a própria quest nem a de guilda da qual participa (403 OWN_QUEST) e não as vê na fila', async () => {
    const { route, stack } = wire();
    await create(route, MONITOR_ID); // quest 1: do monitor (guilda)
    await create(route, ALUNO, { ...BODY, guildId: 5 }); // quest 2: guilda
    stack.state.participations.push({ questId: 2, userId: MONITOR_ID, guildId: 5 });
    await create(route, ALUNO); // quest 3

    expect((await queue(route, MONITOR_ID)).body.quests.map((q) => q.id)).toEqual([3]);
    const own = await decide(route, MONITOR_ID, { questId: 1, decisao: 'aprovada' });
    expect(own.status).toBe(403);
    expect(own.body.code).toBe('OWN_QUEST');
    expect((await decide(route, MONITOR_ID, { questId: 2, decisao: 'aprovada' })).body.code).toBe('OWN_QUEST');
    // outro monitor pode
    stack.roles.set(77, 'monitor');
    expect((await decide(route, 77, { questId: 1, decisao: 'aprovada' })).status).toBe(200);
  });

  test('sem sessão -> 401 e o serviço não é chamado', async () => {
    const listPendingValidations = jest.fn();
    const decideValidation = jest.fn();
    const route = createQuestsRoute({ requireUser, listPendingValidations, decideValidation });
    expect((await route.validations({ method: 'GET', headers: {} })).status).toBe(401);
    expect((await route.validations({ method: 'POST', headers: {}, body: { questId: 1, decisao: 'aprovada' } })).status).toBe(401);
    expect(listPendingValidations).not.toHaveBeenCalled();
    expect(decideValidation).not.toHaveBeenCalled();
  });
});

describe('fila do monitor', () => {
  test('lista só pendentes, no prazo e aguardando, das mais antigas para as mais novas, com o nome do aluno', async () => {
    const { route, stack } = wire();
    await create(route, ALUNO, { ...BODY, title: 'Primeira' });
    stack.clock.now = new Date('2026-12-01T13:00:00Z');
    await create(route, OUTRO_ALUNO, { ...BODY, title: 'Segunda' });
    await create(route, ALUNO, { ...BODY, title: 'Já aprovada' });
    await decide(route, MONITOR_ID, { questId: 3, decisao: 'aprovada' });
    await create(route, ALUNO, { ...BODY, title: 'Concluída à força' });
    stack.state.quests[3].status = 'expirada';

    const res = await queue(route, MONITOR_ID);
    expect(res.status).toBe(200);
    expect(res.headers['Cache-Control']).toBe('no-store');
    expect(res.body.quests.map((q) => q.title)).toEqual(['Primeira', 'Segunda']);
    expect(res.body.quests[0].owner).toEqual({ id: ALUNO, name: `Aluno ${ALUNO}` });

    stack.clock.now = new Date('2026-12-06T00:00:00Z'); // prazo de todas vencido
    expect((await queue(route, MONITOR_ID)).body.quests).toEqual([]);
  });
});

describe('decisão', () => {
  test('recusar sem motivo -> 400 com o campo; nada muda', async () => {
    const { route, stack } = wire();
    await create(route, ALUNO);
    const res = await decide(route, MONITOR_ID, { questId: 1, decisao: 'rejeitada', motivo: '  ' });
    expect(res.status).toBe(400);
    expect(res.body.fields).toEqual({ motivo: 'Informe o motivo da recusa.' });
    expect(stack.state.quests[0].validationStatus).toBe('aguardando');
  });

  test('corpo inválido -> 400/413; quest inexistente -> 404', async () => {
    const { route } = wire();
    expect((await decide(route, MONITOR_ID, [1])).body.code).toBe('INVALID_JSON');
    expect((await route.validations({ method: 'POST', headers: bearer(MONITOR_ID), bodyError: 'too_large' })).status).toBe(413);
    expect((await decide(route, MONITOR_ID, { questId: 'abc', decisao: 'aprovada' })).status).toBe(400);
    const missing = await decide(route, MONITOR_ID, { questId: 555, decisao: 'aprovada' });
    expect(missing.status).toBe(404);
    expect(missing.body.code).toBe('QUEST_NOT_FOUND');
  });

  test('segunda decisão -> 409 VALIDATION_ALREADY_DECIDED e a primeira vale', async () => {
    const { route, stack } = wire();
    await create(route, ALUNO);
    stack.roles.set(77, 'monitor');
    expect((await decide(route, MONITOR_ID, { questId: 1, decisao: 'aprovada' })).status).toBe(200);
    const second = await decide(route, 77, { questId: 1, decisao: 'rejeitada', motivo: 'Não' });
    expect(second.status).toBe(409);
    expect(second.body.code).toBe('VALIDATION_ALREADY_DECIDED');
    expect(stack.state.quests[0].validationStatus).toBe('aprovada');
  });

  test('prazo vencido -> 409 QUEST_EXPIRED; quest concluída/expirada -> 409', async () => {
    const { route, stack } = wire();
    await create(route, ALUNO);
    await create(route, ALUNO);
    stack.state.quests[1].status = 'expirada';
    expect((await decide(route, MONITOR_ID, { questId: 2, decisao: 'aprovada' })).body.code).toBe('VALIDATION_NOT_AWAITING');
    stack.clock.now = new Date('2026-12-10T00:00:00Z');
    const res = await decide(route, MONITOR_ID, { questId: 1, decisao: 'aprovada' });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('QUEST_EXPIRED');
  });

  test('quests antigas (validação não requerida) não entram na fila nem podem ser decididas', async () => {
    const { route, stack } = wire();
    await create(route, ALUNO);
    stack.state.quests[0].validationStatus = 'nao_requerida';
    expect((await queue(route, MONITOR_ID)).body.quests).toEqual([]);
    expect((await decide(route, MONITOR_ID, { questId: 1, decisao: 'aprovada' })).body.code).toBe('VALIDATION_NOT_AWAITING');
    expect((await complete(route, ALUNO, 1)).status).toBe(200);
  });

  test('origem de outro site -> 403 no POST; método errado -> 405', async () => {
    const { route } = wire();
    await create(route, ALUNO);
    const evil = await decide(route, MONITOR_ID, { questId: 1, decisao: 'aprovada' }, { origin: 'https://malicioso.com' });
    expect(evil.body.code).toBe('FORBIDDEN_ORIGIN');
    for (const method of ['PUT', 'PATCH', 'DELETE']) {
      const res = await route.validations({ method, headers: bearer(MONITOR_ID) });
      expect(res.status).toBe(405);
      expect(res.headers.Allow).toBe('GET, POST');
    }
  });
});
