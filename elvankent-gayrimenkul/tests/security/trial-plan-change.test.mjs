/**
 * TP: denemedeki ofiste paket değişikliği tek işlemde (supabase/pending/20270614000007_trial_plan_change.sql). Gerçek (yerel)
 * Supabase'e karşı; kendi geçici kurumlarını ve kullanıcılarını oluşturur, sonunda SİLER. Platform bayraklarına dokunmaz.
 *
 *   TP-01  paket değişir, deneme bitişi BİREBİR (mikrosaniye) aynı kalır; tek güncel abonelik; tek denetim kaydı
 *   TP-02  yinelenen istek 'unchanged': yeni satır ve denetim kaydı yok (yanıtı kaybolan istek güvenle yinelenir)
 *   TP-03  işlemin ortasında hata: hiçbir şey değişmez (eski satır denemede kalır)
 *   TP-04  arada ödenmiş aboneliğe geçmiş / gecikmiş / aboneliği olmayan / bilinmeyen ofis: no_trial_subscription, yazma yok
 *   TP-05  bitiş ya da paket ekrandakinden farklı: subscription_changed; bitmiş deneme: trial_expired; bilinmeyen paket: invalid_plan
 *   TP-06  yalnız aal2 süper yönetici: aal1 süper yönetici, ofis sahibi, ziyaretçi ve service_role reddedilir, yazma yok
 *   TP-07  gerçek yarış (iki ayrı veritabanı bağlantısı): ikinci istek ofis kilidinde BEKLER; birincisi commit edince
 *          'subscription_changed' alır. Tek değişiklik, bitiş korunur
 *   TP-08  gerçek yarış: aynı istek iki bağlantıdan; ikincisi 'unchanged' alır
 *   TP-09  ödeme olaylarıyla yarış: kilit başka bağlantıdayken abonelik ödenmişe geçer; paket değişikliği bunu görür ve reddeder
 *   TP-10  eşzamanlı HTTP istekleri: değişen istek sayısı = denetim kaydı sayısı; bitiş hiç değişmez
 *
 * DB_URL (yerel psql) gerektiren testler yerelde DB_URL yoksa görünür biçimde atlanır; CI'da atlanmaz, hata verir.
 * TP uygulanmamış veritabanında atlanır; CI'da (CI=true) atlanmaz, hata verir.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { freePrefix } from '../support/org-prefix.mjs';
import { platformActor } from '../support/platform-actor.mjs';
import { elevateToAal2 } from '../support/platform-admin.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error('NEXT_PUBLIC_SUPABASE_URL yerel değil; TP testleri yalnızca yerel Supabase ile çalışır');
}
const missing = !url || !anonKey || !serviceKey;
if (missing && process.env.CI) throw new Error('CI: Supabase ortam değişkenleri eksik; TP testleri CI\'da atlanamaz');
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
const anon = missing ? null : createClient(url, anonKey, opts);
let skip = missing ? 'Supabase ortam değişkenleri tanımlı değil' : false;

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Tp-${randomBytes(8).toString('hex')}-7a`;
const DAY = 86_400_000;
const at = (days) => new Date(Date.now() + days * DAY).toISOString();
const users = [];
const orgs = [];
let n = 0;
let admin;
let adminAal1;

async function makeUser(label) {
  const email = `tp-${RUN}-${label}-${++n}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id: data.user.id, client };
}

/** sub=null: aboneliği olmayan ofis */
async function makeOrg(sub = { status: 'trialing', trial_ends_at: at(59) }) {
  const org = await service.from('organizations').insert({ slug: `tp-${RUN}-${++n}`, name: `TP ${RUN} ${n}`, reference_prefix: await freePrefix(service, 'T'), status: 'active' }).select('id').single();
  assert.ifError(org.error);
  orgs.push(org.data.id);
  if (sub) assert.ifError((await service.from('subscriptions').insert({ organization_id: org.data.id, plan_id: 'baslangic', ...sub })).error);
  return org.data.id;
}

const rows = async (org) => {
  const r = await service.from('subscriptions').select('id, plan_id, status, trial_ends_at, renewal_at').eq('organization_id', org).order('created_at');
  assert.ifError(r.error);
  return r.data;
};
const current = async (org) => (await rows(org)).filter((s) => ['trialing', 'active', 'past_due'].includes(s.status));
const audits = async (org) => {
  const r = await service.from('audit_logs').select('id, actor_id, metadata').eq('organization_id', org).eq('action', 'subscription.trial_plan_changed');
  assert.ifError(r.error);
  return r.data;
};
const change = (client, org, plan, expectedPlan, expectedEnd) =>
  client.rpc('platform_change_trial_plan', { p_org: org, p_plan: plan, p_expected_plan: expectedPlan, p_expected_trial_end: expectedEnd });
/** Reddedilen istek hiçbir satır yazmaz */
async function rejects(client, org, args, code) {
  const before = await rows(org);
  const r = await change(client, org, ...args);
  assert.ok(r.error, 'reddedilmeli');
  if (code) assert.equal(r.error.message, code);
  assert.deepEqual(await rows(org), before, 'abonelik satırları değişmemeli');
  assert.equal((await audits(org)).length, 0, 'denetim kaydı yazılmamalı');
  return r.error;
}

const dbUrl = process.env.DB_URL;
const localDb = Boolean(dbUrl) && /^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl);
const needLocalDb = (t) => {
  if (localDb) return false;
  if (process.env.CI) throw new Error('CI: DB_URL yerel psql adresi değil / yok; TP yarış testleri CI\'da atlanamaz');
  t.skip('DB_URL yerel değil / yok');
  return true;
};
const PSQL = [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'];
const psql = (sql) => {
  const r = spawnSync('psql', PSQL, { input: sql, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
};
/** Ayrı psql süreci = ayrı veritabanı bağlantısı; çıktı akış hâlinde izlenir. finish() girdiyi kapatır */
const session = (app) => {
  const p = spawn('psql', PSQL);
  const st = { out: '', closed: false };
  p.stdout.on('data', (d) => { st.out += d; });
  p.stderr.on('data', (d) => { st.out += d; });
  st.done = new Promise((resolve) => p.on('close', (status) => { st.closed = true; resolve(status); }));
  st.send = (sql) => p.stdin.write(`${sql}\n`);
  st.finish = (sql = '') => { p.stdin.end(`${sql}\n`); return st.done; };
  st.send(`set application_name = '${app}'; set statement_timeout = '30s';`);
  return st;
};
const waitFor = async (pred, timeoutMs = 20_000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (await pred()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
};
const waits = (app) => psql(`select a.wait_event_type || '/' || l.locktype from pg_stat_activity a join pg_locks l on l.pid = a.pid and not l.granted where a.application_name = '${app}';`);
const callSql = (tag, org, plan, expectedPlan, end) => `begin;
  select set_config('request.jwt.claims', '${JSON.stringify({ sub: admin.id, role: 'authenticated', aal: 'aal2' })}', true) is null;
  set local role authenticated;
  do $t$ begin
    raise notice '${tag}=%', public.platform_change_trial_plan('${org}'::uuid, '${plan}', '${expectedPlan}', '${end}'::timestamptz);
  exception when others then
    raise notice '${tag}_HATA=%', sqlerrm;
  end $t$;`;

before(async () => {
  if (skip) return;
  const probe = await service.rpc('platform_change_trial_plan', { p_org: randomUUID(), p_plan: 'yok', p_expected_plan: 'yok', p_expected_trial_end: at(1) });
  if (probe.error?.code === 'PGRST202') {
    if (process.env.CI) throw new Error('CI: bekleyen migration (trial_plan_change) uygulanmamış');
    skip = 'bekleyen migration (trial_plan_change) bu veritabanında uygulanmamış';
    return;
  }
  admin = await makeUser('platform');
  assert.ifError((await service.from('profiles').update({ is_super_admin: true }).eq('id', admin.id)).error);
  await elevateToAal2(admin.client, `tp-${RUN}`);
  adminAal1 = await makeUser('platform-aal1');
  assert.ifError((await service.from('profiles').update({ is_super_admin: true }).eq('id', adminAal1.id)).error);
});

after(async () => {
  if (missing) return;
  if (orgs.length) await service.from('audit_logs').delete().in('organization_id', orgs);
  for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

describe('TP denemede paket değişikliği tek işlemde', () => {
  test('TP-01 paket değişir, bitiş birebir aynı; tek güncel abonelik; tek denetim kaydı', async (t) => {
    if (skip) return t.skip(skip);
    // Mikrosaniyeli bitiş: ekrandan gelen milisaniyelik değer kabul edilir, satırdaki değer yuvarlanmaz
    const precise = at(59).replace(/\.(\d{3})Z$/, '.$1457+00:00');
    const org = await makeOrg({ status: 'trialing', trial_ends_at: precise });
    const [old] = await rows(org);
    const r = await change(admin.client, org, 'kurumsal', 'baslangic', new Date(old.trial_ends_at).toISOString());
    assert.ifError(r.error);
    assert.equal(r.data.result, 'changed');
    const cur = await current(org);
    assert.equal(cur.length, 1);
    assert.equal(cur[0].plan_id, 'kurumsal');
    assert.equal(cur[0].status, 'trialing');
    assert.equal(cur[0].trial_ends_at, old.trial_ends_at, 'bitiş birebir');
    assert.equal(cur[0].renewal_at, null);
    assert.equal((await rows(org)).find((s) => s.id === old.id).status, 'cancelled');
    const log = await audits(org);
    assert.equal(log.length, 1);
    assert.equal(await platformActor(service, log[0].id, log[0]), admin.id);
    assert.equal(log[0].metadata.plan_from, 'baslangic');
    assert.equal(log[0].metadata.plan_to, 'kurumsal');
    assert.equal(new Date(log[0].metadata.trial_ends_at).getTime(), new Date(old.trial_ends_at).getTime());
  });

  test('TP-02 yinelenen istek: unchanged, yeni satır ve denetim kaydı yok', async (t) => {
    if (skip) return t.skip(skip);
    const org = await makeOrg();
    const [{ trial_ends_at: end }] = await rows(org);
    assert.equal((await change(admin.client, org, 'kurumsal', 'baslangic', end)).data?.result, 'changed');
    const before = await rows(org);
    const again = await change(admin.client, org, 'kurumsal', 'baslangic', end);
    assert.ifError(again.error);
    assert.equal(again.data.result, 'unchanged');
    assert.deepEqual(await rows(org), before);
    assert.equal((await audits(org)).length, 1);
  });

  test('TP-03 işlemin ortasında hata: hiçbir şey değişmez', async (t) => {
    if (skip) return t.skip(skip);
    if (needLocalDb(t)) return;
    const org = await makeOrg();
    const before = await rows(org);
    // Yalnız bu ofisin yeni satırını reddeden tetikleyici, geri alınan işlemde kurulur (eski satır o ana dek kapatılmış olur)
    const out = session(`tp-${RUN}-hata`);
    await out.finish(`begin;
      create function public.tp_boz() returns trigger language plpgsql as $f$ begin if new.organization_id = '${org}' then raise exception 'yapay_hata'; end if; return new; end $f$;
      create trigger zz_tp_boz before insert on public.subscriptions for each row execute function public.tp_boz();
      ${callSql('H', org, 'kurumsal', 'baslangic', before[0].trial_ends_at).replace('begin;', 'savepoint s;')}
      reset role;
      select 'DURUM=' || string_agg(plan_id || ':' || status || ':' || (trial_ends_at = '${before[0].trial_ends_at}'::timestamptz)::text, ',') from public.subscriptions where organization_id = '${org}';
      rollback;`);
    assert.match(out.out, /H_HATA=yapay_hata/, out.out);
    assert.match(out.out, /^DURUM=baslangic:trialing:true$/m, out.out);
    assert.deepEqual(await rows(org), before);
    assert.equal((await audits(org)).length, 0);
  });

  test('TP-04 denemede olmayan ofis reddedilir; yazma yok', async (t) => {
    if (skip) return t.skip(skip);
    for (const sub of [{ status: 'active', renewal_at: at(300) }, { status: 'past_due', renewal_at: at(-2) }, { status: 'expired', trial_ends_at: at(-5) }, null]) {
      const org = await makeOrg(sub);
      await rejects(admin.client, org, ['kurumsal', 'baslangic', at(59)], 'no_trial_subscription');
    }
    const r = await change(admin.client, randomUUID(), 'kurumsal', 'baslangic', at(59));
    assert.equal(r.error?.message, 'no_trial_subscription');
  });

  test('TP-05 ekrandaki değer eskimişse, deneme bitmişse ya da paket yoksa reddedilir; yazma yok', async (t) => {
    if (skip) return t.skip(skip);
    const org = await makeOrg();
    const [{ trial_ends_at: end }] = await rows(org);
    await rejects(admin.client, org, ['kurumsal', 'baslangic', at(20)], 'subscription_changed');
    await rejects(admin.client, org, ['kurumsal', 'profesyonel', end], 'subscription_changed');
    await rejects(admin.client, org, ['kurumsal', 'baslangic', null], 'subscription_changed');
    await rejects(admin.client, org, ['yok', 'baslangic', end], 'invalid_plan');
    const past = at(-1);
    await rejects(admin.client, await makeOrg({ status: 'trialing', trial_ends_at: past }), ['kurumsal', 'baslangic', past], 'trial_expired');
    await rejects(admin.client, await makeOrg({ status: 'trialing', trial_ends_at: null }), ['kurumsal', 'baslangic', at(5)], 'trial_expired');
    // Bitmesine 1 günden az kalmış deneme de korunur (platform_set_trial_end bunu yapamıyordu)
    const soon = await makeOrg({ status: 'trialing', trial_ends_at: at(0.25) });
    const [s] = await rows(soon);
    assert.equal((await change(admin.client, soon, 'kurumsal', 'baslangic', s.trial_ends_at)).data?.result, 'changed');
    assert.equal((await current(soon))[0].trial_ends_at, s.trial_ends_at);
  });

  test('TP-06 yalnız aal2 süper yönetici', async (t) => {
    if (skip) return t.skip(skip);
    const org = await makeOrg();
    const [{ trial_ends_at: end }] = await rows(org);
    const owner = await makeUser('sahip');
    assert.ifError((await service.from('organization_members').insert({ organization_id: org, user_id: owner.id, role: 'owner', status: 'active' })).error);
    for (const [who, client] of [['aal1 süper yönetici', adminAal1.client], ['ofis sahibi', owner.client], ['ziyaretçi', anon], ['service_role', service]]) {
      const e = await rejects(client, org, ['kurumsal', 'baslangic', end]);
      assert.equal(e.code, '42501', who);
    }
  });

  test('TP-07 gerçek yarış: ikinci istek kilitte bekler, birincisi commit edince subscription_changed alır', async (t) => {
    if (skip) return t.skip(skip);
    if (needLocalDb(t)) return;
    const org = await makeOrg();
    const [{ trial_ends_at: end }] = await rows(org);
    const A = session(`tp-${RUN}-7a`);
    const B = session(`tp-${RUN}-7b`);
    A.send(callSql('A', org, 'kurumsal', 'baslangic', end));
    assert.ok(await waitFor(() => /A=\{.*"changed"/.test(A.out)), A.out);
    B.send(callSql('B', org, 'profesyonel', 'baslangic', end));
    assert.ok(await waitFor(() => waits(`tp-${RUN}-7b`) === 'Lock/advisory'), `B kilitte gözlenemedi: ${B.out}`);
    assert.doesNotMatch(B.out, /B=|B_HATA=/, 'A commit etmeden B sonuçlanmamalı');
    assert.equal(await A.finish('commit;'), 0, A.out);
    assert.equal(await B.finish('commit;'), 0, B.out);
    assert.match(B.out, /B_HATA=subscription_changed/, B.out);
    const cur = await current(org);
    assert.deepEqual(cur.map((s) => [s.plan_id, s.status, s.trial_ends_at]), [['kurumsal', 'trialing', end]]);
    assert.equal((await rows(org)).length, 2);
    assert.equal((await audits(org)).length, 1);
  });

  test('TP-08 gerçek yarış: aynı istek iki bağlantıdan; ikincisi unchanged', async (t) => {
    if (skip) return t.skip(skip);
    if (needLocalDb(t)) return;
    const org = await makeOrg();
    const [{ trial_ends_at: end }] = await rows(org);
    const A = session(`tp-${RUN}-8a`);
    const B = session(`tp-${RUN}-8b`);
    A.send(callSql('A', org, 'kurumsal', 'baslangic', end));
    assert.ok(await waitFor(() => /A=\{.*"changed"/.test(A.out)), A.out);
    B.send(callSql('B', org, 'kurumsal', 'baslangic', end));
    assert.ok(await waitFor(() => waits(`tp-${RUN}-8b`) === 'Lock/advisory'), `B kilitte gözlenemedi: ${B.out}`);
    assert.equal(await A.finish('commit;'), 0, A.out);
    assert.equal(await B.finish('commit;'), 0, B.out);
    assert.match(B.out, /B=\{.*"unchanged"/, B.out);
    assert.equal((await rows(org)).length, 2);
    assert.equal((await audits(org)).length, 1);
    assert.equal((await current(org))[0].trial_ends_at, end);
  });

  test('TP-09 ödeme kilidi başka bağlantıdayken abonelik ödenmişe geçer: paket değişikliği reddedilir, 300 günlük dönem kalır', async (t) => {
    if (skip) return t.skip(skip);
    if (needLocalDb(t)) return;
    const org = await makeOrg();
    const [{ trial_ends_at: end }] = await rows(org);
    const P = session(`tp-${RUN}-9p`);
    const B = session(`tp-${RUN}-9b`);
    P.send(`begin; select pg_advisory_xact_lock(hashtextextended('payment:${org}', 0)); update public.subscriptions set status = 'active', trial_ends_at = null, renewal_at = now() + interval '300 days' where organization_id = '${org}'; select 'P_HAZIR';`);
    assert.ok(await waitFor(() => /P_HAZIR/.test(P.out)), P.out);
    B.send(callSql('B', org, 'kurumsal', 'baslangic', end));
    assert.ok(await waitFor(() => waits(`tp-${RUN}-9b`) === 'Lock/advisory'), `B kilitte gözlenemedi: ${B.out}`);
    assert.equal(await P.finish('commit;'), 0, P.out);
    assert.equal(await B.finish('commit;'), 0, B.out);
    assert.match(B.out, /B_HATA=no_trial_subscription/, B.out);
    const cur = await current(org);
    assert.equal(cur.length, 1);
    assert.equal(cur[0].status, 'active');
    assert.ok(new Date(cur[0].renewal_at).getTime() > Date.now() + 299 * DAY);
    assert.equal((await audits(org)).length, 0);
  });

  test('TP-10 eşzamanlı HTTP istekleri: değişen = denetim kaydı; bitiş hiç değişmez', async (t) => {
    if (skip) return t.skip(skip);
    const org = await makeOrg();
    const [{ trial_ends_at: end }] = await rows(org);
    const res = await Promise.all(['kurumsal', 'profesyonel', 'kurumsal', 'profesyonel', 'kurumsal'].map((p) => change(admin.client, org, p, 'baslangic', end)));
    const changed = res.filter((r) => r.data?.result === 'changed').length;
    assert.equal(changed, 1);
    for (const r of res.filter((x) => x.error)) assert.equal(r.error.message, 'subscription_changed');
    assert.equal((await audits(org)).length, 1);
    assert.equal((await rows(org)).length, 2);
    for (const s of await rows(org)) assert.equal(s.trial_ends_at, end);
  });
});
