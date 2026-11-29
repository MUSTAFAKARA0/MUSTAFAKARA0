/**
 * Ofis paneli tema ve hareket tercihi (PR-3): data-theme yalnızca ofis paneli kökünde (ky:admin-theme); platform ve karay
 * köklerinde yazılmaz; hareket seviyesi panelde ayrı anahtarla (ky:admin-motion) çalışır, karay'ınki (ky:motion) bozulmaz.
 * Çalıştırma: npm run test:unit
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { ADMIN_THEME_BOOT_SCRIPT, ADMIN_THEME_KEY, parseAdminTheme } from '../../src/lib/admin-theme.ts';
import { ADMIN_LEVEL_KEY, LEVEL_KEY, MOTION_BOOT_SCRIPT, motionBootScript } from '../../src/lib/motion/level.ts';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

function run(script, { stored = {}, reduce = false, width = 1440 } = {}) {
  const attrs = {};
  const doc = { documentElement: { setAttribute: (k, v) => (attrs[k] = v) }, querySelector: () => null };
  const win = { matchMedia: (q) => ({ matches: /reduce/.test(q) ? reduce : true }), innerWidth: width };
  const ctx = { document: doc, window: win, navigator: { hardwareConcurrency: 8 }, localStorage: { getItem: (k) => stored[k] ?? null } };
  vm.runInNewContext(script, { ...ctx, window: win });
  return attrs;
}

describe('Ofis paneli teması (ky:admin-theme)', () => {
  test('AD-01 depolama anahtarı yüzeye özgü; varsayılan açık, yalnız "dark" koyu', () => {
    assert.equal(ADMIN_THEME_KEY, 'ky:admin-theme');
    assert.equal(ADMIN_LEVEL_KEY, 'ky:admin-motion');
    assert.notEqual(ADMIN_LEVEL_KEY, LEVEL_KEY);
    assert.equal(parseAdminTheme(null), 'light');
    assert.equal(parseAdminTheme('x'), 'light');
    assert.equal(parseAdminTheme('dark'), 'dark');
  });
  test('AD-02 önyükleme betiği: tercih yoksa açık, dark ise koyu; depolama hatasında açık', () => {
    assert.equal(run(ADMIN_THEME_BOOT_SCRIPT)['data-theme'], 'light');
    assert.equal(run(ADMIN_THEME_BOOT_SCRIPT, { stored: { [ADMIN_THEME_KEY]: 'dark' } })['data-theme'], 'dark');
    assert.equal(run(ADMIN_THEME_BOOT_SCRIPT, { stored: { [ADMIN_THEME_KEY]: 'zzz' } })['data-theme'], 'light');
    assert.equal(run(ADMIN_THEME_BOOT_SCRIPT, { stored: { 'ky:motion': 'dark' } })['data-theme'], 'light');
  });
  test('AD-03 hareket önyüklemesi anahtara göre: panel ky:admin-motion okur, karay ky:motion; varsayılan betik değişmedi', () => {
    assert.equal(MOTION_BOOT_SCRIPT, motionBootScript(LEVEL_KEY));
    assert.equal(run(motionBootScript(ADMIN_LEVEL_KEY), { stored: { [ADMIN_LEVEL_KEY]: 'off', [LEVEL_KEY]: '3' } })['data-motion'], 'off');
    assert.equal(run(motionBootScript(ADMIN_LEVEL_KEY), { stored: { [LEVEL_KEY]: '0' } })['data-motion'], '2');
    assert.equal(run(motionBootScript(ADMIN_LEVEL_KEY), { stored: { [ADMIN_LEVEL_KEY]: '3' }, reduce: true })['data-motion'], 'off');
    assert.equal(run(motionBootScript(ADMIN_LEVEL_KEY), { stored: { [ADMIN_LEVEL_KEY]: '3' }, width: 390 })['data-motion'], '2');
  });
  test('AD-04 data-theme betiği yalnızca ofis paneli kökünde; platform, karay, kiracı ve önizleme kökleri yazmaz', () => {
    assert.match(read('src/app/admin/layout.tsx'), /ADMIN_THEME_BOOT_SCRIPT/);
    assert.match(read('src/app/admin/layout.tsx'), /surface="panel"/);
    for (const f of ['src/app/platform/layout.tsx', 'src/app/karay/layout.tsx', 'src/app/karay/page.tsx', 'src/app/t/layout.tsx', 'src/app/site-onizleme/layout.tsx']) {
      assert.doesNotMatch(read(f), /admin-theme|ADMIN_THEME|ky:admin|data-theme|surface="panel"/, f);
    }
    for (const f of ['src/components/karay/motion-state.ts', 'src/components/karay/motion-select.tsx']) assert.doesNotMatch(read(f), /ky:admin/, f);
  });
  test('AD-05 panel CSS yalnızca ofis paneli kökünde ve yalnızca panel kapsamında (kiracı/KARAY/platform etkilenmez)', () => {
    const css = read('src/app/admin/panel.css');
    for (const f of ['src/app/platform/layout.tsx', 'src/app/karay/layout.tsx', 'src/app/t/layout.tsx', 'src/app/site-onizleme/layout.tsx', 'src/app/layout.tsx']) {
      let src = '';
      try { src = read(f); } catch { continue; }
      assert.doesNotMatch(src, /admin\/panel\.css/, f);
    }
    assert.match(read('src/app/admin/layout.tsx'), /@\/app\/admin\/panel\.css/);
    // her kural bloğunun seçicisi panel kapsamında (veya @keyframes/@media içinde)
    const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const selectors = [...stripped.matchAll(/(?:^|[{}])\s*([^{}@;][^{}]*)\{/g)].map((m) => m[1].trim()).filter((x) => x && !/^(from|to|\d+%)$/.test(x) && !/^@/.test(x));
    const topLevel = (sel) => {
      const out = [];
      let depth = 0;
      let cur = '';
      for (const ch of sel) {
        if ('([' .includes(ch)) depth++;
        if (')]'.includes(ch)) depth--;
        if (ch === ',' && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
      }
      return [...out, cur];
    };
    const loose = selectors.filter((sel) => topLevel(sel).some((part) => !/html\[data-surface='panel'\]/.test(part) && !/^\.pn-side-sep$/.test(part.trim())));
    assert.deepEqual(loose, []);
  });
  test('AD-06 panelde KARAYS mavisi ve ham ofis rengi yok (yalnız --pn-* ve durum rengi)', () => {
    const css = read('src/app/admin/panel.css').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(css, /#004cfa/i);
    const hexes = [...css.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map((m) => m[0].toLowerCase());
    // yalnız koyu durum renkleri + dolgu
    const allowed = new Set(['#6fd9a3', '#11301f', '#f2c06b', '#33260d', '#ff9a90', '#3a1612', '#86c5f0', '#11293a', '#8ab4f8', '#c4c7cc', '#b42318', '#9c1f15', '#1b7549']);
    assert.deepEqual(hexes.filter((h) => !allowed.has(h)), []);
  });
});
