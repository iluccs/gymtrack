import { expect, test, type Page } from '@playwright/test';
import { NOW, importFicha, seedHistory } from './seed';

// Screenshots das telas principais (antes/depois do redesign) e checagem de overflow horizontal.
// SHOT_LABEL=before|after define a pasta de saída; SHOT_WIDTHS limita as larguras.
const LABEL = process.env.SHOT_LABEL ?? 'after';
const WIDTHS = (process.env.SHOT_WIDTHS ?? '390').split(',').map(Number);
const OUT = `docs/redesign/${LABEL}`;

async function noHorizontalOverflow(page: Page, where: string) {
  const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(o.sw, `overflow horizontal em ${where}`).toBeLessThanOrEqual(o.cw);
}

for (const w of WIDTHS) {
  test(`telas principais @${w}px`, async ({ page, browserName }) => {
    const tag = `${browserName === 'webkit' ? 'webkit-' : ''}${w}`;
    await page.setViewportSize({ width: w, height: w >= 768 ? 900 : 844 });
    await page.clock.setFixedTime(NOW);
    await page.goto('/#inicio');
    await importFicha(page);
    await seedHistory(page);
    const shot = async (name: string, fullPage = true) => {
      await page.waitForTimeout(250);
      await noHorizontalOverflow(page, `${name} @${w}`);
      await page.screenshot({ path: `${OUT}/${tag}-${name}.png`, fullPage });
    };

    await page.goto('/#inicio');
    await expect(page.getByTestId('workout-name')).toBeVisible();
    await shot('01-hoje');

    // Execução do exercício (segundo exercício do treino em andamento)
    const name = 'Puxada alta aberta';
    const target = page.getByTestId('exercise-card').filter({ hasText: name }).getByText(name, { exact: true });
    if (await target.count()) {
      await target.first().click();
      await page.waitForTimeout(300);
      await shot('02-exercicio', false);
      const c2 = page.getByRole('checkbox', { name: 'Concluir série 2' });
      if (await c2.count()) {
        await c2.first().click();
        await page.waitForTimeout(400);
        await shot('03-descanso', false);
        await c2.first().click(); // desfaz
        await page.getByLabel('Fechar cronômetro').click();
      }
      await page.reload();
    }

    await page.goto('/#treinos');
    await shot('04-treinos');
    await page.goto('/#historico');
    await shot('05-historico');
    await page.goto('/#evolucao');
    await expect(page.locator('.recharts-surface').first()).toBeVisible();
    await shot('06-evolucao');
    await page.goto('/#ajustes');
    await shot('07-ajustes');
    await page.goto('/#treinos');
    await page.getByTestId('open-import').click();
    await shot('08-importar', false);
    await page.keyboard.press('Escape');

    // Tema claro
    await page.goto('/#ajustes');
    await page.getByRole('radio', { name: 'Claro' }).click();
    await page.goto('/#inicio');
    await expect(page.getByTestId('workout-name')).toBeVisible();
    await shot('09-hoje-claro');
    await page.getByTestId('start-workout').click();
    await shot('10-exercicio-claro', false);
  });
}
