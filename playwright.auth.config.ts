import { defineConfig } from '@playwright/test';

// Testes do login/primeiro acesso: build com Supabase "ligado" apontando para um servidor
// simulado (as requisições são interceptadas no teste; nada sai para a internet).
export default defineConfig({
  testDir: 'tests/auth',
  timeout: 60_000,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4174',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'pt-BR',
    serviceWorkers: 'block',
    launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
  },
  webServer: {
    command: 'npx vite build --outDir dist-auth --emptyOutDir && npx vite preview --outDir dist-auth --port 4174 --strictPort',
    url: 'http://localhost:4174',
    reuseExistingServer: false,
    timeout: 120_000,
    env: { VITE_SUPABASE_URL: 'https://mock.supabase.test', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test' },
  },
});
