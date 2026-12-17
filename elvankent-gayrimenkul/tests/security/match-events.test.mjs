/**
 * P3-2 · KARAYS MATCH olayları ve bildirimler (supabase/pending/20270222000001_match_events.sql)
 *
 * Beklenen sonuçlar ELLE belirlenmiştir (her adımın yanındaki açıklama). Taban veri psql ile tetikleyiciler kapalı kurulur
 * (= ilk kurulum: olay yok); DEĞİŞİKLİKLER tetikleyiciler açıkken yapılır. Yalnız yerel veritabanı, sentetik veri.
 *
 *   ME-01  ilk kurulum: mevcut eşleşmeler için olay / bildirim YOK; anlık sorgu (P3-1) yine gösterir
 *   ME-02  yeni ilan → her kesin kriter için TEK olay; sorumluya TEK bildirim; sorumlusuz müşteriye bildirim yok;
 *          ilgisiz değişiklik ve tekrar eden fiyat güncellemesi yeni olay / bildirim üretmez
 *   ME-03  bütçeye yakın (±%10) ve farklı para birimi olay üretmez
 *   ME-04  fiyat artışı → pasif (yeni sayısından çıkar); geri düşüş → yeniden etkin, işaret korunur, ikinci bildirim yok
 *   ME-05  yayından kaldırma ve silme → pasif
 *   ME-06  kriter değişikliği ve süresi dolan kriter: pasif / canlı sayılmaz; kriter değişikliği kurulum öncesi çiftleri yeni olay yapar
 *   ME-07  müşteri anonimleştirme → olayları pasif
 *   ME-08  ilk kurulumda olay satırı olmayan eşleşmeyi işaretleme: satır açılır, bildirim gitmez; uymayan çift reddedilir
 *   ME-09  işaret sürümü: eski ekran conflict; "ilgisiz" fiyat değişince de kalıcı
 *   ME-10  hata yalıtımı: olay üretimi hata verse de ilan kaydı başarılı, sayaç artar
 *   ME-11  toplu ekleme: tek deyimde 40 ilan → olaylar doğru, süre raporlanır
 *   ME-12  kriter kaydı (RPC): konumlar yazılmadan değerlendirme yok → yanlış olay / bildirim yok
 *   ME-13  tek deyimde / işlemde 200 üstü ilan ya da kriter: olay üretilmez, kapsamdaki etkin olaylar pasif (sayaç), kayıt başarılı
 *   ME-14  eşzamanlı ilan + kriter değişikliği: kurum kilidiyle olay kaybolmaz
 *   MS-07  own: danışman yalnız kendi müşterisinin olaylarını görür / işaretler; sahip hepsini
 *   MS-08  ofisler arası ve ziyaretçi
 *   MS-09  Başlangıç: olay üretilmez, okuma ve işaret reddedilir
 *   MS-10  kısıtlı abonelik: yeni olay yok, okuma var, işaret subscription_restricted
 *   MS-11  iç fonksiyonlar istemciye kapalı; istemci tablolara yazamaz
 *   MS-12  sorumlu değişince eski sorumlunun okunmamış bildirimi silinir ve olayı göremez
 *   MS-13  bildirimde kişisel veri yok; "iletildi" ilk yanıt analitiğine (lead_activities) yazılmaz
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomBytes, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { freePrefix } from '../support/org-prefix.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; eşleşme olayı testleri yalnızca yerel Supabase ile çalışır`);
}
if (dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) throw new Error('DB_URL yerel değil');
if (process.env.CI && !dbUrl) throw new Error('CI: DB_URL tanımlı değil (eşleşme veri seti psql ile kurulur)');
const missing = !url || !anonKey || !serviceKey;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
const anon = missing ? null : createClient(url, anonKey, opts);
let skip = missing ? 'Supabase anahtarları tanımlı değil' : !dbUrl ? 'DB_URL tanımlı değil' : false;

const execFileP = promisify(execFile);
const psqlSql = async (sql) => {
  const child = execFileP('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { maxBuffer: 1 << 22 });
  child.child.stdin.end(`${sql}\n`);
  return (await child).stdout.trim();
};

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Me-${randomBytes(8).toString('hex')}-7a`;
const users = [];
const orgs = [];
let prev;
let n = 0;
let refSeq = 0;
let tax;
const P = {};
const C = {};
const CU = {};
let O;

async function makeUser(label) {
  const email = `me-${RUN}-${label}-${++n}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id: data.user.id, client };
}

async function makeOrg(label, roles, plan = 'profesyonel', scope = 'own') {
  const org = await service
    .from('organizations')
    .insert({ slug: `metest-${RUN}-${label}`, name: `Olay ${label}`, reference_prefix: await freePrefix(service, 'M'), status: 'active' })
    .select('id')
    .single();
  assert.ifError(org.error);
  orgs.push(org.data.id);
  assert.ifError((await service.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Olay ${label}` })).error);
  assert.ifError((await service.from('subscriptions').insert({ organization_id: org.data.id, plan_id: plan, status: 'active' })).error);
  assert.ifError((await service.from('crm_settings').update({ agent_scope: scope }).eq('organization_id', org.data.id)).error);
  const u = {};
  for (const [name, role] of Object.entries(roles)) {
    u[name] = await makeUser(`${label}-${name}`);
    assert.ifError((await service.from('organization_members').insert({ organization_id: org.data.id, user_id: u[name].id, role, status: 'active' })).error);
  }
  return { id: org.data.id, u };
}

const q = (v) => (v === null || v === undefined ? 'null' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);

/** İlan satırı (VALUES parçası); ana kimlik P[key] */
function propValues(org, key, p) {
  const id = randomUUID();
  P[key] = id;
  // Yayın denetimi (başlık ≥ 10, açıklama ≥ 50 karakter) tetikleyiciler açıkken de geçsin; ilan no veritabanınca atanır
  return `('${id}', '${org}', 'me-${RUN}-${key.toLowerCase()}', 'Olay eşleşme ilanı ${key}', '${DESC}', 'MEX-2026-${String(++refSeq).padStart(4, '0')}${parseInt(RUN, 16) % 100000}',
    'sale', 'konut', 1, '${p.status ?? 'published'}', ${q(p.price)}, '${p.cur ?? 'TRY'}', ${tax.city}, ${tax.d1}, null, 120, 100, 3, 1,
    '2026-12-01T10:00:00+03', null)`;
}
const DESC = 'Eşleşme olayı testi için sentetik ilan açıklaması; gerçek bir kayıt değildir.';
const PROP_COLS = `(id, organization_id, slug, title, description, reference_no, listing_type, category, property_type_id, status, price, currency,
  city_id, district_id, neighborhood_id, gross_m2, net_m2, room_count, living_room_count, published_at, deleted_at)`;
const propSql = (org, key, p) => `insert into public.properties ${PROP_COLS} values ${propValues(org, key, p)};`;

/** Kriter: satılık konut, bütçe üst sınırı (TRY) */
function critSql(org, key, customer, c) {
  const id = randomUUID();
  C[key] = id;
  return `insert into public.search_criteria (id, organization_id, customer_id, title, listing_type, category, budget_min, budget_max, currency,
      valid_until, status, notes)
    values ('${id}', '${org}', '${customer}', 'Gizli başlık ${key}', 'sale', 'konut', ${q(c.bmin ?? null)}, ${q(c.bmax)}, '${c.cur ?? 'TRY'}',
      ${q(c.until ?? null)}, 'active', 'gizli not');`;
}

const errText = (r) => (r.error ? `${r.error.message} ${r.error.hint ?? ''} ${r.error.code ?? ''}` : '');
const settings = async (patch) => assert.ifError((await service.from('platform_settings').update(patch).eq('id', true)).error);
const events = async (where = '') =>
  (await psqlSql(`select coalesce(json_agg(e order by e.criteria_id, e.property_id), '[]') from public.match_events e
                   where e.organization_id = '${O.id}' ${where}`)) || '[]';
const ev = async (crit, prop) => JSON.parse(await events(`and e.criteria_id = '${crit}' and e.property_id = '${prop}'`))[0];
const notifCount = async (user, extra = '') =>
  Number(await psqlSql(`select count(*) from public.notifications where user_id = '${user}' and kind = 'match_new' ${extra}`));
const inbox = (client, tab = 'new') => client.rpc('crm_match_inbox', { p_tab: tab, p_limit: 100 });
const mark = (client, crit, prop, status, version) =>
  client.rpc('crm_match_mark', { p_criteria: crit, p_property: prop, p_status: status, p_expected_version: version });
const keyOfP = (id) => Object.keys(P).find((k) => P[k] === id) ?? id;
const keyOfC = (id) => Object.keys(C).find((k) => C[k] === id) ?? id;

before(async () => {
  if (skip) return;
  const probe = await service.rpc('crm_match_new_count');
  if (probe.error && /PGRST202|42883|Could not find/.test(errText(probe))) {
    if (process.env.CI) throw new Error('CI: P3-2 bekleyen migration (match_events) uygulanmamış');
    skip = 'crm_match_new_count bu veritabanında yok (supabase/pending)';
    return;
  }
  prev = (await service.from('platform_settings').select('enforce_feature_matrix, restricted_edit_lock, enforce_subscription_policy').eq('id', true).single())
    .data;
  await settings({ enforce_feature_matrix: true, restricted_edit_lock: false, enforce_subscription_policy: false });
  const t = (
    await psqlSql(`select d1.city_id, d1.id, d2.id from public.districts d1 join public.districts d2 on d2.city_id = d1.city_id and d2.id <> d1.id
                    order by d1.id, d2.id limit 1`)
  )
    .split('|')
    .map(Number);
  tax = { city: t[0], d1: t[1], d2: t[2] };
  O = await makeOrg('main', { owner: 'owner', a: 'agent', b: 'agent' });
  CU.a = randomUUID();
  CU.b = randomUUID();
  CU.u = randomUUID();
  // Taban (ilk kurulum, tetikleyiciler kapalı): PA 3,0 M; KA (a) / KB (b) / KU (sorumlusuz) üst sınır 3,2 M → üçü de PA ile kesin
  await psqlSql(`begin; set local session_replication_role = replica;
    insert into public.customers (id, organization_id, full_name, phone, assigned_to) values
      ('${CU.a}', '${O.id}', 'Olay Müşteri A', '0555 888 11 ${RUN.slice(0, 2)}', '${O.u.a.id}'),
      ('${CU.b}', '${O.id}', 'Olay Müşteri B', '0555 888 22 ${RUN.slice(0, 2)}', '${O.u.b.id}'),
      ('${CU.u}', '${O.id}', 'Olay Müşteri U', '0555 888 33 ${RUN.slice(0, 2)}', null);
    ${propSql(O.id, 'PA', { price: 3000000 })}
    ${critSql(O.id, 'KA', CU.a, { bmax: 3200000 })}
    ${critSql(O.id, 'KB', CU.b, { bmax: 3200000 })}
    ${critSql(O.id, 'KU', CU.u, { bmax: 3200000 })}
    commit;`);
  // Önceki test dosyaları (ör. match-core) bu tablolarda çok sayıda ölü satır ve eski istatistik bırakır; yerel tam turda
  // müşteri devri tetikleyici zinciri kötü bir plana düşüp 8 sn sınırına takılıyordu (MS-12). Kurallar ve beklentiler
  // değişmez: yalnız tablo bakımı yapılır (VACUUM işlem içinde çalışamaz; psql her komutu ayrı çalıştırır).
  await psqlSql('vacuum (analyze) public.match_events; vacuum (analyze) public.notifications; vacuum (analyze) public.customers; vacuum (analyze) public.search_criteria;');
});

after(async () => {
  if (missing) return;
  if (prev) await settings(prev);
  for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

describe('ME eşleşme olayları', () => {
  test('ME-01 ilk kurulum: olay ve bildirim yok, anlık sorgu gösterir', async (t) => {
    if (skip) return t.skip(skip);
    assert.deepEqual(JSON.parse(await events()), []);
    assert.equal(await notifCount(O.u.a.id), 0);
    const live = await O.u.a.client.rpc('crm_match_for_criteria', { p_criteria: C.KA, p_include_near: false });
    assert.ifError(live.error);
    assert.deepEqual(
      live.data.matches.map((m) => keyOfP(m.property_id)),
      ['PA'],
    );
    const box = await inbox(O.u.a.client);
    assert.ifError(box.error);
    assert.equal(box.data.counts.new, 0);
  });

  test('ME-02 yeni ilan: tek olay, sorumluya tek bildirim, sorumlusuza yok, tekrar yok', async (t) => {
    if (skip) return t.skip(skip);
    // PN 3,1 M (tetikleyiciler açık) → KA, KB, KU ile kesin
    await psqlSql(propSql(O.id, 'PN', { price: 3100000 }));
    const rows = JSON.parse(await events(`and e.property_id = '${P.PN}'`));
    assert.deepEqual(rows.map((r) => keyOfC(r.criteria_id)).sort(), ['KA', 'KB', 'KU']);
    for (const r of rows) {
      assert.equal(r.state, 'active');
      assert.equal(r.status, 'new');
      assert.equal(Number(r.price_at_match), 3100000);
    }
    assert.equal(await notifCount(O.u.a.id), 1, 'a: bir bildirim');
    assert.equal(await notifCount(O.u.b.id), 1, 'b: bir bildirim');
    assert.equal(await notifCount(O.u.owner.id), 0, 'sorumlusuz müşteri için sahibe bildirim yok');
    // İlgisiz değişiklik (başlık) ve aynı aralıkta fiyat değişikliği: yeni olay / bildirim yok
    await psqlSql(`update public.properties set title = 'Olay eşleşme ilanı PN yeni' where id = '${P.PN}';
                   update public.properties set price = 3150000 where id = '${P.PN}';`);
    assert.equal(JSON.parse(await events(`and e.property_id = '${P.PN}'`)).length, 3);
    assert.equal(await notifCount(O.u.a.id), 1);
    assert.equal(Number((await ev(C.KA, P.PN)).price_at_match), 3150000, 'son eşleşme fiyatı güncellenir');
    const box = await inbox(O.u.a.client);
    assert.equal(box.data.counts.new, 1);
    assert.ok(box.data.items[0].reference_no, 'ilan no döner');
    assert.equal((await O.u.a.client.rpc('crm_match_new_count')).data, 1);
  });

  test('ME-03 bütçeye yakın ve farklı para birimi olay üretmez', async (t) => {
    if (skip) return t.skip(skip);
    // 3,4 M: 3,2 M üst sınırın %10'u içinde (≤ 3,52 M) → yalnız "yakın"; USD 3,0 M → para birimi farklı
    await psqlSql(`${propSql(O.id, 'PNear', { price: 3400000 })} ${propSql(O.id, 'PUsd', { price: 3000000, cur: 'USD' })}`);
    assert.deepEqual(JSON.parse(await events(`and e.property_id in ('${P.PNear}', '${P.PUsd}')`)), []);
    assert.equal(await notifCount(O.u.a.id), 1);
  });

  test('ME-04 fiyat artışı pasif; geri düşüş yeniden etkin, işaret korunur, ikinci bildirim yok', async (t) => {
    if (skip) return t.skip(skip);
    const before = await ev(C.KA, P.PN);
    const m = await mark(O.u.a.client, C.KA, P.PN, 'forwarded', before.version);
    assert.ifError(m.error);
    assert.equal(m.data.status, 'forwarded');
    await psqlSql(`update public.properties set price = 3600000 where id = '${P.PN}'`);
    const stale = await ev(C.KA, P.PN);
    assert.equal(stale.state, 'stale');
    assert.equal(stale.status, 'forwarded', 'işaret silinmez');
    const box = await inbox(O.u.a.client, 'stale');
    assert.deepEqual(
      box.data.items.map((i) => keyOfP(i.property_id)),
      ['PN'],
    );
    assert.equal((await inbox(O.u.a.client, 'forwarded')).data.counts.forwarded, 0, 'pasif canlı sayılmaz');
    await psqlSql(`update public.properties set price = 3050000 where id = '${P.PN}'`);
    const back = await ev(C.KA, P.PN);
    assert.equal(back.state, 'active');
    assert.equal(back.status, 'forwarded', 'işaret sıfırlanmaz');
    assert.ok(back.reappeared_at, 'yeniden uygun zamanı');
    assert.equal(await notifCount(O.u.a.id), 1, 'ikinci bildirim yok');
  });

  test('ME-05 yayından kaldırma ve silme → pasif', async (t) => {
    if (skip) return t.skip(skip);
    // Yeniden yayına alma fotoğraf denetimine takılır: geri alma tetikleyiciler kapalıyken yapılır, sonra fiyat
    // değişikliğiyle (tetikleyiciler açık) yeniden değerlendirilir
    const republish = (extra) =>
      psqlSql(`begin; set local session_replication_role = replica; update public.properties set ${extra} where id = '${P.PN}'; commit;
               update public.properties set price = price + 1 where id = '${P.PN}';`);
    await psqlSql(`update public.properties set status = 'draft' where id = '${P.PN}'`);
    assert.equal((await ev(C.KB, P.PN)).state, 'stale');
    await republish("status = 'published'");
    assert.equal((await ev(C.KB, P.PN)).state, 'active');
    await psqlSql(`update public.properties set deleted_at = now() where id = '${P.PN}'`);
    assert.equal((await ev(C.KB, P.PN)).state, 'stale');
    await republish('deleted_at = null');
    assert.equal((await ev(C.KB, P.PN)).state, 'active');
    assert.equal(await notifCount(O.u.b.id), 1);
  });

  test('ME-06 kriter değişikliği ve süresi dolan kriter', async (t) => {
    if (skip) return t.skip(skip);
    await psqlSql(`update public.search_criteria set budget_max = 1000000 where id = '${C.KB}'`);
    assert.equal((await ev(C.KB, P.PN)).state, 'stale');
    await psqlSql(`update public.search_criteria set budget_max = 3200000 where id = '${C.KB}'`);
    assert.equal((await ev(C.KB, P.PN)).state, 'active');
    // Süre doldu: kural eşleştirmez → pasif; kutu canlı saymaz; yeni bildirim yok
    // Süre dolması zamana bağlıdır (değişiklik olmadan gerçekleşir): geçmiş tarih panelden girilemediği için tetikleyiciler
    // kapalıyken kurulur. Olay satırı değişmez ama kutu ve Bugün sayısı süresi dolan kriteri CANLI saymaz; bildirim üretilmez.
    // Eşleşmeyle ilgisiz alan (öncelik) değişikliği de yeniden değerlendirme yapmaz.
    await psqlSql(`begin; set local session_replication_role = replica;
                   update public.search_criteria set valid_until = (now() at time zone 'Europe/Istanbul')::date - 1 where id = '${C.KB}'; commit;
                   update public.search_criteria set priority = 'high' where id = '${C.KB}';`);
    assert.equal((await inbox(O.u.b.client)).data.counts.new, 0, 'süresi dolan kriter canlı sayılmaz');
    assert.equal((await O.u.b.client.rpc('crm_match_new_count')).data, 0);
    assert.ok((await inbox(O.u.b.client, 'stale')).data.items.some((i) => i.criteria_id === C.KB), 'pasif sekmesinde');
    await psqlSql(`begin; set local session_replication_role = replica;
                   update public.search_criteria set valid_until = null, priority = 'normal' where id = '${C.KB}'; commit;`);
    assert.equal((await ev(C.KB, P.PN)).state, 'active');
    // Kriter DEĞİŞİKLİĞİ kriteri bütün ilanlara karşı yeniden değerlendirir: kurulumdan önce var olan PA ile çifti artık
    // yeni bir olaydır (yalnız ilk kurulum geriye dönük olay üretmez). Değişikliği yapan sorumlunun kendisi olsaydı
    // bildirim gitmezdi; burada değişiklik sistemden (psql) geldiği için b bilgilendirilir. PN için ikinci bildirim yok.
    assert.equal((await ev(C.KB, P.PA)).status, 'new');
    assert.equal(await notifCount(O.u.b.id), 2);
    assert.equal(await notifCount(O.u.b.id, `and entity_id = '${(await ev(C.KB, P.PN)).id}'`), 1);
  });

  test('ME-07 müşteri anonimleştirme → olayları pasif', async (t) => {
    if (skip) return t.skip(skip);
    const cu = randomUUID();
    await psqlSql(`begin; set local session_replication_role = replica;
      insert into public.customers (id, organization_id, full_name, phone, assigned_to) values ('${cu}', '${O.id}', 'Olay Anonim', '0555 888 44 ${RUN.slice(0, 2)}', '${O.u.a.id}');
      ${critSql(O.id, 'KX', cu, { bmax: 3200000 })}
      commit;
      update public.search_criteria set budget_max = 3200001 where id = '${C.KX}';`);
    assert.equal((await ev(C.KX, P.PN)).state, 'active');
    await psqlSql(`update public.customers set anonymized_at = now(), full_name = 'Anonim' where id = '${cu}'`);
    assert.equal((await ev(C.KX, P.PN)).state, 'stale');
  });

  test('ME-08 olay satırı olmayan mevcut eşleşmeyi işaretleme', async (t) => {
    if (skip) return t.skip(skip);
    assert.equal(await ev(C.KA, P.PA), undefined, 'ilk kurulum çifti: satır yok');
    const before = await notifCount(O.u.a.id);
    const r = await mark(O.u.a.client, C.KA, P.PA, 'dismissed', 0);
    assert.ifError(r.error);
    const row = await ev(C.KA, P.PA);
    assert.equal(row.status, 'dismissed');
    assert.equal(row.state, 'active');
    assert.equal(await notifCount(O.u.a.id), before, 'işaretleme bildirim üretmez');
    // Uymayan çift (yakın) reddedilir
    assert.match(errText(await mark(O.u.a.client, C.KA, P.PNear, 'forwarded', 0)), /not_matching/);
    assert.match(errText(await mark(O.u.a.client, C.KA, P.PA, 'bogus', 1)), /invalid_status/);
  });

  test('ME-09 sürüm: eski ekran conflict; ilgisiz kalıcı', async (t) => {
    if (skip) return t.skip(skip);
    const row = await ev(C.KA, P.PA);
    assert.match(errText(await mark(O.u.a.client, C.KA, P.PA, 'forwarded', row.version - 1)), /conflict/);
    assert.match(errText(await mark(O.u.a.client, C.KA, P.PA, 'forwarded', null)), /conflict/);
    await psqlSql(`update public.properties set price = 3600000 where id = '${P.PA}'; update public.properties set price = 2900000 where id = '${P.PA}';`);
    const after = await ev(C.KA, P.PA);
    assert.equal(after.status, 'dismissed', 'ilgisiz fiyat değişince de kalıcı');
    assert.equal(after.state, 'active');
    const hist = Number(await psqlSql(`select count(*) from public.match_event_history where match_event_id = '${row.id}'`));
    assert.equal(hist, 1);
  });

  test('ME-10 hata yalıtımı: ilan kaydı başarılı, sayaç artar', async (t) => {
    if (skip) return t.skip(skip);
    const out = await psqlSql(`begin;
      create or replace function public._match_refresh(p_org uuid, p_props uuid[], p_crits uuid[]) returns void language plpgsql
        security definer set search_path = '' as $f$ begin raise exception 'deneme_hatasi' using errcode = 'XX001'; end; $f$;
      update public.properties set price = 3020000 where id = '${P.PN}';
      select (select price from public.properties where id = '${P.PN}')::bigint || '|' ||
             (select count(*) from public.match_refresh_failures where organization_id = '${O.id}' and sqlstate = 'XX001');
      rollback;`);
    assert.equal(out, '3020000|1');
  });

  test('ME-11 toplu ekleme: tek deyimde 40 ilan', async (t) => {
    if (skip) return t.skip(skip);
    const vals = Array.from({ length: 40 }, (_, i) => propValues(O.id, `PB${i}`, { price: i % 2 ? 3000000 : 5000000 })).join(',\n');
    const t0 = Date.now();
    await psqlSql(`insert into public.properties ${PROP_COLS} values ${vals};`);
    const ms = Date.now() - t0;
    const rows = JSON.parse(await events(`and e.property_id in (${Array.from({ length: 40 }, (_, i) => `'${P[`PB${i}`]}'`).join(',')})`));
    // 20 ilan 3,0 M (KA, KB, KU ile kesin; KX müşterisi anonim) → 60 olay; 5,0 M olanlar hiçbirine uymaz
    const fails = await psqlSql(`select string_agg(sqlstate, ',') from public.match_refresh_failures where organization_id = '${O.id}'`);
    assert.equal(rows.length, 60, `olay sayısı (hata sayacı: ${fails || 'yok'})`);
    assert.equal((await notifCount(O.u.a.id, `and created_at > now() - interval '5 minutes'`)) >= 20, true);
    t.diagnostic(`toplu 40 ilan: ${ms} ms (psql dahil)`);
  });

  test('ME-12 kriter kaydı (RPC): konumlar yazılmadan değerlendirme yapılmaz; yanlış olay / bildirim yok', async (t) => {
    if (skip) return t.skip(skip);
    // Sahip b'nin müşterisine kriter açar: yalnız İLÇE 2 (PN ilçe 1'de) → PN ile eşleşmemeli. Kayıt satırı konumlardan önce
    // yazılır; ertelenmiş değerlendirme olmasaydı ara durumda "konum belirtilmemiş" sanılıp olay ve b'ye bildirim üretilirdi.
    const before = await notifCount(O.u.b.id);
    const save = (locs) =>
      O.u.owner.client.rpc('crm_save_criteria', {
        p_id: null,
        p_customer: CU.b,
        p_lead: null,
        p_version: null,
        p_request: randomUUID(),
        p_data: { listing_type: 'sale', category: 'konut', budget_max: 3200000, currency: 'TRY', locations: locs },
      });
    const r = await save([{ city_id: tax.city, district_id: tax.d2, neighborhood_id: null }]);
    assert.ifError(r.error);
    const id = r.data.id;
    assert.equal(Number(await psqlSql(`select count(*) from public.match_events where criteria_id = '${id}'`)), 0, 'ilçe 2: olay yok');
    assert.equal(await notifCount(O.u.b.id), before, 'yanlış bildirim yok');
    // Aynı kayıt ilçe 1 ile: PN ve diğer uygun ilanlar için olay + b'ye bildirim (b'nin müşterisi, değişikliği sahip yaptı)
    const r2 = await save([{ city_id: tax.city, district_id: tax.d1, neighborhood_id: null }]);
    assert.ifError(r2.error);
    assert.ok(Number(await psqlSql(`select count(*) from public.match_events where criteria_id = '${r2.data.id}'`)) > 0, 'ilçe 1: olay var');
    assert.ok((await notifCount(O.u.b.id)) > before);
  });

  test('ME-13 tek deyimde 200 üstü değişiklik: olay üretilmez, sayaç P3OVF, kayıt başarılı', async (t) => {
    if (skip) return t.skip(skip);
    const vals = Array.from({ length: 201 }, (_, i) => propValues(O.id, `PO${i}`, { price: 3000000 })).join(',\n');
    await psqlSql(`insert into public.properties ${PROP_COLS} values ${vals};`);
    assert.equal(Number(await psqlSql(`select count(*) from public.properties where id = '${P.PO200}'`)), 1, 'kayıt başarılı');
    assert.equal(Number(await psqlSql(`select count(*) from public.match_events where property_id = '${P.PO0}'`)), 0);
    assert.equal(Number(await psqlSql(`select count(*) from public.match_refresh_failures where organization_id = '${O.id}' and sqlstate = 'P3OVF'`)), 1);
    // Anlık sorgu yine gösterir (P3-1)
    const live = await O.u.owner.client.rpc('crm_match_for_property', { p_property: P.PO0, p_include_near: false });
    assert.ok(live.data.exact_count > 0);
    // Sınır aşılınca kapsamdaki ETKİN olaylar ihtiyatla pasife alınır (uymayan ilan "Yeni"de kalmaz)
    assert.equal((await ev(C.KB, P.PN)).state, 'active');
    const ids = [...Array.from({ length: 201 }, (_, i) => P[`PO${i}`]), P.PN].map((x) => `'${x}'`).join(',');
    await psqlSql(`update public.properties set price = price + 1 where id in (${ids})`);
    assert.equal((await ev(C.KB, P.PN)).state, 'stale');
    await psqlSql(`update public.properties set price = price - 1 where id = '${P.PN}'`);
    assert.equal((await ev(C.KB, P.PN)).state, 'active', 'sonraki tekil değişiklik yeniden değerlendirir');
    // Kriter tarafı: tek işlemde 201 kriter → en çok 200 değerlendirilir, sayaç artar, kayıt başarılı
    const cu = randomUUID();
    const crits = Array.from({ length: 201 }, (_, i) => critSql(O.id, `KO${i}`, cu, { bmax: 3200000 })).join('\n');
    await psqlSql(`begin; set local session_replication_role = replica;
      insert into public.customers (id, organization_id, full_name, phone, assigned_to) values ('${cu}', '${O.id}', 'Olay Toplu', '0555 888 77 ${RUN.slice(0, 2)}', '${O.u.a.id}');
      ${crits} commit;
      begin; update public.search_criteria set budget_max = 3200001 where customer_id = '${cu}'; commit;`);
    assert.equal(Number(await psqlSql(`select count(*) from public.search_criteria where customer_id = '${cu}' and budget_max = 3200001`)), 201);
    assert.equal(Number(await psqlSql(`select count(*) from public.match_refresh_failures where organization_id = '${O.id}' and sqlstate = 'P3OVF'`)), 3);
    assert.equal(Number(await psqlSql(`select count(distinct criteria_id) from public.match_events where criteria_id in (select id from public.search_criteria where customer_id = '${cu}')`)), 200);
  });

  test('ME-14 eşzamanlı ilan ve kriter değişikliği: olay kaybolmaz (kurum kilidi)', async (t) => {
    if (skip) return t.skip(skip);
    // Ayrı ayrı uymayan, ikisi birlikte uyan iki değişiklik iki oturumda aynı anda: ilan TRY→USD, kriter TRY 1 M → USD 3 M
    const cu = randomUUID();
    await psqlSql(`begin; set local session_replication_role = replica;
      insert into public.customers (id, organization_id, full_name, phone, assigned_to) values ('${cu}', '${O.id}', 'Olay Eşzamanlı', '0555 888 66 ${RUN.slice(0, 2)}', '${O.u.a.id}');
      ${critSql(O.id, 'KZ', cu, { bmax: 1000000 })}
      ${propSql(O.id, 'PZ', { price: 2500000 })}
      commit;`);
    const t1 = psqlSql(`begin; update public.properties set currency = 'USD' where id = '${P.PZ}'; select pg_sleep(1.5); commit;`);
    await new Promise((r) => setTimeout(r, 400));
    const t2 = psqlSql(`begin; update public.search_criteria set currency = 'USD', budget_max = 3000000 where id = '${C.KZ}'; commit;`);
    await Promise.all([t1, t2]);
    const row = await ev(C.KZ, P.PZ);
    assert.ok(row, 'çift için olay var');
    assert.equal(row.state, 'active');
  });
});

describe('MS eşleşme olayı güvenliği', () => {
  test('MS-07 own: danışman yalnız kendi müşterisi; sahip hepsini', async (t) => {
    if (skip) return t.skip(skip);
    const a = (await inbox(O.u.a.client, 'new')).data.items.map((i) => keyOfC(i.criteria_id));
    assert.ok(a.length > 0 && a.every((k) => k === 'KA' || k === 'KZ' || k.startsWith('KO')), `a yalnız kendi müşterileri: ${a}`);
    const b = (await inbox(O.u.b.client, 'new')).data.items.map((i) => keyOfC(i.criteria_id));
    // b: KB ve ME-12'de sahibin b'nin müşterisine açtığı kriter; başkalarının müşterileri (KA, KU, KX, KZ) yok
    assert.ok(b.includes('KB') && !b.some((k) => (['KA', 'KU', 'KX', 'KZ'].includes(k) || k.startsWith('KO'))), `b: ${b}`);
    // Sahip hepsini görür: sayısı danışmanların toplamından az değildir ve sorumlusuz müşterinin (KU) olayı da sahipte var
    const cnt = async (c) => (await inbox(c, 'new')).data.counts.new;
    assert.ok((await cnt(O.u.owner.client)) >= (await cnt(O.u.a.client)) + (await cnt(O.u.b.client)));
    const ku = await O.u.owner.client.from('match_events').select('id').eq('criteria_id', C.KU);
    assert.ok((ku.data ?? []).length > 0, 'sahip sorumlusuz müşterinin olayını görür');
    const pn = await ev(C.KA, P.PN);
    assert.match(errText(await mark(O.u.b.client, C.KA, P.PN, 'dismissed', pn.version)), /not_found/);
    const direct = await O.u.b.client.from('match_events').select('id').eq('criteria_id', C.KA);
    assert.deepEqual(direct.data, []);
  });

  test('MS-08 ofisler arası ve ziyaretçi', async (t) => {
    if (skip) return t.skip(skip);
    const other = await makeOrg('other', { owner: 'owner' });
    assert.deepEqual((await other.u.owner.client.from('match_events').select('id').eq('organization_id', O.id)).data, []);
    assert.equal((await inbox(other.u.owner.client)).data.counts.new, 0);
    assert.match(errText(await mark(other.u.owner.client, C.KA, P.PN, 'dismissed', 1)), /not_found/);
    assert.ok((await inbox(anon)).error, 'ziyaretçi');
    assert.ok((await mark(anon, C.KA, P.PN, 'dismissed', 1)).error, 'ziyaretçi işaret');
  });

  test('MS-09 Başlangıç: olay yok, okuma ve işaret reddedilir', async (t) => {
    if (skip) return t.skip(skip);
    const basic = await makeOrg('basic', { owner: 'owner', a: 'agent' }, 'baslangic');
    const cu = randomUUID();
    await psqlSql(`begin; set local session_replication_role = replica;
      insert into public.customers (id, organization_id, full_name, phone, assigned_to) values ('${cu}', '${basic.id}', 'Temel', '0555 888 55 ${RUN.slice(0, 2)}', '${basic.u.a.id}');
      ${critSql(basic.id, 'BK', cu, { bmax: 3200000 })}
      commit;
      ${propSql(basic.id, 'BP', { price: 3000000 })}`);
    assert.equal(Number(await psqlSql(`select count(*) from public.match_events where organization_id = '${basic.id}'`)), 0);
    assert.equal(Number(await psqlSql(`select count(*) from public.notifications where organization_id = '${basic.id}' and kind = 'match_new'`)), 0);
    assert.equal((await inbox(basic.u.owner.client)).data.counts.new, 0);
    assert.match(errText(await mark(basic.u.owner.client, C.BK, P.BP, 'dismissed', 0)), /feature_unavailable/);
  });

  test('MS-10 kısıtlı abonelik: yeni olay yok, okuma var, işaret reddedilir', async (t) => {
    if (skip) return t.skip(skip);
    // Düzenleme kilidi kapalı: kısıtlı aşamada ilan düzenlenebilir; yeni ilan eklenemez (yalnız tetikleyiciler kapalıyken)
    await settings({ enforce_subscription_policy: true, restricted_edit_lock: false });
    try {
      const sub = await service
        .from('subscriptions')
        .update({ renewal_at: new Date(Date.now() - 12 * 86_400_000).toISOString() })
        .eq('organization_id', O.id);
      assert.ifError(sub.error);
      const phase = await psqlSql(`select phase from public.org_entitlement_core('${O.id}')`);
      assert.equal(phase, 'restricted');
      await psqlSql(`begin; set local session_replication_role = replica; ${propSql(O.id, 'PR', { price: 2990000 })} commit;
                     update public.properties set price = 3000000 where id = '${P.PR}';`);
      assert.deepEqual(JSON.parse(await events(`and e.property_id = '${P.PR}'`)), [], 'kısıtlıda yeni olay yok');
      const box = await inbox(O.u.a.client);
      assert.ifError(box.error);
      assert.ok(box.data.counts.new >= 1, 'mevcut olaylar okunur');
      const pn = await ev(C.KA, P.PN);
      assert.match(errText(await mark(O.u.a.client, C.KA, P.PN, 'dismissed', pn.version)), /subscription_restricted/);
    } finally {
      assert.ifError((await service.from('subscriptions').update({ renewal_at: null }).eq('organization_id', O.id)).error);
      await settings({ enforce_subscription_policy: false, restricted_edit_lock: false });
    }
  });

  test('MS-11 iç fonksiyonlar istemciye kapalı; istemci tablolara yazamaz', async (t) => {
    if (skip) return t.skip(skip);
    for (const c of [O.u.owner.client, service]) {
      assert.ok((await c.rpc('_match_refresh', { p_org: O.id, p_props: [P.PN], p_crits: null })).error, '_match_refresh');
    }
    const ins = await O.u.owner.client.from('match_events').insert({ organization_id: O.id, criteria_id: C.KA, property_id: P.PR });
    assert.ok(ins.error, 'istemci ekleyemez');
    const upd = await O.u.owner.client.from('match_events').update({ status: 'dismissed' }).eq('organization_id', O.id).select('id');
    assert.ok(upd.error || (upd.data ?? []).length === 0, 'istemci güncelleyemez');
    const failures = await O.u.owner.client.from('match_refresh_failures').select('id');
    assert.ok(failures.error || (failures.data ?? []).length === 0, 'hata sayacı istemciye kapalı');
    // P3-1 kapısı istemci için aynen: Başlangıç ofisinde iç kural doğrudan çağrılamaz (MS-01 ile aynı kural)
    assert.ok((await anon.rpc('_crm_match_pairs', { p_org: O.id, p_criteria: null, p_property: null })).error);
  });

  test('MS-12 sorumlu değişince eski sorumlunun okunmamış bildirimi silinir', async (t) => {
    if (skip) return t.skip(skip);
    const ofA = `and read_at is null and entity_id in (select id from public.match_events where criteria_id = '${C.KA}')`;
    const others = await notifCount(O.u.a.id, `and read_at is null and entity_id not in (select id from public.match_events where criteria_id = '${C.KA}')`);
    assert.ok((await notifCount(O.u.a.id, ofA)) > 0);
    assert.ifError((await service.from('customers').update({ assigned_to: O.u.b.id }).eq('id', CU.a)).error);
    assert.equal(await notifCount(O.u.a.id, ofA), 0, 'devredilen müşterinin okunmamış bildirimleri silinir');
    assert.equal(
      await notifCount(O.u.a.id, `and read_at is null and entity_id not in (select id from public.match_events where criteria_id = '${C.KA}')`),
      others,
      'başka müşterilerin bildirimleri kalır',
    );
    const a = (await inbox(O.u.a.client)).data.items.map((i) => keyOfC(i.criteria_id));
    assert.ok(!a.includes('KA'), 'eski sorumlu olayı göremez');
    assert.ok(
      (await inbox(O.u.b.client)).data.items.some((i) => i.criteria_id === C.KA),
      'yeni sorumlu görür',
    );
    assert.ifError((await service.from('customers').update({ assigned_to: O.u.a.id }).eq('id', CU.a)).error);
  });

  test('MS-13 bildirimde kişisel veri yok; iletildi analitiğe yazılmaz', async (t) => {
    if (skip) return t.skip(skip);
    const rows = await psqlSql(`select coalesce(json_agg(n), '[]') from public.notifications n where n.organization_id = '${O.id}' and n.kind = 'match_new'`);
    assert.doesNotMatch(rows, /Olay Müşteri|0555 888|Gizli başlık|gizli not/);
    const acts = async () => Number(await psqlSql(`select count(*) from public.lead_activities where organization_id = '${O.id}'`));
    const before = await acts();
    const row = await ev(C.KB, P.PN);
    assert.ifError((await mark(O.u.b.client, C.KB, P.PN, 'forwarded', row.version)).error);
    assert.equal(await acts(), before, 'lead_activities değişmez');
  });
});
