import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Critérios de aceitação do RepLog (modo local, sem Supabase).
const FICHA = readFileSync(new URL('../fixtures/ficha-exemplo.txt', import.meta.url), 'utf8');
const W_A = 'Treino A - Segunda-feira - Peito E Tríceps';
const MONDAY = new Date('2026-12-14T12:00:00-03:00');
const NEXT_MONDAY = new Date('2026-12-21T12:00:00-03:00');

const card = (page: Page, name: string) => page.getByTestId('exercise-card').filter({ hasText: name }).getByText(name, { exact: true });

async function openHome(page: Page) {
  await page.goto('/#inicio');
  await expect(page.getByText(/^Olá/)).toBeVisible();
}

test.describe.serial('RepLog — fluxo completo', () => {
  let context: BrowserContext;
  let page: Page;
  test.beforeAll(async ({ browser }) => {
    context = await browser.newContext({ baseURL: 'http://localhost:4173', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', acceptDownloads: true });
    page = await context.newPage();
  });
  test.afterAll(async () => context.close());
  test('1–12: importar, treinar, finalizar, persistir, histórico, nova semana, editar ficha', async () => {
    await page.clock.setFixedTime(MONDAY);
    await openHome(page);
    await expect(page.getByText('Nenhuma ficha cadastrada')).toBeVisible();

    // Perfil começa em branco e é preenchido no primeiro uso
    await expect(page.getByRole('heading', { name: 'Olá!' })).toBeVisible();
    await page.getByRole('button', { name: 'Preencher perfil' }).click();
    await page.locator('input.field').first().fill('Lucas');
    await page.getByLabel('Altura').fill('176');
    await page.getByLabel('Peso', { exact: true }).fill('70');
    await page.getByPlaceholder('Ex.: Peito, Glúteos').fill('Peito, Glúteos');
    await page.getByRole('button', { name: 'Salvar' }).click();
    await expect(page.getByRole('heading', { name: 'Olá, Lucas' })).toBeVisible();
    await expect(page.getByTestId('profile-setup')).toHaveCount(0);

    // 1. Importar ficha (texto colado) com prévia editável
    await page.goto('/#treinos');
    await page.getByTestId('open-import').click();
    await page.getByTestId('import-paste').fill(FICHA);
    await page.getByTestId('parse-paste').click();
    await expect(page.getByTestId('import-preview')).toBeVisible();
    await expect(page.getByText(W_A, { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/com informações a completar/)).toBeVisible();
    await page.getByTestId('confirm-import').click();
    await expect(page.getByText('Ficha atual', { exact: true }).first()).toBeVisible();

    // 2. Treino do dia identificado automaticamente (segunda → Treino A)
    await page.getByRole('button', { name: 'Início' }).click();
    await expect(page.getByTestId('workout-name')).toContainText('Treino A');
    await expect(page.getByTestId('done-count')).toHaveText('0/7');

    // 3–5. Cargas diferentes por série, marcar séries, exercício concluído automaticamente
    await card(page, 'Supino reto com barra').click();
    const loads: [string, string][] = [['40', '10'], ['45', '8'], ['45', '8']];
    for (let i = 0; i < 3; i++) {
      await page.getByLabel(`Carga série ${i + 1}`).fill(loads[i][0]);
      await page.getByLabel(`Repetições série ${i + 1}`).fill(loads[i][1]);
      await page.getByRole('checkbox', { name: `Concluir série ${i + 1}` }).click();
    }
    await expect(page.getByRole('checkbox', { name: 'Concluir Supino reto com barra' })).toHaveAttribute('aria-checked', 'true');
    // 6. Barra de progresso diária
    await expect(page.getByTestId('done-count')).toHaveText('1/7');
    await expect(page.getByTestId('day-pct')).toHaveText('14%');
    // Cronômetro de descanso iniciou
    await expect(page.getByTestId('rest-timer')).toBeVisible();
    await page.getByLabel('Fechar cronômetro').click();

    // Carga decimal no próximo exercício (aberto automaticamente ao concluir o anterior)
    await page.getByLabel('Carga série 1').fill('12,5');
    await page.getByLabel('Repetições série 1').fill('10');
    await page.getByRole('checkbox', { name: 'Concluir série 1' }).click();
    await page.getByLabel('Fechar cronômetro').click();

    // 8–9. Fechar/reabrir sem perder dados e retomar treino incompleto
    await page.reload();
    await expect(page.getByTestId('done-count')).toHaveText('1/7');
    await card(page, 'Supino inclinado com halteres').click();
    await expect(page.getByLabel('Carga série 1')).toHaveValue('12,5');
    await expect(page.getByRole('checkbox', { name: 'Concluir série 1' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.locator('[data-status="progress"]')).toHaveCount(1);

    // Marcar os demais exercícios manualmente (sem inventar cargas)
    for (const n of ['Supino inclinado com halteres', 'Crucifixo na máquina', 'Tríceps pulley com corda', 'Tríceps francês unilateral', 'Abdominal supra', 'Prancha']) {
      await page.getByRole('checkbox', { name: `Concluir ${n}` }).click();
    }
    await expect(page.getByTestId('done-count')).toHaveText('7/7');

    // 7. Finalizar e marcar o dia na semana
    await page.getByTestId('finish').click();
    await expect(page.getByTestId('summary')).toBeVisible();
    await page.getByRole('button', { name: 'Fechar' }).last().click();
    await expect(page.getByTestId('week-count')).toHaveText('1/5');
    await expect(page.getByRole('button', { name: 'SEG 14' })).toHaveAttribute('data-status', 'done');

    // 10. Histórico de cargas
    await page.getByRole('button', { name: 'Histórico' }).click();
    await expect(page.getByText(W_A, { exact: true }).first()).toBeVisible();
    await page.getByPlaceholder('Buscar exercício').fill('supino reto');
    await page.getByRole('button', { name: /Supino reto com barra/ }).last().click();
    await expect(page.getByText('45 kg').first()).toBeVisible();
    await page.getByLabel('Fechar').click();

    // 12. Editar ficha sem afetar histórico
    await page.getByRole('button', { name: 'Treinos' }).click();
    await page.getByText(W_A, { exact: true }).first().click();
    await page.getByText('Crucifixo na máquina').click();
    await page.getByLabel('Nome do exercício').fill('Peck deck');
    await page.getByTestId('save-workout').click();
    await page.getByRole('button', { name: 'Histórico' }).click();
    await expect(page.getByRole('button', { name: 'Crucifixo na máquina', exact: true })).toBeVisible();
    await expect(page.getByText('Peck deck')).toHaveCount(0);

    // 11. Nova semana sem apagar registros
    await page.clock.setFixedTime(NEXT_MONDAY);
    await openHome(page);
    await expect(page.getByTestId('week-count')).toHaveText('0/5');
    await expect(page.getByText('Peck deck')).toBeVisible();
    // Pré-preenchimento com a sessão anterior e última carga
    await expect(page.getByText(/Última: 45 kg × 8/)).toBeVisible();
    await page.getByLabel('Semana anterior').click();
    await expect(page.getByTestId('week-count')).toHaveText('1/5');
  });

  test('13: registrar treino offline', async () => {
    await page.clock.setFixedTime(NEXT_MONDAY);
    await openHome(page);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload(); // garante que o SW controla a página
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByTestId('workout-name')).toContainText('Treino A');
    await card(page, 'Supino reto com barra').click();
    await expect(page.getByLabel('Carga série 1')).toHaveValue('40');
    await page.getByLabel('Carga série 1').fill('42,5');
    await page.getByRole('checkbox', { name: 'Concluir série 1' }).click();
    await page.reload();
    await card(page, 'Supino reto com barra').click();
    await expect(page.getByLabel('Carga série 1')).toHaveValue('42,5');
    await context.setOffline(false);
  });

  test('15: exportar e restaurar backup', async () => {
    await page.clock.setFixedTime(NEXT_MONDAY);
    await page.goto('/#ajustes');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-backup').click()]);
    const path = await dl.path();
    const json = JSON.parse(readFileSync(path!, 'utf8'));
    expect(json.app).toBe('RepLog');
    expect(json.data.sessions.length).toBe(2);

    // apaga todo o armazenamento local
    await page.evaluate(async () => {
      await new Promise((r) => {
        const req = indexedDB.deleteDatabase('replog');
        req.onsuccess = req.onerror = req.onblocked = () => r(null);
      });
    });
    await page.reload();
    await page.goto('/#inicio');
    await expect(page.getByText('Nenhuma ficha cadastrada')).toBeVisible();

    await page.goto('/#ajustes');
    await page.getByTestId('restore-file').setInputFiles(path!);
    await page.getByRole('button', { name: 'Restaurar', exact: true }).click();
    await expect(page.getByText('Backup restaurado')).toBeVisible();
    await page.goto('/#inicio');
    await expect(page.getByTestId('workout-name')).toContainText('Treino A');
    await page.getByLabel('Semana anterior').click();
    await expect(page.getByTestId('week-count')).toHaveText('1/5');
  });

  test('Evolução renderiza gráficos', async () => {
    await page.clock.setFixedTime(NEXT_MONDAY);
    await page.goto('/#evolucao');
    await page.getByRole('button', { name: 'Tudo' }).click();
    await expect(page.getByText('Carga por exercício')).toBeVisible();
    await expect(page.locator('.recharts-surface').first()).toBeVisible();
    await page.screenshot({ path: 'test-results/evolucao.png', fullPage: true });
  });
});
