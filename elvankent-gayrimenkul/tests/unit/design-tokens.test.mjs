/**
 * KARAYS tasarım belirteçleri (APEX + SIGNATURE, 2027): src/platform/branding/design-tokens.ts tek kaynaktır.
 *  DT-01 üretilen CSS (src/styles/karays-tokens.css) kaynakla bayt bayt aynı (bilinçli değişiklik: TOKENS_UPDATE=1, yalnız yerelde)
 *  DT-02 brifteki değerler: marka, lacivert, nötrler, durum, grafik paleti, yazı ölçeği 64/36/28/18/16/14/13/12, köşe 6/10/14/18/24
 *  DT-03 kontrast: metin çiftleri ≥ 4,5:1, metin dışı öğeler ≥ 3:1 (WCAG AA)
 *  DT-04 kapsam: :root yok; yalnız KARAYS yüzey kökleri; panel kapsamında KARAYS mavisi/laciverti YOK (ofis rengi --pn-*)
 *  DT-05 hareket süre/eğrileri mevcut globals.css değerleriyle aynı (ikinci hareket sistemi yok)
 *  DT-06 üç belirteç/ilkel CSS dosyasını yalnız KARAYS yüzeylerinin kök layout'ları içe aktarır (kiracı kökleri asla)
 *  DT-07 ilkel bileşen CSS'i: ham renk yok, kullanılan her --ks-* tanımlı, geçişler yalnız "hareketi azalt" yokken
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { BRAND, COLOR, MOTION, PANEL_BRAND_LINKS, PANEL_SURFACE_LINKS, RADIUS, RAW, TOKEN_SCOPES, TYPE, designTokensCss, fontSize } from '@/platform/branding/design-tokens';
import { CSS_NAMES_FOR_TEST } from '@/platform/branding/panel-theme';
import { contrastRatio } from '@/platform/branding/theme';

const ROOT = new URL('../..', import.meta.url).pathname;
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const FILE = 'src/styles/karays-tokens.css';

describe('tasarım belirteçleri: tek kaynak', () => {
  test('DT-01 üretilen CSS kaynakla aynı', () => {
    const css = designTokensCss();
    if (process.env.TOKENS_UPDATE === '1') {
      assert.ok(!process.env.CI, 'TOKENS_UPDATE CI içinde kullanılamaz');
      writeFileSync(path.join(ROOT, FILE), css);
    }
    assert.equal(read(FILE), css, 'karays-tokens.css eski; bilinçliyse yerelde: TOKENS_UPDATE=1 npm run test:unit');
  });

  test('DT-02 brifteki değerler', () => {
    assert.deepEqual([RAW.blue600, RAW.blue700, RAW.blue50], ['#004cfa', '#003cc7', '#eaf0ff']);
    assert.deepEqual([RAW.navy900, RAW.navy800], ['#14213d', '#1b2c4b']);
    assert.deepEqual([RAW.ink900, RAW.canvas50], ['#111827', '#f5f7fb']);
    assert.deepEqual([COLOR.success.solid, COLOR.warning.solid, COLOR.danger.solid, COLOR.info.solid], ['#159b72', '#d99427', '#d94b55', '#2786d8']);
    assert.deepEqual(BRAND.chart, ['#004cfa', '#75a7ff', '#16b8a6', '#8b78f6', '#e9a23b', '#18b889']);
    assert.deepEqual(Object.values(TYPE).map((s) => s.px), [64, 36, 28, 18, 16, 14, 13, 12]);
    assert.deepEqual(Object.values(RADIUS), [6, 10, 14, 18, 24]);
    assert.equal(TYPE.display.family, 'display');
    assert.equal(TYPE.body.family, 'body');
  });

  test('yazı ölçeği: başlıklar akışkan (390 px\'te küçük uç, 1440 px\'te tasarım ölçüsü), gövde sabit; hiçbir adım 12 px altında değil', () => {
    for (const [k, s] of Object.entries(TYPE)) {
      const css = fontSize(s);
      if (s.minPx) {
        const m = css.match(/^clamp\(([\d.]+)rem, (-?[\d.]+)rem \+ ([\d.]+)vw, ([\d.]+)rem\)$/);
        assert.ok(m, `${k}: ${css}`);
        const at = (w) => Math.min(Number(m[4]) * 16, Math.max(Number(m[1]) * 16, Number(m[2]) * 16 + (Number(m[3]) * w) / 100));
        assert.ok(Math.abs(at(390) - s.minPx) < 0.2, `${k} 390 px`);
        assert.ok(Math.abs(at(1440) - s.px) < 0.2, `${k} 1440 px`);
      } else assert.equal(css, `${s.px / 16}rem`, k);
      assert.ok((s.minPx ?? s.px) >= 12, k);
    }
  });

  test('DT-03 kontrast (WCAG AA)', () => {
    const surfaces = [COLOR.bg, COLOR.bgSurface, COLOR.bgSubtle, COLOR.bgSunken];
    const bad = [];
    const need = (fg, bg, min, name) => contrastRatio(fg, bg) < min && bad.push(`${name} ${fg}/${bg} ${contrastRatio(fg, bg).toFixed(2)} < ${min}`);
    for (const bg of surfaces) {
      need(COLOR.text, bg, 7, 'text');
      need(COLOR.textSecondary, bg, 4.5, 'textSecondary');
      need(COLOR.textMuted, bg, 4.5, 'textMuted');
      need(BRAND.accentText, bg, 4.5, 'accentText');
      for (const s of ['success', 'warning', 'danger', 'info']) need(COLOR[s].text, bg, 4.5, `${s}.text`);
    }
    for (const s of ['success', 'warning', 'danger', 'info']) {
      need(COLOR[s].text, COLOR[s].soft, 4.5, `${s}.text/soft`);
      need(COLOR[s].on, COLOR[s].solid, 4.5, `on-${s}`);
      need('#ffffff', COLOR[s].strong, 4.5, `${s}.strong`);
    }
    need(BRAND.accentText, BRAND.accentSoft, 4.5, 'accentText/soft');
    need(BRAND.onAccent, BRAND.accent, 4.5, 'onAccent');
    need(BRAND.onAccent, BRAND.accentHover, 4.5, 'onAccent/hover');
    for (const bg of [BRAND.navBg, BRAND.navBg2]) {
      need(BRAND.navText, bg, 7, 'navText');
      need(BRAND.navTextMuted, bg, 4.5, 'navTextMuted');
    }
    need(BRAND.onNavActive, BRAND.navActive, 4.5, 'onNavActive');
    // metin dışı öğeler: denetim kenarı, odak halkası
    for (const bg of [COLOR.bgSurface, COLOR.bg]) {
      need(COLOR.borderStrong, bg, 3, 'borderStrong');
      need(BRAND.focus, bg, 3, 'focus');
    }
    assert.deepEqual(bad, []);
  });

  test('DT-04 kapsam: :root yok; panel kapsamına KARAYS mavisi/laciverti ve sabit grafik paleti girmez', () => {
    const css = strip(read(FILE));
    assert.doesNotMatch(css, /(^|[\s,}]):root\b/);
    assert.doesNotMatch(css, /\/t\/|\[data-tenant|\.tenant/);
    const blocks = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
    assert.equal(blocks.length, 4);
    for (const b of blocks) for (const part of b.sel.split(',')) assert.match(part.trim(), /^(html\[data-surface='(panel|platform)'\]|\.karay-site)/, part);
    const brandHex = [RAW.blue600, RAW.blue700, RAW.blue300, RAW.blue50, RAW.navy900, RAW.navy800, RAW.navy700, RAW.chart3, RAW.chart4, RAW.chart5, RAW.chart6];
    for (const b of blocks.filter((x) => /data-surface='panel'/.test(x.sel))) for (const h of brandHex) assert.ok(!b.body.includes(h), `panel kapsamında ${h}: ${b.sel.slice(0, 40)}`);
    // marka katmanı yalnız karays.com ve platformda değer alır
    const karays = blocks.find((b) => b.body.includes(`--ks-accent: ${RAW.blue600}`));
    assert.deepEqual(karays.sel.split(',').map((s) => s.trim()), [...TOKEN_SCOPES.karays]);
    // ofis katmanı: marka ve grafik --pn-*'e bağlı; bağlanan her ad panel-theme'de üretilir
    const office = blocks.find((b) => b.sel.includes('[data-org-theme]'));
    const pn = new Set(CSS_NAMES_FOR_TEST);
    for (const [k, v] of Object.entries(PANEL_BRAND_LINKS)) {
      assert.ok(office.body.includes(`--ks-${k}: var(--pn-${v.pn});`), k);
      assert.ok(pn.has(v.pn), `--pn-${v.pn} panel-theme'de yok`);
    }
    for (const v of Object.values(PANEL_SURFACE_LINKS)) {
      const m = v.match(/^var\(--pn-([a-z0-9-]+)\)$/);
      if (m) assert.ok(pn.has(m[1]), `--pn-${m[1]} panel-theme'de yok`);
    }
    // ofis teması olmayan panel sayfası: marka katmanı nötr adlara düşer
    const neutral = blocks.find((b) => b.sel === "html[data-surface='panel']");
    for (const k of Object.keys(PANEL_BRAND_LINKS)) assert.match(neutral.body, new RegExp(`--ks-${k}: var\\(--ks-(text|text-secondary|text-muted|text-inverse|bg-sunken|border|border-strong)\\);`), k);
  });

  test('DT-05 hareket değerleri globals.css ile aynı (tek hareket sistemi)', () => {
    const g = strip(read('src/app/globals.css'));
    const v = (n) => g.match(new RegExp(`${n}:\\s*([^;]+);`))?.[1].trim();
    assert.deepEqual([v('--dur-1'), v('--dur-2'), v('--dur-3'), v('--dur-4')], Object.values(MOTION.duration).map((ms) => `${ms}ms`));
    assert.equal(v('--ease-out'), MOTION.ease.out);
    assert.equal(v('--ease-io'), MOTION.ease.inOut);
    assert.equal(v('--ease-spring'), MOTION.ease.spring);
    const karay = strip(read('src/app/karay/karay.css'));
    assert.match(karay, /--ky-dur-1:\s*140ms/);
    assert.match(karay, /--ky-dur-4:\s*1100ms/);
  });
});

describe('belirteç ve ilkel CSS dosyaları: yüzey izolasyonu', () => {
  const walk = (dir, out = []) => {
    for (const e of readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, out);
      else if (/\.(ts|tsx|css)$/.test(e.name)) out.push(p);
    }
    return out;
  };
  test('DT-06 yalnız ofis paneli, platform ve karays.com kök layout\'ları içe aktarır', () => {
    for (const file of ['karays-tokens.css', 'karays-ui.css', 'karays-motion.css']) {
      const users = walk('src').filter((f) => new RegExp(`['"]@/styles/${file.replace('.', '\\.')}['"]`).test(read(f)));
      assert.deepEqual(users.sort(), ['src/app/admin/layout.tsx', 'src/app/karay/layout.tsx', 'src/app/platform/layout.tsx'], file);
    }
    // belirteçler yüzey CSS'inden önce gelir: yüzeyin kendi kuralları üzerine yazabilir
    for (const [layout, own] of [['src/app/admin/layout.tsx', '@/app/admin/panel.css'], ['src/app/platform/layout.tsx', '@/app/platform/konsol.css'], ['src/app/karay/layout.tsx', './karay.css']]) {
      const src = read(layout);
      assert.ok(src.indexOf('@/styles/karays-tokens.css') < src.indexOf(own), layout);
    }
  });

  test('DT-07 ilkel CSS: ham renk yok, her --ks-* tanımlı, her seçici KARAYS yüzeyi kapsamında, geçişler "hareketi azalt" dışında', () => {
    const defined = new Set([...read(FILE).matchAll(/(--ks-[a-z0-9-]+):/g)].map((m) => m[1]));
    for (const file of ['src/styles/karays-ui.css', 'src/styles/karays-motion.css']) {
      const css = strip(read(file));
      assert.doesNotMatch(css, /#[0-9a-fA-F]{3,8}\b/, `${file}: ham renk`);
      assert.doesNotMatch(css, /rgba?\(\s*\d/, `${file}: ham rgb`);
      assert.doesNotMatch(css, /https?:|@import/, file);
      const used = [...css.matchAll(/var\((--ks-[a-z0-9-]+)/g)].map((m) => m[1]);
      assert.deepEqual([...new Set(used)].filter((n) => !defined.has(n) && n !== '--ks-pre-y'), [], file);
      // üst düzey kurallar: yalnız yüzey kapsamı ya da ortam sorgusu
      let depth = 0;
      let buf = '';
      const tops = [];
      for (const ch of css) {
        if (ch === '{') {
          if (depth === 0) tops.push(buf.trim());
          depth++;
          buf = '';
        } else if (ch === '}') {
          depth--;
          buf = '';
        } else buf += ch;
      }
      for (const t of tops) assert.match(t, /^(@media \(prefers-reduced-motion: no-preference\)|:where\(html\[data-surface='panel'\], html\[data-surface='platform'\], \.karay-site\))$/, `${file}: ${t}`);
      // animasyon/geçiş yalnız no-preference bloğunda
      const outside = css.replace(/@media \(prefers-reduced-motion: no-preference\)\s*\{[\s\S]*$/, '');
      assert.doesNotMatch(outside, /transition\s*:|animation\s*:|@keyframes/, file);
    }
    assert.match(read('src/styles/karays-motion.css'), /html\[data-motion\]:not\(\[data-motion='off'\]\)/);
  });
});
