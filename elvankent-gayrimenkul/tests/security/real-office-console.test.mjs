/**
 * Konsoldaki "gerçek ofis" işareti (supabase/pending/20270627000001_real_office_console.sql). Gerçek (yerel) Supabase'e karşı; kendi
 * geçici ofislerini (gotest-*) ve kullanıcılarını kurar, sonunda siler.
 *
 *   GO-01  yalnız iki adımlı doğrulanmış süper yönetici; sahip, ziyaretçi, sunucu anahtarı ve kodsuz süper yönetici yazamaz
 *   GO-02  kısa ad birebir yazılmadan işlem yapılmaz; olmayan ofis ve boş yön reddedilir
 *   GO-03  işaretleme ve geri alma: yalnız o ofis; özellikler aynı; işlem kaydında kişisel veri yok; yineleme kayıt üretmez
 *   GO-04  kurgusal ofis iki yönde de değişmez
 *   GO-05  süresi dolmuş işaret yeniden konabilir
 *   GO-06  aynı anda iki istek: tek değişiklik, tek kayıt
 *   GO-07  "yalnız site ve ilan" kipindeki ofiste kapalı bölümler işaretten sonra da kapalı
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { freePrefix } from '../support/org-prefix.mjs';
import { platformActor } from '../support/platform-actor.mjs';
import { elevateToAal2 } from '../support/platform-admin.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; bu testler yalnızca yerel Supabase ile çalışır`);
}
const missing = !url || !anonKey || !serviceKey;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
const anon = missing ? null : createClient(url, anonKey, opts);
let skip = missing ? 'Supabase ortam değişkenleri tanımlı değil' : false;

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Go-${randomBytes(8).toString('hex')}-7a`;
const users = [];
const orgs = [];
let admin;
let kodsuz;

async function makeUser(label, superAdmin = false) {
  const email = `go-${RUN}-${label}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  if (superAdmin) assert.ifError((await service.from('profiles').update({ is_super_admin: true }).eq('id', data.user.id)).error);
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id: data.user.id, client };
}
async function makeOrg(label, grant) {
  const slug = `gotest-${RUN}-${label}`;
  const org = await service.from('organizations').insert({ slug, name: `Gerçek ${label}`, reference_prefix: await freePrefix(service, 'G'), status: 'active' }).select('id').single();
  assert.ifError(org.error);
  const id = org.data.id;
  orgs.push(id);
  assert.ifError((await service.from('subscriptions').insert({ organization_id: id, plan_id: 'kurumsal', status: 'active' })).error);
  if (grant) assert.ifError((await service.from('org_feature_grants').insert({ organization_id: id, reason: 'GO testi', ...grant })).error);
  return { id, slug };
}
const set = (client, o, real, slug = o.slug) => client.rpc('platform_set_real_office', { p_org: o.id, p_slug: slug, p_real: real });
const grants = async (o) => {
  const r = await service.from('org_feature_grants').select('feature_key, enabled, expires_at, granted_by').eq('organization_id', o.id).order('feature_key');
  assert.ifError(r.error);
  return r.data;
};
const features = async (o) => {
  const r = await admin.client.rpc('org_feature_set', { p_org: o.id });
  assert.ifError(r.error);
  return r.data.map((f) => `${f.feature_key}:${f.writable}`).sort();
};
const logs = async (o) => {
  const r = await service.from('audit_logs').select('id, action, actor_id, target_id, target_label, metadata, ip_hash').eq('organization_id', o.id).like('action', 'organization.real_office%').order('id');
  assert.ifError(r.error);
  return r.data;
};

before(async () => {
  if (skip) return;
  const probe = await service.rpc('platform_set_real_office', { p_org: randomUUID(), p_slug: '-', p_real: false });
  if (probe.error?.code === 'PGRST202') {
    if (process.env.CI) throw new Error('CI: bekleyen migration (real_office_console) uygulanmamış');
    skip = 'bekleyen migration (real_office_console) bu veritabanında uygulanmamış';
    return;
  }
  admin = await makeUser('platform', true);
  await elevateToAal2(admin.client, `go-${RUN}`);
  kodsuz = await makeUser('kodsuz', true);
});

after(async () => {
  if (missing) return;
  if (orgs.length) assert.ifError((await service.from('organizations').delete().in('id', orgs)).error);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

describe('GO konsolda gerçek ofis işareti', () => {
  test('GO-01 yalnız iki adımlı doğrulanmış süper yönetici yazar', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('yetki');
    const owner = await makeUser('sahip');
    assert.ifError((await service.from('organization_members').insert({ organization_id: o.id, user_id: owner.id, role: 'owner', status: 'active' })).error);
    const denied = [['sahip', owner.client], ['ziyaretçi', anon], ['sunucu', service], ['kodsuz süper yönetici', kodsuz.client]];
    for (const [label, client] of denied) assert.equal((await set(client, o, true)).error?.code, '42501', label);
    assert.ok((await owner.client.from('org_feature_grants').insert({ organization_id: o.id, feature_key: 'org.demo', enabled: false, reason: 'kendime' })).error, 'sahip işareti doğrudan yazamaz');
    assert.deepEqual(await grants(o), []);
    assert.equal((await set(admin.client, o, true)).data, 'changed');
    for (const [label, client] of denied) assert.equal((await set(client, o, false)).error?.code, '42501', `${label} geri alamaz`);
    await owner.client.from('org_feature_grants').delete().eq('organization_id', o.id);
    assert.equal((await grants(o)).length, 1);
    assert.equal((await logs(o)).length, 1);
  });

  test('GO-02 kısa ad onayı ve geçersiz girdi', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('onay');
    const other = await makeOrg('onay-komsu');
    for (const slug of ['', ' ', null, o.slug.toUpperCase(), `${o.slug} `, other.slug]) {
      assert.equal((await set(admin.client, o, true, slug)).error?.message, 'confirmation_required', JSON.stringify(slug));
    }
    assert.equal((await set(admin.client, o, null)).error?.message, 'invalid_organization');
    assert.equal((await set(admin.client, { id: randomUUID(), slug: o.slug }, true)).error?.message, 'invalid_organization');
    assert.deepEqual([await grants(o), await grants(other), await logs(o)], [[], [], []]);
    assert.equal((await set(admin.client, o, true)).data, 'changed');
    assert.equal((await set(admin.client, o, false, 'yanlis')).error?.message, 'confirmation_required', 'geri alma da onay ister');
    assert.equal((await grants(o)).length, 1);
  });

  test('GO-03 işaretleme ve geri alma yalnız o ofisi etkiler', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('ofis', { feature_key: 'pdf.brochure', enabled: true });
    const other = await makeOrg('komsu');
    const before = await features(o);
    const kept = await grants(o);
    assert.equal((await set(admin.client, o, false)).data, 'unchanged', 'işaretsiz ofiste geri alınacak şey yok');
    assert.equal((await set(admin.client, o, true)).data, 'changed');
    assert.deepEqual((await grants(o)).find((g) => g.feature_key === 'org.demo'), { feature_key: 'org.demo', enabled: false, expires_at: null, granted_by: admin.id });
    assert.equal((await set(admin.client, o, true)).data, 'unchanged');
    assert.deepEqual(await features(o), before, 'özellikler aynı');
    assert.deepEqual(await grants(other), []);
    assert.equal((await set(admin.client, o, false)).data, 'changed');
    assert.deepEqual(await grants(o), kept, 'ofisin öteki hakları yerinde');
    const rows = await logs(o);
    assert.deepEqual(rows.map((r) => r.action), ['organization.real_office_marked', 'organization.real_office_unmarked']);
    for (const r of rows) {
      assert.deepEqual({ target_id: r.target_id, target_label: r.target_label, metadata: r.metadata, ip_hash: r.ip_hash }, { target_id: o.id, target_label: null, metadata: {}, ip_hash: null });
      assert.equal(await platformActor(service, r.id, r), admin.id);
    }
    assert.deepEqual(await logs(other), []);
  });

  test('GO-04 kurgusal ofis değişmez', async (t) => {
    if (skip) return t.skip(skip);
    for (const [label, expires_at] of [['kurgu', null], ['kurgu-eski', '2026-01-01T00:00:00+00:00']]) {
      const o = await makeOrg(label, { feature_key: 'org.demo', enabled: true, expires_at });
      for (const real of [true, false]) assert.equal((await set(admin.client, o, real)).error?.message, 'fictional_office', `${label} ${real}`);
      assert.deepEqual((await grants(o)).map((g) => [g.enabled, g.expires_at]), [[true, expires_at]]);
      assert.deepEqual(await logs(o), []);
    }
  });

  test('GO-05 süresi dolmuş işaret yeniden konur', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('suresi', { feature_key: 'org.demo', enabled: false, expires_at: '2026-01-01T00:00:00Z' });
    assert.equal((await set(admin.client, o, true)).data, 'changed');
    assert.deepEqual((await grants(o)).map((g) => [g.enabled, g.expires_at]), [[false, null]]);
  });

  test('GO-06 eşzamanlı istekler tek kayıt üretir', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('yaris');
    const r = await Promise.all(Array.from({ length: 6 }, () => set(admin.client, o, true)));
    for (const x of r) assert.ifError(x.error);
    assert.equal(r.filter((x) => x.data === 'changed').length, 1);
    assert.equal((await logs(o)).length, 1);
  });

  test('GO-07 "yalnız site ve ilan" kipi işaretten etkilenmez', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('kip', { feature_key: 'org.site_only', enabled: true });
    for (const real of [true, false]) {
      assert.equal((await set(admin.client, o, real)).data, 'changed');
      assert.equal((await anon.rpc('public_site_only', { p_org: o.id })).data, true);
      const c = await service.from('customers').insert({ organization_id: o.id, full_name: 'Test Kişi', phone: '0555 000 00 01' });
      assert.equal(c.error?.message, 'site_only_mode');
    }
  });
});
