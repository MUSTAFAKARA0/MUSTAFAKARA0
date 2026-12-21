/**
 * KT-01 · Panelden "Sitede gör" / "Önizle" bağlantıları ofisin site adresine mutlak üretilir;
 * göreli bağlantı panel alan adında 404 veriyordu (kabul testi, 20.12.2026).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { listingSiteLink } from '@/modules/properties/site-links';

const L = (status, slug = 'ornek-ilan', id = '11111111-2222-3333-4444-555555555555') => ({ status, slug, id });

describe('İlan site bağlantısı (KT-01)', () => {
  test('LSL-01 yayındaki ilan: ofis adresiyle mutlak "sitede gör" bağlantısı', () => {
    for (const s of ['published', 'sold', 'rented']) {
      assert.deepEqual(listingSiteLink('https://ofis.example.com', L(s)), { kind: 'public', href: 'https://ofis.example.com/ilan/ornek-ilan' });
    }
  });
  test('LSL-02 yayında olmayan ilan: ofis adresinde önizleme bağlantısı', () => {
    for (const s of ['draft', 'pending_review', 'archived']) {
      const r = listingSiteLink('https://ofis.example.com', L(s));
      assert.equal(r.kind, 'preview');
      assert.equal(r.href, 'https://ofis.example.com/onizleme/ilan/11111111-2222-3333-4444-555555555555');
    }
  });
  test('LSL-03 site adresi yoksa bağlantı üretilmez (göreli adrese düşmez)', () => {
    for (const base of [null, undefined, '', '   ', '/ilan', 'ofis.example.com', 'javascript:alert(1)']) {
      assert.equal(listingSiteLink(base, L('published')).href, null, String(base));
    }
  });
  test('LSL-04 sondaki eğik çizgi atılır; slug kodlanır', () => {
    assert.equal(listingSiteLink('https://ofis.example.com///', L('published', 'a b/c')).href, 'https://ofis.example.com/ilan/a%20b%2Fc');
  });
  test('LSL-05 panel bileşenleri göreli /ilan ve /onizleme bağlantısı içermez', () => {
    for (const f of [
      'src/components/admin/editor/property-editor.tsx',
      'src/components/admin/editor/steps-publish.tsx',
      'src/components/admin/listings/listings-table.tsx',
    ]) {
      const src = readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
      assert.doesNotMatch(src, /href=\{[^}]*[`'"]\/(ilan|onizleme\/ilan)\//, f);
      assert.doesNotMatch(src, /window\.location\.origin\}\$\{publicPath/, f);
    }
  });
});
