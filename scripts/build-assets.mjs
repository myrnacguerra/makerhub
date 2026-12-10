// Writes the logo files to public/assets (SVG + PNG). PNGs need Playwright.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { iconSVG, wordmarkSVG, lockupSVG, YELLOW, BLACK } from '../public/logo.js';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'assets');
fs.mkdirSync(out, { recursive: true });

const svgs = {
  'logo-icon.svg': iconSVG(),
  'logo-wordmark-black.svg': wordmarkSVG(BLACK),
  'logo-wordmark-white.svg': wordmarkSVG('#FFFFFF'),
  'logo-lockup-light.svg': lockupSVG('light'),
  'logo-lockup-dark.svg': lockupSVG('dark'),
};
for (const [name, svg] of Object.entries(svgs)) fs.writeFileSync(path.join(out, name), svg + '\n');

const pngs = [
  ['apple-touch-icon.png', iconSVG({ rounded: false }), 180, 180, 'transparent'],
  ['icon-192.png', iconSVG({ rounded: false }), 192, 192, 'transparent'],
  ['icon-512.png', iconSVG({ rounded: false }), 512, 512, 'transparent'],
  ['logo-icon-1024.png', iconSVG(), 1024, 1024, 'transparent'],
  ['logo-lockup-light.png', lockupSVG('light'), 1800, 400, '#FFFFFF'],
  ['logo-lockup-dark.png', lockupSVG('dark'), 1800, 400, BLACK],
];

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { console.log('Playwright not found: SVGs written, PNGs skipped.'); process.exit(0); }
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, svg, w, h, bg] of pngs) {
  await page.setViewportSize({ width: w, height: h });
  const pad = name.startsWith('logo-lockup') ? Math.round(h * 0.18) : 0;
  await page.setContent(`<html><body style="margin:0;background:${bg};display:flex;align-items:center;justify-content:center;width:${w}px;height:${h}px">
    <div style="width:${w - pad * 2}px;height:${h - pad * 2}px">${svg.replace('<svg ', '<svg style="width:100%;height:100%" ')}</div></body></html>`);
  await page.screenshot({ path: path.join(out, name), omitBackground: bg === 'transparent' });
}
await browser.close();
console.log('Logo assets written to', out, '— accent', YELLOW);
