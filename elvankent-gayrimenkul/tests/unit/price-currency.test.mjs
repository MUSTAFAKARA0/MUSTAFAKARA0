/**
 * Fiyat süzgeci yalnız ₺ ilanlara bakar; yalnız para birimi yüzünden dışarıda kalan dövizli ilanlar ayrıca sayılır. Kural ofis
 * sitesinde (queries.ts) ve panelde (admin-queries.ts) aynıdır. Gerçek modüller ve istemci, sahte PostgREST.
 *   FS-01  fiyat yokken (ya da 0 iken) para birimi koşulu ve ek sayım yoktur
 *   FS-02  fiyat varken liste ₺ ile sınırlıdır; sayım aynı süzgeçleri taşır, tutara bakmaz
 *   FS-03  sayım okunamazsa liste yine gelir, not çıkmaz
 *   FS-05  fiyata göre sıralama iki yönde de önce para birimine bakar
 *   FS-04  not metni ve iki ekranın aynı metni kullanması
 */
process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'http://sahte.test';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'anon';

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { postgrestFake, uuid } from '../support/postgrest-fake.mjs';

const { searchProperties } = await import('@/modules/properties/queries');
const { listAdminProperties } = await import('@/modules/properties/admin-queries');

const ORG = uuid(1);
const isCount = (c) => c.table === 'properties' && c.method === 'HEAD';
const answerWith = (foreign) => (c) => (c.table !== 'properties' ? [] : isCount(c) ? foreign : { rows: [], count: 5 });

async function run(where, filters, foreign = { rows: [], count: 3 }) {
  const fake = postgrestFake(answerWith(foreign));
  const original = globalThis.fetch;
  globalThis.fetch = fake.fetch;
  try {
    const result = where === 'site' ? await searchProperties(ORG, { sort: 'yeni', page: 1, ...filters }) : await listAdminProperties({ supabase: fake.supabase, org: { id: ORG } }, { sort: 'guncel', status: 'all', page: 1, ...filters });
    const calls = fake.calls.filter((c) => c.table === 'properties');
    return { result, list: calls.find((c) => !isCount(c)), counts: calls.filter(isCount) };
  } finally {
    globalThis.fetch = original;
  }
}
/** Sıra, sayfa ve seçilen sütunlar dışındaki koşullar */
const conditions = (call, ...drop) => [...call.params].filter(([k]) => !['select', 'order', 'offset', 'limit', 'cover.is_cover', 'cover.status', 'images.status', 'photos.status', ...drop].includes(k)).map((p) => p.join('=')).sort();

const FILTERS = {
  site: { listingType: 'sale', category: 'konut', rooms: ['3+1', '5+'], minM2: 90, maxAge: 10, heating: 'kombi', credit: true, parking: true, seaView: true, q: 'bahçeli', page: 2, sort: 'fiyat-artan' },
  panel: { status: 'published', listingType: 'sale', category: 'konut', q: 'bahçeli', page: 2, sort: 'fiyat-artan' },
};

for (const where of ['site', 'panel']) {
  describe(`fiyat süzgeci ve para birimi · ${where}`, () => {
    test('FS-01 fiyat yazılmadıysa para birimi koşulu yok, ek sayım yapılmaz', async () => {
      const { result, list, counts } = await run(where, FILTERS[where]);
      assert.equal(list.params.get('currency'), null);
      assert.deepEqual([counts.length, result.foreignCount, result.total], [0, 0, 5]);
    });

    test('FS-01 fiyata 0 yazmak süzgeç değildir: adres, etiketler ve boş durum da 0\'ı boş sayar', async () => {
      for (const price of [{ minPrice: 0 }, { maxPrice: 0 }, { minPrice: 0, maxPrice: 0 }]) {
        const { result, list, counts } = await run(where, { ...FILTERS[where], ...price });
        assert.deepEqual([list.params.get('currency'), list.params.getAll('price'), counts.length, result.foreignCount], [null, [], 0, 0]);
      }
      const { list, counts } = await run(where, { ...FILTERS[where], minPrice: 0, maxPrice: 900 });
      assert.deepEqual([list.params.get('currency'), list.params.getAll('price'), counts.length], ['eq.TRY', ['lte.900'], 1]);
    });

    test('FS-02 tek ya da iki uçta fiyat: liste yalnız ₺; dövizli ilanlar aynı süzgeçlerle, tutarına bakılmadan sayılır', async () => {
      for (const price of [{ minPrice: 100 }, { maxPrice: 900 }, { minPrice: 100, maxPrice: 900 }]) {
        const { result, list, counts } = await run(where, { ...FILTERS[where], ...price });
        assert.equal(list.params.get('currency'), 'eq.TRY');
        assert.deepEqual(list.params.getAll('price'), [price.minPrice && 'gte.100', price.maxPrice && 'lte.900'].filter(Boolean));
        assert.equal(counts.length, 1);
        assert.equal(counts[0].params.get('currency'), 'neq.TRY');
        assert.deepEqual(counts[0].params.getAll('price'), ['not.is.null'], 'fiyatı yazılmamış ilan para birimi yüzünden değil, fiyatı olmadığı için dışarıdadır');
        assert.deepEqual(conditions(counts[0], 'currency', 'price'), conditions(list, 'currency', 'price'));
        assert.ok(conditions(list, 'currency', 'price').length >= (where === 'site' ? 11 : 5));
        assert.deepEqual([result.foreignCount, result.total], [3, 5]);
      }
    });

    test('FS-03 sayım okunamazsa liste yine gelir ve not çıkmaz', async () => {
      const { result } = await run(where, { minPrice: 100 }, { status: 500, body: { code: '57014', message: 'zaman aşımı' } });
      assert.deepEqual([result.foreignCount, result.total], [0, 5]);
    });

    test('FS-05 fiyata göre sıralama: iki yönde de önce ₺, sonra dövizli ilanlar', async () => {
      for (const [sort, dir] of [['fiyat-artan', 'asc'], ['fiyat-azalan', 'desc']]) {
        const { list } = await run(where, { sort });
        assert.match(list.params.get('order'), new RegExp(`^currency\\.asc,price\\.${dir}\\.nullslast,id`), sort);
      }
      const { list } = await run(where, { sort: 'yeni' });
      assert.doesNotMatch(list.params.get('order'), /currency/);
    });
  });
}

test('FS-02 panelde çöp kutusu ve durum sekmesi sayımda da geçerlidir', async () => {
  const { list, counts } = await run('panel', { status: 'cop', minPrice: 100 });
  for (const c of [list, counts[0]]) assert.deepEqual([c.params.get('deleted_at'), c.params.get('status'), c.params.get('organization_id')], ['not.is.null', null, `eq.${ORG}`]);
});

test('FS-04 not yalnız dışarıda dövizli ilan kaldıysa; site ve panel aynı metni gösterir', async () => {
  const { foreignCurrencyNote } = await import('@/modules/properties/currency-note');
  assert.equal(foreignCurrencyNote(0), null);
  assert.equal(foreignCurrencyNote(3), 'Fiyat filtresi yalnız ₺ ilanları gösterir. Dövizli 3 ilan sonuçlara girmedi.');
  assert.match(foreignCurrencyNote(1200), /Dövizli 1\.200 ilan/);
  for (const f of ['src/components/site/site-listing.tsx', 'src/app/admin/(panel)/ilanlar/page.tsx']) assert.match(readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8'), /foreignCurrencyNote\(/, f);
});
