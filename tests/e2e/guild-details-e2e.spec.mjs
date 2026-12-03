import { test, expect } from '@playwright/test';

async function signIn(page) {
  await page.addInitScript(() => {
    window.localStorage.setItem('questify_access_token', 'e2e-guild-token');
  });
}

function guildDetails(extra = {}) {
  return {
    id: 42,
    name: 'Matemática Avançada',
    description: 'Um grupo para estudar cálculo e álgebra.',
    categoryId: 3,
    categoryName: 'Matemática',
    memberCount: 3,
    createdAt: '2026-11-30T12:00:00.000Z',
    isMember: false,
    canEdit: false,
    publications: [],
    ...extra,
  };
}

test.describe('Detalhes da guilda', () => {
  test('abre pelos resultados e oculta publicações para quem não é membro', async ({ page }) => {
    await signIn(page);
    await page.route('**/api/v1/guilds?**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          guilds: [{
            id: 42,
            name: 'Matemática Avançada',
            categoryId: 3,
            categoryName: 'Matemática',
            memberCount: 3,
            isMember: false,
          }],
          hasMore: false,
        }),
      });
    });
    await page.route('**/api/v1/guilds/42', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(guildDetails()),
      });
    });

    await page.goto('/guilds');
    await page.getByRole('link', { name: 'Matemática Avançada' }).click();

    await expect(page).toHaveURL(/\/guilds\?guildId=42$/);
    await expect(page.getByRole('heading', { name: 'Matemática Avançada' })).toBeVisible();
    await expect(page.getByText('Um grupo para estudar cálculo e álgebra.')).toBeVisible();
    await expect(page.getByLabel('Total de 3 membros')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Entre no grupo para ver' })).toBeVisible();
    await expect(page.getByText('Conteúdo interno confidencial')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Entrar na guilda' })).toBeVisible();
  });

  test('abre detalhes pelo link estático com guildId na query', async ({ page }) => {
    await signIn(page);
    await page.route('**/api/v1/guilds/42', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(guildDetails()),
      });
    });

    await page.goto('/guilds?guildId=42');

    await expect(page.getByRole('heading', { name: 'Matemática Avançada' })).toBeVisible();
    await expect(page.getByText('Um grupo para estudar cálculo e álgebra.')).toBeVisible();
  });

  test('membro vê publicações e autor', async ({ page }) => {
    await signIn(page);
    await page.route('**/api/v1/guilds/42', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(guildDetails({
          isMember: true,
          publications: [{
            id: 8,
            content: 'Vamos revisar integrais na próxima sessão.',
            createdAt: '2026-11-30T12:00:00.000Z',
            author: { id: 7, name: 'Ana Silva' },
          }],
        })),
      });
    });

    await page.goto('/guilds/42');

    await expect(page.getByText('Vamos revisar integrais na próxima sessão.')).toBeVisible();
    await expect(page.getByText('Ana Silva')).toBeVisible();
    await expect(page.getByText('Entre no grupo para ver')).toHaveCount(0);
  });

  test('após ingressar, atualiza os detalhes e libera as publicações', async ({ page }) => {
    await signIn(page);
    let joined = false;
    await page.route('**/api/v1/guilds/42', async (route) => {
      const details = joined
        ? guildDetails({
          memberCount: 4,
          isMember: true,
          publications: [{
            id: 8,
            content: 'Publicação liberada para membros.',
            createdAt: '2026-11-30T12:00:00.000Z',
            author: { id: 7, name: 'Ana Silva' },
          }],
        })
        : guildDetails();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(details),
      });
    });
    await page.route('**/api/v1/guilds/42/members', async (route) => {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ guildId: 42, memberCount: 4 }),
      });
      joined = true;
    });

    await page.goto('/guilds/42');
    await expect(page.getByRole('button', { name: 'Entrar na guilda' })).toBeVisible();
    await page.getByRole('button', { name: 'Entrar na guilda' }).click();

    await expect(page.getByText('Publicação liberada para membros.')).toBeVisible();
    await expect(page.getByText('Entre no grupo para ver')).toHaveCount(0);
    expect(joined).toBe(true);
  });

  test('informa quando a guilda não existe ou foi encerrada', async ({ page }) => {
    await signIn(page);
    await page.route('**/api/v1/guilds/42', async (route) => {
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'GUILD_NOT_FOUND',
          message: 'Guilda não encontrada ou encerrada.',
        }),
      });
    });

    await page.goto('/guilds/42');

    await expect(page.getByRole('heading', { name: 'Guilda não encontrada ou encerrada' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Voltar para Guildas' })).toBeVisible();
  });
});
