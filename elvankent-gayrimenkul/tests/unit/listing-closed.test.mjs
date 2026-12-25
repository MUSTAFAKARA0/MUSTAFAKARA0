/**
 * Satılan / kiralanan ilanın siteden kalkması: satış gününden sonraki 3. günün sonu, 23.59, Türkiye. Veritabanındaki okuma kuralı:
 * tests/security/listing-fields.test.mjs; sayfa davranışı: tests/e2e/listing-closed.spec.ts.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { closedDay, dayKeyedPath, isOffSite, lastVisibleDay, listingOgCache, splitDayKey } from '@/modules/properties/closed-day';
import { listingSiteLink } from '@/modules/properties/site-links';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const files = (dir) => readdirSync(new URL(`../../${dir}`, import.meta.url), { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => `${dir}/${f}`);
const at = (s) => new Date(`${s}+03:00`);

describe('satılan ilanın siteden kalkması', () => {
  test('LC-01 pazartesi satıldı: perşembe 23.59’a kadar görünür, cuma 00.00’da kalkar', () => {
    const row = { status: 'sold', closed_on: '2026-12-21', status_changed_at: null };
    assert.equal(lastVisibleDay('2026-12-21'), '2026-12-24');
    assert.equal(isOffSite(row, at('2026-12-21T00:00:00')), false);
    assert.equal(isOffSite(row, at('2026-12-24T23:59:59.999')), false);
    assert.equal(isOffSite(row, at('2026-12-25T00:00:00')), true);
    // Sınır Türkiye saatidir: UTC'de hâlâ perşembe olan an
    assert.equal(isOffSite(row, new Date('2026-12-24T21:00:00Z')), true);
    assert.equal(isOffSite({ ...row, status: 'rented' }, at('2026-12-25T00:00:00')), true);
    // Ay ve yıl sonu
    assert.equal(lastVisibleDay('2026-12-30'), '2027-01-02');
    assert.equal(lastVisibleDay('2028-02-27'), '2028-03-01');
  });

  test('LC-02 tarih yoksa durumun değiştiği Türkiye günü; o da yoksa kalkmış sayılır; geçiş yokken kural işlemez', () => {
    // 22.30 UTC = ertesi gün 01.30 Türkiye
    assert.equal(closedDay({ status: 'sold', closed_on: null, status_changed_at: '2026-12-20T22:30:00Z' }), '2026-12-21');
    assert.equal(closedDay({ status: 'sold', closed_on: '2026-12-01', status_changed_at: '2026-12-20T22:30:00Z' }), '2026-12-01');
    assert.equal(isOffSite({ status: 'sold', closed_on: null, status_changed_at: null }), true);
    assert.equal(isOffSite({ status: 'sold', status_changed_at: '2020-01-01T00:00:00Z' }), false, 'sütun yok: bugünkü gibi');
    for (const status of ['published', 'draft', 'pending', 'archived']) assert.equal(isOffSite({ status, closed_on: null, status_changed_at: null }), false, status);
  });

  test('LC-03 ilan sayfasının önbellek anahtarı Türkiye gününü taşır; öteki yollar değişmez', () => {
    assert.equal(dayKeyedPath('/ilan/satilik-daire', at('2026-12-24T23:59:59')), '/ilan/satilik-daire~20261224');
    assert.equal(dayKeyedPath('/ilan/satilik-daire', at('2026-12-25T00:00:00')), '/ilan/satilik-daire~20261225');
    for (const p of ['/', '/ilanlar', '/ilan', '/ilan/x/og', '/onizleme/ilan/x', '/blog/ilan']) assert.equal(dayKeyedPath(p, new Date()), p);
    assert.deepEqual(splitDayKey('satilik-daire~20261224'), 'satilik-daire');
    // Dışarıdan ek yazılırsa yalnız sunucunun eki atılır; kalan, geçerli bir ilan adresi değildir
    assert.equal(splitDayKey(dayKeyedPath('/ilan/x~20200101', at('2026-12-24T10:00:00')).slice(6)), 'x~20200101');
    assert.match(read('src/proxy.ts'), /dayKeyedPath\(/);
    assert.match(read('src/app/t/[tenant]/ilan/[slug]/page.tsx'), /splitDayKey\(/);
  });

  test('LC-04 paylaşım görseli gece yarısını geçen önbelleğe girmez', () => {
    assert.equal(listingOgCache('sold', at('2026-12-24T23:50:00')), 'public, max-age=0, s-maxage=600');
    assert.equal(listingOgCache('rented', at('2026-12-24T12:00:00')), 'public, max-age=0, s-maxage=3600');
    assert.equal(listingOgCache('published', at('2026-12-24T23:50:00')), 'public, max-age=0, s-maxage=3600');
    for (const s of ['sold', 'published']) assert.doesNotMatch(listingOgCache(s, new Date()), /stale-while-revalidate/);
  });

  test('LC-05 panel bağlantısı siteden kalkan ilanda önizlemeye gider', () => {
    const l = { status: 'sold', slug: 'a', id: 'b' };
    assert.deepEqual(listingSiteLink('https://ofis.example', l), { kind: 'public', href: 'https://ofis.example/ilan/a' });
    assert.deepEqual(listingSiteLink('https://ofis.example', { ...l, offSite: true }), { kind: 'preview', href: 'https://ofis.example/onizleme/ilan/b' });
  });

  test('LC-06 satılmış ilanı ziyaretçiye okuyan her yol kuralı uygular; gün sayısı iki yerde aynıdır', () => {
    const q = read('src/modules/properties/queries.ts');
    // Yeni bir okuma 'sold' durumunu eklerse burada da ele alınmalı
    const reads = q.match(/\.in\('status', \['published', 'sold', 'rented'\]\)/g).length;
    assert.equal(reads, 3);
    assert.equal((q.match(/isOffSite\(/g) ?? []).length, 3);
    const users = files('src').filter((f) => /'sold', 'rented'/.test(read(f)) && !f.includes('/admin') && !f.endsWith('types/supabase.ts')).sort();
    assert.deepEqual(users, ['src/app/actions/admin-properties.ts', 'src/modules/crm/admin-queries.ts', 'src/modules/properties/admin-queries.ts', 'src/modules/properties/constants.ts', 'src/modules/properties/queries.ts', 'src/modules/properties/site-links.ts'].filter((f) => !f.includes('/admin')));
    const sql = read('supabase/pending/20270620000001_listing_fields.sql');
    const days = read('src/modules/properties/closed-day.ts').match(/CLOSED_VISIBLE_DAYS = (\d+)/)[1];
    assert.match(sql, new RegExp(`at time zone 'Europe/Istanbul'\\)::date\\) \\+ ${days}, false\\)`));
  });
});
