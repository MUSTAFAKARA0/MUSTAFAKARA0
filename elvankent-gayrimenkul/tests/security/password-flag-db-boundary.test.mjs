/**
 * G-SEC-11 C-2 · Şifre değişikliği bekleyen (password_change_required) oturum veritabanında da ofis verisine erişemez
 * (supabase/pending/20270614000004_password_flag_db_gate.sql). Kural user_org_ids() içindedir; uygulama kapısı
 * (src/platform/auth/session.ts) ayrıca durur (PFB-04).
 *
 *   PFB-01  bayraklı danışman ve sahip kendi ofisinin müşterisini okuyamaz; bayrak kalkınca AYNI jetonla hemen okur;
 *           bayraksız ekip arkadaşı etkilenmez. (Eskiden: BİLİNEN SINIR, kapı yalnız uygulamadaydı)
 *   PFB-02  kiracı izolasyonu: bayraklı danışman ve bayraklı ofis sahibi başka ofisin müşterisini okuyamaz, güncelleyemez,
 *           silemez, başka ofise müşteri ekleyemez; bayrak kalkınca da başka ofis kapalıdır
 *   PFB-03  rol sınırı: bayraklı danışman kendi üyeliğini yükseltemez, bayrağı ve platform yöneticiliğini kendisi değiştiremez
 *   PFB-04  uygulama katmanı kapısı (her ortamda koşar): getOrgContext bayrakta bağlam vermez, requireOrgContext reddeder,
 *           sayfa kapısı Hesabım'a yönlendirir; /api/admin uçlarının hepsi bu kapılardan birini kullanır
 *   PFB-05  yazma ve RPC: bayraklı sahip ekleyemez, güncelleyemez, silemez; SECURITY DEFINER fonksiyonlar 42501 döner
 *   PFB-06  depolama: bayraklı sahip ofis klasörüne yükleyemez, listeleyemez; bayraksızken yükleyebilir
 *   PFB-07  Hesabım akışı kırılmaz: kendi profili, session_context (ofis adı, rol, marka) ve org_feature_set okunur
 *   PFB-08  katalog taraması: iki adımlı doğrulaması tamam (aal2) bayraklı sahip, hiçbir ofis tablosunda ziyaretçiden (anon)
 *           fazlasını görmez; istisnalar açık listededir. Yeni tablo bu denetimden kendiliğinden geçer
 *   PFB-09  katalog taraması: oturum kullanıcısına açık her SECURITY DEFINER fonksiyon kapıdan geçer ya da gerekçeli
 *           istisna listesindedir (yeni fonksiyon kapısız eklenirse kırmızı)
 *
 * Bekleyen migration uygulanmamış yerel veritabanında DB testleri atlanır (neden yazılır); CI'da uygulanmamışsa KIRMIZI.
 * Gerekli (PFB-04 dışında): NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, DB_URL (yerel)
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { crmFixture } from '../support/crm-fixture.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const fx = crmFixture('pfb');
const { service } = fx;
const dbUrl = process.env.DB_URL;
if (dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) throw new Error('DB_URL yerel değil');
const missing = fx.missing || !dbUrl;
if (process.env.CI && missing) throw new Error('CI: C-2 testleri için Supabase anahtarları ve DB_URL gerekli (sessizce atlanmaz)');
let skip = missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY ve DB_URL tanımlı değil' : false;
const psql = (sql) => execFileSync('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' }).trim();

let a; // bayraklı kişilerin ofisi
let b; // başka ofis
let mine; // a.u.d'ye atanmış müşteri
let peer; // a.u.d2'ye atanmış müşteri
let other; // b'nin müşterisi
const ids = (r) => (r.data ?? []).map((x) => x.id);
const setFlag = async (id, value) => assert.ifError((await service.from('profiles').update({ password_change_required: value }).eq('id', id)).error);
const flag = async (id) => (await service.from('profiles').select('password_change_required, is_super_admin').eq('id', id).single()).data;

before(async () => {
  if (skip) return;
  if (psql("select prosrc like '%password_change_required%' from pg_proc where oid = to_regprocedure('public.user_org_ids(text)')") !== 't') {
    if (process.env.CI) throw new Error('CI: 20270614000004_password_flag_db_gate.sql uygulanmamış: bayraklı oturum veri API\'sinde ofis verisine erişebiliyor (C-2)');
    skip = 'C-2 bekleyen migration (20270614000004) bu veritabanında uygulanmamış (supabase/pending)';
    return;
  }
  a = await fx.makeOrg('a', { sahip: 'owner', d: 'agent', d2: 'agent' });
  b = await fx.makeOrg('b', { sahip: 'owner', d: 'agent' });
  mine = await fx.customerFor(a.id, a.u.d.id);
  peer = await fx.customerFor(a.id, a.u.d2.id);
  other = await fx.customerFor(b.id, b.u.d.id);
  // Bayrak, üye sıfırlamanın yaptığı gibi sunucu anahtarıyla açılır; oturum jetonu bayrağı taşımaz, veritabanı tablodan okur
  await setFlag(a.u.d.id, true);
  await setFlag(a.u.sahip.id, true);
});

after(async () => {
  if (fx.missing) return;
  await fx.cleanup();
});

describe('C-2 bayraklı oturuma veritabanı kapısı', { concurrency: false }, () => {
  test("PFB-01 bayraklı danışman ve sahip kendi ofisinin müşterisini okuyamaz; bayrak kalkınca aynı jetonla hemen okur; diğerleri etkilenmez", async (t) => {
    if (skip) return t.skip(skip);
    const seen = async (client, id) => {
      const r = await client.from('customers').select('id').eq('id', id);
      assert.ifError(r.error);
      return ids(r);
    };
    assert.equal((await flag(a.u.d.id)).password_change_required, true);
    assert.deepEqual(await seen(a.u.d.client, mine.id), [], 'bayraklı danışman okuyamaz');
    assert.deepEqual(await seen(a.u.sahip.client, mine.id), [], 'bayraklı sahip okuyamaz');
    assert.deepEqual(await seen(a.u.d2.client, peer.id), [peer.id], 'bayraksız ekip arkadaşı kendi müşterisini okur');
    assert.deepEqual(await seen(b.u.d.client, other.id), [other.id], 'başka ofis etkilenmez');
    const token = (await a.u.d.client.auth.getSession()).data.session.access_token;
    try {
      await setFlag(a.u.d.id, false);
      assert.deepEqual(await seen(a.u.d.client, mine.id), [mine.id], 'bayrak kalkınca normal');
      assert.equal((await a.u.d.client.auth.getSession()).data.session.access_token, token, 'jeton yenilenmedi');
      assert.deepEqual(await seen(a.u.d.client, peer.id), [], 'agent_scope = own: başkasının müşterisi yine görünmez');
      assert.deepEqual(await seen(a.u.d.client, other.id), [], 'başka ofis yine kapalı');
    } finally {
      await setFlag(a.u.d.id, true);
    }
    assert.deepEqual(await seen(a.u.d.client, mine.id), [], 'bayrak yeniden açılınca açık jeton da hemen kapanır');
  });

  test('PFB-02 kiracı izolasyonu: bayraklı danışman / sahip başka ofisin müşterisini okuyamaz, değiştiremez, silemez; oraya ekleyemez', async (t) => {
    if (skip) return t.skip(skip);
    for (const [who, client] of [['danışman', a.u.d.client], ['sahip', a.u.sahip.client]]) {
      const sel = await client.from('customers').select('id').eq('organization_id', b.id);
      assert.ifError(sel.error);
      assert.deepEqual(ids(sel), [], `${who}: başka ofisin müşterisi görünmez`);
      assert.deepEqual(ids(await client.from('customers').select('id').eq('id', other.id)), [], `${who}: kimlikle de görünmez`);
      assert.deepEqual(ids(await client.from('leads').select('id').eq('id', other.leadId)), [], `${who}: talebi de görünmez`);
      const upd = await client.from('customers').update({ full_name: 'pfb-sizinti' }).eq('id', other.id).select('id');
      assert.deepEqual(ids(upd), [], `${who}: güncelleme hiçbir satıra uygulanmaz`);
      const del = await client.from('customers').delete().eq('id', other.id).select('id');
      assert.deepEqual(ids(del), [], `${who}: silme hiçbir satıra uygulanmaz`);
      const ins = await client.from('customers').insert({ organization_id: b.id, full_name: 'pfb-sizinti', phone: '0555 300 99 99' }).select('id');
      assert.ok(ins.error, `${who}: başka ofise ekleme reddedilir`);
    }
    const still = await service.from('customers').select('id, full_name').eq('id', other.id).single();
    assert.ifError(still.error);
    assert.notEqual(still.data.full_name, 'pfb-sizinti', 'başka ofisin müşterisi değişmedi');
    assert.equal((await service.from('customers').select('id').eq('organization_id', b.id).eq('full_name', 'pfb-sizinti')).data.length, 0);
  });

  test('PFB-03 rol sınırı: bayraklı danışman üyeliğini yükseltemez, bayrağı kendisi kaldıramaz', async (t) => {
    if (skip) return t.skip(skip);
    const up = await a.u.d.client.from('organization_members').update({ role: 'owner' }).eq('organization_id', a.id).eq('user_id', a.u.d.id).select('user_id');
    assert.ok(up.error || (up.data ?? []).length === 0, 'kendi rolünü yükseltemez');
    const m = await service.from('organization_members').select('role').eq('organization_id', a.id).eq('user_id', a.u.d.id).single();
    assert.equal(m.data.role, 'agent');
    for (const values of [{ password_change_required: false }, { is_super_admin: true }]) {
      const r = await a.u.d.client.from('profiles').update(values).eq('id', a.u.d.id).select('id');
      assert.ok(r.error, `${Object.keys(values)[0]} sütunu oturum kullanıcısına kapalı`);
    }
    assert.deepEqual(await flag(a.u.d.id), { password_change_required: true, is_super_admin: false });
  });

  test('PFB-05 bayraklı sahip yazamaz; SECURITY DEFINER fonksiyonlar reddeder', async (t) => {
    if (skip) return t.skip(skip);
    const c = a.u.sahip.client;
    const add = (client) => client.from('customers').insert({ organization_id: a.id, full_name: 'pfb-yazma', phone: '0555 300 99 98' }).select('id');
    assert.equal((await add(c)).error?.code, '42501', 'ekleme');
    assert.deepEqual(ids(await c.from('customers').update({ full_name: 'pfb-yazma' }).eq('id', mine.id).select('id')), [], 'güncelleme');
    assert.deepEqual(ids(await c.from('customers').delete().eq('id', mine.id).select('id')), [], 'silme');
    assert.deepEqual(ids(await c.from('organization_settings').update({ display_name: 'pfb-yazma' }).eq('organization_id', a.id).select('id:organization_id')), [], 'ofis ayarı');
    const calls = [
      ['list_org_members', { p_org: a.id }],
      ['org_usage', { p_org: a.id }],
      ['site_publish', { p_org: a.id }],
      ['crm_merge_customers', { p_keep: mine.id, p_merge: peer.id }],
      ['crm_anonymize_customer', { p_customer: mine.id }],
      ['crm_save_task', { p_id: null, p_version: null, p_request: null, p_data: { organization_id: a.id, title: 'pfb' } }],
    ];
    for (const [fn, args] of calls) {
      const r = await c.rpc(fn, args);
      assert.ok(r.error, `${fn}: bayraklı sahip çağırabildi`);
      assert.doesNotMatch(r.error.code, /^PGRST/, `${fn}: çağrı fonksiyona ulaştı (${r.error.code})`);
    }
    assert.equal((await c.rpc('has_org_permission', { p_org: a.id, p_permission: 'leads.read' })).data, false);
    // İki adımlı doğrulama zorunluluğu üyeliğe doğrudan bakar: aal2 bayraklı sahip de değiştiremez
    const mfa = (uid) => `begin; set local role authenticated; select set_config('request.jwt.claims', '{"sub":"${uid}","role":"authenticated","aal":"aal2"}', true);
      do $x$ begin perform public.set_require_admin_mfa('${a.id}', false); raise notice 'gecti'; exception when insufficient_privilege then perform set_config('pfb.r', 'red', true); end $x$;
      select 'sonuc=' || coalesce(nullif(current_setting('pfb.r', true), ''), 'gecti'); rollback;`;
    assert.match(psql(mfa(a.u.sahip.id)), /sonuc=red/);
    try {
      await setFlag(a.u.sahip.id, false);
      assert.match(psql(mfa(a.u.sahip.id)), /sonuc=gecti/, 'bayrak kalkınca sahip değiştirebilir');
      assert.ifError((await c.rpc('list_org_members', { p_org: a.id })).error);
      const ok = await add(c);
      assert.ifError(ok.error);
      assert.ifError((await service.from('customers').delete().eq('id', ok.data[0].id)).error);
    } finally {
      await setFlag(a.u.sahip.id, true);
    }
    const row = await service.from('customers').select('full_name').eq('id', mine.id).single();
    assert.ifError(row.error);
    assert.notEqual(row.data.full_name, 'pfb-yazma', 'müşteri değişmedi, silinmedi');
  });

  test('PFB-06 depolama: bayraklı sahip ofis klasörüne yükleyemez, listeleyemez; bayraksızken yükler', async (t) => {
    if (skip) return t.skip(skip);
    const bucket = a.u.sahip.client.storage.from('branding');
    // Uygulamanın yol kalıbı (20270615000004 başka ad kabul etmez): red, ad kalıbından değil bayraktan gelmeli
    const dir = `organizations/${a.id}/branding`;
    const NORMAL = `logo-${'a'.repeat(16)}-1x1.png`;
    const BAYRAKLI = `logo-${'b'.repeat(16)}-1x1.png`;
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const put = (name) => bucket.upload(`${dir}/${name}`, png, { contentType: 'image/png' });
    assert.ok((await put(BAYRAKLI)).error, 'bayraklı yükleme reddedilir');
    try {
      await setFlag(a.u.sahip.id, false);
      assert.ifError((await put(NORMAL)).error);
      assert.deepEqual((await bucket.list(dir)).data.map((f) => f.name), [NORMAL]);
      await setFlag(a.u.sahip.id, true);
      assert.deepEqual((await bucket.list(dir)).data ?? [], [], 'bayraklıyken liste boş');
      await bucket.remove([`${dir}/${NORMAL}`]);
      assert.equal((await service.storage.from('branding').list(dir)).data.length, 1, 'bayraklıyken silinemez');
    } finally {
      await setFlag(a.u.sahip.id, true);
      await service.storage.from('branding').remove([`${dir}/${NORMAL}`, `${dir}/${BAYRAKLI}`]);
    }
  });

  test('PFB-07 Hesabım akışı: kendi profili, oturum bağlamı (ofis adı, rol, marka) ve özellik kümesi bayraklıyken okunur', async (t) => {
    if (skip) return t.skip(skip);
    const c = a.u.d.client;
    const p = await c.from('profiles').select('id, password_change_required').eq('id', a.u.d.id);
    assert.deepEqual(p.data, [{ id: a.u.d.id, password_change_required: true }]);
    assert.ifError((await c.from('profiles').update({ full_name: 'Deneme PFB' }).eq('id', a.u.d.id)).error);
    const ctx = await c.rpc('session_context', {});
    assert.ifError(ctx.error);
    assert.equal(ctx.data.profile.password_change_required, true);
    assert.deepEqual([ctx.data.org?.id, ctx.data.role, ctx.data.brand?.display_name], [a.id, 'agent', 'Deneme a']);
    assert.ifError((await c.rpc('org_feature_set', { p_org: a.id })).error);
  });

  test('PFB-08 katalog: aal2 bayraklı sahip hiçbir ofis tablosunda ziyaretçiden fazlasını görmez (istisnalar açık listede)', (t) => {
    if (skip) return t.skip(skip);
    // Hesabım sayfası ve kabuğu için bilerek açık: ofis markası, abonelik durumu, kendi üyelik satırı, kendi bildirim / özet tercihi
    const OPEN = new Set(['organization_settings', 'subscriptions', 'organization_members', 'notifications', 'digest_prefs',
      // özellik / kurulum / tasarım hakkı durumu (kabuk okur; müşteri ya da ilan verisi değil)
      'org_feature_grants', 'organization_design_families', 'organization_setup', 'organizations']);
    // member_org_ids() kapıya bağlı değildir: onu kullanan politika yalnız bu listede ya da ayrı kısıtlayıcı politikalı olabilir
    const byMembership = psql(`select distinct c.relname from pg_policy p join pg_class c on c.oid = p.polrelid
      where coalesce(pg_get_expr(p.polqual, p.polrelid), '') || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') like '%member_org_ids%'
        and not exists (select 1 from pg_policy g where g.polrelid = c.oid and not g.polpermissive and pg_get_expr(g.polqual, g.polrelid) like '%password_change_required%')`);
    assert.deepEqual(byMembership.split('\n').filter((n) => !OPEN.has(n)), [], 'yeni tablo üyelikle (kapısız) okunuyor');
    const scan = (role, uid) => {
      const claims = role === 'anon' ? '{"role":"anon"}' : `{"sub":"${uid}","role":"authenticated","aal":"aal2"}`;
      const out = psql(`begin; create temp table pfb_out (t text, n bigint) on commit drop; grant insert, select on pfb_out to anon, authenticated;
        set local role ${role}; select set_config('request.jwt.claims', '${claims}', true);
        do $x$ declare r record; k bigint; begin
          for r in select c.relname from pg_catalog.pg_class c join pg_catalog.pg_attribute x on x.attrelid = c.oid and x.attname = 'organization_id' and not x.attisdropped
                    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm') order by 1 loop
            begin
              execute format('select count(*) from public.%I where organization_id = %L', r.relname, '${a.id}') into k;
            exception when insufficient_privilege then k := -1; end;
            insert into pfb_out values (r.relname, k);
          end loop; end $x$;
        select 'S|' || t || '|' || n from pfb_out order by t; rollback;`);
      return new Map(out.split('\n').filter((l) => l.startsWith('S|')).map((l) => [l.split('|')[1], Number(l.split('|')[2])]));
    };
    const flagged = scan('authenticated', a.u.sahip.id);
    const anon = scan('anon');
    assert.ok(flagged.size >= 30, `ofis tabloları bulundu: ${flagged.size}`);
    const leaks = [...flagged].filter(([name, n]) => n > Math.max(anon.get(name) ?? 0, 0) && !OPEN.has(name));
    assert.deepEqual(leaks, [], 'bayraklı oturum bu tablolarda satır görüyor');
    assert.equal(flagged.get('organization_members'), 1, 'yalnız kendi üyelik satırı');
    // Karşı kanıt: tarama gerçekten satır görüyor (bayraksızken aynı sorgu dolu)
    psql(`update public.profiles set password_change_required = false where id = '${a.u.sahip.id}'`);
    try {
      const open = scan('authenticated', a.u.sahip.id);
      assert.ok(open.get('customers') >= 2 && open.get('leads') >= 2 && open.get('site_configs') === 1 && open.get('organization_members') === 3, 'bayraksız sahip görür');
    } finally {
      psql(`update public.profiles set password_change_required = true where id = '${a.u.sahip.id}'`);
    }
  });

  test('PFB-09 katalog: oturum kullanıcısına açık her SECURITY DEFINER fonksiyon kapıdan geçer ya da gerekçeli istisnadır', (t) => {
    if (skip) return t.skip(skip);
    const LIST = `select 'J' || json_agg(json_build_object('n', proname, 's', prosrc, 'open', prosecdef and prorettype <> 'trigger'::regtype
      and has_function_privilege('authenticated', oid, 'execute'), 'anon', has_function_privilege('anon', oid, 'execute'))) from pg_proc where pronamespace = 'public'::regnamespace and prokind = 'f';`;
    const catalog = (setup = '') => JSON.parse(psql(`begin; ${setup} ${LIST} rollback;`).split('\n').find((l) => l.startsWith('J')).slice(1));
    // Kapı: gövde, bayrağı uygulayan ya da yetkisizde hata veren dört fonksiyondan birini DOĞRUDAN çağırır. Bayrak sütununun adının
    // geçmesi, is_super_admin() / member_org_ids() çağrısı ve dolaylı zincir kapı SAYILMAZ: "üye YA DA süper yönetici" koşulu
    // bayraklı üyeyi geçirir; zincir ise yetkiyle ilgisiz bir dalda olabilir. Ziyaretçiye (anon) açık fonksiyon hiçbir zaman kapılı
    // sayılmaz. Aynı adlı fonksiyonların (imza farkı) her biri ayrı denetlenir. Denetim metinseldir; davranışı PFB-05 ve PFB-08 sınar.
    const GATE = /\bpublic\.(user_org_ids|has_org_permission|assert_site_editor|assert_super_admin)\s*\(/;
    const strip = (body) => body.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '').replace(/'(?:[^']|'')*'/g, "''");
    const ungated = (rows) => [...new Set(rows.filter((r) => r.open && (r.anon || !GATE.test(strip(r.s)))).map((r) => r.n))].sort();
    // IK (payment_refund) uygulanmışsa türsüz plan ataması ve ödeme olayı oturuma kapalıdır, yerine türlü yollar gelir
    const ik = psql("select to_regclass('public.subscription_extension_refunds') is not null") === 't';
    if (!ik && process.env.CI) throw new Error('CI: payment_refund geçişi uygulanmamış');
    const ALLOWED = {
      // Hesabım kabuğu: ofis adı / markası / özellik adları üyelikle okunur
      member_org_ids: 'ofis kimliği (kabuk)',
      // Üye YA DA süper yönetici: Hesabım kabuğu menüyü ve abonelik şeridini bunlarla çizer; özellik adı / abonelik aşaması / tasarım hakkı döner
      org_feature_set: 'özellik adları (kabuk)', org_has_feature: 'evet / hayır', org_can: 'işlem sonucu kodu', org_entitlement: 'abonelik aşaması (kabuk)',
      org_design_family_access: 'tasarım ailesi adları',
      // Kapının kendisi / koşulu kendi gövdesinde taşıyan (davranışı PFB-01 ve PFB-05 sınar)
      user_org_ids: 'kapı', set_require_admin_mfa: 'bayrak koşulu gövdede (PFB-05)',
      // Yalnız platform (süper yönetici; ofis üyesi giremez). Bayrağa bağlı değildir (README: kapsam dışı)
      is_super_admin: 'platform yetkisi', media_storage_report: 'platform', platform_extend_subscription_typed: 'platform (aal2)', platform_correct_extension: 'platform (aal2)', platform_extension_history: 'platform (aal2)', platform_change_trial_plan: 'platform (aal2)',
      ...(ik ? Object.fromEntries(['platform_set_org_plan_typed', 'platform_set_trial_end_typed', 'platform_add_refund', 'platform_correct_refund', 'platform_refund_history', 'extension_refunds'].map((n) => [n, 'platform (aal2)'])) : { platform_set_org_plan: 'platform (aal2)', platform_apply_payment_event: 'platform (aal2)' }),
      // Yalnız ofis ya da kayıt kimliği döndürür; veri politikaları ayrıca user_org_ids ister
      crm_all_org_ids: 'kimlik kümesi', crm_manager_org_ids: 'kimlik kümesi', crm_pool_org_ids: 'kimlik kümesi', crm_task_org_ids: 'kimlik kümesi',
      crm_match_org_ids: 'kimlik kümesi', crm_linked_customer_ids: 'kendi bağlantılarının kimlikleri', crm_customer_linked: 'evet / hayır', crm_lead_mine: 'evet / hayır',
      // Yalnız kişinin kendi tercih / okundu satırı
      crm_mark_notifications_read: 'kendi bildirimi', crm_set_morning_digest: 'kendi tercihi', user_has_mfa: 'kendi faktörü',
      // Kişiye bağlı olmayan ayar / herkese açık (anon'a da açık) okuma
      crm_feature_check: 'paket denetimi', _crm_an_integrity_since: 'platform tarihi', platform_admin_mfa_required: 'platform ayarı', release_flag: 'yayın bayrağı',
      active_org_ids: 'herkese açık', org_plan: 'herkese açık: yalnız site özellik bayrakları (paket / durum / sınır yalnız üyeye)', get_public_collection: 'herkese açık', public_platform_profile: 'herkese açık', public_site_config: 'herkese açık',
      public_site_only: 'herkese açık', public_site_state: 'herkese açık', public_tenant: 'herkese açık', public_tenant_domains: 'herkese açık', public_tenant_settings: 'herkese açık',
    };
    const rows = catalog();
    const open = new Set(rows.filter((r) => r.open).map((r) => r.n));
    assert.ok(open.size >= 60, `fonksiyonlar bulundu: ${open.size}`);
    const found = ungated(rows);
    assert.deepEqual(found.filter((n) => !ALLOWED[n]), [], 'kapısız fonksiyon: user_org_ids / has_org_permission kullanın ya da gerekçesiyle listeye ekleyin');
    assert.deepEqual(Object.keys(ALLOWED).filter((n) => !found.includes(n)), [], 'listede artık gerekmeyen istisna var');

    // Karşı kanıt: gerçek katalogda, geri alınan işlemde kurulan sentetik fonksiyonlar. Kapısızlar yakalanır, kapılı geçer
    const fn = (name, args, body) => `create function public.${name}(${args}) returns bigint language sql stable security definer set search_path = '' as $f$ ${body} $f$; revoke execute on function public.${name}(${args.replace('p ', '')}) from public, anon; grant execute on function public.${name}(${args.replace('p ', '')}) to authenticated;`;
    const seen = ungated(catalog([
      fn('pfb_s_duz', '', 'select count(*) from public.customers'),
      fn('pfb_s_bayrak_adi', '', 'select count(*) from public.profiles where password_change_required'),
      fn('pfb_s_super', 'p uuid', 'select count(*) from public.customers where public.is_super_admin() or p in (select public.member_org_ids())'),
      fn('pfb_s_imza', 'p uuid', "select count(*) from public.customers where public.has_org_permission(p, 'leads.read')"),
      fn('pfb_s_imza', '', 'select count(*) from public.customers /* public.user_org_ids() */ -- public.user_org_ids()\n'),
      fn('pfb_s_kapili', 'p uuid', "select count(*) from public.customers where public.has_org_permission(p, 'leads.read')"),
      fn('pfb_s_zincir', 'p uuid', 'select public.pfb_s_kapili(p)'),
      `${fn('pfb_s_anon', 'p uuid', "select count(*) from public.customers where public.has_org_permission(p, 'leads.read')")} grant execute on function public.pfb_s_anon(uuid) to anon;`,
      fn('pfb_s_metin', '', "select count(*) from public.customers where 'public.user_org_ids()' <> ''"),
    ].join('\n'))).filter((n) => n.startsWith('pfb_s_'));
    assert.deepEqual(seen, ['pfb_s_anon', 'pfb_s_bayrak_adi', 'pfb_s_duz', 'pfb_s_imza', 'pfb_s_metin', 'pfb_s_super', 'pfb_s_zincir']);
    assert.equal(psql("select count(*) from pg_proc where proname like 'pfb_s_%'"), '0', 'sentetik fonksiyonlar geri alındı');
  });
});

describe('C-2 uygulama katmanı kapısı (session.ts)', () => {
  const fn = (src, start) => {
    const i = src.indexOf(start);
    assert.ok(i >= 0, `bulunamadı: ${start}`);
    return src.slice(i, src.indexOf('\n}', i) + 2);
  };
  const session = read('src/platform/auth/session.ts');

  test('PFB-04 bayrakta bağlam yok, eylem reddedilir, sayfa Hesabım\'a gider; /api/admin uçlarının hepsi kapıdan geçer', () => {
    assert.match(session, /export const getOrgContext = cache\(async \(\): Promise<OrgContext \| null> => \{\n\s+const ctx = await loadOrgContext\(\);\n\s+return ctx && !ctx\.profile\.passwordChangeRequired \? ctx : null;\n\}\);/);
    assert.match(fn(session, 'export async function requireOrgContext('), /if \(ctx\.profile\.passwordChangeRequired\) throw new ForbiddenError\(PASSWORD_CHANGE_REQUIRED_MESSAGE\);/);
    assert.match(fn(session, 'export async function requirePageContext('), /if \(ctx\.profile\.passwordChangeRequired && !options\.allowPasswordChangePending\) redirect\(PASSWORD_CHANGE_PATH\);/);
    const routes = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (name === 'route.ts') routes.push(full.slice(ROOT.length));
      }
    };
    walk(join(ROOT, 'src/app/api/admin'));
    assert.ok(routes.length >= 5, `beklenen /api/admin uçları bulundu: ${routes.length}`);
    for (const r of routes) {
      assert.match(read(r), /\b(getOrgContext|requireOrgContext|requirePermission|requireSuperAdmin)\(/, `${r}: kapı yok`);
    }
  });
});
