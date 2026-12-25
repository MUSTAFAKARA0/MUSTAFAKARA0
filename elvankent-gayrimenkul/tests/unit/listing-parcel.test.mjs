/**
 * Ada / parsel yalnız yayındaki ilanın kendi sayfasında, sunucu çiziminde görünür. Sayfa davranışı: tests/e2e/listing-details.spec.ts;
 * tablo kapalılığı: tests/security/location-privacy.test.mjs (KG-08).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { parcelRows } from '@/modules/properties/parcel-rows';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const files = (dir) => readdirSync(new URL(`../../${dir}`, import.meta.url), { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => `${dir}/${f}`);

describe('ada / parsel', () => {
  test('LP-01 yalnız dolu değer satır olur', () => {
    assert.deepEqual(parcelRows({ block_no: '101', parcel_no: '7' }), { block: '101', parcel: '7' });
    assert.deepEqual(parcelRows({ block_no: ' 101 ', parcel_no: '' }), { block: '101', parcel: null });
    for (const row of [null, undefined, {}, { block_no: null, parcel_no: null }, { block_no: '', parcel_no: '  ' }]) assert.equal(parcelRows(row), null, JSON.stringify(row));
  });

  test('LP-02 değeri okuyan tek ziyaretçi yolu ilan sayfasıdır; ilan verisine, uçlara ve istemciye geçmez', () => {
    const src = files('src').filter((f) => !f.endsWith('types/supabase.ts'));
    const users = (re) => src.filter((f) => re.test(read(f))).sort();
    assert.deepEqual(users(/getPublishedParcel\(/), ['src/app/t/[tenant]/ilan/[slug]/page.tsx', 'src/modules/properties/public-parcel.ts']);
    assert.deepEqual(users(/block_no/), [
      'src/app/actions/admin-properties.ts', 'src/components/admin/editor/steps-main.tsx', 'src/modules/audit/labels.ts', 'src/modules/properties/admin-queries.ts',
      'src/modules/properties/admin.ts', 'src/modules/properties/missing-info.ts', 'src/modules/properties/parcel-rows.ts', 'src/modules/properties/public-parcel.ts',
    ], 'yeni bir okuma yolu gizlilik kuralını da ele almalı');
    // missing-info yalnız panelde, değerin boş olup olmadığına bakar
    assert.deepEqual(users(/properties\/missing-info'/), ['src/app/actions/admin-properties.ts', 'src/components/admin/editor/area-warning.tsx', 'src/components/admin/listings/listings-table.tsx']);
    const reader = read('src/modules/properties/public-parcel.ts');
    assert.match(reader, /^import 'server-only';/);
    assert.equal(reader.match(/\.eq\((?:'status'|'property\.status'), 'published'\)/g).length, 2, 'iki okumada da yalnız yayındaki ilan');
    assert.equal(reader.match(/\.is\((?:'deleted_at'|'property\.deleted_at'), null\)/g).length, 2);
    assert.equal(reader.match(/\.eq\('organization_id', orgId\)/g).length, 2);
    // Arama motoru verisi, paylaşım başlığı ve görseli değeri almaz
    const page = read('src/app/t/[tenant]/ilan/[slug]/page.tsx');
    assert.match(page, /p\.status === 'published' \? getPublishedParcel\(tenant\.id, p\.id\) : null/);
    assert.doesNotMatch(page.split('export default')[0], /getPublishedParcel\(/);
    assert.match(page, /<JsonLd data=\{listingJsonLd\(tenant, p\)\} \/>/);
    // Değer yalnız sunucu bileşenlerinden geçer
    for (const f of users(/parcel=\{parcel\}/)) assert.doesNotMatch(read(f), /^'use client'/, f);
  });

  test('LP-03 her tasarım düzeni satırı çizer', () => {
    for (const f of ['map-first', 'information-first', 'immersive'].map((x) => `src/components/patterns/property-detail/${x}.tsx`).concat('src/components/property/property-detail-view.tsx')) {
      assert.match(read(f), /<DetailsTable p=\{p\} parcel=\{parcel\} \/>/, f);
    }
  });

  test('LP-04 panel, değerin sitede görüneceğini söyler', () => {
    const steps = read('src/components/admin/editor/steps-main.tsx');
    assert.match(steps, /Doldurursanız ilan sayfasında görünür; taşınmazın yeri bulunabilir\./);
    assert.match(steps, /values\.location_precision !== 'exact'/);
  });
});
