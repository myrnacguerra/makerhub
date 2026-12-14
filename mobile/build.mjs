// Builds the app into www/ (what Capacitor puts inside the iPhone/Android app).
// node build.mjs          → build once
// node build.mjs --serve  → build and serve at http://localhost:5173 for testing
//                           (add ?dev=1 to the address to test Pro without a store)
import * as esbuild from 'esbuild';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { iconSVG } from '../public/logo.js';

const out = 'www';
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync('src/index.html', `${out}/index.html`);
cpSync('src/app.css', `${out}/app.css`);
writeFileSync(`${out}/icon.svg`, iconSVG());

const options = {
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'esm',
  target: ['safari15', 'chrome100'],
  outfile: `${out}/app.js`,
  minify: !process.argv.includes('--serve'),
  sourcemap: process.argv.includes('--serve'),
  logLevel: 'info',
};

if (process.argv.includes('--serve')) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  const { port } = await ctx.serve({ servedir: out, port: 5173 });
  console.log(`Open http://localhost:${port}/?dev=1`);
} else {
  await esbuild.build(options);
}
