import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGuildsRoute } from '../../src/presentation/http/guilds-route.js';
import { createGuildService } from '../../src/business/application/social/guild.service.js';
import {
  ConflictError,
  ForeignKeyViolationError,
  UnauthenticatedError,
  UniqueViolationError,
  ValidationError,
} from '../../src/shared/errors.js';
import { GuildNotFoundError } from '../../src/business/application/social/guild-errors.js';

const AUTH = { authorization: `Bearer ${'A'.repeat(43)}` };
const authenticated = async () => 42;
const rejectAuth = async () => {
  throw new UnauthenticatedError();
};

// ---- Camada 1 isolada (serviço falso) ---------------------------------------------------------

test('POST sem sessão válida -> 401 e o serviço não é chamado', async () => {
  let called = false;
  const route = createGuildsRoute({ requireUser: rejectAuth, createGuild: async () => (called = true) });
  const res = await route.create({ method: 'POST', headers: {}, body: { name: 'Matemática Avançada', categoryId: 1 } });
  assert.equal(res.status, 401);
  assert.equal(res.body.code, 'UNAUTHENTICATED');
  assert.equal(called, false);
});

test('POST com sucesso -> 201 e repassa payload e userId ao serviço', async () => {
  let received;
  const route = createGuildsRoute({
    requireUser: authenticated,
    createGuild: async (payload, userId) => {
      received = { payload, userId };
      return { id: 9, name: 'Matemática Avançada' };
    },
  });
  const body = { name: 'Matemática Avançada', categoryId: 1 };
  const res = await route.create({ method: 'POST', headers: AUTH, body });
  assert.equal(res.status, 201);
  assert.deepEqual(res.body, { id: 9, name: 'Matemática Avançada' });
  assert.deepEqual(received, { payload: body, userId: 42 });
});

test('corpo ausente, JSON inválido ou não-objeto -> 400; corpo grande -> 413', async () => {
  const route = createGuildsRoute({ requireUser: authenticated, createGuild: async () => assert.fail('não deveria chamar') });
  for (const request of [{ bodyError: 'invalid_json' }, { body: [] }, { body: 'texto' }, { body: null }, {}]) {
    const res = await route.create({ method: 'POST', headers: AUTH, ...request });
    assert.equal(res.status, 400);
    assert.equal(res.body.code, 'INVALID_JSON');
  }
  const tooLarge = await route.create({ method: 'POST', headers: AUTH, bodyError: 'too_large' });
  assert.equal(tooLarge.status, 413);
});

test('o 401 vem antes da validação do corpo', async () => {
  const route = createGuildsRoute({ requireUser: rejectAuth });
  const res = await route.create({ method: 'POST', headers: {}, bodyError: 'invalid_json' });
  assert.equal(res.status, 401);
});

test('método diferente de POST -> 405 com Allow', async () => {
  const route = createGuildsRoute({ requireUser: authenticated });
  const res = await route.create({ method: 'GET', headers: AUTH });
  assert.equal(res.status, 405);
  assert.equal(res.headers.Allow, 'POST');
});

test('erro inesperado -> 500 sem vazar detalhes', async () => {
  const originalError = console.error;
  console.error = () => {};
  try {
    const route = createGuildsRoute({
      requireUser: authenticated,
      createGuild: async () => {
        throw new Error('senha do banco: segredo');
      },
    });
    const res = await route.create({ method: 'POST', headers: AUTH, body: {} });
    assert.equal(res.status, 500);
    assert.equal(JSON.stringify(res.body).includes('segredo'), false);
  } finally {
    console.error = originalError;
  }
});

test('GET categorias -> 200 com lista; sem sessão -> 401; outro método -> 405', async () => {
  const categories = [{ id: 1, name: 'Matemática' }];
  const route = createGuildsRoute({ requireUser: authenticated, listGuildCategories: async () => categories });
  const ok = await route.categories({ method: 'GET', headers: AUTH });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body, { categories });

  const denied = await createGuildsRoute({ requireUser: rejectAuth }).categories({ method: 'GET', headers: {} });
  assert.equal(denied.status, 401);

  const wrongMethod = await route.categories({ method: 'POST', headers: AUTH });
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.Allow, 'GET');
});

// ---- GET /api/v1/guilds — Issue "Visualizar guildas disponíveis" -------------------------------

test('GET /guilds sem sessão -> 401 e o serviço não é chamado', async () => {
  let called = false;
  const route = createGuildsRoute({ requireUser: rejectAuth, listAvailableGuilds: async () => (called = true) });
  const res = await route.list({ method: 'GET', headers: {} });
  assert.equal(res.status, 401);
  assert.equal(called, false);
});

test('GET /guilds com sucesso -> 200 e repassa a query (search/limit/offset) ao serviço', async () => {
  let received;
  const body = { guilds: [{ id: 1, name: 'Física Básica' }], hasMore: false, limit: 20, offset: 0 };
  const route = createGuildsRoute({
    requireUser: authenticated,
    listAvailableGuilds: async (query, userId) => {
      received = { query, userId };
      return body;
    },
  });
  const res = await route.list({ method: 'GET', headers: AUTH, query: { search: 'física', limit: '10' } });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, body);
  assert.deepEqual(received, { query: { search: 'física', limit: '10' }, userId: 42 });
});

test('GET /guilds sem query -> chama o serviço com {} (padrões ficam a cargo da Camada 2)', async () => {
  let received;
  const route = createGuildsRoute({
    requireUser: authenticated,
    listAvailableGuilds: async (query) => {
      received = query;
      return { guilds: [], hasMore: false, limit: 20, offset: 0 };
    },
  });
  await route.list({ method: 'GET', headers: AUTH });
  assert.deepEqual(received, {});
});

test('método diferente de GET em /guilds (list) -> 405 com Allow: GET', async () => {
  const route = createGuildsRoute({ requireUser: authenticated });
  const res = await route.list({ method: 'POST', headers: AUTH });
  assert.equal(res.status, 405);
  assert.equal(res.headers.Allow, 'GET');
});

test('POST /guilds/{id}/members exige sessão e repassa id e userId ao caso de uso', async () => {
  let received;
  const route = createGuildsRoute({
    requireUser: authenticated,
    joinGuild: async (guildId, userId) => {
      received = { guildId, userId };
      return { guildId: 12, userId: 42, role: 'member', memberCount: 4 };
    },
  });

  const result = await route.join({ method: 'POST', headers: AUTH, params: { id: '12' } });
  assert.equal(result.status, 201);
  assert.deepEqual(received, { guildId: '12', userId: 42 });
  assert.deepEqual(result.body, { guildId: 12, userId: 42, role: 'member', memberCount: 4 });

  const denied = await createGuildsRoute({ requireUser: rejectAuth })
    .join({ method: 'POST', headers: {}, params: { id: '12' } });
  assert.equal(denied.status, 401);
});

test('POST /guilds/{id}/members mapeia guilda lotada e associação existente para 409', async () => {
  for (const code of ['GUILD_FULL', 'ALREADY_MEMBER']) {
    const route = createGuildsRoute({
      requireUser: authenticated,
      joinGuild: async () => { throw Object.assign(new Error(code), { code }); },
    });
    const result = await route.join({ method: 'POST', headers: AUTH, params: { id: '12' } });
    assert.equal(result.status, 409);
    assert.equal(result.body.code, code);
  }
});

test('limit/offset inválidos (ValidationError da Camada 2) -> 400 com `fields`', async () => {
  const route = createGuildsRoute({
    requireUser: authenticated,
    listAvailableGuilds: async () => {
      throw new (await import('../../src/shared/errors.js')).ValidationError({ limit: 'O limite deve ser um número inteiro entre 1 e 20.' });
    },
  });
  const res = await route.list({ method: 'GET', headers: AUTH, query: { limit: '21' } });
  assert.equal(res.status, 400);
  assert.ok(res.body.fields.limit);
});

// ---- Camada 1 + serviço real (Camada 2) com repositório em memória -----------------------------
// Cobre a seção "Testes" da tarefa pelo caminho completo rota -> serviço -> repositório.

function buildRoute({ raceOnInsert } = {}) {
  const store = {
    guilds: [],
    memberships: [],
    categories: [{ id: 1, name: 'Matemática' }],
    users: { 42: 'Ana Souza', 7: 'Marcos Ribeiro' },
  };
  const repository = {
    findCategoryById: async (id) => store.categories.find((c) => c.id === id) ?? null,
    findByName: async (name) => store.guilds.find((g) => g.name.toLowerCase() === name.toLowerCase()) ?? null,
    listCategories: async () => store.categories,
    createGuildWithAdmin: async (tx, { name, categoryId, adminRole }, userId) => {
      if (raceOnInsert) throw raceOnInsert;
      const guild = { id: store.guilds.length + 1, name, categoryId, createdAt: store.guilds.length };
      store.guilds.push(guild);
      store.memberships.push({ guildId: guild.id, userId, role: adminRole });
      return guild;
    },
    // Fake de `findAvailableGuilds`: todo guild criado no teste conta como disponível
    // (o filtro ativa+pública é garantia da Camada 3/SQL real, coberta à parte com Postgres).
    findAvailableGuilds: async ({ search, limit, offset, userId }) => {
      const matches = store.guilds.filter(
        (guild) => !search || guild.name.toLowerCase().includes(search.toLowerCase()),
      );
      const ordered = [...matches].sort((a, b) => b.createdAt - a.createdAt);
      const page = ordered.slice(offset, offset + limit + 1);
      const guilds = page.slice(0, limit).map((guild) => ({
        id: guild.id,
        name: guild.name,
        categoryId: guild.categoryId,
        categoryName: store.categories.find((c) => c.id === guild.categoryId)?.name ?? null,
        memberCount: store.memberships.filter((m) => m.guildId === guild.id).length,
        isMember: store.memberships.some(
          (membership) => membership.guildId === guild.id
            && membership.userId === userId
            && membership.status !== 'INATIVO',
        ),
        createdAt: guild.createdAt,
      }));
      return { guilds, hasMore: page.length > limit };
    },
    // Fake de `findMemberGuilds`: `joinedAt` = ordem de inserção do vínculo; nomes vêm de `store.users`.
    findMemberGuilds: async ({ userId, search, limit, offset, membersPreviewLimit }) => {
      const mine = store.memberships
        .map((membership, joinedAt) => ({ ...membership, joinedAt }))
        .filter((m) => m.userId === userId)
        .map((m) => ({ membership: m, guild: store.guilds.find((g) => g.id === m.guildId) }))
        .filter(({ guild }) => !search || guild.name.toLowerCase().includes(search.toLowerCase()))
        .sort((a, b) => b.membership.joinedAt - a.membership.joinedAt);
      const page = mine.slice(offset, offset + limit + 1);
      const guilds = page.slice(0, limit).map(({ guild, membership }) => {
        const members = store.memberships.filter((m) => m.guildId === guild.id);
        return {
          id: guild.id,
          name: guild.name,
          memberCount: members.length,
          role: membership.role,
          members: members.slice(0, membersPreviewLimit).map((m) => ({ name: store.users[m.userId] })),
        };
      });
      return { guilds, hasMore: page.length > limit };
    },
  };
  const service = createGuildService({ repository, withTransaction: (work) => work({}) });
  return { store, route: createGuildsRoute({ requireUser: authenticated, ...service }) };
}

const post = (route, body) => route.create({ method: 'POST', headers: AUTH, body });

test('nome com menos de 3 caracteres -> 400 com campo name', async () => {
  const { route } = buildRoute();
  const res = await post(route, { name: 'ab', categoryId: 1 });
  assert.equal(res.status, 400);
  assert.ok(res.body.fields.name);
});

test('nome com mais de 30 caracteres -> 400 com campo name', async () => {
  const { route } = buildRoute();
  const res = await post(route, { name: 'a'.repeat(31), categoryId: 1 });
  assert.equal(res.status, 400);
  assert.ok(res.body.fields.name);
});

test('nome com exatamente 3 e 30 caracteres é aceito', async () => {
  const { route } = buildRoute();
  assert.equal((await post(route, { name: 'abc', categoryId: 1 })).status, 201);
  assert.equal((await post(route, { name: 'b'.repeat(30), categoryId: 1 })).status, 201);
});

test('ausência de categoria -> 400 com campo categoryId; categoria inexistente também', async () => {
  const { route, store } = buildRoute();
  const missing = await post(route, { name: 'Matemática Avançada' });
  assert.equal(missing.status, 400);
  assert.equal(missing.body.fields.categoryId, 'Selecione uma categoria válida.');

  const unknown = await post(route, { name: 'Matemática Avançada', categoryId: 999 });
  assert.equal(unknown.status, 400);
  assert.ok(unknown.body.fields.categoryId);
  assert.equal(store.guilds.length, 0);
});

test('criação com sucesso -> 201, guilda salva com a categoria e criador como admin', async () => {
  const { route, store } = buildRoute();
  const res = await post(route, { name: '  Matemática   Avançada ', categoryId: 1 });
  assert.equal(res.status, 201);
  assert.equal(res.body.name, 'Matemática Avançada');
  assert.equal(res.body.categoryId, 1);
  assert.deepEqual(res.body.membership, { userId: 42, role: 'admin' });
  assert.deepEqual(store.memberships, [{ guildId: res.body.id, userId: 42, role: 'admin' }]);
});

test('nome duplicado (sem diferenciar caixa) -> 409 com a mensagem da tarefa', async () => {
  const { route, store } = buildRoute();
  assert.equal((await post(route, { name: 'Física Básica', categoryId: 1 })).status, 201);
  const res = await post(route, { name: 'física básica', categoryId: 1 });
  assert.equal(res.status, 409);
  assert.equal(res.body.message, 'Este nome de guilda já está em uso, escolha outro.');
  assert.equal(store.guilds.length, 1);
});

test('corrida: UNIQUE/FK no banco depois das pré-verificações vira 409/400/401', async () => {
  const unique = await post(buildRoute({ raceOnInsert: new UniqueViolationError('name') }).route, { name: 'Física Básica', categoryId: 1 });
  assert.equal(unique.status, 409);

  const fk = await post(buildRoute({ raceOnInsert: new ForeignKeyViolationError('categoryId') }).route, { name: 'Física Básica', categoryId: 1 });
  assert.equal(fk.status, 400);

  const user = await post(buildRoute({ raceOnInsert: new ForeignKeyViolationError('userId') }).route, { name: 'Física Básica', categoryId: 1 });
  assert.equal(user.status, 401);
});

// ---- GET /api/v1/guilds (list) + serviço real (Camada 2) com repositório em memória ------------

const list = (route, query) => route.list({ method: 'GET', headers: AUTH, query });

test('sem query -> até 20 guildas, mais recentes primeiro (created_at DESC, id estável)', async () => {
  const { route } = buildRoute();
  for (let i = 1; i <= 25; i += 1) {
    assert.equal((await post(route, { name: `Guilda ${i}`, categoryId: 1 })).status, 201);
  }
  const res = await list(route);
  assert.equal(res.status, 200);
  assert.equal(res.body.guilds.length, 20);
  assert.equal(res.body.limit, 20);
  assert.equal(res.body.offset, 0);
  assert.equal(res.body.hasMore, true);
  assert.equal(res.body.guilds[0].name, 'Guilda 25');
  assert.equal(res.body.guilds.at(-1).name, 'Guilda 6');
});

test('paginação com offset não duplica nem pula resultados', async () => {
  const { route } = buildRoute();
  for (let i = 1; i <= 25; i += 1) await post(route, { name: `Guilda ${i}`, categoryId: 1 });

  const page1 = await list(route, { limit: '20', offset: '0' });
  const page2 = await list(route, { limit: '20', offset: '20' });
  assert.equal(page1.body.hasMore, true);
  assert.equal(page2.body.hasMore, false);
  assert.equal(page2.body.guilds.length, 5);
  const ids = [...page1.body.guilds, ...page2.body.guilds].map((g) => g.id);
  assert.equal(new Set(ids).size, 25); // sem duplicatas
});

test('busca por nome filtra, sem diferenciar maiúsculas/minúsculas', async () => {
  const { route } = buildRoute();
  await post(route, { name: 'Física Básica', categoryId: 1 });
  await post(route, { name: 'Cálculo I', categoryId: 1 });

  const res = await list(route, { search: 'física' });
  assert.equal(res.body.guilds.length, 1);
  assert.equal(res.body.guilds[0].name, 'Física Básica');
});

test('retorna categoria e total de membros de cada guilda', async () => {
  const { route } = buildRoute();
  await post(route, { name: 'Física Básica', categoryId: 1 });

  const res = await list(route);
  assert.equal(res.body.guilds[0].categoryName, 'Matemática');
  assert.equal(res.body.guilds[0].memberCount, 1); // o criador, como admin
});

test('nenhuma guilda correspondente -> lista vazia (não é erro)', async () => {
  const { route } = buildRoute();
  const res = await list(route, { search: 'não existe' });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.guilds, []);
  assert.equal(res.body.hasMore, false);
});

test('limit acima de 20 -> 400; limit/offset não numéricos -> 400', async () => {
  const { route } = buildRoute();
  for (const query of [{ limit: '21' }, { limit: '0' }, { limit: 'abc' }, { offset: '-1' }, { offset: 'abc' }]) {
    const res = await list(route, query);
    assert.equal(res.status, 400);
  }
});

// ---- GET /api/v1/guilds?member=me ("Suas guildas" do Início) -----------------------------------

test('GET /guilds?member=me chama listMyGuilds (e não listAvailableGuilds) com a query e o userId', async () => {
  let received;
  const route = createGuildsRoute({
    requireUser: authenticated,
    listAvailableGuilds: async () => assert.fail('não deveria listar as disponíveis'),
    listMyGuilds: async (query, userId) => {
      received = { query, userId };
      return { guilds: [], hasMore: false, limit: 3, offset: 0 };
    },
  });
  const res = await route.list({ method: 'GET', headers: AUTH, query: { member: 'me', limit: '3' } });
  assert.equal(res.status, 200);
  assert.deepEqual(received, { query: { member: 'me', limit: '3' }, userId: 42 });
});

test('member=me lista as guildas criadas pelo usuário, mais recentes primeiro, com papel e membros', async () => {
  const { route } = buildRoute();
  await post(route, { name: 'Cálculo I', categoryId: 1 });
  await post(route, { name: 'Física Básica', categoryId: 1 });

  const res = await list(route, { member: 'me' });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.guilds.map((g) => g.name), ['Física Básica', 'Cálculo I']);
  assert.equal(res.body.guilds[0].role, 'admin');
  assert.equal(res.body.guilds[0].memberCount, 1);
  assert.deepEqual(res.body.guilds[0].members, [{ name: 'Ana Souza' }]);
});

test('member=me não traz guildas de que o usuário não participa', async () => {
  const { route, store } = buildRoute();
  await post(route, { name: 'Minha Guilda', categoryId: 1 });
  store.guilds.push({ id: 99, name: 'Guilda de Outro', categoryId: 1, createdAt: 99 });
  store.memberships.push({ guildId: 99, userId: 7, role: 'admin' });

  const res = await list(route, { member: 'me' });
  assert.deepEqual(res.body.guilds.map((g) => g.name), ['Minha Guilda']);
});

test('member=me respeita limit=3 e informa hasMore', async () => {
  const { route } = buildRoute();
  for (let i = 1; i <= 4; i += 1) await post(route, { name: `Guilda ${i}`, categoryId: 1 });

  const res = await list(route, { member: 'me', limit: '3' });
  assert.equal(res.body.guilds.length, 3);
  assert.equal(res.body.guilds[0].name, 'Guilda 4');
  assert.equal(res.body.hasMore, true);
});

test('member com valor diferente de "me" ou limit inválido -> 400 com `fields`', async () => {
  const { route } = buildRoute();
  const invalidMember = await list(route, { member: '7' });
  assert.equal(invalidMember.status, 400);
  assert.ok(invalidMember.body.fields.member);

  const invalidLimit = await list(route, { member: 'me', limit: '21' });
  assert.equal(invalidLimit.status, 400);
  assert.ok(invalidLimit.body.fields.limit);
});

test('GET /guilds?member=me sem sessão -> 401 e o serviço não é chamado', async () => {
  let called = false;
  const route = createGuildsRoute({ requireUser: rejectAuth, listMyGuilds: async () => (called = true) });
  const res = await route.list({ method: 'GET', headers: {}, query: { member: 'me' } });
  assert.equal(res.status, 401);
  assert.equal(called, false);
});

// ---- GET /api/v1/guilds/{id} (Issue "Visualizar detalhes da guilda") ----------------------------

test('GET /guilds/{id} permite visitante sem credencial e desabilita cache', async () => {
  let received;
  const route = createGuildsRoute({
    requireUser: async () => assert.fail('não deve autenticar sem credencial'),
    getGuildDetails: async (id, userId) => {
      received = { id, userId };
      return { id: 12, isMember: false, publications: [] };
    },
  });
  const res = await route.details({ method: 'GET', headers: {}, params: { id: '12' } });

  assert.equal(res.status, 200);
  assert.deepEqual(received, { id: '12', userId: null });
  assert.equal(res.headers['Cache-Control'], 'no-store');
});

test('GET /guilds/{id} usa o usuário da sessão validada para decidir o acesso às publicações', async () => {
  let received;
  const route = createGuildsRoute({
    requireUser: authenticated,
    getGuildDetails: async (id, userId) => {
      received = { id, userId };
      return { id: 12, isMember: true, publications: [{ id: 3 }] };
    },
  });
  const res = await route.details({ method: 'GET', headers: AUTH, params: { id: '12' } });

  assert.equal(res.status, 200);
  assert.deepEqual(received, { id: '12', userId: 42 });
  assert.deepEqual(res.body.publications, [{ id: 3 }]);
});

test('GET /guilds/{id} com credencial inválida -> 401 e não chama o serviço', async () => {
  let called = false;
  const route = createGuildsRoute({
    requireUser: rejectAuth,
    getGuildDetails: async () => (called = true),
  });
  const res = await route.details({ method: 'GET', headers: AUTH, params: { id: '12' } });

  assert.equal(res.status, 401);
  assert.equal(called, false);
});

test('GET /guilds/{id} mapeia id inválido a 400 e guilda encerrada a 404', async () => {
  const invalidRoute = createGuildsRoute({
    getGuildDetails: async () => { throw new ValidationError({ id: 'inválido' }); },
  });
  assert.equal(
    (await invalidRoute.details({ method: 'GET', headers: {}, params: { id: 'x' } })).status,
    400,
  );

  const missingRoute = createGuildsRoute({
    getGuildDetails: async () => { throw new GuildNotFoundError(); },
  });
  assert.equal(
    (await missingRoute.details({ method: 'GET', headers: {}, params: { id: '12' } })).status,
    404,
  );
});

// ---- DELETE /api/v1/guilds/{id} (Issue "Apagar guilda") ----------------------------------------

const remove = (route, id) => route.remove({ method: 'DELETE', headers: AUTH, params: { id } });

function buildDeleteRoute(requesterId = 42) {
  const store = {
    guilds: [{ id: 5, name: 'Física Básica', closedAt: null }],
    memberships: [
      { guildId: 5, userId: 42, role: 'admin', status: 'ATIVO' },
      { guildId: 5, userId: 77, role: 'member', status: 'ATIVO' },
    ],
  };
  const repository = {
    lockGuildForClosure: async (id) => store.guilds.find((g) => g.id === id) ?? null,
    findMembership: async (guildId, userId) =>
      store.memberships.find((m) => m.guildId === guildId && m.userId === userId) ?? null,
    closeGuild: async (id) => {
      store.guilds.find((g) => g.id === id).closedAt = new Date();
    },
    deleteMembershipsByGuild: async (id) => {
      store.memberships = store.memberships.filter((m) => m.guildId !== id);
    },
  };
  const service = createGuildService({ repository, withTransaction: (work) => work({}) });
  return { store, route: createGuildsRoute({ requireUser: async () => requesterId, ...service }) };
}

test('DELETE sem sessão válida -> 401 e o serviço não é chamado', async () => {
  let called = false;
  const route = createGuildsRoute({ requireUser: rejectAuth, deleteGuild: async () => (called = true) });
  const res = await route.remove({ method: 'DELETE', headers: {}, params: { id: '5' } });
  assert.equal(res.status, 401);
  assert.equal(called, false);
});

test('DELETE com sucesso -> 204 sem corpo e repassa id e userId ao serviço', async () => {
  let received;
  const route = createGuildsRoute({
    requireUser: authenticated,
    deleteGuild: async (id, userId) => {
      received = { id, userId };
    },
  });
  const res = await remove(route, '5');
  assert.equal(res.status, 204);
  assert.equal(res.body, undefined);
  assert.deepEqual(received, { id: '5', userId: 42 });
});

test('DELETE: erro inesperado -> 500 sem vazar detalhes', async () => {
  const originalError = console.error;
  console.error = () => {};
  try {
    const route = createGuildsRoute({
      requireUser: authenticated,
      deleteGuild: async () => {
        throw new Error('senha do banco: segredo');
      },
    });
    const res = await remove(route, '5');
    assert.equal(res.status, 500);
    assert.ok(!JSON.stringify(res.body).includes('segredo'));
  } finally {
    console.error = originalError;
  }
});

test('método diferente de DELETE em /guilds/{id} -> 405 com Allow: DELETE', async () => {
  const route = createGuildsRoute({ requireUser: authenticated });
  const res = await route.remove({ method: 'GET', headers: AUTH, params: { id: '5' } });
  assert.equal(res.status, 405);
  assert.equal(res.headers.Allow, 'DELETE');
});

test('DELETE com id inválido -> 400 e nada é alterado', async () => {
  const { route, store } = buildDeleteRoute();
  for (const id of ['abc', '0', '-1', '1.5', undefined]) {
    const res = await remove(route, id);
    assert.equal(res.status, 400);
  }
  assert.equal(store.guilds[0].closedAt, null);
});

test('DELETE pelo admin -> 204, guilda encerrada (linha preservada) e vínculos removidos', async () => {
  const { route, store } = buildDeleteRoute();
  const res = await remove(route, '5');
  assert.equal(res.status, 204);
  assert.equal(store.guilds.length, 1);
  assert.ok(store.guilds[0].closedAt);
  assert.equal(store.memberships.length, 0);
});

test('DELETE de guilda já encerrada ou inexistente -> 404', async () => {
  const { route } = buildDeleteRoute();
  assert.equal((await remove(route, '5')).status, 204);
  assert.equal((await remove(route, '5')).status, 404);
  assert.equal((await remove(route, '999')).status, 404);
});

test('DELETE por membro comum ou visitante -> 403 e a guilda continua ativa', async () => {
  for (const requesterId of [77, 88]) {
    const { route, store } = buildDeleteRoute(requesterId);
    const res = await remove(route, '5');
    assert.equal(res.status, 403);
    assert.equal(store.guilds[0].closedAt, null);
    assert.equal(store.memberships.length, 2);
  }
});

test('GET /guilds/{id}/members exige sessão e retorna participantes', async () => {
  let received;
  const route = createGuildsRoute({
    requireUser: authenticated,
    listGuildMembers: async (id, userId) => {
      received = { id, userId };
      return { guildId: 5, members: [{ id: 42, name: 'Ana', role: 'admin' }] };
    },
  });
  const res = await route.members({ method: 'GET', headers: AUTH, params: { id: '5' } });

  assert.equal(res.status, 200);
  assert.deepEqual(received, { id: '5', userId: 42 });
  assert.deepEqual(res.body.members, [{ id: 42, name: 'Ana', role: 'admin' }]);

  const unauthorized = createGuildsRoute({ requireUser: rejectAuth });
  assert.equal((await unauthorized.members({ method: 'GET', headers: {}, params: { id: '5' } })).status, 401);
});

test('POST /guilds/{id}/leave repassa novo admin e mapeia regra obrigatória para 409', async () => {
  let received;
  const route = createGuildsRoute({
    requireUser: authenticated,
    leaveGuild: async (id, userId, newAdminId) => {
      received = { id, userId, newAdminId };
      return { guildId: 5, left: true, newAdminId: 77 };
    },
  });
  const res = await route.leave({
    method: 'POST',
    headers: AUTH,
    params: { id: '5' },
    body: { newAdminId: '77' },
  });

  assert.equal(res.status, 200);
  assert.deepEqual(received, { id: '5', userId: 42, newAdminId: '77' });
  assert.deepEqual(res.body, { guildId: 5, left: true, newAdminId: 77 });

  const adminMustTransfer = createGuildsRoute({
    requireUser: authenticated,
    leaveGuild: async () => {
      throw new ConflictError('NEW_ADMIN_REQUIRED', 'Escolha o novo administrador.');
    },
  });
  const conflict = await adminMustTransfer.leave({
    method: 'POST',
    headers: AUTH,
    params: { id: '5' },
    body: {},
  });
  assert.equal(conflict.status, 409);
  assert.equal(conflict.body.code, 'NEW_ADMIN_REQUIRED');
});
