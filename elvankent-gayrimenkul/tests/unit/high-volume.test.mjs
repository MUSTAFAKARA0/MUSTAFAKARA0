/**
 * Çok kayıtlı ofis: uzun kimlik listesi adresi taşırmaz (414 → HTTP 500), istek başına 1.000 satır sınırı sayıları ve listeleri
 * sessizce eksiltmez. Gerçek modüller, gerçek istemci, sahte PostgREST (tests/support/postgrest-fake.mjs).
 * Çalıştırma: npm run test:unit
 */
process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'http://sahte.test';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'anon';

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { postgrestFake, uuid } from '../support/postgrest-fake.mjs';

const ORG = uuid(1);
const times = (n, make) => Array.from({ length: n }, (_, i) => make(i));
const ctxOf = (supabase, extra = {}) => ({ supabase, org: { id: ORG, slug: 'ofis' }, user: { id: uuid(2) }, can: () => true, hasFeature: () => true, canUseFeature: () => true, ...extra });

describe('YH-1 talep araması', async () => {
  const { listLeads } = await import('@/modules/crm/admin-queries');
  const run = async (filters, customers = times(1000, (i) => ({ id: uuid(i + 10) }))) => {
    const fake = postgrestFake(({ table }) => (table === 'customers' ? customers : { rows: [], count: 1240 }));
    const result = await listLeads(ctxOf(fake.supabase), { page: 1, ...filters });
    return { result, calls: fake.calls, lead: fake.calls.find((c) => c.table === 'leads') };
  };

  test('YH-1a çok müşteriyle eşleşen ad: adres taşmaz, müşteri koşulu aynı sorgudadır, toplam kesilmez', async () => {
    const { result, calls, lead } = await run({ q: 'ilknur' });
    assert.equal(result.total, 1240);
    assert.deepEqual(calls.map((c) => c.table), ['leads'], 'ayrı müşteri kimliği sorgusu yok');
    assert.equal(lead.params.get('customer_id'), null);
    assert.match(lead.params.get('select'), /customer:customers!inner\(/);
    assert.match(lead.params.get('customer.or'), /^\(full_name\.imatch\."[^"]+",email\.ilike\.\*ilknur\*\)$/);
  });
  test('YH-1b telefon parçası yalnız dört rakamdan sonra aranır; ofis, çöp, süzgeç ve sayfa koşulları korunur', async () => {
    const { lead } = await run({ q: '0532 111', status: 'new', assigned: 'me', page: 3 });
    assert.match(lead.params.get('customer.or'), /,phone_key\.like\.\*0532111\*\)$/);
    assert.equal(lead.params.get('organization_id'), `eq.${ORG}`);
    assert.equal(lead.params.get('customer.organization_id'), `eq.${ORG}`);
    assert.equal(lead.params.get('deleted_at'), 'is.null');
    assert.equal(lead.params.get('status'), 'eq.new');
    assert.equal(lead.params.get('assigned_to'), `eq.${uuid(2)}`);
    assert.equal(lead.params.get('order'), 'created_at.desc,id.asc');
    assert.equal(lead.params.get('offset'), '50');
  });
  test('YH-1c arama yokken (ya da tek harfte) müşteri birleştirmesi satır düşürmez', async () => {
    for (const q of [undefined, 'i']) {
      const { lead } = await run({ q });
      assert.match(lead.params.get('select'), /customer:customers\(/);
      assert.doesNotMatch(lead.params.get('select'), /!inner/);
      assert.equal(lead.params.get('customer.or'), null);
      assert.equal(lead.params.get('customer.organization_id'), null);
    }
  });
});

/** Herkese açık okumalar kendi istemcisini kurar: ağ çağrısı sahte PostgREST'e yönlendirilir */
async function withPublicFake(answer, run) {
  const fake = postgrestFake(answer);
  const original = globalThis.fetch;
  globalThis.fetch = fake.fetch;
  try {
    return { result: await run(), calls: fake.calls };
  } finally {
    globalThis.fetch = original;
  }
}

describe('YH-2 site haritası ve yayındaki ilan sayıları', async () => {
  const { getInventoryCounts, getSitemapProperties } = await import('@/modules/properties/queries');

  test('YH-2a site haritası 1.000 ilanda kesilmez; süzgeç ve sıra korunur, sayfa sırası kararlıdır', async () => {
    const all = times(2300, (i) => ({ slug: `ilan-${i}`, updated_at: '2026-12-01T00:00:00Z' }));
    const { result, calls } = await withPublicFake(() => all, () => getSitemapProperties(ORG));
    assert.equal(new Set(result.map((p) => p.slug)).size, 2300);
    assert.deepEqual(calls.map((c) => c.params.get('offset') ?? '0'), ['0', '1000', '2000']);
    for (const c of calls) {
      assert.equal(c.params.get('order'), 'updated_at.desc,id.asc');
      assert.deepEqual([c.params.get('organization_id'), c.params.get('status'), c.params.get('deleted_at'), c.params.get('is_demo')], [`eq.${ORG}`, 'eq.published', 'is.null', 'eq.false']);
    }
  });
  test('YH-2b ana sayfa sayıları bütün yayındaki ilanlardan', async () => {
    const all = times(2300, (i) => ({ listing_type: i % 2 ? 'sale' : 'rent', category: 'konut', type: { slug: 'daire' } }));
    const { result, calls } = await withPublicFake(() => all, () => getInventoryCounts(ORG));
    assert.equal(result.total, 2300);
    assert.deepEqual(result.byListingType, { sale: 1150, rent: 1150 });
    assert.equal(result.combos['sale:daire'], 1150);
    for (const c of calls) assert.deepEqual([c.params.get('order'), c.params.get('status'), c.params.get('deleted_at')], ['id.asc', 'eq.published', 'is.null']);
  });
  test('YH-2c sayfalardan biri okunamazsa yarım sayı gösterilmez (var olan boş durum)', async () => {
    const answer = ({ params }) => (params.get('offset') === '1000' ? { status: 500, body: { code: '57014', message: 'zaman aşımı' } } : times(2300, () => ({ slug: 'x', updated_at: 'y', listing_type: 'sale', category: 'konut', type: null })));
    assert.deepEqual((await withPublicFake(answer, () => getSitemapProperties(ORG))).result, []);
    assert.equal((await withPublicFake(answer, () => getInventoryCounts(ORG))).result.total, 0);
  });
  test('YH-2d tam 1.000 ilanda fazladan yalnız bir boş sayfa sorulur; daha azında tek istek', async () => {
    const run = (n) => withPublicFake(() => times(n, (i) => ({ slug: `i${i}`, updated_at: 'y' })), () => getSitemapProperties(ORG));
    assert.equal((await run(1000)).calls.length, 2);
    assert.equal((await run(999)).calls.length, 1);
  });
});

describe('YH-3 "Fiyatı düşenler" süzgeci', async () => {
  const { searchProperties } = await import('@/modules/properties/queries');
  const ago = (days) => new Date(Date.now() - days * 86_400_000).toISOString();
  /** valid: rozet kuralına uyan düşüş; invalid: yayından önce (taslakta) düzeltilmiş fiyat */
  const candidates = (valid, invalid, extra = {}) =>
    times(valid + invalid, (i) => ({ id: uuid(i + 10), status: 'published', price: 90, price_previous: 100, currency: 'TRY', published_at: ago(i < valid ? 40 : 1), price_dropped_at: ago(5), ...extra }));
  const run = async (rows, currencies = []) => {
    const answer = ({ params }) => {
      const select = params.get('select') ?? '';
      if (select === 'id,price_previous_currency') return currencies.filter((c) => params.get('id').includes(c.id));
      return select.startsWith('id,status,price,') ? rows : { rows: [], count: 777 };
    };
    const { result, calls } = await withPublicFake(answer, () => searchProperties(ORG, { priceDrop: true, page: 1 }));
    const list = calls.find((c) => (c.params.get('select') ?? '').includes('cover:'));
    return { result, calls, list, ids: (key) => (list.params.getAll('id').find((v) => v.startsWith(key)) ?? '').match(/[0-9a-f-]{36}/g) ?? [] };
  };

  test('YH-3a az düşüşte yalnız uyan kimlikler sorulur', async () => {
    const { ids, list } = await run(candidates(3, 2));
    assert.deepEqual(ids('in.'), [uuid(10), uuid(11), uuid(12)]);
    assert.equal(list.params.get('price_dropped_at'), null);
  });
  test('YH-3b çok düşüşte adres taşmaz ve sonuç eksilmez: aday kümesi sorulur, uymayanlar dışlanır', async () => {
    const { result, ids, list } = await run(candidates(1500, 4));
    assert.equal(result.total, 777);
    assert.deepEqual(ids('in.'), [], 'uyan 1.500 kimlik adrese yazılmaz');
    assert.deepEqual(ids('not.in.'), times(4, (i) => uuid(i + 1510)));
    assert.match(list.params.get('price_dropped_at'), /^gte\./);
    assert.deepEqual([list.params.get('organization_id'), list.params.get('status'), list.params.get('deleted_at')], [`eq.${ORG}`, 'eq.published', 'is.null']);
  });
  test('YH-3c çok düşüş, uymayan yok: dışlama yazılmaz', async () => {
    const { ids, list } = await run(candidates(300, 0));
    assert.deepEqual([ids('in.'), ids('not.in.')], [[], []]);
    assert.match(list.params.get('price_dropped_at'), /^gte\./);
  });
  test('YH-3d uyan da uymayan da çoksa en yeni düşüşlerle sınırlanır; adres yine taşmaz', async () => {
    const { ids } = await run(candidates(400, 400));
    assert.deepEqual(ids('in.'), times(100, (i) => uuid(i + 10)));
  });
  test('YH-3e dövizli çok ilanda önceki para birimi parça parça okunur', async () => {
    const rows = candidates(450, 0, { currency: 'USD' });
    const { calls, ids } = await run(rows, rows.slice(0, 449).map((r) => ({ id: r.id, price_previous_currency: 'USD' })));
    assert.equal(calls.filter((c) => c.params.get('select') === 'id,price_previous_currency').length, 5);
    assert.deepEqual(ids('not.in.'), [uuid(459)], 'para birimi bilinmeyen ilan düşüş sayılmaz');
  });
});

describe('YH-4 satış aşamalarındaki açık talep sayısı', async () => {
  const { openLeadCounts } = await import('@/modules/crm/pipeline');
  const stages = [{ id: uuid(101) }, { id: uuid(102) }, { id: uuid(103) }];

  test('YH-4a her aşamanın sayısı ayrı ve tam sayılır; satır okunmaz', async () => {
    const totals = { [uuid(101)]: 4200, [uuid(102)]: 966, [uuid(103)]: 0 };
    const { calls, supabase } = postgrestFake(({ params }) => ({ rows: [], count: totals[params.get('stage_id').slice(3)] }));
    const counts = await openLeadCounts(ctxOf(supabase), stages);
    assert.deepEqual(Object.fromEntries(counts), totals);
    for (const c of calls) {
      assert.equal(c.method, 'HEAD');
      assert.deepEqual([c.params.get('organization_id'), c.params.get('outcome')], [`eq.${ORG}`, 'is.null']);
      assert.equal(c.params.get('deleted_at'), null, 'çöp kutusundakiler dahil (arşivleme kuralıyla aynı)');
    }
  });
  test('YH-4b sayı okunamazsa 0 gösterilmez, hata verilir', async () => {
    const { supabase } = postgrestFake(({ params }) => (params.get('stage_id').endsWith('102') ? { status: 500, body: { code: '57014', message: 'x' } } : []));
    await assert.rejects(openLeadCounts(ctxOf(supabase), stages), /Aşama talep sayıları yüklenemedi/);
  });
  test('YH-4c ekran bu sayıyı kullanır', () => {
    const page = readFileSync(new URL('../../src/app/admin/(panel)/satis/asamalar/page.tsx', import.meta.url), 'utf8');
    assert.match(page, /const open = await openLeadCounts\(ctx, stages\);/);
    assert.doesNotMatch(page, /\.from\('leads'\)/);
  });
});
