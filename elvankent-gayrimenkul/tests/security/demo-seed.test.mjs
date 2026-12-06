/**
 * P2-0 · Sentetik demo ofisleri (scripts/seed-demo.mjs). Yerel Supabase'e karşı:
 *   DS-01  iki kez çalıştırma aynı sonucu verir (idempotent): 7 ofis, sayılar değişmez
 *   DS-02  gerçek kişi verisi yok: telefonlar 0555 000 …, e-postalar ayrılmış test alanı, adlar sentetik kalıp
 *   DS-03  her demo ofiste org.demo hakkı; üç paket ve abonelik aşamaları beklenen; Başlangıç kullanıcı kotasını aşmaz
 *   DS-04  --purge iz bırakmaz (demo ofisi ve demo kullanıcısı kalmaz)
 * FM uygulanmamış veritabanında atlanır; CI'da (CI=true) atlanmaz.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) throw new Error('NEXT_PUBLIC_SUPABASE_URL yerel değil');
const missing = !url || !serviceKey;
const service = missing ? null : createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
let skip = missing ? 'Supabase anahtarları tanımlı değil' : false;
const env = { ...process.env, DEMO_SEED_PASSWORD: `Ds-${Date.now()}-local-7a` };
const seed = (...args) => {
  const r = spawnSync(process.execPath, ['scripts/seed-demo.mjs', ...args], { env, encoding: 'utf8', cwd: new URL('../..', import.meta.url).pathname });
  assert.equal(r.status, 0, `seed-demo ${args.join(' ')}: ${r.stderr}`);
  assert.doesNotMatch(r.stdout, /şifresi/i, 'DEMO_SEED_PASSWORD verildiğinde şifre yazdırılmaz');
  return r.stdout;
};
const snapshot = async () => {
  const orgs = (await service.from('organizations').select('id, slug').like('slug', 'demo-%').order('slug')).data ?? [];
  const out = {};
  for (const o of orgs) {
    const c = async (t) => (await service.from(t).select('*', { count: 'exact', head: true }).eq('organization_id', o.id)).count;
    out[o.slug] = { properties: await c('properties'), customers: await c('customers'), leads: await c('leads'), members: await c('organization_members') };
  }
  return out;
};

before(async () => {
  if (skip) return;
  const probe = await service.rpc('org_feature_set_core', { p_org: '00000000-0000-0000-0000-000000000000' });
  if (probe.error) {
    if (process.env.CI) throw new Error('CI: FM bekleyen migration uygulanmamış');
    skip = 'FM bu veritabanında uygulanmamış';
  }
});
after(() => {
  if (!skip) seed('--purge');
});

describe('DS sentetik demo ofisleri', () => {
  test('DS-01 idempotent', async (t) => {
    if (skip) return t.skip(skip);
    seed('--reset');
    const first = await snapshot();
    assert.equal(Object.keys(first).length, 7);
    seed();
    assert.deepEqual(await snapshot(), first, 'ikinci çalıştırma değişiklik yapmaz');
  });

  test('DS-02 gerçek kişi verisi yok', async (t) => {
    if (skip) return t.skip(skip);
    const orgs = (await service.from('organizations').select('id').like('slug', 'demo-%')).data.map((o) => o.id);
    const customers = (await service.from('customers').select('full_name, phone, email').in('organization_id', orgs)).data;
    assert.ok(customers.length > 0);
    for (const c of customers) {
      assert.match(c.phone, /^0555000\d{3,4}$/, `telefon sentetik: ${c.phone}`);
      assert.match(c.email, /@example\.test$/, 'e-posta ayrılmış test alanı');
      assert.match(c.full_name, /^(Deneme|Örnek|Test|Sentetik|Kurgu) (Müşteri|Alıcı|Kiracı|Yatırımcı|Satıcı) \d{2}$/, 'ad sentetik kalıp');
    }
    const settings = (await service.from('organization_settings').select('email').in('organization_id', orgs)).data;
    for (const s of settings) assert.match(s.email ?? '', /@example\.test$/);
    const users = (await service.auth.admin.listUsers({ perPage: 1000 })).data.users.filter((u) => /^demo-/.test(u.email ?? ''));
    assert.ok(users.length >= 7);
    for (const u of users) assert.match(u.email, /^demo-[a-z-]+-[a-z0-9]+@example\.test$/);
  });

  test('DS-03 demo işareti, paketler, aşamalar, kota', async (t) => {
    if (skip) return t.skip(skip);
    const orgs = (await service.from('organizations').select('id, slug').like('slug', 'demo-%')).data;
    const expect = { 'demo-baslangic': 'full', 'demo-profesyonel': 'full', 'demo-kurumsal': 'full', 'demo-pro-deneme': 'full', 'demo-pro-ek-sure': 'grace', 'demo-pro-kisitli': 'restricted', 'demo-pro-aski': 'suspended' };
    for (const o of orgs) {
      const demo = await service.rpc('org_has_feature_core', { p_org: o.id, p_key: 'org.demo' });
      assert.ifError(demo.error);
      assert.equal(demo.data, true, `${o.slug}: org.demo`);
      const phase = (await service.rpc('org_entitlement_core', { p_org: o.id })).data[0].phase;
      assert.equal(phase, expect[o.slug], `${o.slug}: aşama`);
    }
    const plans = (await service.from('subscriptions').select('plan_id, organization_id').in('organization_id', orgs.map((o) => o.id))).data;
    assert.deepEqual([...new Set(plans.map((p) => p.plan_id))].sort(), ['baslangic', 'kurumsal', 'profesyonel']);
    const basic = orgs.find((o) => o.slug === 'demo-baslangic');
    const members = (await service.from('organization_members').select('user_id', { count: 'exact', head: true }).eq('organization_id', basic.id)).count;
    assert.ok(members <= 3, 'Başlangıç kullanıcı kotası (3) aşılmaz');
  });

  test('DS-04 --purge iz bırakmaz', async (t) => {
    if (skip) return t.skip(skip);
    seed('--purge');
    assert.deepEqual(await snapshot(), {});
    const users = (await service.auth.admin.listUsers({ perPage: 1000 })).data.users.filter((u) => /^demo-[a-z-]+-[a-z0-9]+@example\.test$/.test(u.email ?? ''));
    assert.equal(users.length, 0);
  });
});
