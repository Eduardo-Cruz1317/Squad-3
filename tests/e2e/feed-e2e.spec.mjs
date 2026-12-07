import { test, expect } from '@playwright/test';

// Mesmo padrão de auth-e2e.spec.mjs: todas as chamadas /api são interceptadas, sem backend.

const post = (id, authorName, createdAt, content, guild = null) => ({
  id,
  content,
  createdAt,
  author: { id: id + 100, name: authorName },
  guild,
});

/**
 * Intercepta as APIs da Início. `feedHandler(params)` responde GET /api/v1/feed;
 * devolve a lista de query strings recebidas pelo feed para as verificações.
 */
async function mockHomeApis(page, feedHandler) {
  const feedRequests = [];
  await page.addInitScript(() => {
    window.localStorage.setItem('questify_access_token', 'e2e-feed-token');
  });
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const reply = (body, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

    if (url.pathname === '/api/v1/feed') {
      const params = Object.fromEntries(url.searchParams);
      feedRequests.push(params);
      const body = feedHandler(params);
      if (body === 'offline') return route.abort('failed');
      return reply(body);
    }
    if (url.pathname === '/api/v1/users/me') {
      return reply({ id: 1, name: 'Ana Souza', email: 'ana@example.com', createdAt: '2026-11-01T00:00:00.000Z' });
    }
    if (url.pathname === '/api/v1/users/me/progress') return reply({ level: 3, totalXp: 240 });
    if (url.pathname === '/api/v1/quests') return reply({ quests: [] });
    if (url.pathname === '/api/v1/guilds') return reply({ guilds: [], hasMore: false });
    return reply({ message: 'Rota não mockada.' }, 404);
  });
  return feedRequests;
}

const feedItems = (page) =>
  page.getByRole('region', { name: 'Atividades recentes' }).getByRole('article');

test.describe('Feed de atividades', () => {
  test('exibe o feed preenchido da publicação mais recente para a mais antiga (Cenário 1)', async ({ page }) => {
    await mockHomeApis(page, () => ({
      items: [
        post(3, 'Carla Dias', '2026-11-30T14:00:00.000Z', 'Post mais recente', { id: 10, name: 'Cálculo I' }),
        post(2, 'Bruno Lima', '2026-11-30T12:00:00.000Z', 'Post do meio'),
        post(1, 'Diego Reis', '2026-11-30T10:00:00.000Z', 'Post mais antigo'),
      ],
      recommendations: null,
      serverTime: '2026-11-30T15:00:00.000Z',
    }));

    await page.goto('/');

    await expect(feedItems(page)).toHaveCount(3);
    await expect(feedItems(page).getByText(/^Post /)).toHaveText(['Post mais recente', 'Post do meio', 'Post mais antigo']);
    await expect(feedItems(page).first()).toContainText('publicou em Cálculo I');
    await expect(page.getByRole('heading', { name: 'Pessoas para seguir' })).toHaveCount(0);
  });

  test('mostra "Pessoas para seguir" e "Guildas em alta" para o usuário novo (Cenário 2)', async ({ page }) => {
    await mockHomeApis(page, () => ({
      items: [],
      recommendations: {
        users: [{ id: 9, name: 'Eva Prado' }, { id: 8, name: 'Felipe Rocha' }],
        guilds: [{ id: 20, name: 'Física Básica', categoryName: 'Exatas', memberCount: 12 }],
      },
      serverTime: '2026-11-30T15:00:00.000Z',
    }));

    await page.goto('/');

    const people = page.getByRole('region', { name: 'Pessoas para seguir' });
    await expect(people).toBeVisible();
    await expect(people.getByRole('listitem')).toHaveText(['EPEva Prado', 'FRFelipe Rocha']);

    const guilds = page.getByRole('region', { name: 'Guildas em alta' });
    await expect(guilds).toBeVisible();
    await expect(guilds.getByRole('link', { name: /Física Básica/ })).toHaveAttribute('href', '/guilds/20');
    await expect(guilds).toContainText('Exatas · 12 membros');
  });

  test('atualiza buscando só as novidades via since, sem duplicar itens (Cenário 3)', async ({ page }) => {
    const feedRequests = await mockHomeApis(page, (params) => {
      if (!params.since) {
        return {
          items: [
            post(2, 'Bruno Lima', '2026-11-30T12:00:00.000Z', 'Post antigo B'),
            post(1, 'Diego Reis', '2026-11-30T10:00:00.000Z', 'Post antigo A'),
          ],
          recommendations: null,
          serverTime: '2026-11-30T15:00:00.000Z',
        };
      }
      // A resposta repete o post 2 (ex.: corrida no limite do since): a tela não pode duplicá-lo.
      return {
        items: [
          post(4, 'Carla Dias', '2026-11-30T15:10:00.000Z', 'Post novo D'),
          post(3, 'Eva Prado', '2026-11-30T15:05:00.000Z', 'Post novo C'),
          post(2, 'Bruno Lima', '2026-11-30T12:00:00.000Z', 'Post antigo B'),
        ],
        recommendations: null,
        serverTime: '2026-11-30T15:20:00.000Z',
      };
    });

    await page.goto('/');
    await expect(feedItems(page)).toHaveCount(2);

    await page.getByRole('button', { name: 'Atualizar atividades' }).click();

    await expect(feedItems(page)).toHaveCount(4);
    await expect(feedItems(page).getByText(/^Post /)).toHaveText([
      'Post novo D',
      'Post novo C',
      'Post antigo B',
      'Post antigo A',
    ]);
    await expect(page.getByRole('status').filter({ hasText: 'novas publicações' })).toHaveText('2 novas publicações.');

    expect(feedRequests[0]).toEqual({});
    expect(feedRequests.at(-1)).toEqual({ since: '2026-11-30T15:00:00.000Z' });

    // A próxima atualização usa o novo serverTime.
    await page.getByRole('button', { name: 'Atualizar atividades' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'publicaç' })).toHaveText('Nenhuma publicação nova.');
    expect(feedRequests.at(-1)).toEqual({ since: '2026-11-30T15:20:00.000Z' });
    await expect(feedItems(page)).toHaveCount(4);
  });

  test('carrega publicações mais antigas ao rolar e informa quando o feed termina', async ({ page }) => {
    const feedRequests = await mockHomeApis(page, (params) => {
      if (!params.beforeId) {
        return {
          items: [post(2, 'Bruno Lima', '2026-11-30T12:00:00.000Z', 'Post mais recente')],
          recommendations: null,
          serverTime: '2026-11-30T15:00:00.000Z',
          hasMore: true,
        };
      }
      return {
        items: [post(1, 'Diego Reis', '2026-11-30T10:00:00.000Z', 'Post mais antigo')],
        recommendations: null,
        serverTime: '2026-11-30T15:00:00.000Z',
        hasMore: false,
      };
    });

    await page.goto('/');
    await expect(feedItems(page)).toHaveCount(1);
    await feedItems(page).first().scrollIntoViewIfNeeded();

    await expect(feedItems(page)).toHaveCount(2);
    await expect(feedItems(page).getByText(/^Post /)).toHaveText(['Post mais recente', 'Post mais antigo']);
    await expect(page.getByRole('status').filter({ hasText: 'Você já viu todas as novidades por aqui!' }))
      .toHaveText('Você já viu todas as novidades por aqui!');
    expect(feedRequests).toContainEqual({ beforeId: '2' });
  });

  test('oferece uma tentativa discreta após falha ao buscar mais atividades', async ({ page }) => {
    let olderPageAttempts = 0;
    await mockHomeApis(page, (params) => {
      if (!params.beforeId) {
        return {
          items: [post(2, 'Bruno Lima', '2026-11-30T12:00:00.000Z', 'Post mais recente')],
          recommendations: null,
          serverTime: '2026-11-30T15:00:00.000Z',
          hasMore: true,
        };
      }
      olderPageAttempts += 1;
      if (olderPageAttempts === 1) return 'offline';
      return {
        items: [post(1, 'Diego Reis', '2026-11-30T10:00:00.000Z', 'Post mais antigo')],
        recommendations: null,
        serverTime: '2026-11-30T15:00:00.000Z',
        hasMore: false,
      };
    });

    await page.goto('/');
    await expect(feedItems(page)).toHaveCount(1);
    await feedItems(page).first().scrollIntoViewIfNeeded();

    const retry = page.getByRole('button', { name: 'Falha na conexão, tentar novamente' });
    await expect(retry).toBeVisible();
    await retry.click();
    await expect(feedItems(page)).toHaveCount(2);
    await expect(page.getByRole('status').filter({ hasText: 'Você já viu todas as novidades por aqui!' }))
      .toHaveText('Você já viu todas as novidades por aqui!');
    expect(olderPageAttempts).toBe(2);
  });

  test('publica pelo compositor e coloca o post no topo do feed', async ({ page }) => {
    await mockHomeApis(page, () => ({
      items: [post(1, 'Diego Reis', '2026-11-30T10:00:00.000Z', 'Post antigo A')],
      recommendations: null,
      serverTime: '2026-11-30T15:00:00.000Z',
    }));
    let requestData;
    await page.route('**/api/v1/feed/posts', async (route) => {
      requestData = { method: route.request().method(), body: route.request().postDataJSON() };
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify(post(50, 'Ana Souza', new Date().toISOString(), 'Terminei a lista 3!')),
      });
    });

    await page.goto('/');
    await expect(feedItems(page)).toHaveCount(1);

    await page.getByLabel('Escreva uma publicação para a turma').fill('  Terminei a lista 3!  ');
    await page.getByRole('button', { name: 'Publicar' }).click();

    await expect(feedItems(page)).toHaveCount(2);
    await expect(feedItems(page).first()).toContainText('Terminei a lista 3!');
    expect(requestData).toEqual({ method: 'POST', body: { content: 'Terminei a lista 3!' } });
  });

  test('mantém o rascunho após erro ao publicar e permite tentar novamente', async ({ page }) => {
    await mockHomeApis(page, () => ({
      items: [],
      recommendations: null,
      serverTime: '2026-11-30T15:00:00.000Z',
    }));
    let attempts = 0;
    await page.route('**/api/v1/feed/posts', async (route) => {
      attempts += 1;
      if (attempts === 1) {
        await route.fulfill({
          status: 403,
          contentType: 'application/json',
          body: JSON.stringify({ code: 'GUILD_MEMBERSHIP_REQUIRED', message: 'Sem permissão para publicar.' }),
        });
        return;
      }
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify(post(51, 'Ana Souza', new Date().toISOString(), 'Minha atualização')),
      });
    });

    await page.goto('/');
    const composer = page.getByLabel('Escreva uma publicação para a turma');
    await composer.fill('Minha atualização');
    await page.getByRole('button', { name: 'Publicar' }).click();

    await expect(page.getByRole('alert')).toHaveText('Sem permissão para publicar.');
    await expect(composer).toHaveValue('Minha atualização');
    await expect(feedItems(page)).toHaveCount(0);

    await page.getByRole('button', { name: 'Publicar' }).click();
    await expect(feedItems(page)).toHaveCount(1);
    await expect(feedItems(page).first()).toContainText('Minha atualização');
    await expect(composer).toHaveValue('');
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(attempts).toBe(2);
  });
});
