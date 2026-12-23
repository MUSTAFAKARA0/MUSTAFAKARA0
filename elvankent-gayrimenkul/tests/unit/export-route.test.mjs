/**
 * Dışa aktarma ucunun GERÇEK sorguları (src/app/api/admin/export/[entity]/route.ts): RLS'e ek olarak etkin ofis süzgeci. Birden çok
 * ofise üye kişide RLS bütün ofislerini gösterir; yalnız etkin ofisin kaydı dosyaya girmelidir. Oturum, denetim kaydı ve istek
 * parmak izi taklit edilir; istemci gerçektir, ağ sahtedir (postgrest-fake.mjs).
 * Çalıştırma: npm run test:unit
 */
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { postgrestFake, uuid } from '../support/postgrest-fake.mjs';

const stubs = {
  '@/platform/auth/session': 'export const getOrgContext = async () => globalThis.__exportTest.ctx;',
  '@/platform/audit': 'export const logSecurityEvent = async (e) => void globalThis.__exportTest.events.push(e);',
  '@/lib/request': "export const getRequestFingerprint = async () => ({ ipHash: 'ozet' });",
};
register(
  'data:text/javascript,' +
    encodeURIComponent(`const stubs = ${JSON.stringify(stubs)};
export async function resolve(s, c, n) { return s in stubs ? { url: 'data:text/javascript,' + encodeURIComponent(stubs[s]), shortCircuit: true } : n(s, c); }`),
  import.meta.url,
);
const { GET } = await import('../../src/app/api/admin/export/[entity]/route.ts');

const ORG = uuid(1);
const TABLES = { ilanlar: 'properties', musteriler: 'customers', talepler: 'leads' };

describe('DA dışa aktarma ucu', () => {
  let fake;
  const state = (globalThis.__exportTest = { ctx: null, events: [] });
  const rows = Array.from({ length: 1001 }, (_, i) => ({ id: uuid(i + 10), created_at: '2026-12-01T00:00:00+00:00' }));
  // İki sayfa: ikinci istek son satırdan sürer; süzgeçler her sayfada aranır
  beforeEach(() => {
    fake = postgrestFake(({ params }) => (params.get('or') ? rows.slice(1000) : rows.slice(0, 1000)));
    state.events = [];
    state.ctx = { supabase: fake.supabase, org: { id: ORG, slug: 'ofis' }, user: { id: uuid(2) }, can: () => true };
  });
  const get = (entity) => GET(new Request(`http://ofis.test/api/admin/export/${entity}?format=json`), { params: Promise.resolve({ entity }) });

  for (const [entity, table] of Object.entries(TABLES)) {
    test(`DA-01 ${entity}: her sayfa yalnız etkin ofisten okunur`, async () => {
      const res = await get(entity);
      assert.equal(res.status, 200);
      assert.equal((await res.json()).count, 1001);
      assert.deepEqual(fake.calls.map((c) => c.table), [table, table]);
      for (const { params } of fake.calls) {
        assert.deepEqual(params.getAll('organization_id'), [`eq.${ORG}`]);
        // Müşteri ve talepte çöp kutusu dışarıda; ilanda dahil (dosyada "Çöp kutusunda" sütunu var)
        assert.equal(params.get('deleted_at'), entity === 'ilanlar' ? null : 'is.null');
      }
      assert.deepEqual([state.events[0].orgId, state.events[0].metadata.rows], [ORG, 1001]);
    });
  }
  test('DA-02 yetki yoksa hiçbir tablo okunmaz', async () => {
    state.ctx.can = (p) => p !== 'data.export';
    assert.equal((await get('musteriler')).status, 403);
    assert.equal(fake.calls.length, 0);
  });
});
