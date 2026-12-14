import { defineConfig, devices } from '@playwright/test';

// Testes visuais (screenshots + overflow) em Chromium e, opcionalmente, WebKit.
// Uso: SHOT_LABEL=after SHOT_WIDTHS=320,375,390 npx playwright test -c playwright.visual.config.ts
export default defineConfig({
  testDir: 'tests/visual',
  timeout: 120_000,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4173',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    deviceScaleFactor: 2,
    hasTouch: true,
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', isMobile: true, launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {} } },
    { name: 'webkit', use: { ...devices['iPhone 15'], viewport: undefined } },
  ],
  webServer: {
    command: 'npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
