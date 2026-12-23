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
