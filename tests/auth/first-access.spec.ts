import { expect, test, type Page } from '@playwright/test';

const API = 'https://mock.supabase.test';
const TEMP = 'provisoria1';

type MockUser = { id: string; aud: string; role: string; email: string; app_metadata: object; user_metadata: Record<string, unknown>; created_at: string };

function fakeJwt(sub: string) {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;
}

/** Simula o Supabase Auth + REST. Devolve o registro das chamadas de troca de senha. */
async function mockSupabase(page: Page, metadata: Record<string, unknown>, tokenMetadata?: Record<string, unknown>) {
  const user: MockUser = { id: '11111111-2222-3333-4444-555555555555', aud: 'authenticated', role: 'authenticated', email: 'pessoa@exemplo.test', app_metadata: { provider: 'email' }, user_metadata: { ...metadata }, created_at: new Date().toISOString() };
  let current = TEMP;
  const updates: { password?: string; data?: Record<string, unknown> }[] = [];
  await page.route(`${API}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (status: number, body: unknown) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/auth/v1/token') {
      const body = req.postDataJSON() as { password?: string };
      if (url.searchParams.get('grant_type') === 'password' && body.password !== current) return json(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      return json(200, { access_token: fakeJwt(user.id), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'refresh', user: tokenMetadata ? { ...user, user_metadata: tokenMetadata } : user });
    }
    if (url.pathname === '/auth/v1/user' && req.method() === 'GET') return json(200, user);
    if (url.pathname === '/auth/v1/user' && req.method() === 'PUT') {
      const body = req.postDataJSON() as { password?: string; data?: Record<string, unknown> };
      updates.push(body);
      if (body.password === current) return json(422, { code: 422, error_code: 'same_password', msg: 'New password should be different from the old password.' });
      if (body.password) current = body.password;
      if (body.data) user.user_metadata = { ...user.user_metadata, ...body.data };
      return json(200, user);
    }
    if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204 });
    if (url.pathname.startsWith('/rest/v1/')) return json(req.method() === 'GET' ? 200 : 201, []);
    return json(404, {});
  });
  return { updates, password: () => current };
}

async function login(page: Page, password: string) {
  await page.goto('/');
  await page.getByLabel('E-mail').fill('pessoa@exemplo.test');
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

test('primeiro acesso: obriga a trocar a senha provisória e depois libera o app', async ({ page }) => {
  const mock = await mockSupabase(page, {});
  await login(page, TEMP);

  const screen = page.getByTestId('first-access');
  await expect(screen).toBeVisible();
  await expect(screen.getByRole('heading', { name: 'Crie sua senha' })).toBeVisible();
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await page.screenshot({ path: 'docs/redesign/after/390-11-primeiro-acesso.png' });

  const novo = page.getByLabel('Nova senha');
  const conf = page.getByLabel('Confirmar senha');
  const salvar = page.getByRole('button', { name: 'Salvar e continuar' });

  await novo.fill('curta');
  await conf.fill('curta');
  await salvar.click();
  await expect(page.getByRole('alert')).toHaveText(/pelo menos 8/);

  await novo.fill('minhasenha123');
  await conf.fill('outrasenha123');
  await salvar.click();
  await expect(page.getByRole('alert')).toHaveText(/não conferem/);
  expect(mock.updates).toHaveLength(0);

  await novo.fill(TEMP);
  await conf.fill(TEMP);
  await salvar.click();
  await expect(page.getByRole('alert')).toHaveText(/diferente da atual/);
  await expect(screen).toBeVisible();

  await novo.fill('minhasenha123');
  await conf.fill('minhasenha123');
  await salvar.click();
  await expect(page.getByRole('button', { name: 'Hoje' })).toBeVisible();
  await expect(screen).toHaveCount(0);
  expect(mock.updates.at(-1)).toMatchObject({ password: 'minhasenha123', data: { password_set: true } });

  // Recarregar não volta para o primeiro acesso.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Hoje' })).toBeVisible();
  await expect(page.getByTestId('first-access')).toHaveCount(0);
});

test('conta com senha já definida entra direto e troca a senha em Ajustes', async ({ page }) => {
  const mock = await mockSupabase(page, { password_set: true });
  await login(page, TEMP);
  await expect(page.getByRole('button', { name: 'Hoje' })).toBeVisible();
  await expect(page.getByTestId('first-access')).toHaveCount(0);

  await page.getByRole('button', { name: 'Ajustes', exact: true }).click();
  await page.getByRole('button', { name: 'Alterar senha' }).click();
  const sheet = page.getByRole('dialog', { name: 'Alterar senha' });
  await expect(sheet).toBeVisible();
  await page.waitForTimeout(400); // fim da animação da folha
  await page.screenshot({ path: 'docs/redesign/after/390-12-alterar-senha.png' });
  await sheet.getByLabel('Nova senha').fill('trocada12345');
  await sheet.getByLabel('Confirmar senha').fill('trocada12345');
  await sheet.getByRole('button', { name: 'Salvar nova senha' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText('Senha alterada');
  expect(mock.password()).toBe('trocada12345');
});

test('"Sair" no primeiro acesso volta para o login', async ({ page }) => {
  await mockSupabase(page, {});
  await login(page, TEMP);
  await expect(page.getByTestId('first-access')).toBeVisible();
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible();
});

test('sessão com dados antigos não pede senha se o servidor já marcou a conta', async ({ page }) => {
  await mockSupabase(page, { password_set: true }, {});
  await login(page, TEMP);
  await expect(page.getByRole('button', { name: 'Hoje' })).toBeVisible();
  await expect(page.getByTestId('first-access')).toHaveCount(0);
});
