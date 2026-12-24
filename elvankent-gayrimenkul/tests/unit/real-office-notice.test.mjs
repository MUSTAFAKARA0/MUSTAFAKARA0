/** Demo şeridi ofise göredir: varsayılan AÇIK, yalnız "gerçek ofis" diye açıkça işaretlenen ofiste kapanır */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isMarkedReal } from '@/platform/tenant/real-office-mark';

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const NOW = Date.parse('2026-12-24T12:00:00Z');

describe('Gerçek ofis işareti', () => {
  test('RO-01 işaret yok, demo işareti açık ya da belirsiz: ofis gerçek sayılmaz (şerit görünür)', () => {
    for (const g of [null, undefined, {}, { enabled: true, expires_at: null }, { enabled: null, expires_at: null }, { enabled: 'false', expires_at: null }, { enabled: 0, expires_at: null }]) assert.equal(isMarkedReal(g, NOW), false, JSON.stringify(g));
  });
  test('RO-02 yalnız açıkça kapatılmış, süresi dolmamış kayıt gerçek ofistir', () => {
    assert.equal(isMarkedReal({ enabled: false, expires_at: null }, NOW), true);
    assert.equal(isMarkedReal({ enabled: false, expires_at: '2027-01-01T00:00:00+00:00' }, NOW), true);
    assert.equal(isMarkedReal({ enabled: false, expires_at: '2026-12-24T11:59:59+00:00' }, NOW), false, 'süresi dolmuş');
    assert.equal(isMarkedReal({ enabled: false, expires_at: 'bozuk' }, NOW), false);
    assert.equal(isMarkedReal({ enabled: false }, NOW), false, 'bitiş okunamadı');
  });
  test('RO-03 şerit kök düzende kapatılan tek yüzeyde (kiracı sitesi) ofis düzeni ve 404 tarafından yazılır; panel ve konsol kökü değişmedi', () => {
    // Kiracı kök düzeni app/t/[tenant]/layout.tsx'tir: ofis bilinmiyorsa şerit varsayılanla görünür, biliniyorsa işaret karar verir
    const kok = read('src/app/t/[tenant]/layout.tsx');
    assert.match(kok, /if \(!tenant\) return <RootDocument>\{children\}<\/RootDocument>;/, 'bilinmeyen adreste şerit açık');
    assert.match(kok, /<RootDocument [^>]*demoNotice=\{!realOffice\}>/, 'yayın ve bakım görünümü aynı kabuktan geçer');
    assert.equal(kok.match(/<RootDocument/g).length, 2, 'şeridi atlayan başka kabuk yok');
    assert.match(read('src/components/common/root-document.tsx'), /demoNotice = true,/, 'varsayılan açık');
    for (const f of ['src/app/admin/layout.tsx', 'src/app/platform/layout.tsx']) assert.doesNotMatch(read(f), /demoNotice/, f);
  });
  test('RO-04 dizinleme ve ilan DEMO etiketi işarete bakmaz', () => {
    for (const f of ['src/lib/site-env.ts', 'src/platform/tenant/robots-tag.ts', 'src/proxy.ts', 'src/components/property/property-badges.tsx']) assert.doesNotMatch(read(f), /isRealOffice|real-office/, f);
  });
});
