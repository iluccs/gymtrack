// Gera os PNGs da PWA a partir dos SVGs em scripts/, usando o Chromium do Playwright.
// Uso: node scripts/make-icons.mjs   (CHROME_PATH opcional para usar o Chrome instalado)
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const full = readFileSync(`${root}scripts/icon-full.svg`, 'utf8');
const maskable = readFileSync(`${root}scripts/icon-maskable.svg`, 'utf8');

const jobs = [
  { svg: full, size: 180, out: 'public/apple-touch-icon.png' },
  { svg: full, size: 192, out: 'public/pwa-192.png' },
  { svg: full, size: 512, out: 'public/pwa-512.png' },
  { svg: maskable, size: 512, out: 'public/pwa-maskable-512.png' },
];

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const j of jobs) {
  await page.setViewportSize({ width: j.size, height: j.size });
  const svg = j.svg.replace('<svg ', `<svg width="${j.size}" height="${j.size}" `);
  await page.setContent(`<html><body style="margin:0;background:#1B1D21">${svg}</body></html>`);
  // omitBackground: false => PNG opaco, sem cantos transparentes (exigência do iOS).
  await page.screenshot({ path: `${root}${j.out}`, omitBackground: false, clip: { x: 0, y: 0, width: j.size, height: j.size } });
  console.log('ok', j.out);
}
await browser.close();
