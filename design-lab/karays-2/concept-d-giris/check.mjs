// node check.mjs [shots]  → her sayfa × durum × (ofis: 4 renk) için DOM metin kontrastı, 44 px hedef, taşma, JS hatası, dış istek; "shots" verilirse durum ekran görüntüleri.
import { createRequire } from 'node:module';
import { readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire('/tmp/claude-0/-home-user/48e43739-6317-5eed-b749-e96e3ba27b05/scratchpad/refocus/elvankent-gayrimenkul/package.json');
const { chromium } = require('playwright');
const dir = dirname(fileURLToPath(import.meta.url));
const shots = process.argv[2] === 'shots';
const pages = readdirSync(dir).filter((f) => /^(ofis|platform)-.*\.html$/.test(f));
const b = await chromium.launch();
const out = [];
const bad = [];
let nCheck = 0, minRatio = 99;

const audit = () => {
  const parse = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  const over = (f, bg) => [0, 1, 2].map((i) => f[i] * f[3] + bg[i] * (1 - f[3])).concat(1);
  const lum = (c) => { const k = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2]; };
  const ratio = (a, c) => { const x = lum(a), y = lum(c); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const root = getComputedStyle(document.documentElement);
  const tok = (n) => parse(((v) => { const d = document.createElement('i'); d.style.color = v; document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; })(root.getPropertyValue(n).trim()));
  const res = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (walker.nextNode()) {
    const t = walker.currentNode; if (!t.textContent.trim()) continue;
    const el = t.parentElement; if (seen.has(el)) continue; seen.add(el);
    if (el.closest('[hidden],script,style,.sr,#cfg') || el instanceof SVGElement) continue;
    const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    let fg = parse(cs.color), bgs = null, why = '';
    // zemin: yukarı doğru opak katmana kadar bileşik
    const layers = []; let n = el; let isPanel = false;
    for (; n && n !== document.documentElement; n = n.parentElement) {
      if (n.classList.contains('label') && n.closest('.panel')) { layers.push([tok('--side-bg')]); isPanel = 'x'; break; }
      if (n.classList.contains('panel')) { layers.push([tok('--side-bg')], [tok('--side-bg-2')]); isPanel = 'x'; break; }
      const bc = parse(getComputedStyle(n).backgroundColor);
      if (bc && bc[3] > 0) { layers.push([bc]); if (bc[3] === 1) break; }
    }
    if (!isPanel) {
      const base = [255, 255, 255, 1];
      let bg = base; for (const l of layers.reverse()) bg = over(l[0], bg);
      bgs = [bg];
    } else {
      // panel: dolgu zeminlerinin hepsi ayrı denenir
      bgs = layers.map((l) => l[0]);
      if (!bgs[0] || bgs[0][3] < 1) bgs = bgs.map((x) => over(x, [255, 255, 255, 1]));
    }
    // yarı saydam metin
    let worst = 99, which = null;
    for (const bg of bgs) { const f = fg[3] < 1 ? over(fg, bg) : fg; const q = ratio(f, bg); if (q < worst) { worst = q; which = bg; } }
    const fs = parseFloat(cs.fontSize), large = fs >= 24 || (fs >= 18.66 && +cs.fontWeight >= 700);
    const disabled = el.closest('button:disabled,[disabled]');
    res.push({ text: t.textContent.trim().slice(0, 40), ratio: +worst.toFixed(2), need: large ? 3 : 4.5, disabled: !!disabled, cls: el.className.toString().slice(0, 30), tag: el.tagName });
  }
  // hedef boyutu
  const tgt = [];
  document.querySelectorAll('a[href],button,input,select,summary').forEach((e) => {
    if (e.closest('[hidden]')) return; const r = e.getBoundingClientRect(); if (!r.width) return;
    if (r.width < 43.5 || r.height < 43.5) tgt.push((e.textContent || e.name || e.id).trim().slice(0, 25) + ' ' + Math.round(r.width) + '×' + Math.round(r.height));
  });
  return { res, tgt };
};

const ctx0 = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
for (const f of pages) {
  const ofis = f.startsWith('ofis');
  const p = await ctx0.newPage();
  const errs = [], reqs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  p.on('request', (r) => { if (!r.url().startsWith('file://') && !r.url().startsWith('data:')) reqs.push(r.url()); });
  await p.goto('file://' + join(dir, f), { waitUntil: 'load' });
  const states = await p.evaluate(() => [...document.querySelectorAll('[data-s]')].map((x) => x.dataset.s));
  for (const w of [1440, 390]) {
    await p.setViewportSize({ width: w, height: w < 768 ? 844 : 900 });
    for (const s of states) {
      for (const o of ofis ? ['zumrut', 'lacivert', 'bordo', 'sari'] : ['-']) {
        if (w === 390 && o !== 'zumrut' && o !== '-') continue;
        await p.goto('file://' + join(dir, f) + `?durum=${s}` + (ofis ? `&renk=${o}` : ''), { waitUntil: 'load' });
        await p.evaluate(() => document.fonts.ready);
        const { res, tgt } = await p.evaluate(audit);
        for (const r of res) { nCheck++; if (!r.disabled) minRatio = Math.min(minRatio, r.ratio / (r.need / 4.5)); if (!r.disabled && r.ratio < r.need) bad.push(`${f} ${s} ${o} @${w}: "${r.text}" ${r.ratio} < ${r.need} (${r.tag}.${r.cls})`); }
        if (w === 390 || w === 1440) for (const t of tgt) if (!(/Dizin/.test(t))) bad.push(`${f} ${s} @${w}: hedef küçük ${t}`);
        const ov = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (ov > 0) bad.push(`${f} ${s} @${w}: taşma ${ov}`);
        if (shots && o !== 'lacivert' && o !== 'bordo' && !(o === 'sari' && w === 390)) {
          mkdirSync(join(dir, 'shots', 'durumlar'), { recursive: true });
          await p.screenshot({ path: join(dir, 'shots', 'durumlar', `${f.replace('.html', '')}-${s}${ofis ? '-' + o : ''}-${w}.png`) });
        }
      }
    }
  }
  out.push(`${f}: durum=${states.length} js-hata=${errs.length}${errs.length ? ' ' + errs.join('|') : ''} dış-istek=${reqs.length}`);
  await p.close();
}
await b.close();
console.log(out.join('\n'));
console.log(`metin ölçümü: ${nCheck}, en düşük (eşiğe oranla) ${minRatio.toFixed(2)}×`);
console.log(bad.length ? 'SORUNLAR:\n' + bad.slice(0, 80).join('\n') + `\n(toplam ${bad.length})` : 'SORUN YOK');
writeFileSync(join(dir, 'check-sonuc.txt'), out.join('\n') + `\nmetin ölçümü: ${nCheck}\n` + (bad.length ? bad.join('\n') : 'SORUN YOK') + '\n');
