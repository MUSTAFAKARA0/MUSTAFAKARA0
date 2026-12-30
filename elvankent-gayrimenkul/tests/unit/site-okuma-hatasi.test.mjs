// Ofis sitesinin bilgisi okunamazsa site varsayılan değerlerle açılmaz: bakımdaki site okuma hatasında yayında görünmez.
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://sahte.test';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon';
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { postgrestFake, uuid } from '../support/postgrest-fake.mjs';

// next/navigation tarayıcı React'ini ister; burada yalnız notFound adı gerekir
register('data:text/javascript,' + encodeURIComponent("export const resolve = (s, c, n) => (s === 'next/navigation' ? { url: 'data:text/javascript,export const notFound = () => { throw new Error()}', shortCircuit: true } : n(s, c));"));
const { getTenant } = await import('@/platform/tenant/tenant');

const ORG = { id: uuid(1), slug: 'ofis', name: 'Örnek Ofis', is_default: false, reference_prefix: 'OF', status: 'active' };
const ROWS = {
  'rpc/public_tenant': [ORG],
  'rpc/public_tenant_settings': [{ organization_id: ORG.id, display_name: 'Örnek Ofis' }],
  'rpc/public_tenant_domains': [],
  'rpc/org_plan': [],
  'rpc/public_site_config': [{ published: {}, published_version: 4, site_status: 'maintenance', maintenance_message: 'Bakımdayız', feature_overrides: { blog: false } }],
};

const realFetch = globalThis.fetch;
after(() => void (globalThis.fetch = realFetch));

/** Yalnız `failing` işlevi `body` hatasını verir; ötekiler sağlamdır */
function load(failing, body, status = 500) {
  globalThis.fetch = postgrestFake(({ table }) => (table === failing ? { status, body } : (ROWS[table] ?? []))).fetch;
  return getTenant('ofis');
}
const TIMEOUT = { code: '57014', message: 'canceling statement due to statement timeout' };

test('bakımdaki site: sağlam yanıtta bakımda, okuma hatasında yayında sayılmaz', async () => {
  const t = await load(null);
  assert.deepEqual([t.site.status, t.site.version, t.site.overrides.blog], ['maintenance', 4, false]);
  for (const rpc of ['public_site_config', 'public_site_state', 'public_tenant_settings', 'public_tenant_domains', 'org_plan']) await assert.rejects(load(`rpc/${rpc}`, TIMEOUT), /Site bilgisi yüklenemedi/, rpc);
});

test('site yapılandırması işlevi olmayan eski şemada site varsayılan görünümle açılır', async () => {
  const t = await load('rpc/public_site_config', { code: 'PGRST202', message: 'not found' }, 404);
  assert.deepEqual([t.site.status, t.site.version, t.site.statusUnread], ['active', 0, false]);
});
