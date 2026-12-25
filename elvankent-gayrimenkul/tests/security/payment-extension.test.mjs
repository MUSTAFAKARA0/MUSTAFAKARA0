/**
 * P6-2 · PX: elle dönem uzatma (supabase/pending/20270607000001_payment_manual_extension.sql). Gerçek (yerel) Supabase'e
 * karşı; kendi geçici kurumlarını (pxtest-*) ve kullanıcılarını oluşturur, sonunda SİLER. Platform bayraklarına
 * (require_platform_admin_mfa, accept_online_payments, enforce_*) DOKUNMAZ. Gerçek ödeme / sağlayıcı yoktur.
 *
 *   PX-01  yalnız aal2 süper yönetici: anon, ofis sahibi (billing.manage), danışman, service_role ve aal1 süper yönetici
 *          REDDEDİLİR (oturum açmış çağrılarda yalnız 42501); reddedilen çağrı hiçbir satır yazmaz. (B-2) PX'in KENDİ
 *          session_aal() = 'aal2' koşulu ayrıca sınanır: MFA bayrağı (yalnız geri alınan işlem içinde) kapalıyken
 *          is_super_admin() = true olan aal1 süper yönetici PX'in kendi ret ipucuyla reddedilir; aal2 karşı kontrolü uzatır
 *   PX-02  aal2 süper yönetici uzatır: olay kimliği sunucuda üretilir (manual-ext-…), olay PP üzerinden uygulanır, dönem sonu
 *          ilerler; denetimde not METNİ yok; not yalnız KARAYS notlarına eklenir
 *   PX-03  yalnız ileri tarih: mevcut dönem sonundan önce / eşit, geçmiş ve 400 günden ileri reddedilir; satır yazılmaz
 *   PX-04  etkin abonelik yoksa (iptal, süresi dolmuş, hiç yok) ve bilinmeyen kurumda reddedilir; geçersiz not reddedilir
 *          ((B-3) yön denetim karakteri U+202A–202E, U+2066–2069 dahil)
 *   PX-05  süresiz aktif dönem sonu kazanır; deneme ve ödeme gecikmesi aktif olur; mevcut aboneliğin planı değişmez
 *   PX-06  kiracı yalıtımı: B sahibi A'nın elle uzatma olayını göremez; olay kimliği istemciden verilemez (imza yok)
 *   PX-07  iptal kaydı: geçmiş tarihli cancelled_at uzatmada kalkar, gelecek tarihli korunur; denetimde cancelled_at_from/_to,
 *          status_from/_to ve dönüşte status
 *   PX-08  ileri tarihli başarısız olay + gecikme: 'applied' döner ama durum past_due kalır; dönüş ve denetim bunu söyler
 *   PX-09  askıdaki / kapalı ofis (organizations.status <> active) uzatılamaz: hata fırlatılmadan result='org_not_active'
 *          döner ve ret KALICI denetim kaydına yazılır (subscription.extension_rejected; not metni yok). Abonelik, ofis, ödeme
 *          olayı ve not satırları önce/sonra aynı; yalnız 1 denetim satırı artar. Yetki denetimi önce gelir (aal1 → 42501,
 *          denetim yazılmaz)
 *   PX-10  dönemi dolmuş active / past_due uzatılır ve active olur
 *   PX-11  birden çok abonelik satırı: yalnız güncel (deneme/aktif/gecikme) satır uzatılır; eski satırlar değişmez
 *   PX-12  ofis yöneticisi (admin, billing.manage yok) reddedilir; null kurum not_found
 *   PX-13  uzatma platform_settings'i ve diğer ofislerin aboneliklerini değiştirmez
 *   PX-14  yeni reddedilen görünmez karakterler (U+0080–009F, U+200B–200F, U+061C, U+2028, U+2029, U+FEFF); LF ve sekme kabul
 *   PX-15  gerçek yarış: iki ayrı bağlantı, ikisi de açık işlemde; birincisi uzatıp commit etmeden kilidi tutar, ikincisi
 *          aynı tarihle çağrılır ve kurum kilidinde BEKLEDİĞİ pg_stat_activity / pg_locks ile gözlenir; birinci commit edince
 *          ikinci not_forward alır. Tek ödeme olayı, tek subscription.extended
 *   PX-15b aynı anda (Promise.all) farklı ileri tarihlerle çağrılar: olay sayısı = başarılı çağrı sayısı = denetim sayısı;
 *          başarısızlar yalnız not_forward; denetim zinciri tutarlı (her period_end_from bir öncekinin period_end_to'su)
 *   PX-16  canlıdaki PP fonksiyonu platform_apply_payment_event gövde özeti 12150da0406bdfc43cae7cd1455cc10f (değişmedi)
 *   PX-17  (D-1) askıya alma yarışı: A ofisi askıya alıp commit etmeden beklerken B'nin uzatması ofis satır kilidinde bekler
 *          (gözlenir); A commit edince B org_not_active döner, abonelik değişmez, ret denetimde kalır
 *   PX-17b (D-1) ters sıra: B'nin uzatma işlemi açıkken A'nın askıya alması bekler; B önce commit olur (uzatma uygulanmış),
 *          sonra askıya alma uygulanır; kilitlenme (deadlock) yok
 *   PX-18  (D-4) girdi doğrulaması ret dalından önce: askıdaki ofis + geçersiz tarih / not → invalid_period_end /
 *          invalid_note, denetim satırı YOK
 *
 * DB_URL (yerel psql) gerektiren testler (PX-01b, PX-15, PX-16, PX-17, PX-17b) yerelde DB_URL yoksa görünür biçimde atlanır;
 * CI'da (CI=true) atlanmaz, hata verir.
 *
 * extension_type (UT) uygulanmışsa eski fonksiyon oturuma kapalıdır: aynı kurallar onu içeriden çağıran türlü fonksiyondan sınanır.
 *
 * PX uygulanmamış veritabanında atlanır; CI'da (CI=true) atlanmaz, hata verir.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { freePrefix } from '../support/org-prefix.mjs';
import { platformActor } from '../support/platform-actor.mjs';
import { elevateToAal2 } from '../support/platform-admin.mjs';
import { ofisSilSql } from '../support/ofis-temizle.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; ödeme testleri yalnızca yerel Supabase ile çalışır`);
}
const missing = !url || !anonKey || !serviceKey;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
const anon = missing ? null : createClient(url, anonKey, opts);
if (missing && process.env.CI) throw new Error('CI: Supabase ortam değişkenleri eksik (NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY); PX testleri CI\'da atlanamaz');
let skip = missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Px-${randomBytes(8).toString('hex')}-7a`;
const DAY = 86_400_000;
const at = (days) => new Date(Date.now() + days * DAY).toISOString();
const users = [];
const orgs = [];
let n = 0;
let admin;
let adminAal1;

async function makeUser(label) {
  const email = `px-${RUN}-${label}-${++n}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id: data.user.id, client };
}

async function makeOrg(label, sub = { status: 'active', renewal_at: at(30) }) {
  const org = await service.from('organizations').insert({ slug: `pxtest-${RUN}-${label}`, name: `Uzatma ${label}`, reference_prefix: await freePrefix(service, 'X'), status: 'active' }).select('id').single();
  assert.ifError(org.error);
  orgs.push(org.data.id);
  assert.ifError((await service.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Uzatma ${label}` })).error);
  let subId = null;
  if (sub) {
    const s = await service.from('subscriptions').insert({ organization_id: org.data.id, plan_id: 'profesyonel', ...sub }).select('id').single();
    assert.ifError(s.error);
    subId = s.data.id;
  }
  const owner = await makeUser(`${label}-owner`);
  assert.ifError((await service.from('organization_members').insert({ organization_id: org.data.id, user_id: owner.id, role: 'owner', status: 'active' })).error);
  return { id: org.data.id, subId, owner };
}

/** UT kuruluysa { p_type } alan fonksiyon, değilse PX'in kendisi (before içinde belirlenir) */
let FN = 'platform_extend_subscription';
let TYPE = {};
const extend = (client, org, end, note) => client.rpc(FN, { p_org: org, p_period_end: end, ...TYPE, ...(note === undefined ? {} : { p_note: note }) });
/** Aynı çağrının SQL karşılığı (notsuz) */
const extendSql = (org, end) => `public.${FN}('${org}'::uuid, ${end}, ${TYPE.p_type ? `'${TYPE.p_type}', ` : ''}null)`;
const events = async (org) => (await service.from('subscription_payment_events').select('*').eq('organization_id', org)).data ?? [];
const subRow = async (id) => (await service.from('subscriptions').select('status, renewal_at, plan_id, cancelled_at').eq('id', id).single()).data;
const ms = (v) => (v ? new Date(v).getTime() : null);
const dbUrl = process.env.DB_URL;
const localDb = Boolean(dbUrl) && /^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl);
/** psql gerektiren test: yerelde DB_URL yoksa görünür atlama; CI'da atlama YOK (hata) */
const needLocalDb = (t) => {
  if (localDb) return false;
  if (process.env.CI) throw new Error('CI: DB_URL yerel psql adresi değil / yok; PX-01b/15/16/17 CI\'da atlanamaz');
  t.skip('DB_URL yerel değil / yok');
  return true;
};
/** psql betiği (yerel; tek işlem). Dönen: { status, out } */
const psql = (sql) => {
  const r = spawnSync('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' });
  return { status: r.status, out: `${r.stdout}\n${r.stderr}` };
};
/** Ayrı psql oturumu (ayrı veritabanı bağlantısı); çıktı akış hâlinde izlenir */
const spawnTracked = (sql) => {
  const p = spawn('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1']);
  const st = { out: '', endedAt: 0 };
  p.stdout.on('data', (d) => { st.out += d; });
  p.stderr.on('data', (d) => { st.out += d; });
  st.done = new Promise((resolve) => p.on('close', (status) => { st.endedAt = Date.now(); resolve(status); }));
  p.stdin.end(sql);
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
/** Uygulama adına göre oturumun verilmemiş (beklenen) kilitleri: "wait_event_type/wait_event/locktype" satırları */
const lockWaits = (app) => psql(`select a.wait_event_type || '/' || a.wait_event || '/' || l.locktype
    from pg_stat_activity a join pg_locks l on l.pid = a.pid and not l.granted where a.application_name = '${app}';`).out.trim();
const auditExt = async (org) => {
  const r = await service.from('audit_logs').select('metadata').eq('organization_id', org).eq('action', 'subscription.extended');
  assert.ifError(r.error);
  return r.data.map((x) => x.metadata);
};
const PX_FORBIDDEN_HINT = 'Dönem uzatma yalnız iki adımlı doğrulanmış platform yöneticisine açıktır.';

before(async () => {
  if (skip) return;
  const probe = await service.rpc('platform_extend_subscription', { p_org: '00000000-0000-4000-8000-000000000000', p_period_end: at(1) });
  if (probe.error?.code === 'PGRST202') {
    if (process.env.CI) throw new Error('CI: P6-2 bekleyen migration (PX) uygulanmamış');
    skip = 'P6-2 bekleyen migration (PX) bu veritabanında uygulanmamış (supabase/pending)';
    return;
  }
  const typed = await service.rpc('platform_extend_subscription_typed', { p_org: '00000000-0000-4000-8000-000000000000', p_period_end: at(1), p_type: 'free' });
  if (typed.error?.code !== 'PGRST202') [FN, TYPE] = ['platform_extend_subscription_typed', { p_type: 'free' }];
  admin = await makeUser('platform');
  assert.ifError((await service.from('profiles').update({ is_super_admin: true }).eq('id', admin.id)).error);
  await elevateToAal2(admin.client, `px-${RUN}`);
  // Süper yönetici ama iki adımlı doğrulama yapmamış (aal1) oturum
  adminAal1 = await makeUser('platform-aal1');
  assert.ifError((await service.from('profiles').update({ is_super_admin: true }).eq('id', adminAal1.id)).error);
});

after(async () => {
  if (missing || skip) return;
  if (orgs.length) await service.from('audit_logs').delete().in('organization_id', orgs);
  // Türlü uzatması olan ofis API'den silinemez; DB_URL yoksa (yalnız yerel elle koşu) eski yol
  if (orgs.length && localDb) assert.equal(psql(ofisSilSql(orgs)).status, 0, 'test ofisleri silinemedi');
  else for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

describe('PX elle dönem uzatma', () => {
  test('PX-01 yalnız aal2 süper yönetici; diğerleri reddedilir ve satır yazılmaz', async (t) => {
    if (skip) return t.skip(skip);
    const a = await makeOrg('yetki');
    const agent = await makeUser('agent');
    assert.ifError((await service.from('organization_members').insert({ organization_id: a.id, user_id: agent.id, role: 'agent', status: 'active' })).error);
    // Oturum açmış çağrılar (ofis sahibi, danışman, aal1 süper yönetici) fonksiyona ULAŞIR ve PX'in kendi denetimiyle 42501
    // alır: PGRST202 (imza bulunamadı) kabul edilmez, yoksa fonksiyon kaybolsa / imza değişse de test geçerdi.
    for (const [who, client] of [['ofis sahibi', a.owner.client], ['danışman', agent.client], ['aal1 süper yönetici', adminAal1.client]]) {
      const r = await extend(client, a.id, at(60));
      assert.ok(r.error, `${who} reddedilmeli`);
      assert.equal(r.error.code, '42501', `${who}: ${r.error.code} ${r.error.message}`);
      assert.equal(r.error.message, 'forbidden', `${who}: ${r.error.message}`);
      assert.equal(r.error.hint, PX_FORBIDDEN_HINT, `${who}: ret PX'in kendi denetiminden gelmeli`);
    }
    // anon ve service_role yürütme yetkisi olmadan reddedilir (yetki iptali: permission denied, 42501)
    for (const [who, client] of [['anon', anon], ['service_role', service]]) {
      const r = await extend(client, a.id, at(60));
      assert.ok(r.error, `${who} reddedilmeli`);
      assert.equal(r.error.code, '42501', `${who}: ${r.error.code} ${r.error.message}`);
    }
    assert.equal((await events(a.id)).length, 0);
    assert.equal(ms((await subRow(a.subId)).renewal_at) > Date.now() + 29 * DAY && ms((await subRow(a.subId)).renewal_at) < Date.now() + 31 * DAY, true);
  });

  test('PX-01b (B-2) PX\'in kendi aal2 koşulu: MFA bayrağı kapalıyken aal1 süper yönetici PX içinde reddedilir', async (t) => {
    if (skip) return t.skip(skip);
    if (needLocalDb(t)) return;
    const a = await makeOrg('aalpx');
    const before = await subRow(a.subId);
    // Bayrak yalnız bu işlemin içinde kapatılır ve işlem GERİ ALINIR (başka oturumlar değişikliği görmez)
    const sql = (aal) => `begin;
      update public.platform_settings set require_platform_admin_mfa = false where id;
      select set_config('request.jwt.claims', '${JSON.stringify({ sub: adminAal1.id, role: 'authenticated', aal })}', true);
      set local role authenticated;
      select 'SA=' || public.is_super_admin()::text;
      do $t$ declare h text; begin
        raise notice 'SONUC=%', ${extendSql(a.id, "now() + interval '60 days'")};
      exception when insufficient_privilege then
        get stacked diagnostics h = pg_exception_hint;
        raise notice 'RED=% % IPUCU=%', sqlstate, sqlerrm, h;
      end $t$;
      reset role;
      select 'SATIR=' || count(*) from public.subscription_payment_events where organization_id = '${a.id}';
      rollback;`;
    const weak = psql(sql('aal1'));
    assert.equal(weak.status, 0, weak.out);
    assert.match(weak.out, /SA=true/, `ön koşul: MFA bayrağı kapalıyken aal1 süper yönetici is_super_admin() = true olmalı: ${weak.out}`);
    // İpucu PX'in kendisine ait: ret içteki platform_apply_payment_event'ten (ipucusuz forbidden) değil PX'in kendi koşulundan
    assert.match(weak.out, new RegExp(`RED=42501 forbidden IPUCU=${PX_FORBIDDEN_HINT.replace(/\./g, '\\.')}`), `aal1 süper yönetici PX içinde reddedilmedi: ${weak.out}`);
    assert.match(weak.out, /SATIR=0/);
    // Karşı kontrol: aynı kullanıcı aal2 oturumla uzatır; PX (definer) içteki apply'ı aal2 süper yönetici bağlamıyla çağırır
    const strong = psql(sql('aal2'));
    assert.equal(strong.status, 0, strong.out);
    assert.match(strong.out, /SONUC=\{"result": "applied"/, strong.out);
    assert.match(strong.out, /SATIR=1/);
    assert.deepEqual(await subRow(a.subId), before);
    assert.equal((await events(a.id)).length, 0);
    assert.equal((await service.from('platform_settings').select('require_platform_admin_mfa').eq('id', true).single()).data.require_platform_admin_mfa, true);
  });

  test('PX-02 aal2 süper yönetici: sunucu olay kimliği, PP üzerinden uygulama, denetimde not metni yok', async (t) => {
    if (skip) return t.skip(skip);
    const a = await makeOrg('uzat');
    const end = at(60);
    const note = `Havale ${RUN} dekont`;
    const r = await extend(admin.client, a.id, end, note);
    assert.ifError(r.error);
    assert.equal(r.data.result, 'applied');
    assert.match(r.data.event_id, /^manual-ext-[0-9a-f-]{36}$/);
    const ev = await events(a.id);
    assert.equal(ev.length, 1);
    assert.equal(ev[0].provider, 'manual');
    assert.equal(ev[0].provider_event_id, r.data.event_id);
    assert.equal(ev[0].kind, 'payment_succeeded');
    assert.equal(ev[0].status, 'succeeded');
    assert.equal(ev[0].applied, true);
    assert.equal(ev[0].created_by, admin.id);
    assert.equal(ev[0].subscription_id, a.subId);
    assert.equal(ms((await subRow(a.subId)).renewal_at), ms(end));
    const audit = await service.from('audit_logs').select('action, metadata').eq('organization_id', a.id).eq('action', 'subscription.extended');
    assert.ifError(audit.error);
    assert.equal(audit.data.length, 1);
    const meta = audit.data[0].metadata;
    assert.equal(meta.event_id, r.data.event_id);
    assert.equal(meta.has_note, true);
    assert.doesNotMatch(JSON.stringify(audit.data), new RegExp(`Havale|${RUN}|dekont`));
    const notes = await service.from('platform_org_notes').select('body, author_id').eq('organization_id', a.id);
    assert.equal(notes.data.length, 1);
    assert.match(notes.data[0].body, new RegExp(`^Elle dönem uzatma \\(\\d{2}\\.\\d{2}\\.\\d{4}\\): Havale ${RUN} dekont$`));
    assert.equal(notes.data[0].author_id, admin.id);
    // Notsuz uzatma: not eklenmez
    const r2 = await extend(admin.client, a.id, at(90));
    assert.ifError(r2.error);
    assert.notEqual(r2.data.event_id, r.data.event_id);
    assert.equal((await service.from('platform_org_notes').select('id').eq('organization_id', a.id)).data.length, 1);
  });

  test('PX-03 yalnız ileri tarih, en çok 400 gün; reddedilen çağrı satır yazmaz', async (t) => {
    if (skip) return t.skip(skip);
    const renewal = at(30);
    const a = await makeOrg('ileri', { status: 'active', renewal_at: renewal });
    for (const [end, code] of [[at(20), 'not_forward'], [renewal, 'not_forward'], [at(-1), 'invalid_period_end'], [at(401), 'invalid_period_end']]) {
      const r = await extend(admin.client, a.id, end);
      assert.equal(r.error?.message, code, end);
    }
    const before = await subRow(a.subId);
    assert.equal((await events(a.id)).length, 0);
    assert.ok(ms(before.renewal_at) < Date.now() + 31 * DAY);
    assert.ifError((await extend(admin.client, a.id, at(399))).error);
  });

  test('PX-04 etkin abonelik yok / bilinmeyen kurum / geçersiz not reddedilir', async (t) => {
    if (skip) return t.skip(skip);
    for (const status of ['cancelled', 'expired']) {
      const o = await makeOrg(`pasif-${status}`, { status, renewal_at: at(-5) });
      const r = await extend(admin.client, o.id, at(30));
      assert.equal(r.error?.message, 'no_active_subscription', status);
      assert.equal((await events(o.id)).length, 0);
    }
    const none = await makeOrg('yok', null);
    assert.equal((await extend(admin.client, none.id, at(30))).error?.message, 'no_active_subscription');
    assert.equal((await extend(admin.client, '00000000-0000-4000-8000-0000000000ff', at(30))).error?.message, 'not_found');
    const a = await makeOrg('not');
    assert.equal((await extend(admin.client, a.id, at(60), 'x'.repeat(501))).error?.message, 'invalid_note');
    assert.equal((await extend(admin.client, a.id, at(60), 'a\u0007b')).error?.message, 'invalid_note');
    // (B-3) yön denetim karakterleri: görünen metin sırası değiştirilemez
    for (const c of [0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069]) {
      const r = await extend(admin.client, a.id, at(60), `Havale ${String.fromCodePoint(c)}tnokeD`);
      assert.equal(r.error?.message, 'invalid_note', `U+${c.toString(16)}`);
    }
    assert.equal((await service.from('platform_org_notes').select('id').eq('organization_id', a.id)).data.length, 0);
    assert.equal((await events(a.id)).length, 0);
  });

  test('PX-05 süresiz aktif dönem sonu kazanır; deneme ve gecikme aktif olur; plan değişmez', async (t) => {
    if (skip) return t.skip(skip);
    const cases = [
      ['suresiz', { status: 'active', renewal_at: null }],
      ['deneme', { status: 'trialing', trial_ends_at: at(5) }],
      ['gecikme', { status: 'past_due', renewal_at: at(-2) }],
    ];
    for (const [label, sub] of cases) {
      const o = await makeOrg(label, sub);
      const end = at(45);
      const r = await extend(admin.client, o.id, end);
      assert.ifError(r.error);
      const row = await subRow(o.subId);
      assert.equal(row.status, 'active', label);
      assert.equal(ms(row.renewal_at), ms(end), label);
      assert.equal(row.plan_id, 'profesyonel', label);
    }
  });

  test('PX-06 kiracı yalıtımı ve istemci olay kimliği veremez', async (t) => {
    if (skip) return t.skip(skip);
    const a = await makeOrg('izoa');
    const b = await makeOrg('izob');
    assert.ifError((await extend(admin.client, a.id, at(60))).error);
    const own = await a.owner.client.from('subscription_payment_events').select('id').eq('organization_id', a.id);
    assert.ifError(own.error);
    // Türü yazılı satır ofise kapalıdır (UT); sahip geçerli değeri yalnız extension_payments ile okur
    assert.equal(own.data.length, TYPE.p_type ? 0 : 1, 'A sahibinin ham satır okuması');
    if (TYPE.p_type) {
      const oku = async (c) => (await c.rpc('extension_payments', { p_org: a.id })).data?.map((r) => r.id);
      assert.deepEqual(await oku(a.owner.client), (await events(a.id)).map((r) => r.id), 'A sahibi kendi uzatmasını görür');
      assert.deepEqual(await oku(b.owner.client), [], 'B sahibi göremez');
    }
    const other = await b.owner.client.from('subscription_payment_events').select('id').eq('organization_id', a.id);
    assert.equal(other.data?.length ?? 0, 0, 'B sahibi A\'nın olayını göremez');
    assert.equal((await anon.from('subscription_payment_events').select('id').eq('organization_id', a.id)).data?.length ?? 0, 0);
    // Olay kimliği parametresi yok: istemci kimlik veremez (PostgREST imza bulamaz)
    const forged = await admin.client.rpc(FN, { p_org: a.id, p_period_end: at(90), ...TYPE, p_event_id: 'manual-ext-sahte' });
    assert.ok(forged.error);
    assert.equal((await events(a.id)).length, 1);
  });

  test('PX-07 geçmiş tarihli iptal kaydı kalkar ve denetime yazılır; gelecek tarihli korunur', async (t) => {
    if (skip) return t.skip(skip);
    const past = at(-3);
    const a = await makeOrg('iptalgecmis', { status: 'active', renewal_at: at(30), cancelled_at: past });
    const end = at(60);
    const r = await extend(admin.client, a.id, end);
    assert.ifError(r.error);
    assert.equal(r.data.result, 'applied');
    assert.equal(r.data.status, 'active', 'dönüşte uzatma sonrası durum');
    assert.equal((await subRow(a.subId)).cancelled_at, null, 'geçmiş tarihli iptal kaydı uzatmada kalkar (PP kuralı)');
    const [m] = await auditExt(a.id);
    assert.ok(m, 'subscription.extended yazıldı');
    assert.equal(ms(m.cancelled_at_from), ms(past), 'silinmeden önceki iptal tarihi denetimde');
    assert.ok('cancelled_at_to' in m, 'cancelled_at_to alanı var');
    assert.equal(m.cancelled_at_to, null);
    assert.equal(m.status_from, 'active');
    assert.equal(m.status_to, 'active');
    assert.equal(ms(m.period_end_to), ms(end));

    const future = at(10);
    const b = await makeOrg('iptalgelecek', { status: 'active', renewal_at: at(5), cancelled_at: future });
    const rb = await extend(admin.client, b.id, at(60));
    assert.ifError(rb.error);
    assert.equal(ms((await subRow(b.subId)).cancelled_at), ms(future), 'gelecek tarihli iptal kaydı korunur');
    const [mb] = await auditExt(b.id);
    assert.equal(ms(mb.cancelled_at_from), ms(future));
    assert.equal(ms(mb.cancelled_at_to), ms(future));

    const c = await makeOrg('iptalyok');
    assert.ifError((await extend(admin.client, c.id, at(60))).error);
    const [mc] = await auditExt(c.id);
    assert.ok('cancelled_at_from' in mc && 'cancelled_at_to' in mc, 'iptal kaydı yokken de alanlar (null) yazılır');
    assert.equal(mc.cancelled_at_from, null);
    assert.equal(mc.cancelled_at_to, null);
  });

  test('PX-08 ileri tarihli başarısız olay + gecikme: applied ama durum past_due kalır ve raporlanır', async (t) => {
    if (skip) return t.skip(skip);
    const a = await makeOrg('gecikmebasarisiz', { status: 'past_due', renewal_at: at(-2) });
    const fail = await service.from('subscription_payment_events').insert({
      organization_id: a.id, subscription_id: a.subId, provider: 'manual', provider_event_id: `px-${RUN}-ileri-basarisiz`,
      status: 'failed', kind: 'payment_failed', occurred_at: at(1), applied: true,
    });
    assert.ifError(fail.error);
    const end = at(45);
    const r = await extend(admin.client, a.id, end);
    assert.ifError(r.error);
    assert.equal(r.data.result, 'applied');
    assert.equal(r.data.status, 'past_due', 'dönüş gerçek durumu söyler');
    const row = await subRow(a.subId);
    assert.equal(row.status, 'past_due');
    assert.equal(ms(row.renewal_at), ms(end));
    const [m] = await auditExt(a.id);
    assert.equal(m.status_from, 'past_due');
    assert.equal(m.status_to, 'past_due');
    // Başarısız olay yokken gecikme aktif olur (karşı kontrol)
    const b = await makeOrg('gecikmetemiz', { status: 'past_due', renewal_at: at(-2) });
    const rb = await extend(admin.client, b.id, at(45));
    assert.ifError(rb.error);
    assert.equal(rb.data.status, 'active');
    const [mb] = await auditExt(b.id);
    assert.equal(mb.status_to, 'active');
  });

  test('PX-09 askıdaki / kapalı ofis: ret kalıcı denetime yazılır, hiçbir veri değişmez; yetki önce', async (t) => {
    if (skip) return t.skip(skip);
    const count = async (table, org) => (await service.from(table).select('id', { count: 'exact', head: true }).eq('organization_id', org)).count;
    const total = async (table) => (await service.from(table).select('id', { count: 'exact', head: true })).count;
    for (const status of ['suspended', 'cancelled']) {
      const a = await makeOrg(`ofis-${status}`);
      assert.ifError((await service.from('organizations').update({ status }).eq('id', a.id)).error);
      const orgRow = async () => (await service.from('organizations').select('*').eq('id', a.id).single()).data;
      const subs = async () => (await service.from('subscriptions').select('*').eq('organization_id', a.id).order('id')).data;
      const snap = async () => ({ org: await orgRow(), subs: await subs(), ev: await events(a.id), notes: await count('platform_org_notes', a.id),
        evAll: await total('subscription_payment_events'), notesAll: await total('platform_org_notes'), audit: await count('audit_logs', a.id) });
      const before = await snap();
      // Yetkisiz çağıran ofis durumunu öğrenemez ve denetim yazdıramaz: önce 42501
      const weak = await extend(adminAal1.client, a.id, at(60));
      assert.equal(weak.error?.code, '42501', `${status}: aal1 önce yetkiden reddedilmeli`);
      assert.equal(await count('audit_logs', a.id), before.audit, `${status}: yetkisiz çağrı denetim yazmaz`);
      const end = at(60);
      const r = await extend(admin.client, a.id, end, `askıda not ${RUN}`);
      assert.ifError(r.error);
      assert.equal(r.data.result, 'org_not_active', status);
      assert.equal(r.data.org_status, status);
      assert.equal(r.data.event_id, undefined, 'olay üretilmez');
      const after = await snap();
      assert.deepEqual(after.org, before.org, `${status}: ofis satırı değişmemeli`);
      assert.deepEqual(after.subs, before.subs, `${status}: abonelik satırları değişmemeli`);
      assert.deepEqual(after.ev, before.ev, `${status}: ödeme olayı yazılmamalı`);
      assert.equal(after.evAll, before.evAll);
      assert.equal(after.notes, before.notes, `${status}: not eklenmemeli`);
      assert.equal(after.notesAll, before.notesAll);
      assert.equal(after.audit, before.audit + 1, `${status}: yalnız 1 denetim satırı artar`);
      const rej = await service.from('audit_logs').select('id, action, actor_id, target_type, target_id, metadata').eq('organization_id', a.id).eq('action', 'subscription.extension_rejected');
      assert.ifError(rej.error);
      assert.equal(rej.data.length, 1);
      const m = rej.data[0].metadata;
      assert.equal(await platformActor(service, rej.data[0].id, rej.data[0]), admin.id);
      assert.equal(m.reason, 'org_not_active');
      assert.equal(m.org_status, status);
      assert.equal(ms(m.period_end_requested), ms(end));
      assert.equal(m.has_note, true);
      assert.doesNotMatch(JSON.stringify(rej.data), new RegExp(`askıda not|${RUN}`), 'not metni denetime yazılmaz');
      assert.equal((await auditExt(a.id)).length, 0, 'subscription.extended yazılmaz');
    }
  });

  test('PX-10 dönemi dolmuş active ve past_due uzatılır, active olur', async (t) => {
    if (skip) return t.skip(skip);
    for (const [label, sub] of [['dolmusaktif', { status: 'active', renewal_at: at(-5) }], ['dolmusgecikme', { status: 'past_due', renewal_at: at(-10) }]]) {
      const o = await makeOrg(label, sub);
      const end = at(30);
      const r = await extend(admin.client, o.id, end);
      assert.ifError(r.error);
      assert.equal(r.data.status, 'active', label);
      const row = await subRow(o.subId);
      assert.equal(row.status, 'active', label);
      assert.equal(ms(row.renewal_at), ms(end), label);
      const [m] = await auditExt(o.id);
      assert.equal(m.status_from, sub.status, label);
      assert.equal(m.status_to, 'active', label);
      assert.equal(ms(m.period_end_from), ms(sub.renewal_at), label);
    }
  });

  test('PX-11 birden çok abonelik satırı: yalnız güncel satır uzatılır', async (t) => {
    if (skip) return t.skip(skip);
    const a = await makeOrg('cokluabone', { status: 'active', renewal_at: at(10), started_at: at(-200) });
    // Daha yeni başlamış ama güncel olmayan satırlar (iptal, süresi dolmuş)
    const olds = [];
    for (const [status, started] of [['cancelled', at(-1)], ['expired', at(-2)]]) {
      const s = await service.from('subscriptions').insert({ organization_id: a.id, plan_id: 'baslangic', status, renewal_at: at(-3), started_at: started }).select('id').single();
      assert.ifError(s.error);
      olds.push([s.data.id, await subRow(s.data.id)]);
    }
    const end = at(40);
    const r = await extend(admin.client, a.id, end);
    assert.ifError(r.error);
    assert.equal(ms((await subRow(a.subId)).renewal_at), ms(end));
    for (const [id, before] of olds) assert.deepEqual(await subRow(id), before, 'güncel olmayan satır değişmemeli');
    const ev = await events(a.id);
    assert.equal(ev.length, 1);
    assert.equal(ev[0].subscription_id, a.subId);
  });

  test('PX-12 ofis yöneticisi (billing.manage yok) reddedilir; null kurum not_found', async (t) => {
    if (skip) return t.skip(skip);
    const a = await makeOrg('yonetici');
    const adm = await makeUser('ofis-admin');
    assert.ifError((await service.from('organization_members').insert({ organization_id: a.id, user_id: adm.id, role: 'admin', status: 'active' })).error);
    const r = await extend(adm.client, a.id, at(60));
    assert.equal(r.error?.code, '42501', `${r.error?.code} ${r.error?.message}`);
    assert.equal(r.error?.hint, PX_FORBIDDEN_HINT);
    assert.equal((await events(a.id)).length, 0);
    const nul = await admin.client.rpc(FN, { p_org: null, p_period_end: at(60), ...TYPE });
    assert.equal(nul.error?.message, 'not_found');
    assert.equal(nul.error?.code, 'P0001');
  });

  test('PX-13 uzatma platform_settings\'i ve diğer ofislerin aboneliklerini değiştirmez', async (t) => {
    if (skip) return t.skip(skip);
    const a = await makeOrg('etkia');
    const b = await makeOrg('etkib');
    const settings = async () => (await service.from('platform_settings').select('*').eq('id', true).single()).data;
    const others = async () => (await service.from('subscriptions').select('id, organization_id, status, renewal_at, cancelled_at, plan_id, trial_ends_at, updated_at').neq('organization_id', a.id).order('id')).data;
    const s0 = await settings();
    const o0 = await others();
    assert.ok(o0.some((x) => x.id === b.subId));
    assert.ifError((await extend(admin.client, a.id, at(60), 'etki notu')).error);
    assert.deepEqual(await settings(), s0, 'platform_settings değişmemeli');
    assert.deepEqual(await others(), o0, 'diğer ofislerin abonelikleri değişmemeli');
    assert.equal((await events(b.id)).length, 0);
    assert.equal((await auditExt(b.id)).length, 0);
    assert.equal(s0.require_platform_admin_mfa, true);
    assert.equal(s0.accept_online_payments, false);
  });

  test('PX-14 yeni reddedilen görünmez karakterler; LF ve sekme kabul edilir', async (t) => {
    if (skip) return t.skip(skip);
    const a = await makeOrg('gorunmez');
    const bad = [0x80, 0x85, 0x9f, 0x200b, 0x200c, 0x200d, 0x200e, 0x200f, 0x061c, 0x2028, 0x2029, 0xfeff,
      // (D-3)
      0xad, 0x180e, 0x2060, 0x2062, 0x2064, 0x206a, 0x206f, 0x3164, 0x115f, 0x1160, 0xfff9, 0xfffb, 0xfe00, 0xfe0f, 0xe0000, 0xe0041, 0xe007f];
    for (const c of bad) {
      const r = await extend(admin.client, a.id, at(60), `Havale${String.fromCodePoint(c)}dekont`);
      assert.equal(r.error?.message, 'invalid_note', `U+${c.toString(16).padStart(4, '0')}`);
    }
    assert.equal((await events(a.id)).length, 0);
    assert.equal((await service.from('platform_org_notes').select('id').eq('organization_id', a.id)).data.length, 0);
    const ok = await extend(admin.client, a.id, at(60), 'Havale\tdekont\nikinci satır Kadıköy');
    assert.ifError(ok.error);
    const notes = await service.from('platform_org_notes').select('body').eq('organization_id', a.id);
    assert.match(notes.data[0].body, /Havale\tdekont\nikinci satır Kadıköy$/);
  });

  test('PX-15 gerçek yarış: ikinci bağlantı kurum kilidinde bekler, birinci commit edince not_forward alır', async (t) => {
    if (skip) return t.skip(skip);
    if (needLocalDb(t)) return;
    const a = await makeOrg('yaris');
    const end = new Date(Date.now() + 50 * DAY).toISOString();
    const claims = JSON.stringify({ sub: admin.id, role: 'authenticated', aal: 'aal2' });
    // İki ayrı psql süreci = iki ayrı veritabanı oturumu; ikisi de açık işlemde. A uzatır ve commit ETMEDEN bekler.
    const session = (tag, hold) => `set application_name = 'px-yaris-${RUN}-${tag}';
      begin;
      select set_config('request.jwt.claims', '${claims}', true);
      set local role authenticated;
      do $t$ begin
        raise notice '${tag}=%', ${extendSql(a.id, `'${end}'::timestamptz`)};
      exception when others then
        raise notice '${tag}_HATA=% %', sqlstate, sqlerrm;
      end $t$;
      reset role;
      select pg_sleep(${hold});
      commit;`;
    const A = spawnTracked(session('A', 8));
    assert.ok(await waitFor(() => /A=\{"result": "applied"/.test(A.out)), `A uzatmadı: ${A.out}`);
    assert.equal(A.endedAt, 0, 'A henüz commit etmemiş olmalı');
    const B = spawnTracked(session('B', 0));
    // B'nin kurum kilidinde (advisory) beklediği üçüncü bir bağlantıdan pg_stat_activity + pg_locks ile gözlenir (sabit süre yok)
    let seen = '';
    const waited = await waitFor(() => { seen = lockWaits(`px-yaris-${RUN}-B`); return /^Lock\/advisory\/advisory$/m.test(seen); });
    assert.ok(waited, `B kilitte beklerken gözlenemedi: ${seen} | A: ${A.out} | B: ${B.out}`);
    assert.equal(A.endedAt, 0, 'gözlem sırasında A hâlâ açık işlemde olmalı');
    assert.doesNotMatch(B.out, /B=|B_HATA=/, 'A commit etmeden B sonuçlanmamalı');
    const [sa, sb] = await Promise.all([A.done, B.done]);
    assert.equal(sa, 0, A.out);
    assert.equal(sb, 0, B.out);
    assert.match(B.out, /B_HATA=22023 not_forward/, B.out);
    // Gözleme dayalı sıra: B, kilitte beklerken görüldü ve A'nın işlemi bitmeden sonuç vermedi
    const ev = await events(a.id);
    assert.equal(ev.length, 1, 'tek ödeme olayı');
    assert.equal(ev[0].applied, true);
    assert.equal((await auditExt(a.id)).length, 1, 'tek subscription.extended');
    assert.equal(ms((await subRow(a.subId)).renewal_at), ms(end));
  });

  test('PX-15b aynı anda farklı ileri tarihler: olay = başarılı çağrı = denetim; zincir tutarlı', async (t) => {
    if (skip) return t.skip(skip);
    for (let round = 0; round < 3; round++) {
      const initial = at(20);
      const a = await makeOrg(`paralel${round}`, { status: 'active', renewal_at: initial });
      const ends = [40, 55, 70, 85, 100].map((d) => at(d + round));
      // Eşzamanlı HTTP istekleri: PostgREST her isteği ayrı havuz bağlantısında işler; kurum kilidi sıralar
      const results = await Promise.all(ends.map((e) => extend(admin.client, a.id, e)));
      const ok = results.filter((r) => !r.error);
      const bad = results.filter((r) => r.error);
      for (const r of bad) assert.equal(r.error.message, 'not_forward', `beklenmeyen hata: ${r.error.code} ${r.error.message}`);
      for (const r of ok) assert.equal(r.data.result, 'applied');
      assert.ok(ok.length >= 1);
      const ev = await events(a.id);
      const audits = await auditExt(a.id);
      assert.equal(ev.length, ok.length, 'olay sayısı = başarılı çağrı');
      assert.equal(audits.length, ok.length, 'denetim sayısı = başarılı çağrı');
      assert.equal(new Set(ev.map((e) => e.provider_event_id)).size, ev.length);
      assert.equal(ms((await subRow(a.subId)).renewal_at), Math.max(...ends.map(ms)), 'son dönem sonu en ileri tarih');
      // Zincir: sıralı uygulamada her uzatmanın period_end_from'u bir öncekinin period_end_to'su
      const chain = audits.map((m) => [ms(m.period_end_from), ms(m.period_end_to)]).sort((x, y) => x[1] - y[1]);
      let prev = ms(initial);
      for (const [from, to] of chain) {
        assert.equal(from, prev, 'denetim zinciri kopuk');
        assert.ok(to > from);
        prev = to;
      }
    }
  });

  test('PX-16 canlıdaki PP fonksiyonunun gövde özeti değişmedi (12150da0…)', async (t) => {
    if (skip) return t.skip(skip);
    if (needLocalDb(t)) return;
    const r = psql(`select md5(btrim(regexp_replace(prosrc, '\\s+', ' ', 'g'))) from pg_proc
      where oid = to_regprocedure('public.platform_apply_payment_event(text,text,public.payment_event_kind,timestamptz,text,uuid,timestamptz,numeric,public.currency_code,text)');`);
    assert.equal(r.status, 0, r.out);
    assert.equal(r.out.trim(), '12150da0406bdfc43cae7cd1455cc10f');
  });
  test('PX-17 (D-1) askıya alma yarışı: uzatma ofis satır kilidinde bekler, A commit edince org_not_active', async (t) => {
    if (skip) return t.skip(skip);
    if (needLocalDb(t)) return;
    const a = await makeOrg('yarisaski');
    const subBefore = await subRow(a.subId);
    const end = new Date(Date.now() + 50 * DAY).toISOString();
    const claims = JSON.stringify({ sub: admin.id, role: 'authenticated', aal: 'aal2' });
    // A: ofisi askıya alır ve commit ETMEDEN bekler (ofis satırını kilitli tutar)
    const A = spawnTracked(`set application_name = 'px-aski-${RUN}-A';
      begin;
      set local statement_timeout = '60s';
      update public.organizations set status = 'suspended' where id = '${a.id}';
      select 'A_ASKIDA';
      select pg_sleep(8);
      commit;`);
    assert.ok(await waitFor(() => /A_ASKIDA/.test(A.out)), `A askıya almadı: ${A.out}`);
    const B = spawnTracked(`set application_name = 'px-aski-${RUN}-B';
      begin;
      set local statement_timeout = '60s';
      select set_config('request.jwt.claims', '${claims}', true);
      set local role authenticated;
      do $t$ begin
        raise notice 'B=%', ${extendSql(a.id, `'${end}'::timestamptz`)};
      exception when others then
        raise notice 'B_HATA=% %', sqlstate, sqlerrm;
      end $t$;
      commit;`);
    let seen = '';
    // B, A'nın satır kilidinde bekler (transactionid / tuple); ödeme kilidi onu engellemez
    const waited = await waitFor(() => { seen = lockWaits(`px-aski-${RUN}-B`); return /^Lock\/(transactionid|tuple)\//m.test(seen); });
    assert.ok(waited, `B ofis satır kilidinde beklerken gözlenemedi: ${seen} | A: ${A.out} | B: ${B.out}`);
    assert.equal(A.endedAt, 0, 'gözlem sırasında A açık işlemde');
    assert.doesNotMatch(B.out, /B=|B_HATA=/, 'A commit etmeden B sonuçlanmamalı');
    const [sa, sb] = await Promise.all([A.done, B.done]);
    assert.equal(sa, 0, A.out);
    assert.equal(sb, 0, B.out);
    assert.match(B.out, /B=\{"result": "org_not_active", "org_status": "suspended"\}/, B.out);
    assert.doesNotMatch(A.out + B.out, /deadlock|40P01/i);
    assert.deepEqual(await subRow(a.subId), subBefore, 'abonelik değişmemeli');
    assert.equal((await events(a.id)).length, 0);
    assert.equal((await auditExt(a.id)).length, 0);
    const rej = await service.from('audit_logs').select('metadata').eq('organization_id', a.id).eq('action', 'subscription.extension_rejected');
    assert.equal(rej.data.length, 1, 'ret kalıcı denetimde');
    assert.equal(rej.data[0].metadata.org_status, 'suspended');
  });

  test('PX-17b (D-1) ters sıra: uzatma açıkken askıya alma bekler; uzatma uygulanır, sonra askıya alınır; deadlock yok', async (t) => {
    if (skip) return t.skip(skip);
    if (needLocalDb(t)) return;
    const a = await makeOrg('yarisaski2');
    const end = new Date(Date.now() + 50 * DAY).toISOString();
    const claims = JSON.stringify({ sub: admin.id, role: 'authenticated', aal: 'aal2' });
    const B = spawnTracked(`set application_name = 'px-aski2-${RUN}-B';
      begin;
      set local statement_timeout = '60s';
      select set_config('request.jwt.claims', '${claims}', true);
      set local role authenticated;
      do $t$ begin
        raise notice 'B=%', ${extendSql(a.id, `'${end}'::timestamptz`)};
      exception when others then
        raise notice 'B_HATA=% %', sqlstate, sqlerrm;
      end $t$;
      reset role;
      select pg_sleep(8);
      commit;`);
    assert.ok(await waitFor(() => /B=\{"result": "applied"/.test(B.out)), `B uzatmadı: ${B.out}`);
    const A = spawnTracked(`set application_name = 'px-aski2-${RUN}-A';
      begin;
      set local statement_timeout = '60s';
      update public.organizations set status = 'suspended' where id = '${a.id}';
      select 'A_ASKIDA';
      commit;`);
    let seen = '';
    const waited = await waitFor(() => { seen = lockWaits(`px-aski2-${RUN}-A`); return /^Lock\//m.test(seen); });
    assert.ok(waited, `askıya alma, açık uzatma işleminin kilidinde beklerken gözlenemedi: ${seen} | A: ${A.out} | B: ${B.out}`);
    assert.equal(B.endedAt, 0, 'gözlem sırasında B açık işlemde');
    assert.doesNotMatch(A.out, /A_ASKIDA/, 'B commit etmeden askıya alma tamamlanmamalı');
    const [sb, sa] = await Promise.all([B.done, A.done]);
    assert.equal(sb, 0, B.out);
    assert.equal(sa, 0, A.out);
    assert.match(A.out, /A_ASKIDA/);
    assert.doesNotMatch(A.out + B.out, /deadlock|40P01|HATA|ERROR/i, A.out + B.out);
    // Sıra kanıtı: kilit gözlemi + A_ASKIDA + son durum kontrolleri; iki psql sürecinin kapanış sırası güvenilir değil (yanlış kırmızı verebilir).
    const row = await subRow(a.subId);
    assert.equal(ms(row.renewal_at), ms(end), 'uzatma uygulanmış');
    assert.equal(row.status, 'active');
    assert.equal((await events(a.id)).length, 1);
    assert.equal((await auditExt(a.id)).length, 1);
    assert.equal((await service.from('organizations').select('status').eq('id', a.id).single()).data.status, 'suspended', 'askıya alma sonra uygulanır');
  });

  test('PX-18 (D-4) askıdaki ofiste geçersiz girdi: önce doğrulama hatası, denetim satırı yok', async (t) => {
    if (skip) return t.skip(skip);
    const a = await makeOrg('askigecersiz');
    assert.ifError((await service.from('organizations').update({ status: 'suspended' }).eq('id', a.id)).error);
    const audits = async () => (await service.from('audit_logs').select('id', { count: 'exact', head: true }).eq('organization_id', a.id)).count;
    const before = await audits();
    for (const [end, note, code] of [[at(-1), undefined, 'invalid_period_end'], [at(401), undefined, 'invalid_period_end'], [at(60), 'a\u200bb', 'invalid_note']]) {
      const r = await extend(admin.client, a.id, end, note);
      assert.equal(r.error?.message, code, `${end} ${JSON.stringify(note)}: ${r.error?.message} ${JSON.stringify(r.data)}`);
    }
    assert.equal(await audits(), before, 'geçersiz girdide ret denetimi yazılmaz');
  });
});

