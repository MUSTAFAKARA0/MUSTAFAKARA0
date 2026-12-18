/**
 * Ofis siteleri yenilemesi (2027) — PR #87 inceleme bulgularının kalıcı testleri.
 *  OSR-01 Klasik alt bilgi bandındaki telefon yalnız "İletişim bilgilerini göster" açıkken çizilir (footer.showContact).
 *  OSR-02 Yalın temanın saydam arama paneli kuralı fotoğraf üstü panele (data-tone="photo") uygulanmaz: fotoğraf
 *         perdesine binen panel her zaman opak yüzeydir (okunurluk görsele bağlı kalmaz).
 *  OSR-03 Kategori bento ızgarası 2, 3 ve 4 karoda geniş ekranda boş hücre bırakmaz.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SIGNATURE } from '@/theme-engine/signature-css';
import { categoryGrid } from '@/components/home/category-layout';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('OSR-01 klasik alt bilgi bandı: telefon yalnız footer.showContact açıkken', () => {
  const src = read('src/components/layout/site-footer.tsx');
  const start = src.indexOf('ftr-banner');
  assert.ok(start > 0, 'klasik bant bulunamadı');
  const banner = src.slice(start, src.indexOf('İletişim formu', start));
  const cond = /\{([^{}]*)&&\s*\(\s*<a href=\{phone\}/.exec(banner);
  assert.ok(cond, 'bant telefon bağlantısı bulunamadı');
  assert.match(cond[1], /\bf\.showContact\b/, `telefon koşulu showContact'e bağlı değil: ${cond[1].trim()}`);
});

test('OSR-02 yalın: saydam arama paneli yalnız açık zeminde; fotoğraf tonunda uygulanmaz', () => {
  const css = SIGNATURE.yalin.static ?? '';
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].includes('.hero-search'));
  assert.ok(rules.length > 0, 'yalın arama paneli kuralı yok');
  for (const [, sel, body] of rules) {
    if (!/background:transparent|box-shadow:none/.test(body)) continue;
    for (const one of sel.split(',')) assert.match(one, /\.hero-search:not\(\[data-tone='photo'\]\)/, `fotoğraf tonunu da etkiliyor: ${one}`);
  }
});

test('OSR-03 kategori ızgarası: geniş ekranda (4 sütun × 2 satır) boş hücre yok', () => {
  for (const n of [2, 3, 4]) {
    const g = categoryGrid(n);
    if (!g.lgColumns) continue; // 2 karo: geniş ekranda da iki sütun, boşluk yok
    const cells = Array.from({ length: n }, (_, i) => g.span(i)).reduce((sum, s) => sum + s.cols * s.rows, 0);
    assert.equal(cells, g.lgColumns * g.lgRows, `${n} karo: ${cells} hücre dolu, ızgara ${g.lgColumns * g.lgRows}`);
  }
});
