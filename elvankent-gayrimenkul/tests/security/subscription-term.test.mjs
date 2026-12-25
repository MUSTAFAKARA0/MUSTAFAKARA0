/**
 * Abonelik dönemi: elle plan atamada süresiz tam hak açılmaz; ödeme olayları yalnız faturalama yetkilisine görünür
 * (supabase/pending/20270524000001_subscription_term.sql, ST).
 * Gerçek (yerel) Supabase'e karşı; kendi geçici kurumlarını (sttest-*) ve kullanıcılarını oluşturur, sonunda SİLER.
 * enforce_subscription_policy / enforce_subscription_limits / enforce_feature_matrix bayraklarına DOKUNMAZ.
 *
 *   ST-01  süper yönetici "Aktif" atarken dönem sonu vermezse varsayılan 1 aylık dönem yazılır (renewal_at boş kalmaz);
 *          aşama süresiz tam hak (active_open_ended) DEĞİL, dönemli tam haktır
 *   ST-02  verilen dönem sonu birebir yazılır (1 yıl); geçmiş/şimdi ve 400 günden uzak tarih reddedilir (invalid_renewal_at),
 *          reddedilen çağrı aboneliği değiştirmez
 *   ST-03  deneme ve ödeme gecikmesi davranışı aynı (deneme 14 gün, ileri dönem sonu yok); bu durumlarda dönem sonu verilemez
 *   ST-04  mevcut süresiz aktif abonelik (Elvankent benzeri) değişmez: tam hak, active_open_ended; başka kurumun ataması etkilemez
 *   ST-05  denetim kaydı (subscription.plan_set) plan, durum ve dönem sonuyla yazılır
 *   ST-06  ofis sahibi ve anon çağıramaz
 *   ST-07  ödeme olayları: sahip ve süper yönetici (aal2) görür; yönetici (admin, settings.manage var / billing.manage yok),
 *          danışman ve başka kurumun sahibi görmez
 *   ST-08  (inceleme O-1) MFA zorunluluğu bayrağı KAPALIYKEN de aal1 süper yönetici plan atayamaz (42501, satır yazılmaz) ve
 *          ödeme olaylarını okuyamaz; aynı anda aal2 süper yönetici atar ve okur; ofis sahibi kendi olaylarını okur
 *          (bayrak psql ile yalnız bu test süresince kapatılır ve eski değerine döndürülür; DB_URL gerekir)
 *   ST-09  (inceleme D-2) platform_open_ended_orgs: süresiz aktif aboneliği olan kurumlar ofis durumundan bağımsız (askıdaki
 *          dahil); iptal bildirimli ve dönemli satır hariç; yalnız süper yönetici
 *   ST-10  (inceleme D-1) plan ataması ödeme olaylarıyla aynı kurum kilidini bekler ('payment:' + kurum; DB_URL gerekir)
 *
 * ST uygulanmamış veritabanında atlanır; CI'da (CI=true) atlanmaz, hata verir.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { freePrefix } from '../support/org-prefix.mjs';
import { ofisSilSql } from '../support/ofis-temizle.mjs';
import { setOrgPlan } from '../support/org-plan.mjs';
import { platformActor } from '../support/platform-actor.mjs';
import { elevateToAal2 } from '../support/platform-admin.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;
if (dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) throw new Error('DB_URL yerel değil');
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; abonelik dönemi testleri yalnızca yerel Supabase ile çalışır`);
}
const missing = !url || !anonKey || !serviceKey;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
const anon = missing ? null : createClient(url, anonKey, opts);
let skip = missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `St-${randomBytes(8).toString('hex')}-7a`;
const DAY = 86_400_000;
const at = (days) => new Date(Date.now() + days * DAY).toISOString();
const users = [];
const orgs = [];
let admin;
let n = 0;

async function makeUser(label) {
  const email = `st-${RUN}-${label}-${++n}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id: data.user.id, client };
}

/** Kurum + abonelik satırı (sub) + sahip */
async function makeOrg(label, sub) {
  const org = await service.from('organizations').insert({ slug: `sttest-${RUN}-${label}`, name: `Dönem ${label}`, reference_prefix: await freePrefix(service, 'D'), status: 'active' }).select('id').single();
  assert.ifError(org.error);
  orgs.push(org.data.id);
  assert.ifError((await service.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Dönem ${label}` })).error);
  assert.ifError((await service.from('subscriptions').insert({ organization_id: org.data.id, plan_id: 'kurumsal', ...sub })).error);
  const owner = await makeUser(`${label}-owner`);
  assert.ifError((await service.from('organization_members').insert({ organization_id: org.data.id, user_id: owner.id, role: 'owner', status: 'active' })).error);
  return { id: org.data.id, owner };
}

const subs = async (org) => (await service.from('subscriptions').select('id, plan_id, status, trial_ends_at, renewal_at, cancelled_at').eq('organization_id', org).order('created_at')).data;
const current = async (org) => (await subs(org)).find((s) => ['trialing', 'active', 'past_due'].includes(s.status));
const core = async (org) => {
  const r = await service.rpc('org_entitlement_core', { p_org: org });
  assert.ifError(r.error);
  return r.data[0];
};
const psql = (sql) => spawnSync('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-c', sql], { encoding: 'utf8' });
const needDb = (t) => {
  if (dbUrl) return false;
  if (process.env.CI) throw new Error('CI: DB_URL tanımlı değil (ST-08 / ST-10 psql gerektirir)');
  t.skip('DB_URL tanımlı değil');
  return true;
};
const setPlan = (client, org, status, renewal) =>
  setOrgPlan(client, { p_org: org, p_plan: 'profesyonel', p_status: status, ...(renewal === undefined ? {} : { p_renewal_at: renewal }) });

before(async () => {
  if (skip) return;
  admin = await makeUser('platform');
  assert.ifError((await service.from('profiles').update({ is_super_admin: true }).eq('id', admin.id)).error);
  await elevateToAal2(admin.client, `st-${RUN}`);
  const probeOrg = await makeOrg('probe', { status: 'trialing', trial_ends_at: at(10) });
  const probe = await setPlan(admin.client, probeOrg.id, 'trialing', null);
  if (probe.error && /function|schema cache|PGRST202/i.test(`${probe.error.code} ${probe.error.message}`)) {
    if (process.env.CI) throw new Error('CI: abonelik dönemi bekleyen migration (ST) uygulanmamış');
    skip = 'abonelik dönemi bekleyen migration (ST) bu veritabanında uygulanmamış (supabase/pending)';
  }
});

after(async () => {
  if (missing) return;
  // Dönemi ileri alan atama ödeme satırı yazar; o satırı olan ofis yalnız silme izniyle silinir
  if (orgs.length && dbUrl) assert.equal(psql(ofisSilSql(orgs)).status, 0);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

describe('ST abonelik dönemi ve ödeme olayı görünürlüğü', () => {
  test('ST-01 "Aktif" dönem sonu verilmeden atanırsa 1 aylık dönem yazılır; süresiz tam hak açılmaz', async (t) => {
    if (skip) return t.skip(skip);
    const org = await makeOrg('default', { status: 'trialing', trial_ends_at: at(5) });
    const before = Date.now();
    assert.ifError((await setPlan(admin.client, org.id, 'active')).error);
    const sub = await current(org.id);
    assert.equal(sub.status, 'active');
    assert.equal(sub.plan_id, 'profesyonel');
    assert.ok(sub.renewal_at, 'elle "Aktif" atama dönem sonusuz (süresiz) abonelik açtı');
    const end = new Date(sub.renewal_at).getTime();
    assert.ok(end > before + 27 * DAY && end < before + 32 * DAY, `varsayılan dönem 1 ay olmalı: ${sub.renewal_at}`);
    const e = await core(org.id);
    assert.deepEqual([e.phase, e.reason], ['full', 'active']);
    // Önceki deneme satırı kapanır (geçmiş korunur)
    assert.equal((await subs(org.id)).length, 2);
  });

  test('ST-02 verilen dönem sonu yazılır; geçmiş, şimdi ve 400 günden uzak tarih reddedilir', async (t) => {
    if (skip) return t.skip(skip);
    const org = await makeOrg('explicit', { status: 'trialing', trial_ends_at: at(5) });
    const target = at(365);
    assert.ifError((await setPlan(admin.client, org.id, 'active', target)).error);
    assert.equal(new Date((await current(org.id)).renewal_at).toISOString(), new Date(target).toISOString());
    const snapshot = await subs(org.id);
    for (const bad of [at(-1), new Date().toISOString(), at(401)]) {
      const r = await setPlan(admin.client, org.id, 'active', bad);
      assert.ok(r.error, `kabul edildi: ${bad}`);
      assert.match(r.error.message, /invalid_renewal_at/);
    }
    assert.deepEqual(await subs(org.id), snapshot, 'reddedilen çağrı aboneliği değiştirdi');
  });

  test('ST-03 deneme ve ödeme gecikmesi davranışı aynı; bu durumlarda dönem sonu verilemez', async (t) => {
    if (skip) return t.skip(skip);
    const org = await makeOrg('trial', { status: 'active', renewal_at: at(20) });
    assert.ifError((await setPlan(admin.client, org.id, 'trialing')).error);
    let sub = await current(org.id);
    assert.equal(sub.status, 'trialing');
    assert.equal(sub.renewal_at, null);
    const trialEnd = new Date(sub.trial_ends_at).getTime();
    assert.ok(trialEnd > Date.now() + 13 * DAY && trialEnd < Date.now() + 15 * DAY, 'deneme 14 gün kalmalı');
    assert.ifError((await setPlan(admin.client, org.id, 'past_due')).error);
    sub = await current(org.id);
    assert.deepEqual([sub.status, sub.trial_ends_at], ['past_due', null]);
    // payment_refund (IK) uygulanmışsa ek sürenin başlangıcı (atama anı) yazılır; yeniden seçmek onu değiştirmez (IK-14)
    const kept = (await service.from('subscription_extension_refunds').select('id').limit(1)).error === null;
    if (kept) assert.ok(Math.abs(new Date(sub.renewal_at) - Date.now()) < 60_000, 'ek süre atama anında başlar');
    else assert.equal(sub.renewal_at, null);
    for (const status of ['trialing', 'past_due']) {
      const r = await setPlan(admin.client, org.id, status, at(30));
      assert.ok(r.error && /invalid_renewal_at/.test(r.error.message), `${status}: dönem sonu kabul edildi`);
    }
  });

  test('ST-04 mevcut süresiz aktif abonelik değişmez (tam hak, active_open_ended)', async (t) => {
    if (skip) return t.skip(skip);
    const legacy = await makeOrg('legacy', { status: 'active' });
    const other = await makeOrg('other', { status: 'trialing', trial_ends_at: at(5) });
    const before = await subs(legacy.id);
    assert.ifError((await setPlan(admin.client, other.id, 'active', at(60))).error);
    assert.deepEqual(await subs(legacy.id), before);
    const e = await core(legacy.id);
    assert.deepEqual([e.phase, e.reason], ['full', 'active_open_ended']);
  });

  test('ST-05 denetim kaydı plan, durum ve dönem sonuyla yazılır', async (t) => {
    if (skip) return t.skip(skip);
    const org = await makeOrg('audit', { status: 'trialing', trial_ends_at: at(5) });
    const target = at(90);
    assert.ifError((await setPlan(admin.client, org.id, 'active', target)).error);
    const log = await service.from('audit_logs').select('id, actor_id, action, metadata').eq('organization_id', org.id).eq('action', 'subscription.plan_set');
    assert.ifError(log.error);
    assert.equal(log.data.length, 1);
    assert.equal(await platformActor(service, log.data[0].id, log.data[0]), admin.id);
    assert.equal(log.data[0].metadata.plan, 'profesyonel');
    assert.equal(log.data[0].metadata.status, 'active');
    assert.equal(new Date(log.data[0].metadata.renewal_at).toISOString(), new Date(target).toISOString());
  });

  test('ST-06 ofis sahibi ve anon çağıramaz', async (t) => {
    if (skip) return t.skip(skip);
    const org = await makeOrg('authz', { status: 'trialing', trial_ends_at: at(5) });
    const before = await subs(org.id);
    assert.ok((await setPlan(org.owner.client, org.id, 'active', at(365))).error, 'ofis sahibi kendine plan atadı');
    assert.ok((await setPlan(anon, org.id, 'active', at(365))).error, 'anon plan atadı');
    assert.deepEqual(await subs(org.id), before);
  });

  test('ST-07 ödeme olayları yalnız sahip (billing.manage) ve süper yöneticiye görünür', async (t) => {
    if (skip) return t.skip(skip);
    const org = await makeOrg('billing', { status: 'active', renewal_at: at(30) });
    const stranger = await makeOrg('stranger', { status: 'active', renewal_at: at(30) });
    const member = async (role) => {
      const u = await makeUser(role);
      assert.ifError((await service.from('organization_members').insert({ organization_id: org.id, user_id: u.id, role, status: 'active' })).error);
      return u;
    };
    const adm = await member('admin');
    const agent = await member('agent');
    const rec = await service.rpc('platform_record_payment_event', { p_org: org.id, p_provider: 'test', p_event_id: `st-${RUN}-pending`, p_status: 'pending' });
    assert.ifError(rec.error);
    const seen = async (client) => {
      const r = await client.from('subscription_payment_events').select('id').eq('organization_id', org.id);
      assert.ifError(r.error);
      return r.data.length;
    };
    assert.equal(await seen(org.owner.client), 1, 'sahip kendi ödeme olayını görmeli');
    assert.equal(await seen(admin.client), 1, 'süper yönetici görmeli');
    assert.equal(await seen(adm.client), 0, 'yönetici (billing.manage yok) ödeme olayını gördü');
    assert.equal(await seen(agent.client), 0, 'danışman ödeme olayını gördü');
    assert.equal(await seen(stranger.owner.client), 0, 'başka kurumun sahibi gördü');
    // Ziyaretçinin tabloda hiç yetkisi yok (hata) ya da satır gelmez
    assert.equal(((await anon.from('subscription_payment_events').select('id').eq('organization_id', org.id)).data ?? []).length, 0);
    // Yönetici aboneliğin kendisini (durum, dönem) görmeye devam eder: yalnız ödeme olayları daraltıldı
    assert.equal(((await adm.client.from('subscriptions').select('id').eq('organization_id', org.id)).data ?? []).length, 1);
  });

  test('ST-08 MFA bayrağı kapalıyken de aal1 süper yönetici plan atayamaz ve ödeme olayı okuyamaz; aal2 yapar', async (t) => {
    if (skip) return t.skip(skip);
    if (needDb(t)) return;
    const org = await makeOrg('aal', { status: 'trialing', trial_ends_at: at(5) });
    const rec = await service.rpc('platform_record_payment_event', { p_org: org.id, p_provider: 'test', p_event_id: `st-${RUN}-aal`, p_status: 'pending' });
    assert.ifError(rec.error);
    const aal1 = await makeUser('aal1-platform');
    assert.ifError((await service.from('profiles').update({ is_super_admin: true }).eq('id', aal1.id)).error);
    const prev = psql('select require_platform_admin_mfa from public.platform_settings where id');
    assert.equal(prev.status, 0, prev.stderr);
    const previous = prev.stdout.trim() === 'f' ? 'false' : 'true';
    try {
      const off = psql('update public.platform_settings set require_platform_admin_mfa = false where id');
      assert.equal(off.status, 0, off.stderr);
      // Bayrak kapalı: aal1 oturum süper yönetici sayılır (eski davranış) — kural yine de aal2 ister
      assert.equal((await aal1.client.rpc('is_super_admin')).data, true, 'ön koşul: bayrak kapalıyken aal1 süper yönetici');
      assert.equal((await aal1.client.rpc('session_aal')).data, 'aal1');
      const before = await subs(org.id);
      for (const [status, renewal] of [['active', at(365)], ['active', undefined], ['trialing', undefined], ['past_due', undefined]]) {
        const r = await setPlan(aal1.client, org.id, status, renewal);
        assert.ok(r.error, `aal1 ${status} atadı`);
        assert.equal(r.error.code, '42501', `${status}: ${r.error.code} ${r.error.message}`);
        assert.match(r.error.message, /forbidden/);
      }
      assert.deepEqual(await subs(org.id), before, 'aal1 reddi aboneliği değiştirdi');
      const events = await aal1.client.from('subscription_payment_events').select('id').eq('organization_id', org.id);
      assert.ifError(events.error);
      assert.equal(events.data.length, 0, 'aal1 süper yönetici ödeme olayını gördü');
      // Aynı anda aal2 süper yönetici (admin) atar ve okur; ofis sahibi kendi olayını okur
      assert.equal((await admin.client.from('subscription_payment_events').select('id').eq('organization_id', org.id)).data.length, 1);
      assert.equal((await org.owner.client.from('subscription_payment_events').select('id').eq('organization_id', org.id)).data.length, 1);
      assert.ifError((await setPlan(admin.client, org.id, 'active', at(30))).error);
      assert.equal((await current(org.id)).status, 'active');
    } finally {
      const restore = psql(`update public.platform_settings set require_platform_admin_mfa = ${previous} where id`);
      assert.equal(restore.status, 0, `MFA bayrağı geri yüklenemedi: ${restore.stderr}`);
    }
  });

  test('ST-09 süresiz aktif kurumlar: ofis durumundan bağımsız, iptal bildirimli ve dönemli satır hariç; yalnız süper yönetici', async (t) => {
    if (skip) return t.skip(skip);
    const open = await makeOrg('oe-open', { status: 'active' });
    const suspended = await makeOrg('oe-susp', { status: 'active' });
    assert.ifError((await service.from('organizations').update({ status: 'suspended' }).eq('id', suspended.id)).error);
    const noticed = await makeOrg('oe-cancel', { status: 'active', cancelled_at: at(-1) });
    const dated = await makeOrg('oe-dated', { status: 'active', renewal_at: at(30) });
    const r = await admin.client.rpc('platform_open_ended_orgs');
    assert.ifError(r.error);
    const ids = new Set(r.data);
    assert.ok(ids.has(open.id), 'süresiz aktif listede yok');
    assert.ok(ids.has(suspended.id), 'askıdaki ofisin süresiz aboneliği listede yok');
    assert.ok(!ids.has(noticed.id), 'iptal bildirimli satır süresiz sayıldı');
    assert.ok(!ids.has(dated.id), 'dönemli satır süresiz sayıldı');
    // Tanım veritabanı aşama hesabıyla aynı
    assert.equal((await core(noticed.id)).reason === 'active_open_ended', false);
    assert.equal((await core(suspended.id)).reason, 'active_open_ended');
    const own = await open.owner.client.rpc('platform_open_ended_orgs');
    assert.ok(own.error, 'ofis sahibi süresiz listeyi okudu');
    assert.ok((await anon.rpc('platform_open_ended_orgs')).error, 'anon süresiz listeyi okudu');
  });

  test('ST-10 plan ataması ödeme olaylarıyla aynı kurum kilidini bekler', async (t) => {
    if (skip) return t.skip(skip);
    if (needDb(t)) return;
    const org = await makeOrg('lock', { status: 'trialing', trial_ends_at: at(5) });
    // Ödeme olayının aldığı kilit 3 sn tutulur; atama kilidin bırakılmasını beklemeli
    const holder = spawn('psql', [dbUrl, '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-c',
      `begin; select pg_advisory_xact_lock(hashtextextended('payment:' || '${org.id}', 0)); select pg_sleep(3); commit;`], { stdio: 'ignore' });
    const done = new Promise((res) => holder.on('exit', res));
    await new Promise((r) => setTimeout(r, 800));
    const started = Date.now();
    assert.ifError((await setPlan(admin.client, org.id, 'active', at(30))).error);
    const waited = Date.now() - started;
    assert.equal(await done, 0, 'kilit tutucu psql başarısız');
    assert.ok(waited >= 1500, `atama kilidi beklemedi (${waited} ms)`);
    assert.equal((await current(org.id)).status, 'active');
  });
});
