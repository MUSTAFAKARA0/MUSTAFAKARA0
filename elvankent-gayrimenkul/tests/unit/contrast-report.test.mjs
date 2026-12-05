/**
 * UI-10 A1 — renk okunabilirlik raporu (src/platform/branding/contrast-report.ts).
 * Rapor yalnız okur: tema çıktıları değişmez; oranlar gerçek renklerden ölçülür; ham ve düzeltilmiş oran ayrı gösterilir.
 * Çalıştırma: npm run test:unit
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { buildContrastReport, formatRatio } from '@/platform/branding/contrast-report';
import { buildTheme, contrastRatio } from '@/platform/branding/theme';
import { buildAuthTheme, buildPanelTheme } from '@/platform/branding/panel-theme';

const HEX = /^#[0-9a-f]{6}$/;
function* colors(n = 400) {
  let s = 12345;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  yield* ['#000000', '#ffffff', '#808080', '#ffff00', '#00ff00', '#0e4d45', '#b5813a', '#e11d48', '#7c3aed', '#facc15'];
  for (let i = 0; i < n; i++) yield '#' + Math.floor(rnd() * 0xffffff).toString(16).padStart(6, '0');
}

describe('contrast-report', () => {
  test('CR-01 her renkte 10 satır; oranlar satırdaki gerçek renklerden ölçülür', () => {
    for (const p of colors(150)) {
      const rows = buildContrastReport(p, '#b5813a');
      assert.equal(rows.length, 10);
      for (const r of rows) {
        assert.match(r.fg, HEX); assert.match(r.bg, HEX);
        assert.equal(r.final, contrastRatio(r.fg, r.bg), `${p} ${r.label}`);
        assert.ok(['site', 'panel', 'giris'].includes(r.surface));
      }
    }
  });

  test('CR-02 panel ve giriş satırları her renkte hedefin üstünde (panel-theme garantisi)', () => {
    for (const p of colors()) {
      for (const a of ['#b5813a', p]) {
        for (const r of buildContrastReport(p, a).filter((x) => x.surface !== 'site')) {
          assert.ok(r.final >= r.target - 1e-9, `${p}/${a} ${r.surface} ${r.label}: ${r.final.toFixed(2)} < ${r.target}`);
        }
      }
    }
  });

  test('CR-03 sitede bağlantı ve vurgu yazısı her renkte ≥ 4,5:1; düzeltildiyse "otomatik ayarlandı" işaretli', () => {
    for (const p of colors()) {
      const rows = buildContrastReport(p, p).filter((r) => r.surface === 'site' && r.label.startsWith('Beyaz zeminde'));
      for (const r of rows) {
        assert.ok(r.final >= 4.5 - 1e-9, `${p} ${r.label}`);
        if (r.raw < 4.5) assert.equal(r.adjusted, true, `${p} ${r.label}: ham düşük ama düzeltme işaretsiz`);
      }
    }
  });

  test('CR-04 ham oran ham renkten ölçülür (gösterge düzeltilmiş rengi ham gibi göstermez)', () => {
    const [, link] = buildContrastReport('#facc15', '#facc15');
    assert.equal(link.raw, contrastRatio('#facc15', '#ffffff'));
    assert.ok(link.raw < 4.5 && link.final >= 4.5 && link.adjusted);
  });

  test('CR-05 rapor tema çıktılarını değiştirmez (aynı girdi → bayt bayt aynı tema)', () => {
    for (const p of ['#0e4d45', '#facc15', '#7c3aed']) {
      const before = JSON.stringify([buildTheme(p, '#b5813a'), buildPanelTheme(p, '#b5813a', 'light'), buildPanelTheme(p, '#b5813a', 'dark'), buildAuthTheme(p, '#b5813a')]);
      buildContrastReport(p, '#b5813a');
      const after = JSON.stringify([buildTheme(p, '#b5813a'), buildPanelTheme(p, '#b5813a', 'light'), buildPanelTheme(p, '#b5813a', 'dark'), buildAuthTheme(p, '#b5813a')]);
      assert.equal(after, before);
    }
  });

  test('CR-06 geçersiz renk varsayılana düşer, hata atmaz', () => {
    assert.deepEqual(buildContrastReport('red; } body{', null), buildContrastReport('#0e4d45', '#b5813a'));
  });

  test('CR-08 sitede buton ve rozet yazısı her renkte ≥ 4,5:1 (orta tonlarda saf siyah yazı)', () => {
    for (const p of colors(4000)) {
      for (const r of buildContrastReport(p, p).filter((x) => x.surface === 'site')) {
        assert.ok(r.final >= 4.5 - 1e-9, `${p} ${r.label}: ${r.final.toFixed(2)}`);
      }
    }
    assert.equal(buildTheme('#00901b', '#00901b').primaryFg, '#000000');
    assert.equal(buildTheme('#0e4d45', '#b5813a').primaryFg, '#ffffff');
    assert.equal(buildTheme('#0e4d45', '#b5813a').accentFg, '#141a18');
  });

  test('CR-07 oran etiketi aşağı yuvarlar (4,49 → 4,4:1; eşiği geçmiş gibi göstermez)', () => {
    assert.equal(formatRatio(4.49), '4,4:1');
    assert.equal(formatRatio(4.5), '4,5:1');
    assert.equal(formatRatio(21), '21,0:1');
  });
});
