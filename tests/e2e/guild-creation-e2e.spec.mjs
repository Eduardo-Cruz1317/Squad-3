import { test, expect } from '@playwright/test';

// GET /api/v1/guilds?… (listagem); o POST de criação vai para /api/v1/guilds sem query.
const GUILD_LIST_URL = /\/api\/v1\/guilds\?/;

const apiGuild = (id, name, extra = {}) => ({
  id,
  name,
  categoryId: 3,
  categoryName: 'Tecnologia',
  memberCount: 1,
  isMember: false,
  createdAt: '2026-11-30T12:00:00.000Z',
  ...extra,
});

async function mockGuildList(page, handler) {
  const requests = [];
  await page.route(GUILD_LIST_URL, async (route) => {
    const params = Object.fromEntries(new URL(route.request().url()).searchParams);
    requests.push(params);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(handler(params)),
    });
  });
  return requests;
}

async function signIn(page) {
  await page.addInitScript(() => {
    window.localStorage.setItem('questify_access_token', 'e2e-guild-token');
  });
}

async function openGuildCreation(page) {
  await signIn(page);
  await mockGuildList(page, () => ({ guilds: [apiGuild(7, 'Guilda Antiga')], hasMore: false }));
  await page.route('**/api/v1/guild-categories', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ categories: [{ id: 3, name: 'Tecnologia' }] }),
    });
  });

  await page.goto('/guilds');
  await page.getByRole('button', { name: 'Criar guilda' }).click();
  const dialog = page.getByRole('dialog', { name: 'Criar guilda' });
  await expect(dialog.getByRole('option', { name: 'Tecnologia' })).toBeAttached();
  return dialog;
}

test.describe('Criação de guilda', () => {
  test('cria a guilda e a mostra no topo da lista, sem sair da tela', async ({ page }) => {
    const dialog = await openGuildCreation(page);
    let requestData;
    await page.route('**/api/v1/guilds', async (route) => {
      requestData = {
        method: route.request().method(),
        authorization: route.request().headers().authorization,
        body: route.request().postDataJSON(),
      };
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ id: 42, name: 'Matemática Avançada', categoryId: 3 }),
      });
    });

    await dialog.getByLabel('Nome da guilda').fill('  Matemática   Avançada ');
    await dialog.getByLabel('Categoria').selectOption('3');
    await dialog.getByLabel('Descrição (opcional)').fill('Grupo para estudar cálculo.');
    await dialog.getByRole('button', { name: 'Criar guilda' }).click();

    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/\/guilds$/);
    await expect(page.getByRole('status').filter({ hasText: 'criada!' })).toContainText('Matemática Avançada');
    const cards = page.getByRole('list', { name: 'Guildas' }).getByRole('heading');
    await expect(cards).toHaveText(['Matemática Avançada', 'Guilda Antiga']);
    expect(requestData).toEqual({
      method: 'POST',
      authorization: 'Bearer e2e-guild-token',
      body: {
        name: 'Matemática Avançada',
        categoryId: '3',
        description: 'Grupo para estudar cálculo.',
      },
    });
  });

  test('mostra erros locais e não envia dados inválidos', async ({ page }) => {
    const dialog = await openGuildCreation(page);
    let createRequestCount = 0;
    await page.route('**/api/v1/guilds', async (route) => {
      createRequestCount += 1;
      await route.fulfill({ status: 201, contentType: 'application/json', body: '{}' });
    });

    await dialog.getByRole('button', { name: 'Criar guilda' }).click();

    await expect(dialog.getByText('O nome da guilda deve ter entre 3 e 30 caracteres.')).toBeVisible();
    await expect(dialog.getByText('Selecione uma categoria válida.')).toBeVisible();
    expect(createRequestCount).toBe(0);
  });

  test('mostra aviso ao ultrapassar 30 caracteres sem bloquear a digitação', async ({ page }) => {
    const dialog = await openGuildCreation(page);
    const name = dialog.getByLabel('Nome da guilda');
    const warning = dialog.getByText('O nome da guilda deve ter entre 3 e 30 caracteres.');

    await name.fill('a'.repeat(31));
    await expect(name).toHaveValue('a'.repeat(31));
    await expect(warning).toBeVisible();

    await name.fill('a'.repeat(30));
    await expect(warning).toBeHidden();
    await name.fill('ab');
    await expect(warning).toBeVisible();
  });

  test('mostra erro de conflito quando o nome já está em uso', async ({ page }) => {
    const dialog = await openGuildCreation(page);
    await page.route('**/api/v1/guilds', async (route) => {
      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'GUILD_NAME_ALREADY_USED',
          message: 'Este nome de guilda já está em uso, escolha outro.',
        }),
      });
    });

    await dialog.getByLabel('Nome da guilda').fill('Guilda de Teste');
    await dialog.getByLabel('Categoria').selectOption('3');
    await dialog.getByRole('button', { name: 'Criar guilda' }).click();

    await expect(dialog.getByText('Este nome de guilda já está em uso, escolha outro.')).toBeVisible();
    await expect(dialog).toBeVisible();
  });
});

test.describe('Explorar guildas', () => {
  test('lista as guildas da API e carrega a próxima página', async ({ page }) => {
    await signIn(page);
    const requests = await mockGuildList(page, ({ offset }) =>
      offset === '0'
        ? {
            guilds: [
              apiGuild(2, 'Guilda Nova', { memberCount: 3, isMember: true }),
              apiGuild(1, 'Guilda Velha', { isMember: false }),
            ],
            hasMore: true,
          }
        : { guilds: [apiGuild(1, 'Guilda Velha'), apiGuild(0, 'Guilda Mais Velha')], hasMore: false },
    );

    await page.goto('/guilds');
    const list = page.getByRole('list', { name: 'Guildas' });
    await expect(list.getByRole('heading')).toHaveText(['Guilda Nova', 'Guilda Velha']);
    await expect(list.getByText('3 membros')).toBeVisible();
    await expect(list.getByRole('link', { name: 'Abrir guilda Guilda Nova' })).toBeVisible();
    await expect(list.getByRole('button', { name: 'Entrar na guilda Guilda Velha' })).toBeVisible();

    await page.getByRole('button', { name: 'Carregar mais guildas' }).click();
    // Sem duplicar a guilda que apareceu nas duas páginas.
    await expect(list.getByRole('heading')).toHaveText(['Guilda Nova', 'Guilda Velha', 'Guilda Mais Velha']);
    await expect(page.getByRole('button', { name: 'Carregar mais guildas' })).toBeHidden();
    expect(requests.filter((params) => params.offset !== '0').map((params) => params.offset)).toEqual(['2']);
  });

  test('mostra "Entrar na guilda" para não membros e atualiza para "Abrir guilda" após ingresso', async ({ page }) => {
    await signIn(page);
    await mockGuildList(page, () => ({
      guilds: [apiGuild(5, 'Guilda aberta', { isMember: false, memberCount: 3 })],
      hasMore: false,
    }));

    let joinRequest;
    await page.route('**/api/v1/guilds/5/members', async (route) => {
      joinRequest = { method: route.request().method(), body: route.request().postDataJSON() };
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ guildId: 5, memberCount: 4 }),
      });
    });

    await page.goto('/guilds');
    const list = page.getByRole('list', { name: 'Guildas' });
    await expect(list.getByRole('button', { name: 'Entrar na guilda Guilda aberta' })).toBeVisible();
    await list.getByRole('button', { name: 'Entrar na guilda Guilda aberta' }).click();

    await expect(list.getByRole('link', { name: 'Abrir guilda Guilda aberta' })).toBeVisible();
    await expect(list.getByText('4 membros')).toBeVisible();
    expect(joinRequest).toEqual({ method: 'POST', body: {} });
  });

  test('busca pelo nome no servidor', async ({ page }) => {
    await signIn(page);
    const requests = await mockGuildList(page, ({ search }) => ({
      guilds: search ? [] : [apiGuild(1, 'Cálculo I')],
      hasMore: false,
    }));

    await page.goto('/guilds');
    await expect(page.getByRole('heading', { name: 'Cálculo I' })).toBeVisible();

    await page.getByLabel('Buscar guildas por nome').fill('química');
    await expect(page.getByText('Nenhuma guilda encontrada')).toBeVisible();
    expect(requests.at(-1)).toMatchObject({ search: 'química', offset: '0' });

    await page.getByRole('button', { name: 'Limpar busca' }).click();
    await expect(page.getByRole('heading', { name: 'Cálculo I' })).toBeVisible();
  });

  test('mostra o erro e tenta de novo', async ({ page }) => {
    await signIn(page);
    let fail = true;
    await page.route(GUILD_LIST_URL, async (route) => {
      if (fail) {
        await route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"x"}' });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ guilds: [apiGuild(1, 'Cálculo I')], hasMore: false }),
      });
    });

    await page.goto('/guilds');
    await expect(page.getByText('Não foi possível carregar as guildas')).toBeVisible();
    fail = false;
    await page.getByRole('button', { name: 'Tentar novamente' }).click();
    await expect(page.getByRole('heading', { name: 'Cálculo I' })).toBeVisible();
  });
});
