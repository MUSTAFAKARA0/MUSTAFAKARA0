// Kontrast / DOM / hedef boyutu / dış istek / JS hatası denetimi. Kullanım: node check.mjs
import { createRequire } from 'node:module';
import { statSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire('/tmp/claude-0/-home-user/48e43739-6317-5eed-b749-e96e3ba27b05/scratchpad/refocus/elvankent-gayrimenkul/package.json');
const { chromium } = require('playwright');
const dir = dirname(fileURLToPath(import.meta.url));
const pages = ['konsol', 'organizasyonlar', 'organizasyon-detay', 'talepler', 'kayitlar'];
const js = ['data.js', 'konsol.js'].reduce((a, f) => a + statSync(join(dir, f)).size, 0);
console.log(`JS toplam ${js} bayt (sınır 30720) ${js <= 30720 ? 'OK' : 'AŞIM'}`);
const b = await chromium.launch();
let fail = 0;
for (const theme of ['light', 'dark']) for (const w of [1440, 390]) {
  const ctx = await b.newContext({ viewport: { width: w, height: 900 }, reducedMotion: 'reduce' });
  await ctx.addInitScript((t) => { try { localStorage.setItem('karays-theme', t); } catch (e) {} }, theme);
  const p = await ctx.newPage();
  const errs = [], ext = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  p.on('request', (r) => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:')) ext.push(r.url()); });
  for (const n of pages) {
    await p.goto('file://' + join(dir, n + '.html'));
    await p.waitForTimeout(250);
    const r = await p.evaluate(() => {
      const lum = (c) => { const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
      const parse = (s) => { const m = s.match(/rgba?\(([^)]+)\)|color\(srgb ([^)]+)\)/); if (!m) return null; if (m[2]) { const v = m[2].split(/[ /]+/).map(Number); return [v[0] * 255, v[1] * 255, v[2] * 255, v[3] ?? 1]; } const v = m[1].split(',').map(Number); return [v[0], v[1], v[2], v[3] ?? 1]; };
      const bgOf = (el) => { let acc = [255, 255, 255]; const chain = []; for (let e = el; e; e = e.parentElement) chain.push(e); let base = null; for (const e of chain) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c[3] > 0) { if (c[3] >= .99) { base = c; break; } chain.cl = (chain.cl || []).concat([c]); } } base = base || [255, 255, 255, 1]; let col = base.slice(0, 3); (chain.cl || []).reverse().forEach((c) => { col = col.map((v, i) => v * (1 - c[3]) + c[i] * c[3]); }); return col; };
      const bad = [], small = [];
      const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05; };
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const seen = new Set();
      while (walker.nextNode()) {
        const t = walker.currentNode; if (!t.textContent.trim()) continue; const e = t.parentElement; if (seen.has(e) || !vis(e) || e.closest('.sr,[hidden],script,style,.state')) continue; seen.add(e);
        const s = getComputedStyle(e); const fg = parse(s.color); if (!fg) continue;
        const bg = bgOf(e); const a = fg[3]; const f = fg.slice(0, 3).map((v, i) => v * a + bg[i] * (1 - a));
        const L1 = lum(f), L2 = lum(bg), ratio = (Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05);
        const size = parseFloat(s.fontSize), large = size >= 24 || (size >= 18.66 && +s.fontWeight >= 700);
        if (ratio < (large ? 3 : 4.5)) bad.push(`${e.tagName}.${e.className} "${t.textContent.trim().slice(0, 28)}" ${ratio.toFixed(2)}`);
      }
      document.querySelectorAll('a[href],button,input,select,textarea,summary').forEach((e) => {
        if (!vis(e) || e.closest('.sr,[hidden],.state,.side:not(.on)') && !e.closest('.side')) return; if (e.closest('.state') || e.closest('[hidden]')) return;
        const r = e.getBoundingClientRect(); if (e.matches('.skip') || e.classList.contains('sr')) return; const side = e.closest('.side'); if (side && getComputedStyle(side).visibility === 'hidden') return;
        if (r.height < 43.5 || r.width < 43.5) small.push(`${e.tagName}.${e.className} ${Math.round(r.width)}x${Math.round(r.height)} "${(e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 20)}"`);
      });
      const h1 = [...document.querySelectorAll('h1')].filter(vis).length;
      const imgNoAlt = [...document.images].filter((i) => !i.hasAttribute('alt')).length;
      return { bad, small, h1, imgNoAlt, ov: document.documentElement.scrollWidth - innerWidth };
    });
    const ok = !r.bad.length && !r.small.length && r.h1 === 1 && !r.imgNoAlt && r.ov <= 0;
    if (!ok) fail++;
    console.log(`${theme} ${w} ${n}: kontrast<AA=${r.bad.length} hedef<44=${r.small.length} h1=${r.h1} altsız=${r.imgNoAlt} taşma=${r.ov}`);
    r.bad.slice(0, 6).forEach((x) => console.log('   K', x)); r.small.slice(0, 6).forEach((x) => console.log('   H', x));
  }
  console.log(`  ${theme} ${w}: JS hata=${errs.length} dış istek=${ext.length}`, errs.slice(0, 3), ext.slice(0, 3)); if (errs.length || ext.length) fail++;
  await ctx.close();
}
await b.close();
console.log(fail ? 'BAŞARISIZ ' + fail : 'TÜMÜ GEÇTİ');
