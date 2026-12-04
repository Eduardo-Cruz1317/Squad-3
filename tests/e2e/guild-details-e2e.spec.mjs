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

async function mockGuildMembers(page, members = []) {
  await page.route('**/api/v1/guilds/42/members', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.fallback();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ guildId: 42, members }),
    });
  });
}

test.describe('Detalhes da guilda', () => {
  test('abre pelos resultados e oculta publicações para quem não é membro', async ({ page }) => {
    await signIn(page);
    await mockGuildMembers(page, [
      { id: 1, name: 'Ana Silva', role: 'admin', joinedAt: '2026-11-29T12:00:00.000Z' },
      { id: 2, name: 'Bruno Lima', role: 'member', joinedAt: '2026-11-30T12:00:00.000Z' },
    ]);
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
    await expect(page.getByText('Ana Silva', { exact: true })).toBeVisible();
    await expect(page.getByText('Bruno Lima', { exact: true })).toBeVisible();
    await page.getByRole('tab', { name: 'Publicações' }).click();
    await expect(page.getByRole('heading', { name: 'Entre no grupo para ver' })).toBeVisible();
    await expect(page.getByText('Conteúdo interno confidencial')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Entrar na guilda' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Convidar participante|Remover participante/ })).toHaveCount(0);
  });

  test('abre detalhes pelo link estático com guildId na query', async ({ page }) => {
    await signIn(page);
    await mockGuildMembers(page);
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

  test('abre e filtra a lista completa de integrantes', async ({ page }) => {
    await signIn(page);
    await mockGuildMembers(page, [
      { id: 1, name: 'Ana Silva', role: 'admin', joinedAt: '2026-11-29T12:00:00.000Z' },
      { id: 2, name: 'Bruno Lima', role: 'member', joinedAt: '2026-11-29T12:00:00.000Z' },
      { id: 3, name: 'Camila Rocha', role: 'member', joinedAt: '2026-11-29T12:00:00.000Z' },
      { id: 4, name: 'Diego Santos', role: 'member', joinedAt: '2026-11-29T12:00:00.000Z' },
      { id: 5, name: 'Marina Alves', role: 'member', joinedAt: '2026-11-29T12:00:00.000Z' },
      { id: 6, name: 'Pedro Costa', role: 'member', joinedAt: '2026-11-29T12:00:00.000Z' },
    ]);
    await page.route('**/api/v1/guilds/42', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(guildDetails({ memberCount: 6 })),
      });
    });

    await page.goto('/guilds/42');
    await page.getByRole('button', { name: 'Ver todos' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Integrantes (6)' })).toBeVisible();
    await expect(dialog.getByText('Administrador')).toBeVisible();
    await dialog.getByRole('searchbox', { name: 'Buscar integrante' }).fill('mARINA');
    await expect(dialog.getByRole('listitem')).toHaveCount(1);
    await expect(dialog.getByText('Marina Alves')).toBeVisible();
  });

  test('membro vê publicações e autor', async ({ page }) => {
    await signIn(page);
    await mockGuildMembers(page, [
      { id: 7, name: 'Ana Silva', role: 'admin', joinedAt: '2026-11-29T12:00:00.000Z' },
      { id: 8, name: 'Bruno Lima', role: 'member', joinedAt: '2026-11-30T12:00:00.000Z' },
    ]);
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
    await page.getByRole('tab', { name: 'Publicações' }).click();

    await expect(page.getByText('Vamos revisar integrais na próxima sessão.')).toBeVisible();
    await expect(page.getByRole('article').getByText('Ana Silva', { exact: true })).toBeVisible();
    await expect(page.getByText('Entre no grupo para ver')).toHaveCount(0);
  });

  test('após ingressar, atualiza os detalhes e libera as publicações', async ({ page }) => {
    await signIn(page);
    await mockGuildMembers(page);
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
      if (route.request().method() !== 'POST') {
        await route.fallback();
        return;
      }
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ guildId: 42, memberCount: 4 }),
      });
      joined = true;
    });

    await page.goto('/guilds/42');
    await page.getByRole('tab', { name: 'Publicações' }).click();
    await expect(page.getByRole('button', { name: 'Entrar na guilda' })).toBeVisible();
    await page.getByRole('button', { name: 'Entrar na guilda' }).click();

    await expect(page.getByText('Publicação liberada para membros.')).toBeVisible();
    await expect(page.getByText('Entre no grupo para ver')).toHaveCount(0);
    expect(joined).toBe(true);
  });

  test('informa quando a guilda não existe ou foi encerrada', async ({ page }) => {
    await signIn(page);
    await mockGuildMembers(page);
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

  test('integrantes podem sair da guilda', async ({ page }) => {
    await signIn(page);
    await mockGuildMembers(page, [
      { id: 1, name: 'Ana Silva', role: 'admin', joinedAt: '2026-11-29T12:00:00.000Z' },
      { id: 2, name: 'Bruno Lima', role: 'member', joinedAt: '2026-11-30T12:00:00.000Z' },
    ]);
    await page.route('**/api/v1/guilds/42', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(guildDetails({ isMember: true })),
      });
    });
    await page.route('**/api/v1/guilds/42/leave', async (route) => {
      expect(route.request().method()).toBe('POST');
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ guildId: 42, left: true }),
      });
    });

    await page.goto('/guilds?guildId=42');
    await page.getByRole('button', { name: 'Sair da guilda' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Sair da guilda' }).click();

    await expect(page).toHaveURL(/\/guilds$/);
  });

  test('admin transfere a administração ao sair', async ({ page }) => {
    await signIn(page);
    await mockGuildMembers(page, [
      { id: 1, name: 'Ana Silva', role: 'admin', joinedAt: '2026-11-29T12:00:00.000Z' },
      { id: 2, name: 'Bruno Lima', role: 'member', joinedAt: '2026-11-30T12:00:00.000Z' },
    ]);
    await page.route('**/api/v1/guilds/42', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(guildDetails({ isMember: true, canEdit: true })),
      });
    });
    let submittedBody;
    await page.route('**/api/v1/guilds/42/leave', async (route) => {
      submittedBody = route.request().postDataJSON();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ guildId: 42, left: true, newAdminId: 2 }),
      });
    });

    await page.goto('/guilds?guildId=42');
    await page.getByRole('button', { name: 'Sair da guilda' }).click();
    await page.getByLabel('Novo administrador').selectOption('2');
    await page.getByRole('dialog').getByRole('button', { name: 'Transferir e sair' }).click();

    await expect(page).toHaveURL(/\/guilds$/);
    expect(submittedBody).toEqual({ newAdminId: '2' });
  });

  test('admin pode encerrar a guilda com confirmação', async ({ page }) => {
    await signIn(page);
    await mockGuildMembers(page, [
      { id: 1, name: 'Ana Silva', role: 'admin', joinedAt: '2026-11-29T12:00:00.000Z' },
    ]);
    await page.route('**/api/v1/guilds/42', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(guildDetails({ isMember: true, canEdit: true })),
      });
    });
    await page.route('**/api/v1/guilds/42', async (route) => {
      if (route.request().method() !== 'DELETE') {
        await route.fallback();
        return;
      }
      await route.fulfill({ status: 204 });
    });

    await page.goto('/guilds?guildId=42');
    await page.getByRole('button', { name: 'Excluir guilda' }).click();
    const confirmButton = page.getByRole('dialog').getByRole('button', { name: 'Confirmar exclusão' });
    await expect(confirmButton).toHaveCSS('color', 'rgb(255, 255, 255)');
    await confirmButton.click();

    await expect(page).toHaveURL(/\/guilds$/);
  });
});
