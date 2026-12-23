/**
 * Çok kayıtlı ofis: uzun kimlik listesi adresi taşırmaz (414 → HTTP 500), istek başına 1.000 satır sınırı sayıları ve listeleri
 * sessizce eksiltmez. Gerçek modüller, gerçek istemci, sahte PostgREST (tests/support/postgrest-fake.mjs).
 * Çalıştırma: npm run test:unit
 */
process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'http://sahte.test';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'anon';

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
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
