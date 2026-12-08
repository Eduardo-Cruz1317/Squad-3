import { test, expect } from '@playwright/test';

const RECAPTCHA_STUB_SCRIPT = `
  (function () {
    var widgets = new Map();
    var nextId = 1;
    window.__recaptchaResetCount = 0;
    window.grecaptcha = {
      ready: function (cb) { cb(); },
      render: function (container, options) {
        var id = nextId++;
        widgets.set(id, options);
        container.innerHTML = '';
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('data-testid', 'mock-recaptcha-checkbox');
        btn.textContent = 'Não sou um robô (teste)';
        btn.addEventListener('click', function () {
          btn.setAttribute('data-checked', 'true');
          if (options && typeof options.callback === 'function') {
            options.callback('e2e-captcha-token');
          }
        });
        container.appendChild(btn);
        return id;
      },
      reset: function () {
        window.__recaptchaResetCount += 1;
        var btn = document.querySelector('[data-testid="mock-recaptcha-checkbox"]');
        if (btn) btn.removeAttribute('data-checked');
      }
    };
  })();
`;

async function mockRecaptchaScript(page) {
  await page.route('https://www.google.com/recaptcha/api.js*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/javascript; charset=utf-8',
      body: RECAPTCHA_STUB_SCRIPT,
    });
  });
}

async function installRecaptchaStub(page) {
  await page.addInitScript(() => {
    window.grecaptcha = {
      ready(callback) {
        callback();
      },
      render(_container, options) {
        window.__completeRecaptcha = options.callback;
        return 0;
      },
      reset() {},
    };
  });
  await page.route('https://www.google.com/recaptcha/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
}

test.describe('Fluxos E2E de Autenticação (Questify)', () => {
  test.beforeEach(async ({ page }) => {
    await mockRecaptchaScript(page);
  });

  test('exibe formulário de login e redireciona para a Home ao autenticar com sucesso', async ({ page }) => {
    await installRecaptchaStub(page);
    let refreshRequests = 0;
    let userRequests = 0;
    let progressRequests = 0;
    await page.route('**/api/**', async (route) => {
      const url = route.request().url();
      if (url.endsWith('/api/auth/login')) {
        loginPayload = route.request().postDataJSON();
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          headers: {
            'Set-Cookie': `questify_refresh=${'x'.repeat(43)}; HttpOnly; Secure; SameSite=Strict; Path=/api/auth`,
          },
          body: JSON.stringify({
            accessToken: 'fake-e2e-token',
            user: { id: 1, name: 'Estudante Teste', email: 'aluno@questify.com' },
          }),
        });
        return;
      }
      if (url.endsWith('/api/auth/refresh')) {
        refreshRequests += 1;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            accessToken: refreshRequests === 1 ? 'expired-access-token' : 'fresh-access-token',
          }),
        });
        return;
      }
      if (url.endsWith('/api/v1/users/me')) {
        userRequests += 1;
        await route.fulfill({
          status: userRequests === 1 ? 401 : 200,
          contentType: 'application/json',
          body: JSON.stringify(userRequests === 1
            ? { message: 'Access token expired.' }
            : { id: 1, name: 'Estudante Teste', email: 'aluno@questify.com' }),
        });
        return;
      }
      if (url.endsWith('/api/v1/users/me/progress')) {
        progressRequests += 1;
        await route.fulfill({
          status: progressRequests === 1 ? 401 : 200,
          contentType: 'application/json',
          body: JSON.stringify(progressRequests === 1
            ? { message: 'Access token expired.' }
            : { level: 1, totalXp: 0 }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ id: 1, name: 'Estudante Teste', email: 'aluno@questify.com' }),
      });
    });

    await page.goto('/login', { waitUntil: 'networkidle' });
    await expect(page.locator('#login-titulo')).toHaveText('Entrar no Questify');

    await page.fill('#email', 'aluno@questify.com');
    await page.fill('#password', 'SenhaForte@123');
    await page.waitForFunction(() => typeof window.__completeRecaptcha === 'function');
    await page.evaluate(() => window.__completeRecaptcha('captcha-test-token'));
    await page.click('button[type="submit"]');

    await expect(page).toHaveURL('http://127.0.0.1:3000/', { timeout: 10000 });
    await expect.poll(() => [refreshRequests, userRequests, progressRequests]).toEqual([2, 2, 2]);
    expect(await page.evaluate(() => window.localStorage.length)).toBe(0);
  });

  test('bloqueia login quando o reCAPTCHA não é confirmado e reseta após erro da API', async ({ page }) => {
    let loginAttempts = 0;
    await page.route('**/api/auth/login', async (route) => {
      loginAttempts += 1;
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'E-mail ou senha inválidos.' }),
      });
    });

    await page.goto('/login', { waitUntil: 'networkidle' });
    await page.fill('#email', 'aluno@questify.com');
    await page.fill('#password', 'SenhaForte@123');
    await page.click('button[type="submit"]');

    await expect(page.getByText('Confirme que você não é um robô.')).toBeVisible();
    expect(loginAttempts).toBe(0);

    await page.getByTestId('mock-recaptcha-checkbox').click();
    await expect(page.getByTestId('mock-recaptcha-checkbox')).toHaveAttribute('data-checked', 'true');
    await page.click('button[type="submit"]');

    await expect(page.getByText('E-mail ou senha inválidos.')).toBeVisible();
    expect(loginAttempts).toBe(1);
    const resetCount = await page.evaluate(() => window.__recaptchaResetCount);
    expect(resetCount).toBeGreaterThanOrEqual(1);
    await expect(page.getByTestId('mock-recaptcha-checkbox')).not.toHaveAttribute('data-checked', 'true');
  });

  test('bloqueia cadastro quando a senha não cumpre os requisitos de segurança', async ({ page }) => {
    await page.goto('/register', { waitUntil: 'networkidle' });
    await expect(page.locator('#cadastro-titulo')).toHaveText('Criar conta');

    await page.fill('#name', 'Estudante Teste');
    await page.fill('#email', 'novo@questify.com');
    await page.fill('#password', '12345678');
    await page.fill('#confirm-password', '12345678');
    await page.click('button[type="submit"]');

    await expect(page.getByText('A senha deve cumprir todos os requisitos de segurança indicados.')).toBeVisible();
  });

  test('cria conta com sucesso e redireciona para a tela de login', async ({ page }) => {
    let registerPayload = null;
    await page.route('**/api/auth/register', async (route) => {
      registerPayload = route.request().postDataJSON();
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 10,
          name: 'Estudante Novo',
          email: 'novo@questify.com',
        }),
      });
    });

    await page.goto('/register', { waitUntil: 'networkidle' });
    await page.fill('#name', 'Estudante Novo');
    await page.fill('#email', 'novo@questify.com');
    await page.fill('#password', 'SenhaForte@123');
    await page.fill('#confirm-password', 'SenhaForte@123');
    await page.getByTestId('mock-recaptcha-checkbox').click();
    await page.click('button[type="submit"]');

    await expect(page.getByText('Conta criada com sucesso! Redirecionando...')).toBeVisible();
    expect(registerPayload).toEqual({
      name: 'Estudante Novo',
      email: 'novo@questify.com',
      password: 'SenhaForte@123',
      captchaToken: 'e2e-captcha-token',
    });
    await expect(page).toHaveURL('http://127.0.0.1:3000/login', { timeout: 10000 });
  });

  test('bloqueia cadastro quando o reCAPTCHA não é confirmado', async ({ page }) => {
    let registerCalls = 0;
    await page.route('**/api/auth/register', async (route) => {
      registerCalls += 1;
      await route.fulfill({ status: 201, contentType: 'application/json', body: '{}' });
    });

    await page.goto('/register', { waitUntil: 'networkidle' });
    await page.fill('#name', 'Estudante Novo');
    await page.fill('#email', 'novo@questify.com');
    await page.fill('#password', 'SenhaForte@123');
    await page.fill('#confirm-password', 'SenhaForte@123');
    await page.click('button[type="submit"]');

    await expect(page.getByText('Confirme que você não é um robô.')).toBeVisible();
    expect(registerCalls).toBe(0);
  });

  test('bloqueia cadastro quando as senhas não coincidem', async ({ page }) => {
    await page.goto('/register', { waitUntil: 'networkidle' });
    await page.fill('#name', 'Estudante Teste');
    await page.fill('#email', 'novo@questify.com');
    await page.fill('#password', 'SenhaForte@123');
    await page.fill('#confirm-password', 'SenhaForte@124');
    await page.click('button[type="submit"]');

    await expect(page.getByText('As senhas não coincidem.')).toBeVisible();
  });

  test('conclui login com Google via Better Auth callback e exchange', async ({ page }) => {
    await page.route('**/api/**', async (route) => {
      const url = route.request().url();
      if (url.endsWith('/api/auth/sign-in/social')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            url: 'http://127.0.0.1:3000/auth/callback',
            redirect: true,
          }),
        });
        return;
      }
      if (url.endsWith('/api/auth/exchange')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            accessToken: 'google-e2e-token',
            refreshToken: 'google-e2e-refresh-token',
            user: { id: 2, name: 'Estudante Google', email: 'google@questify.com', role: 'aluno' },
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ id: 2, name: 'Estudante Google', email: 'google@questify.com' }),
      });
    });

    await page.goto('/login', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Entrar com Google' }).click();

    await expect(page).toHaveURL('http://127.0.0.1:3000/', { timeout: 15000 });
    const accessToken = await page.evaluate(() => window.localStorage.getItem('questify_access_token'));
    expect(accessToken).toBe('google-e2e-token');
  });

  test('exibe erro claro quando o callback do Google retorna cancelamento', async ({ page }) => {
    await page.goto('/auth/callback?error=access_denied', { waitUntil: 'networkidle' });
    await expect(page.getByText('Login com Google cancelado ou não autorizado.')).toBeVisible();
    await page.click('text=Voltar ao login');
    await expect(page).toHaveURL('http://127.0.0.1:3000/login', { timeout: 10000 });
  });

  test('abre Recuperar senha a partir do login e volta ao login', async ({ page }) => {
    await page.goto('/login', { waitUntil: 'networkidle' });
    await page.click('text=Esqueci minha senha');
    await expect(page).toHaveURL('http://127.0.0.1:3000/esqueci-senha');
    await expect(page.locator('#recuperar-titulo')).toHaveText('Recuperar senha');

    await page.fill('#email-alternativo', 'aluno@questify.com');
    await page.click('button[type="submit"]');
    await expect(page.getByText('A recuperação de senha ainda não está disponível.', { exact: false })).toBeVisible();

    await page.click('text=Voltar ao login');
    await expect(page).toHaveURL('http://127.0.0.1:3000/login');
  });
});
