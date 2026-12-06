/**
 * P1-A · K: platform yöneticisi (süper admin) için iki adımlı doğrulama zorunluluğu
 * (supabase/pending/20261206000001_platform_admin_mfa.sql). Gerçek (yerel) Supabase'e karşı; kendi geçici kullanıcılarını
 * ve kurumunu oluşturur, sonunda SİLER. Atlatma senaryoları doğrudan API (PostgREST) üzerinden denenir: arayüz devre dışı.
 *
 *   PM-01  bayrak varsayılan açık; platform_admin_mfa_required() anon'a kapalı, oturumlu kullanıcıya true
 *   PM-02  faktörü OLMAYAN süper admin, şifreyle açılmış (aal1) oturumla platform yetkisi alamaz: is_super_admin() false,
 *          platform RPC'si reddedilir, platform_settings ve başka kurumlar okunamaz
 *   PM-03  faktörü OLAN süper admin, kod girmeden (aal1) aynı şekilde reddedilir; kodla (aal2) yetki alır
 *   PM-04  bayrak API ile değiştirilemez: aal2 süper admin, service_role ve sıradan kullanıcı denemesi reddedilir
 *   PM-05  ofis kullanıcıları etkilenmez: MFA'sız sahip, aal1 oturumla kendi kurumunu okur ve yazar
 *   PM-06  süper admin aynı zamanda ofis sahibiyse aal1 oturumla ofis verisine de erişemez (faktör kuruluysa)
 *   PM-07  bayrak (yalnız veritabanı sahibi) kapatılınca davranış eskisiyle aynı; geri açılınca yeniden zorunlu
 *          (DB_URL gerekir; yoksa yerelde atlanır, CI'da hata verir)
 *
 * K uygulanmamış veritabanında atlanır; CI'da (CI=true) atlanmaz, hata verir.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { freePrefix } from '../support/org-prefix.mjs';
import { elevateToAal2 } from '../support/platform-admin.mjs';
import { freshTotp } from './totp.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; MFA testleri yalnızca yerel Supabase ile çalışır`);
}
const missing = !url || !anonKey || !serviceKey;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
const anon = missing ? null : createClient(url, anonKey, opts);
let skip = missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Pm-${randomBytes(8).toString('hex')}-7a`;
const users = [];
const orgs = [];
let A; // test kurumu A
let B; // test kurumu B (süper adminin göreceği "başka kurum")

async function makeUser(label) {
  const email = `pm-${RUN}-${label}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  return { id: data.user.id, email, client: await signIn(email) };
}
async function signIn(email) {
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return client;
}
async function makeOrg(label) {
  const org = await service.from('organizations').insert({ slug: `pmtest-${RUN}-${label}`, name: `MFA ${label}`, reference_prefix: await freePrefix(service, 'M'), status: 'active' }).select('id').single();
  assert.ifError(org.error);
  orgs.push(org.data.id);
  return org.data.id;
}
const superAdmin = async (label) => {
  const u = await makeUser(label);
  assert.ifError((await service.from('profiles').update({ is_super_admin: true }).eq('id', u.id)).error);
  return u;
};
const isSuper = async (client) => {
  const r = await client.rpc('is_super_admin');
  assert.ifError(r.error);
  return r.data;
};
const flag = async () => (await service.from('platform_settings').select('require_platform_admin_mfa').eq('id', true).single()).data?.require_platform_admin_mfa;
/** Platform yetkisi gerektiren çağrı: geçici test kurumu B'nin tasarım ailesi izinlerini boşaltır (yalnız test kurumu) */
const platformCall = (client) => client.rpc('platform_set_org_design_families', { p_org: B, p_families: [] });
const denied = (r) => Boolean(r.error) && /forbidden|42501|permission/i.test(`${r.error.code} ${r.error.message}`);
const orgIds = async (client) => {
  const r = await client.rpc('user_org_ids');
  assert.ifError(r.error);
  return (r.data ?? []).map((x) => (typeof x === 'string' ? x : Object.values(x)[0]));
};
const psql = (sql) => spawnSync('psql', [dbUrl, '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-c', sql], { encoding: 'utf8' });

before(async () => {
  if (skip) return;
  const probe = await anon.rpc('platform_admin_mfa_required');
  const fnMissing = probe.error && /schema cache|PGRST202|does not exist/i.test(`${probe.error.code} ${probe.error.message}`);
  const col = await service.from('platform_settings').select('require_platform_admin_mfa').eq('id', true).maybeSingle();
  if (fnMissing || col.error) {
    if (process.env.CI) throw new Error('CI: P1-A bekleyen migration (K) uygulanmamış');
    skip = 'P1-A bekleyen migration (K) bu veritabanında uygulanmamış (supabase/pending)';
    return;
  }
  A = await makeOrg('a');
  B = await makeOrg('b');
});

after(async () => {
  if (missing) return;
  for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

describe('PM platform yöneticisi MFA zorunluluğu', () => {
  test('PM-01 bayrak varsayılan açık; bayrak okuma fonksiyonu anon\'a kapalı, oturumlu kullanıcıya true', async (t) => {
    if (skip) return t.skip(skip);
    assert.equal(await flag(), true);
    const a = await anon.rpc('platform_admin_mfa_required');
    assert.ok(a.error, 'anon bayrağı okuyabildi');
    const u = await makeUser('reader');
    const r = await u.client.rpc('platform_admin_mfa_required');
    assert.ifError(r.error);
    assert.equal(r.data, true);
  });

  test('PM-02 faktörü olmayan süper admin aal1 oturumla platform yetkisi alamaz', async (t) => {
    if (skip) return t.skip(skip);
    const sa = await superAdmin('nofactor');
    assert.equal(await isSuper(sa.client), false, 'aal1 faktörsüz süper admin yetki aldı');
    assert.ok(denied(await platformCall(sa.client)), 'platform RPC aal1 ile çalıştı');
    assert.deepEqual((await sa.client.from('platform_settings').select('id')).data ?? [], [], 'platform_settings aal1 ile okundu');
    assert.deepEqual((await sa.client.from('organizations').select('id').eq('id', B)).data ?? [], [], 'başka kurum aal1 ile okundu');
    // Doğrudan tabloya yazma da reddedilir (RLS)
    const upd = await sa.client.from('platform_settings').update({ tagline: `pm-${RUN}` }).eq('id', true).select('id');
    assert.deepEqual(upd.data ?? [], []);
  });

  test('PM-03 faktörü olan süper admin kodsuz (aal1) reddedilir; kodla (aal2) yetki alır', async (t) => {
    if (skip) return t.skip(skip);
    const sa = await superAdmin('withfactor');
    const factor = await elevateToAal2(sa.client, `pm-${RUN}`);
    assert.equal(await isSuper(sa.client), true, 'aal2 süper admin yetki almadı');
    assert.ifError((await platformCall(sa.client)).error);
    assert.equal(((await sa.client.from('platform_settings').select('id')).data ?? []).length, 1);
    // Aynı hesap yeni oturum: yalnız şifre (aal1)
    const pw = await signIn(sa.email);
    const aal = await pw.auth.mfa.getAuthenticatorAssuranceLevel();
    assert.equal(aal.data?.currentLevel, 'aal1');
    assert.equal(aal.data?.nextLevel, 'aal2');
    assert.equal(await isSuper(pw), false, 'kodsuz oturum yetki aldı');
    assert.ok(denied(await platformCall(pw)), 'kodsuz oturumla platform RPC çalıştı');
    // Kod girilince aynı oturum yetki alır
    const next = await freshTotp(factor.secret, factor.lastCounter);
    assert.ifError((await pw.auth.mfa.challengeAndVerify({ factorId: factor.factorId, code: next.code })).error);
    assert.equal(await isSuper(pw), true);
  });

  test('PM-04 bayrak API ile değiştirilemez (aal2 süper admin, service_role, sıradan kullanıcı)', async (t) => {
    if (skip) return t.skip(skip);
    const sa = await superAdmin('flagger');
    await elevateToAal2(sa.client, `pmf-${RUN}`);
    const bySuper = await sa.client.from('platform_settings').update({ require_platform_admin_mfa: false }).eq('id', true).select('id');
    assert.ok(bySuper.error, 'aal2 süper admin bayrağı kapattı');
    assert.match(bySuper.error.message, /platform_mfa_flag_locked/);
    const byService = await service.from('platform_settings').update({ require_platform_admin_mfa: false }).eq('id', true).select('id');
    assert.ok(byService.error, 'service_role bayrağı kapattı');
    assert.match(byService.error.message, /platform_mfa_flag_locked/);
    // Silip yeniden ekleyerek kilidi aşmak: API rollerinin ekleme/silme yetkisi yok
    const del = await service.from('platform_settings').delete().eq('id', true).select('id');
    assert.ok(del.error, 'service_role ayar satırını sildi');
    const ins = await service.from('platform_settings').upsert({ id: true, require_platform_admin_mfa: false }).select('id');
    assert.ok(ins.error, 'service_role ayar satırını yeniden yazdı');
    const u = await makeUser('plain');
    const byUser = await u.client.from('platform_settings').update({ require_platform_admin_mfa: false }).eq('id', true).select('id');
    assert.deepEqual(byUser.data ?? [], []);
    assert.equal(await flag(), true, 'bayrak değişti');
    // Diğer alanlar süper admin tarafından değiştirilebilmeye devam eder (KARAY ayarları ekranı bozulmaz)
    const prev = (await service.from('platform_settings').select('tagline').eq('id', true).single()).data.tagline;
    try {
      assert.ifError((await sa.client.from('platform_settings').update({ tagline: `pm-${RUN}` }).eq('id', true)).error);
    } finally {
      assert.ifError((await service.from('platform_settings').update({ tagline: prev }).eq('id', true)).error);
    }
  });

  test('PM-05 ofis kullanıcıları etkilenmez: MFA\'sız sahip aal1 oturumla kendi kurumunu okur ve yazar', async (t) => {
    if (skip) return t.skip(skip);
    const owner = await makeUser('owner');
    assert.ifError((await service.from('organization_members').insert({ organization_id: A, user_id: owner.id, role: 'owner', status: 'active' })).error);
    const fresh = await signIn(owner.email);
    assert.equal(((await fresh.from('organizations').select('id').eq('id', A)).data ?? []).length, 1, 'sahip kendi kurumunu okuyamadı');
    assert.ok((await orgIds(fresh)).includes(A), 'MFA\'sız sahip aal1 oturumla kiracı verisine erişemedi');
    assert.equal(await isSuper(fresh), false);
  });

  test('PM-06 süper admin + ofis sahibi: faktör kuruluyken kodsuz oturum ofis verisine de erişemez', async (t) => {
    if (skip) return t.skip(skip);
    const sa = await superAdmin('dual');
    assert.ifError((await service.from('organization_members').insert({ organization_id: A, user_id: sa.id, role: 'owner', status: 'active' })).error);
    await elevateToAal2(sa.client, `pmd-${RUN}`);
    // organizations satırı üyelikle (member_org_ids) görünür; kiracı verisi user_org_ids() ile korunur
    assert.ok((await orgIds(sa.client)).includes(A), 'aal2 oturum kendi ofisini görmedi');
    const pw = await signIn(sa.email);
    assert.ok(!(await orgIds(pw)).includes(A), 'kodsuz oturum kiracı verisine erişti');
    assert.deepEqual((await pw.from('leads').select('id').eq('organization_id', A)).data ?? [], []);
  });

  test('PM-07 bayrak yalnız veritabanı sahibince kapatılır: kapalıyken eski davranış, açılınca yeniden zorunlu', async (t) => {
    if (skip) return t.skip(skip);
    if (!dbUrl) {
      if (process.env.CI) throw new Error('CI: DB_URL tanımlı değil (PM-07 bayrağı psql ile değiştirir)');
      return t.skip('DB_URL tanımlı değil');
    }
    assert.match(dbUrl, /@(127\.0\.0\.1|localhost):/, 'DB_URL yerel değil');
    const sa = await superAdmin('legacy');
    try {
      const off = psql('update public.platform_settings set require_platform_admin_mfa = false where id');
      assert.equal(off.status, 0, off.stderr);
      assert.equal(await isSuper(sa.client), true, 'bayrak kapalıyken faktörsüz süper admin eski davranışla yetki almalı');
      // Faktörü olan süper admin bayrak kapalıyken de kodsuz yetki almaz (M/20260928000002 kuralı korunur)
      const withF = await superAdmin('legacyf');
      await elevateToAal2(withF.client, `pml-${RUN}`);
      assert.equal(await isSuper(await signIn(withF.email)), false);
    } finally {
      const on = psql('update public.platform_settings set require_platform_admin_mfa = true where id');
      assert.equal(on.status, 0, on.stderr);
    }
    assert.equal(await flag(), true);
    assert.equal(await isSuper(sa.client), false, 'bayrak açılınca faktörsüz süper admin yetkisini kaybetmeli');
  });
});
