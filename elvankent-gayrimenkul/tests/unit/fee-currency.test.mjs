/** Aidat ve depozitonun para birimi: ilanın fiyatından ayrı; sütun yokken ₺. Ekran: tests/e2e/listing-details.spec.ts (LD-12), veritabanı: tests/security/fee-currency.test.mjs */
process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'http://sahte.test';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'anon';

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../support/postgrest-fake.mjs';
import { formatFee } from '@/lib/format';
import { propertyPatchSchema } from '@/modules/properties/admin';

const { toDetail } = await import('@/modules/properties/queries');

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const row = (extra) => ({ id: 'x', slug: 'x', title: 'x', listing_type: 'rent', category: 'konut', status: 'published', price: 1500, currency: 'USD', dues: '2000', deposit: 3000, images: [], features: [], ...extra });

describe('aidat ve depozitonun para birimi', () => {
  test('FC-01 işaret tutarın kendi para birimidir', () => {
    assert.deepEqual([formatFee(1250, 'TRY'), formatFee(3000, 'USD'), formatFee(500, 'EUR')], ['1.250 ₺', '3.000 $', '500 €']);
  });

  test('FC-02 sütun yoksa ₺, varsa yazılan; ilanın fiyat para birimi karışmaz', () => {
    const pick = (r) => { const d = toDetail(row(r)); return [d.currency, d.dues, d.duesCurrency, d.deposit, d.depositCurrency]; };
    assert.deepEqual(pick({}), ['USD', 2000, 'TRY', 3000, 'TRY']);
    assert.deepEqual(pick({ dues_currency: 'TRY', deposit_currency: 'USD' }), ['USD', 2000, 'TRY', 3000, 'USD']);
    assert.deepEqual(pick({ currency: 'TRY', dues_currency: 'EUR', deposit_currency: 'TRY' }), ['TRY', 2000, 'EUR', 3000, 'TRY']);
  });

  test('FC-03 kayıt yalnız üç para birimini alır; boş gönderilemez', () => {
    assert.ok(propertyPatchSchema.safeParse({ dues_currency: 'EUR', deposit_currency: 'USD' }).success);
    for (const bad of [{ dues_currency: 'GBP' }, { deposit_currency: '' }, { deposit_currency: null }]) assert.equal(propertyPatchSchema.safeParse(bad).success, false, JSON.stringify(bad));
  });

  test('FC-04 aidat ya da depozitoyu yazan hiçbir ekran sabit ₺ kullanmaz', () => {
    for (const f of ['src/components/property/property-facts.tsx', 'src/components/property/compare-view.tsx', 'src/components/property/property-detail-view.tsx', 'src/components/patterns/property-detail/parts.tsx', 'src/app/admin/(print)/ilanlar/[id]/brosur/page.tsx']) {
      const src = read(f);
      assert.match(src, /formatFee\(p\.dues, p\.duesCurrency\)/, f);
      assert.doesNotMatch(src, /formatNumber\(p\.(dues|deposit)\)/, f);
    }
  });
});
