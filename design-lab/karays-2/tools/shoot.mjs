// Prototip ekran görüntüsü aracı. Kullanım: node tools/shoot.mjs <konsept-klasörü> [genişlikler]
// Örn: node tools/shoot.mjs concept-a-obsidian 1440,390   (varsayılan: 320,390,768,1024,1440,1920)
// Çıktı: <klasör>/shots/<sayfa>-<genişlik>.png (+ -full.png), taşma raporu konsola.
import { createRequire } from 'node:module';
import { readdirSync, mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
const require = createRequire('/tmp/claude-0/-home-user/48e43739-6317-5eed-b749-e96e3ba27b05/scratchpad/refocus/elvankent-gayrimenkul/package.json');
const { chromium } = require('playwright');
const dir = resolve(process.argv[2]);
const widths = (process.argv[3] ?? '320,390,768,1024,1440,1920').split(',').map(Number);
const motion = process.argv[4] ?? 'reduce'; // 'reduce' | 'no-preference'
mkdirSync(join(dir, 'shots'), { recursive: true });
const pages = readdirSync(dir).filter((f) => f.endsWith('.html'));
const b = await chromium.launch();
for (const w of widths) {
  const ctx = await b.newContext({ viewport: { width: w, height: w < 768 ? 844 : 900 }, deviceScaleFactor: 1, reducedMotion: motion });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  for (const f of pages) {
    await p.goto('file://' + join(dir, f), { waitUntil: 'load' });
    // Kaydırma: gözlemci tetiklensin diye sayfayı adım adım gez
    const h = await p.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < h; y += 600) { await p.evaluate((yy) => window.scrollTo(0, yy), y); await p.waitForTimeout(60); }
    await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(400);
    const ov = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const fonts = await p.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family).filter((v, i, a) => a.indexOf(v) === i));
    const name = f.replace('.html', '');
    await p.screenshot({ path: join(dir, 'shots', `${name}-${w}.png`) });
    if (w === 1440 || w === 390) await p.screenshot({ path: join(dir, 'shots', `${name}-${w}-full.png`), fullPage: true });
    console.log(`${name} @${w}: yatay taşma=${ov}px fonts=${fonts.join('|')}${errors.length ? ' HATALAR=' + errors.join(' / ') : ''}`);
    errors.length = 0;
  }
  await ctx.close();
}
await b.close();
