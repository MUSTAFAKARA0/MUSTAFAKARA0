// Karşılaştırma görselleri: her konsept için index ve panel, 1440 (üst + 2 kaydırma) ve 390 (üst), webp.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
const require = createRequire('/tmp/claude-0/-home-user/48e43739-6317-5eed-b749-e96e3ba27b05/scratchpad/refocus/elvankent-gayrimenkul/package.json');
const { chromium } = require('playwright');
const [dirArg, outArg] = process.argv.slice(2);
const dir = resolve(dirArg), out = resolve(outArg); mkdirSync(out, { recursive: true });
const b = await chromium.launch();
for (const [w, h, tag] of [[1440, 900, 'd'], [390, 844, 'm']]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  const p = await ctx.newPage();
  for (const page of ['index', 'panel']) {
    await p.goto('file://' + join(dir, page + '.html'), { waitUntil: 'load' });
    await p.waitForTimeout(500);
    const H = await p.evaluate(() => document.documentElement.scrollHeight);
    const stops = page === 'index' && tag === 'd' ? [0, 0.22, 0.45, 0.7] : [0];
    for (const [i, f] of stops.entries()) {
      await p.evaluate((y) => window.scrollTo(0, y), Math.round((H - h) * f));
      await p.waitForTimeout(400);
      await p.screenshot({ path: join(out, `${page}-${tag}-${i}.png`) });
    }
  }
  await ctx.close();
}
await b.close();
