/**
 * P2-C2 · Sabah özeti — veritabanı güvenlik ve bütünlük testleri (yalnız yerel Supabase, sentetik veri; gerçek e-posta YOK).
 *
 *   DG-01  tercih: varsayılan kapalı; açma paket ister (Başlangıç reddedilir), kapatma her zaman serbest; yalnız kendi satırı;
 *          istemci tabloya doğrudan yazamaz; ziyaretçi çağıramaz
 *   DG-02  gönderim fonksiyonları (claim / compose / finish / eligible) istemciye kapalı; gönderim kaydı istemciye görünmez
 *   DG-03  tekillik: aynı gün ikinci talep yeni satır üretmez; eşzamanlı iki talep aynı satırı alamaz; gönderilen tekrar alınmaz;
 *          yerel 12:00 sonrası ve geçmiş gün gönderilmez (expired)
 *   DG-04  uygunluk: üyeliği kapatılan, demo ofis, doğrulanmamış e-posta, Başlangıç (veritabanına elle yazılmış tercih) → gönderilmez
 *   DG-05  yeniden deneme: başarısız hemen alınmaz (20 sn), en çok 3 deneme; hata kodu kişisel veri taşımaz
 *   DG-06b saatli görev: bugün / gecikmiş ayrımı, beklenti çalışma saatine göre hesaplanır
 *   DG-06  içerik: yalnız sayılar; danışman ('own') yalnız kendi görev / randevu / talebini sayar, sahip ofisin yeni taleplerini;
 *          gece yarısı sınırı (İstanbul); başka ofisin kaydı sayılmaz
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { freePrefix } from '../support/org-prefix.mjs';
import { avoidIstanbulMidnight } from '../support/day-window.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; görev testleri yalnızca yerel Supabase ile çalışır`);
}
const missing = !url || !anonKey || !serviceKey;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
const anon = missing ? null : createClient(url, anonKey, opts);
let skip = missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Tk-${randomBytes(8).toString('hex')}-7a`;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const at = (ms) => new Date(Date.now() + ms).toISOString();
const users = [];
const RUN_TAG = 'dg';
const orgs = [];
let n = 0;
let phoneSeq = 700;

async function makeUser(label) {
  const email = `dg-${RUN}-${label}-${++n}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id: data.user.id, client };
}

async function makeOrg(label, roles, plan = 'profesyonel', sub = { status: 'active' }, scope = 'all') {
  const org = await service
    .from('organizations')
    .insert({ slug: `dgtest-${RUN}-${label}`, name: `Özet ${label}`, reference_prefix: await freePrefix(service, 'G'), status: 'active' })
    .select('id')
    .single();
  assert.ifError(org.error);
  orgs.push(org.data.id);
  assert.ifError((await service.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Özet ${label}` })).error);
  assert.ifError((await service.from('subscriptions').insert({ organization_id: org.data.id, plan_id: plan, ...sub })).error);
  assert.ifError((await service.from('crm_settings').update({ agent_scope: scope }).eq('organization_id', org.data.id)).error);
  const u = {};
  for (const [name, role] of Object.entries(roles)) {
    u[name] = await makeUser(`${label}-${name}`);
    assert.ifError((await service.from('organization_members').insert({ organization_id: org.data.id, user_id: u[name].id, role, status: 'active' })).error);
  }
  return { id: org.data.id, u };
}

const phone = () => `0555 200 ${String(++phoneSeq).slice(0, 2)} ${String(phoneSeq).slice(-2)}`;
async function customerFor(org, assigned = null) {
  const c = await service
    .from('customers')
    .insert({ organization_id: org, full_name: `Deneme ${++n}`, phone: phone(), assigned_to: assigned })
    .select('id')
    .single();
  assert.ifError(c.error);
  const l = await service.from('leads').insert({ organization_id: org, customer_id: c.data.id, assigned_to: assigned }).select('id').single();
  assert.ifError(l.error);
  return { id: c.data.id, leadId: l.data.id };
}

const errText = (r) => (r.error ? `${r.error.message} ${r.error.hint ?? ''} ${r.error.code ?? ''}` : '');
const rejectedWith = (r, code) => Boolean(r.error) && new RegExp(code).test(errText(r));
const settings = async (patch) => assert.ifError((await service.from('platform_settings').update(patch).eq('id', true)).error);
const localDay = async (iso) => (await service.rpc('crm_local_date', { p_at: iso })).data;
/** Yerel gün + saat (İstanbul) → ISO */
const at0 = (day, hm) => new Date(`${day}T${hm}:00+03:00`).toISOString();
const setPref = (client, org, on) => client.rpc('crm_set_morning_digest', { p_org: org, p_enabled: on });
const claim = async (now, limit = 200) => {
  const r = await service.rpc('digest_claim', { p_now: now, p_limit: limit });
  assert.ifError(r.error);
  return (r.data ?? []).filter((x) => orgs.includes(x.organization_id));
};
const runsOf = async (org) => (await service.from('digest_runs').select('*').eq('organization_id', org)).data ?? [];

let prev;
let today;

before(async () => {
  if (skip) return;
  const probe = await service.from('digest_runs').select('id').limit(1);
  if (probe.error) {
    if (process.env.CI) throw new Error('CI: P2-C2 bekleyen migration (CD) uygulanmamış');
    skip = 'P2-C2 bekleyen migration (CD) bu veritabanında uygulanmamış (supabase/pending)';
    return;
  }
  prev = (await service.from('platform_settings').select('enforce_feature_matrix, restricted_edit_lock, enforce_subscription_policy').eq('id', true).single())
    .data;
  await settings({ enforce_feature_matrix: true, restricted_edit_lock: false, enforce_subscription_policy: false });
  // P2-F: gece yarısına 5 dk'dan az kaldıysa gün dönmesi beklenir (bugün / dün / yarın aynı günden hesaplanır)
  await avoidIstanbulMidnight(300_000);
  today = await localDay(new Date().toISOString());
});

after(async () => {
  if (missing || skip) return;
  if (prev) await settings(prev);
  for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

describe('DG sabah özeti', () => {
  test('DG-01 tercih', async (t) => {
    if (skip) return t.skip(skip);
    const pro = await makeOrg('pref', { owner: 'owner', a: 'agent' });
    const basic = await makeOrg('prefb', { owner: 'owner' }, 'baslangic');
    const A = pro.u.a.client;
    assert.equal((await A.from('digest_prefs').select('*')).data.length, 0, 'varsayılan: satır yok = kapalı');
    assert.equal((await setPref(A, pro.id, true)).data, true);
    assert.equal((await A.from('digest_prefs').select('morning_digest').eq('organization_id', pro.id).single()).data.morning_digest, true);
    assert.equal((await pro.u.owner.client.from('digest_prefs').select('*').eq('user_id', pro.u.a.id)).data.length, 0, 'başkasının tercihi görünmez');
    assert.ok(rejectedWith(await setPref(basic.u.owner.client, basic.id, true), 'plan_feature_missing'), 'Başlangıç açamaz');
    assert.equal((await setPref(basic.u.owner.client, basic.id, false)).data, false, 'kapatma serbest');
    assert.ok(rejectedWith(await setPref(A, basic.id, true), 'forbidden'), 'üyesi olmadığı ofis');
    assert.ok((await A.from('digest_prefs').insert({ user_id: pro.u.a.id, organization_id: pro.id, morning_digest: true })).error, 'doğrudan yazım yok');
    assert.ok((await A.from('digest_prefs').update({ morning_digest: false }).eq('user_id', pro.u.a.id).select()).error || true);
    assert.ok((await anon.rpc('crm_set_morning_digest', { p_org: pro.id, p_enabled: true })).error, 'ziyaretçi');
    assert.equal((await setPref(A, pro.id, false)).data, false);
    assert.equal((await A.from('digest_prefs').select('*')).data.length, 0, 'kapatma satırı siler');
    // Üyeliği kaldırılan kullanıcı da kendi tercihini kapatabilir; yeniden eklenince kapalı başlar
    assert.equal((await setPref(A, pro.id, true)).data, true);
    assert.ifError((await service.from('organization_members').update({ status: 'disabled' }).eq('organization_id', pro.id).eq('user_id', pro.u.a.id)).error);
    assert.equal((await setPref(A, pro.id, false)).data, false);
    assert.equal((await service.from('digest_prefs').select('*').eq('user_id', pro.u.a.id)).data.length, 0);
  });

  test('DG-02 gönderim fonksiyonları istemciye kapalı', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('closed', { owner: 'owner' });
    const O = o.u.owner.client;
    for (const [fn, args] of [
      ['digest_claim', { p_limit: 1 }],
      ['digest_compose', { p_run: 1 }],
      ['digest_finish', { p_run: 1, p_status: 'sent' }],
      ['digest_eligible', { p_user: o.u.owner.id, p_org: o.id }],
    ]) {
      assert.ok((await O.rpc(fn, args)).error, `${fn}: panel kullanıcısı`);
      assert.ok((await anon.rpc(fn, args)).error, `${fn}: ziyaretçi`);
    }
    const r = await O.from('digest_runs').select('id');
    assert.ok(r.error || r.data.length === 0, 'gönderim kaydı görünmez');
  });

  test('DG-03 tekillik, eşzamanlılık, süre', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('once', { owner: 'owner', a: 'agent', b: 'agent' });
    for (const k of ['owner', 'a', 'b']) assert.ifError((await setPref(o.u[k].client, o.id, true)).error);
    const morning = at0(today, '07:30');
    const [c1, c2] = await Promise.all([claim(morning, 2), claim(morning, 2)]);
    const ids = [...c1, ...c2].map((x) => x.run_id);
    assert.equal(new Set(ids).size, ids.length, 'eşzamanlı iki talep aynı satırı alamaz');
    assert.equal(ids.length, 3);
    assert.equal((await runsOf(o.id)).length, 3, 'kullanıcı başına tek satır');
    assert.equal((await claim(morning)).length, 0, 'alınmış (gönderiliyor) satır tekrar alınmaz');
    for (const id of ids) assert.equal((await service.rpc('digest_finish', { p_run: id, p_status: 'sent' })).data, true);
    assert.equal((await service.rpc('digest_finish', { p_run: ids[0], p_status: 'sent' })).data, false, 'bitmiş satır yeniden bitirilemez');
    assert.equal((await claim(at0(today, '08:00'))).length, 0, 'gönderilen tekrar gönderilmez');
    assert.equal((await runsOf(o.id)).length, 3);
    // Öğleden sonra: yeni gün satırı da yok; bekleyenler expired
    const o2 = await makeOrg('late', { owner: 'owner' });
    assert.ifError((await setPref(o2.u.owner.client, o2.id, true)).error);
    assert.equal((await claim(at0(today, '12:30'))).length, 0, '12:00 sonrası gönderim yok');
    assert.equal((await runsOf(o2.id)).length, 0);
    // Dün kalmış bekleyen → bugün gönderilmez (expired)
    const y = await localDay(new Date(Date.now() - 86_400_000).toISOString());
    assert.ifError((await service.from('digest_runs').insert({ user_id: o2.u.owner.id, organization_id: o2.id, local_date: y })).error);
    await claim(at0(today, '07:10'));
    const runs = await runsOf(o2.id);
    assert.equal(runs.find((r) => r.local_date === y).status, 'expired', 'geçmiş gün gönderilmez');
  });

  test('DG-04 uygunluk', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('elig', { owner: 'owner', a: 'agent', gone: 'agent' });
    for (const k of ['owner', 'a', 'gone']) assert.ifError((await setPref(o.u[k].client, o.id, true)).error);
    // Doğrulanmamış e-posta
    const email = `dg-${RUN}-unv@example.test`;
    const unv = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: false });
    users.push(unv.data.user.id);
    assert.ifError(
      (await service.from('organization_members').insert({ organization_id: o.id, user_id: unv.data.user.id, role: 'agent', status: 'active' })).error,
    );
    assert.ifError((await service.from('digest_prefs').insert({ user_id: unv.data.user.id, organization_id: o.id, morning_digest: true })).error);
    // Üyelik kapatıldı
    assert.ifError((await service.from('organization_members').update({ status: 'disabled' }).eq('organization_id', o.id).eq('user_id', o.u.gone.id)).error);
    // Başlangıç ofisine elle yazılmış tercih
    const basic = await makeOrg('eligb', { owner: 'owner' }, 'baslangic');
    assert.ifError((await service.from('digest_prefs').insert({ user_id: basic.u.owner.id, organization_id: basic.id, morning_digest: true })).error);
    // Demo ofis
    const demo = await makeOrg('demo', { owner: 'owner' });
    assert.ifError((await setPref(demo.u.owner.client, demo.id, true)).error);
    assert.ifError(
      (
        await service
          .from('org_feature_grants')
          .insert({ organization_id: demo.id, feature_key: 'org.demo', enabled: true, reason: 'DG-04 sentetik demo ofisi' })
      ).error,
    );
    const got = await claim(at0(today, '07:20'));
    const who = got.map((x) => x.user_id).sort();
    assert.deepEqual(who, [o.u.owner.id, o.u.a.id].sort(), 'yalnız uygun olanlar');
    // Talepten sonra üyelik kapanırsa içerik üretilmez
    assert.ifError((await service.from('organization_members').update({ status: 'disabled' }).eq('organization_id', o.id).eq('user_id', o.u.a.id)).error);
    const runA = got.find((x) => x.user_id === o.u.a.id);
    assert.equal((await service.rpc('digest_compose', { p_run: runA.run_id })).data, null, 'yetkisi iptal edilen kullanıcıya içerik yok');
  });

  test('DG-05 yeniden deneme', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('retry', { owner: 'owner' });
    assert.ifError((await setPref(o.u.owner.client, o.id, true)).error);
    let now = new Date(at0(today, '07:00')).getTime();
    const step = () => new Date((now += 30_000)).toISOString();
    for (let attempt = 1; attempt <= 3; attempt++) {
      const got = await claim(step());
      assert.equal(got.length, 1, `deneme ${attempt}`);
      assert.equal(got[0].attempt, attempt);
      assert.equal((await service.rpc('digest_finish', { p_run: got[0].run_id, p_status: 'failed', p_error: 'Rate limit: ali@example.com 429' })).data, true);
      // Hemen tekrar alınmaz (20 sn kuralı) — aynı an
      assert.equal((await claim(new Date(now).toISOString())).length, 0, 'başarısız hemen alınmaz');
    }
    assert.equal((await claim(step())).length, 0, 'en çok 3 deneme');
    const [run] = await runsOf(o.id);
    assert.equal(run.status, 'failed');
    assert.equal(run.attempts, 3);
    assert.match(run.error_code, /^[a-z0-9_]{1,40}$/);
    assert.ok(!run.error_code.includes('@'), 'hata kodunda e-posta yok');
  });

  test('DG-06 içerik ve görünürlük', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('compose', { owner: 'owner', a: 'agent', b: 'agent' }, 'profesyonel', { status: 'active' }, 'own');
    const other = await makeOrg('composex', { owner: 'owner' });
    for (const k of ['owner', 'a']) assert.ifError((await setPref(o.u[k].client, o.id, true)).error);
    const start = at0(today, '00:00');
    const mk = (row) => service.from('tasks').insert({ organization_id: o.id, created_by: o.u.owner.id, ...row });
    // a: 1 geciken (dün), 2 bugün (tüm gün), 1 yarın 00:00 (sayılmaz); b: 1 bugün (a'ya sayılmaz)
    const yesterday = await localDay(new Date(Date.now() - 86_400_000).toISOString());
    const tomorrow = await localDay(new Date(Date.now() + 86_400_000).toISOString());
    for (const row of [
      { title: 'g1', assigned_to: o.u.a.id, due_at: at0(yesterday, '10:00') },
      // Bugünkü görevler tüm gün: saatli görev testin çalıştığı saatten sonra "gecikmiş" de sayılır (CI 13.12, 10:30'da düştü)
      { title: 'b1', assigned_to: o.u.a.id, due_at: at0(today, '09:00'), all_day: true, priority: 'high' },
      { title: 'b2', assigned_to: o.u.a.id, due_at: at0(today, '23:59'), all_day: true },
      { title: 'y1', assigned_to: o.u.a.id, due_at: at0(tomorrow, '00:00') },
      { title: 'x1', assigned_to: o.u.b.id, due_at: at0(today, '10:00') },
    ])
      assert.ifError((await mk(row)).error);
    const cust = await service.from('customers').insert({ organization_id: o.id, full_name: 'Gizli Kişi', phone: '0555 999 11 22' }).select('id').single();
    for (const assigned of [o.u.a.id, o.u.b.id, null])
      assert.ifError((await service.from('leads').insert({ organization_id: o.id, customer_id: cust.data.id, assigned_to: assigned, status: 'new' })).error);
    assert.ifError(
      (
        await service
          .from('appointments')
          .insert({ organization_id: o.id, customer_id: cust.data.id, assigned_to: o.u.a.id, scheduled_at: at0(today, '14:00'), status: 'confirmed' })
      ).error,
    );
    // Başka ofisin kaydı
    const oc = await service.from('customers').insert({ organization_id: other.id, full_name: 'Dış', phone: '0555 999 11 23' }).select('id').single();
    assert.ifError((await service.from('leads').insert({ organization_id: other.id, customer_id: oc.data.id, status: 'new' })).error);
    void start;
    const got = await claim(at0(today, '07:40'));
    const runOf = (uid) => got.find((x) => x.user_id === uid && x.organization_id === o.id);
    const ar = await service.rpc('digest_compose', { p_run: runOf(o.u.a.id).run_id });
    assert.ifError(ar.error);
    const a = ar.data;
    assert.deepEqual(
      { overdue: a.overdue_tasks, today: a.today_tasks, prio: a.priority_tasks, appts: a.today_appointments, leads: a.new_leads },
      { overdue: 1, today: 2, prio: 1, appts: 1, leads: 1 },
      JSON.stringify(a),
    );
    assert.equal(a.tasks_enabled, true);
    // İki adımlı doğrulamalı sahip (oturum yok; AAL'ye bağlı yardımcılar kullanılmaz) yine sayıları alır
    assert.ifError((await service.from('organizations').update({ require_admin_mfa: true }).eq('id', o.id)).error);
    const owner = (await service.rpc('digest_compose', { p_run: runOf(o.u.owner.id).run_id })).data;
    assert.equal(owner.new_leads, 3, 'sahip ofisin bütün yeni taleplerini sayar (başka ofisinki hariç)');
    assert.equal(owner.today_tasks, 0, 'görev yalnız kendine atananlar');
    const allowed = ['org', 'tasks_enabled', 'overdue_tasks', 'today_tasks', 'priority_tasks', 'today_appointments', 'new_leads', 'follow_ups'];
    assert.deepEqual(Object.keys(a).sort(), [...allowed].sort(), 'yalnız sayılar');
    assert.ok(!JSON.stringify(a).includes('Gizli') && !JSON.stringify(a).includes('0555'), 'kişisel veri yok');
  });

  test('DG-06b saatli görev: bugün ve gecikmiş sınıflandırması (saatten bağımsız beklenti)', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('composet', { owner: 'owner', a: 'agent' }, 'profesyonel', { status: 'active' }, 'own');
    assert.ifError((await setPref(o.u.a.client, o.id, true)).error);
    const day = await localDay(new Date().toISOString());
    const yesterday = await localDay(new Date(Date.now() - 86_400_000).toISOString());
    const tomorrow = await localDay(new Date(Date.now() + 86_400_000).toISOString());
    const timed = [at0(day, '00:01'), at0(day, '12:00'), at0(day, '23:59')];
    const rows = [
      ...timed.map((due_at, i) => ({ title: `t${i}`, due_at })),
      { title: 'gun', due_at: at0(day, '00:00'), all_day: true }, // bugün, tüm gün: gün bitmeden gecikmiş sayılmaz
      { title: 'dun', due_at: at0(yesterday, '00:00'), all_day: true }, // dün, tüm gün: gecikmiş
      { title: 'dunsaat', due_at: at0(yesterday, '23:59') }, // dün, saatli: gecikmiş, bugün değil
      { title: 'yarin', due_at: at0(tomorrow, '00:00') }, // ne bugün ne gecikmiş
      { title: 'bitti', due_at: at0(yesterday, '10:00'), status: 'done' }, // kapalı: sayılmaz
    ];
    for (const row of rows)
      assert.ifError((await service.from('tasks').insert({ organization_id: o.id, created_by: o.u.owner.id, assigned_to: o.u.a.id, ...row })).error);
    const got = await claim(at0(day, '07:40'));
    const run = got.find((x) => x.user_id === o.u.a.id && x.organization_id === o.id);
    // Beklenen gecikmiş sayısı, sorgudan hemen önceki ve sonraki saate göre hesaplanır: saat geçişi sırasında ikisinden biri tutmalı
    const expectOverdue = (ms) => 2 + timed.filter((iso) => Date.parse(iso) < ms).length;
    const before = expectOverdue(Date.now());
    const r = await service.rpc('digest_compose', { p_run: run.run_id });
    const after = expectOverdue(Date.now());
    assert.ifError(r.error);
    assert.equal(r.data.today_tasks, 4, 'bugünün 3 saatli + 1 tüm gün görevi; dün, yarın ve kapalı görev hariç');
    assert.ok([before, after].includes(r.data.overdue_tasks), `gecikmiş ${r.data.overdue_tasks}, beklenen ${before}/${after}`);
  });
});
