import { test, expect } from '@playwright/test';

// Credenciais vêm de variáveis de ambiente (nunca escreva a senha aqui).
const EMAIL = process.env.E2E_USER_EMAIL;
const PASSWORD = process.env.E2E_USER_PASSWORD;

// Modo apresentação (opcionais, em milissegundos):
//   SLOWMO = atraso entre cada ação (clique, digitação)   ex.: $env:SLOWMO="1200"
//   PAUSA  = pausa entre as etapas, pra você explicar     ex.: $env:PAUSA="4000"
const SLOWMO = Number(process.env.SLOWMO || 0);
const PAUSA = Number(process.env.PAUSA || 0);
test.use({ launchOptions: { slowMo: SLOWMO } });

// "1.234 Gold" -> 1234
const lerGold = (texto) => Number(texto.replace(/[^\d]/g, ''));

test.describe('E2E real: login → quest → Gold → loja', () => {
  test.skip(!EMAIL || !PASSWORD, 'Defina E2E_USER_EMAIL e E2E_USER_PASSWORD');

  test('conclui uma quest, ganha Gold e resgata uma recompensa', async ({ page }) => {
    test.setTimeout(SLOWMO || PAUSA ? 300_000 : 60_000);
    const saldo = page.getByLabel('Seu saldo de Gold').locator('strong');
    const pausa = () => (PAUSA ? page.waitForTimeout(PAUSA) : Promise.resolve());

    // Registro pra diagnosticar falhas de login: chamadas à API e erros do navegador
    const apiLog = [];
    const erros = [];
    page.on('response', (r) => {
      if (r.url().includes('/api/')) apiLog.push(`${r.status()} ${r.request().method()} ${r.url()}`);
    });
    page.on('requestfailed', (r) => erros.push(`requisição falhou: ${r.url()} (${r.failure()?.errorText})`));
    page.on('pageerror', (e) => erros.push(`erro na página: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') erros.push(`console: ${m.text()}`);
    });

    // 1. Login real (sem mocks)
    await page.goto('/login', { waitUntil: 'networkidle' });
    await pausa();
    await page.fill('#email', EMAIL);
    await page.fill('#password', PASSWORD);
    await page.click('button[type="submit"]');
    await page
      .waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 })
      .catch(async () => {
        const tela = (await page.locator('body').innerText()).slice(0, 600);
        throw new Error(
          [
            'Login não passou.',
            `URL: ${page.url()}`,
            `API: ${apiLog.join(' || ') || '(nenhuma chamada)'}`,
            `Erros do navegador: ${erros.join(' || ') || '(nenhum)'}`,
            `Tela: ${tela}`,
          ].join('\n'),
        );
      });
    const token = await page.evaluate(() => localStorage.getItem('questify_access_token'));
    expect(token).toBeTruthy();
    await pausa();

    // 2. Saldo inicial de Gold (lido na loja)
    await page.goto('/loja');
    await expect(saldo).toHaveText(/\d.*Gold/, { timeout: 15_000 });
    const saldoInicial = lerGold(await saldo.innerText());
    await pausa();

    // 3. Concluir a primeira quest disponível (ignora as bloqueadas, tipo guilda aguardando validação)
    await page.goto('/quests');
    const concluir = page.locator('button:not([disabled])', { hasText: /^Concluir$/ }).first();
    await expect(concluir, 'nenhuma quest pendente pra concluir').toBeVisible({ timeout: 15_000 });
    await pausa();
    await concluir.click();

    const resultado = page.getByRole('status').filter({ hasText: /Gold/ });
    await expect(resultado).toBeVisible();
    const match = (await resultado.innerText()).match(/\+(\d+) XP\D+\+(\d+) Gold/);
    expect(match, 'mensagem de +XP / +Gold não apareceu').not.toBeNull();
    const goldGanho = Number(match[2]);
    expect(goldGanho).toBeGreaterThan(0);
    await pausa();

    // 4. Loja: o saldo tem que ter subido exatamente o Gold ganho
    await page.goto('/loja');
    const saldoEsperado = saldoInicial + goldGanho;
    await expect
      .poll(async () => lerGold(await saldo.innerText()), { timeout: 15_000 })
      .toBe(saldoEsperado);
    await pausa();

    // 5. Resgatar a primeira recompensa que dá pra comprar
    const card = page
      .locator('article')
      .filter({ has: page.locator('button:not([disabled])', { hasText: /^Resgatar$/ }) })
      .first();
    await expect(card, 'nenhuma recompensa disponível pra resgatar').toBeVisible();
    const nome = (await card.locator('h3').innerText()).trim();
    await card.getByRole('button', { name: 'Resgatar', exact: true }).click();

    const dialogo = page.getByRole('dialog');
    await expect(dialogo).toBeVisible();
    await pausa();
    await dialogo.getByRole('button', { name: 'Confirmar resgate' }).click();
    await expect(dialogo.getByRole('heading', { name: 'Recompensa resgatada!' })).toBeVisible();
    await pausa();
    await dialogo.getByRole('button', { name: 'Voltar à loja' }).click();

    // 6. Conferências finais: aviso, saldo menor e item no histórico de gastos
    await expect(
      page.getByRole('status').filter({ hasText: `${nome} resgatada com sucesso.` }),
    ).toBeVisible();
    await expect
      .poll(async () => lerGold(await saldo.innerText()))
      .toBeLessThan(saldoEsperado);
    await pausa();

    await page.getByRole('button', { name: 'Histórico', exact: true }).click();
    await expect(page.getByRole('listitem').filter({ hasText: nome }).first()).toBeVisible();
    await pausa();
  });
});