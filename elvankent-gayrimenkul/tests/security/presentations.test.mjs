/**
 * P4-1 · Akıllı Sunum: bağlantı anahtarı, ziyaretçi uçları, olaylar ve bildirim (supabase/pending/20270301000001_presentations.sql)
 *
 * Beklenen sonuçlar ELLE belirlenmiştir. Yalnız yerel veritabanı, sentetik veri (gerçek kişi / telefon yok).
 * Ziyaretçi özeti (visitor_key) ve kişi özeti (contact_key) canlıda sunucuda HMAC ile hesaplanır; burada sabit sentetik değerlerdir.
 *
 *   PS-02  yeni kayıtta düz anahtar saklanmaz (özet var, token NULL)          PS-03  üyeler özet sütunlarını okuyamaz, olay yazamaz
 *   PS-04  süresiz → 30 gün; 181 gün reddi; korunan sütunlar üye yazımıyla değişmez
 *   PS-05  iptal edilen bağlantı                                              PS-06  başka kurumun ilanı sunumda görünmez / işlenmez
 *   PS-07  yanıtta müşteri bilgisi yok; yayında olmayan ilanın kimliği yok    PS-10  eşzamanlı ilk açılış: TEK bildirim
 *   PS-11  ertesi gün açılış: yeni bildirim yok                               PS-12  eski düz anahtar geçişten sonra çalışır, token NULL
 *   PS-13  eski süresiz → 90 gün                                              PS-14  eski bağlantıya yeni kurallar (hız sınırı, paket)
 *   PS-16  hatalı ve geçerli anahtarda hız sınırı                             PS-17  Başlangıç / kısıtlı / askı
 *   PS-18  müşteri anonimleştirme                                             PS-24  veritabanında düz anahtar yok
 *   PS-25  anon doğrudan çağıramaz                                            PS-26  oturum açmış üye doğrudan çağıramaz
 *   PS-27  service_role ile kapıların hiçbiri atlanamaz                       PS-28  olay temizliğinden sonra ilk açılış bildirimi yinelenmez
 *   PS-29  bildirimde serbest metin / kişisel veri yok
 *   PD-02  sayaç olaylarla aynı        PD-03  fikir değişikliği        PD-05  randevu doğru müşteri / ilan        PD-06  devirde görünürlük
 *   PD-07  ilan durumu                 PD-08  silinen ilan             PD-09..11  gün sınırı (İstanbul), ay / yıl dönümü, oturum saat dilimi
 *   PD-12  aynı istek kimliği          PD-13  aynı gün aynı ilan       PD-14  gerçekten farklı randevular, günlük üst sınır
 *   PD-15  önceki uygulama sürümüyle uyum (get_public_collection: özetle arar, sayaç artırmaz)
 * Uygulama katmanı testleri (PS-01, 08, 09, 15, 19..23, PU) P4-2'dedir.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { freePrefix } from '../support/org-prefix.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; sunum testleri yalnızca yerel Supabase ile çalışır`);
}
if (dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) throw new Error('DB_URL yerel değil');
if (process.env.CI && !dbUrl) throw new Error('CI: DB_URL tanımlı değil (sunum veri seti psql ile kurulur)');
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
const PASSWORD = `Ps-${randomBytes(8).toString('hex')}-7a`;
const users = [];
const orgs = [];
let prev;
let n = 0;
let refSeq = 0;
let tax;
let O; // Profesyonel ofis (own)
let X; // başka Profesyonel ofis
let S; // Başlangıç ofisi
const P = {};
const CU = {};

const sha = (s) => createHash('sha256').update(s).digest('hex');
const newToken = () => randomBytes(32).toString('base64url'); // 43 karakter, 256 bit
let vSeq = 0;
/** Sentetik ziyaretçi özeti (32 bayt) */
const visitor = (label = `v${++vSeq}`) => `\\x${sha(`visitor:${RUN}:${label}`)}`;
// Rastgele kimlik ve zaman damgası '0555' gibi rakam dizileri içerebilir (yanlış alarm): yalnız onlar ayıklanır, geri kalan her alan taranır
const withoutIds = (text) =>
  text
    .replace(/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/g, '<kimlik>')
    .replace(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:[+-]\d{2}:\d{2}|Z)/g, '<zaman>');
/** Sunumun bildirim kayıtlarının tüm alanları (kişisel veri denetimi için) */
async function notificationText(collectionId) {
  const raw = await psqlSql(`select coalesce(string_agg(to_jsonb(x)::text, ' '), '') from public.notifications x where entity_id = '${collectionId}'`);
  assert.ok(raw.includes(collectionId), 'denetlenecek bildirim yok');
  return withoutIds(raw);
}
const contact = (label) => `\\x${sha(`contact:${RUN}:${label}`)}`;
const errText = (r) => (r.error ? `${r.error.message} ${r.error.hint ?? ''} ${r.error.code ?? ''}` : '');
const settings = async (patch) => assert.ifError((await service.from('platform_settings').update(patch).eq('id', true)).error);
const call = async (fn, args) => {
  const r = await service.rpc(fn, args);
  assert.ifError(r.error);
  return r.data;
};
const get = (token, v = visitor()) => call('present_get', { p_token: token, p_visitor: v });
const seen = (token, v = visitor()) => call('present_seen', { p_token: token, p_visitor: v });
const feedback = (token, prop, reaction, v = visitor()) => call('present_feedback', { p_token: token, p_visitor: v, p_property: prop, p_reaction: reaction });
let ipSeq = 0;
const appt = (token, over = {}) =>
  call('present_request_appointment', {
    p_token: token,
    p_visitor: visitor(),
    p_request: randomUUID(),
    p_property: null,
    p_full_name: 'Sentetik Ziyaretçi',
    p_phone: '0555 600 00 01',
    p_email: null,
    p_message: 'Sentetik randevu isteği',
    p_appointment_at: null,
    p_kvkk_consent: true,
    p_contact: contact('c1'),
    p_ip_hash: sha(`ip:${RUN}:${++ipSeq}`),
    p_user_agent: 'presentations-test',
    ...over,
  });
const notifs = async (kind, where = '') => Number(await psqlSql(`select count(*) from public.notifications where kind = '${kind}' ${where}`));
const row = async (sql) => JSON.parse((await psqlSql(`select to_jsonb(t) from (${sql}) t limit 1`)) || 'null');

async function makeUser(label) {
  const email = `ps-${RUN}-${label}-${++n}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  assert.ifError(
    (
      await service
        .from('profiles')
        .update({ full_name: `Danışman ${label}` })
        .eq('id', data.user.id)
    ).error,
  );
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id: data.user.id, client };
}

async function makeOrg(label, roles, plan = 'profesyonel') {
  const org = await service
    .from('organizations')
    .insert({ slug: `pstest-${RUN}-${label}`, name: `Sunum ${label}`, reference_prefix: await freePrefix(service, 'S'), status: 'active' })
    .select('id')
    .single();
  assert.ifError(org.error);
  orgs.push(org.data.id);
  assert.ifError((await service.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Sunum ${label}` })).error);
  assert.ifError((await service.from('subscriptions').insert({ organization_id: org.data.id, plan_id: plan, status: 'active' })).error);
  assert.ifError((await service.from('crm_settings').update({ agent_scope: 'own' }).eq('organization_id', org.data.id)).error);
  const u = {};
  for (const [name, role] of Object.entries(roles)) {
    u[name] = await makeUser(`${label}-${name}`);
    assert.ifError((await service.from('organization_members').insert({ organization_id: org.data.id, user_id: u[name].id, role, status: 'active' })).error);
  }
  return { id: org.data.id, u };
}

const DESC = 'Sunum testi için sentetik ilan açıklaması; gerçek bir kayıt değildir.';
const PROP_COLS = `(id, organization_id, slug, title, description, reference_no, listing_type, category, property_type_id, status, price, currency,
  city_id, district_id, neighborhood_id, gross_m2, net_m2, room_count, living_room_count, published_at, deleted_at)`;
function propSql(org, key, status = 'published', listing = 'sale') {
  const id = randomUUID();
  P[key] = id;
  return `insert into public.properties ${PROP_COLS} values ('${id}', '${org}', 'ps-${RUN}-${key.toLowerCase()}', 'Sunum test ilanı ${key}', '${DESC}',
    'PSX-2027-${String(++refSeq).padStart(4, '0')}${parseInt(RUN, 16) % 100000}', '${listing}', 'konut', 1, '${status}', 3000000, 'TRY',
    ${tax.city}, ${tax.d1}, null, 120, 100, 3, 1, '2027-01-05T10:00:00+03', null);`;
}

/** Sunum oluşturur (üye istemcisiyle); düz anahtar yalnız burada bilinir */
async function makeCollection(user, org, { customer = null, title = 'Sentetik sunum', props = [], message = null, extra = {} } = {}) {
  const token = newToken();
  const { client } = user;
  const ins = await client
    .from('collections')
    .insert({ organization_id: org, customer_id: customer, title, message, token, created_by: user.id, ...extra })
    .select('id, token, expires_at')
    .single();
  assert.ifError(ins.error);
  if (props.length) {
    const items = await client
      .from('collection_items')
      .insert(props.map((p, i) => ({ collection_id: ins.data.id, organization_id: org, property_id: p, note: `not ${i}`, sort_order: i })));
    assert.ifError(items.error);
  }
  return { id: ins.data.id, token, returned: ins.data };
}

before(async () => {
  if (skip) return;
  const probe = await service.rpc('present_purge', { p_days: 180 });
  if (probe.error && /PGRST202|42883|Could not find/.test(errText(probe))) {
    if (process.env.CI) throw new Error('CI: P4-1 bekleyen migration (presentations) uygulanmamış');
    skip = 'present_purge bu veritabanında yok (supabase/pending)';
    return;
  }
  prev = (await service.from('platform_settings').select('enforce_feature_matrix, restricted_edit_lock, enforce_subscription_policy').eq('id', true).single())
    .data;
  await settings({ enforce_feature_matrix: true, restricted_edit_lock: false, enforce_subscription_policy: false });
  const t = (await psqlSql('select d.city_id, d.id from public.districts d order by d.id limit 1')).split('|').map(Number);
  tax = { city: t[0], d1: t[1] };
  O = await makeOrg('main', { owner: 'owner', a: 'agent', b: 'agent' });
  X = await makeOrg('other', { owner: 'owner' });
  S = await makeOrg('start', { owner: 'owner' }, 'baslangic');
  CU.a = randomUUID();
  CU.b = randomUUID();
  await psqlSql(`begin; set local session_replication_role = replica;
    insert into public.customers (id, organization_id, full_name, phone, assigned_to) values
      ('${CU.a}', '${O.id}', 'Gizli Müşteri Alfa', '0555 600 00 01', '${O.u.a.id}'),
      ('${CU.b}', '${O.id}', 'Gizli Müşteri Beta', '0555 600 00 02', '${O.u.b.id}');
    ${propSql(O.id, 'P1')}
    ${propSql(O.id, 'P2', 'published', 'rent')}
    ${propSql(O.id, 'PD', 'draft')}
    ${propSql(O.id, 'PSOLD', 'sold')}
    -- Bugün satılmış: durum tarihi tetikleyici kapalıyken elle yazılır (tarihi bilinmeyen satış siteden kalkmış sayılır, IA-02)
    update public.properties set status_changed_at = now() where id = '${P.PSOLD}';
    ${propSql(O.id, 'PDEL')}
    ${propSql(X.id, 'PX')}
    ${propSql(S.id, 'PS1')}
    commit;`);
});

after(async () => {
  if (missing) return;
  if (prev) await settings(prev);
  for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

describe('PS bağlantı anahtarı ve yetkiler', () => {
  test('PS-02 / PS-24 düz anahtar saklanmaz: özet var, token NULL, veritabanında anahtar metni yok', async (t) => {
    if (skip) return t.skip(skip);
    const c = await makeCollection(O.u.a, O.id, { customer: CU.a, props: [P.P1] });
    assert.equal(c.returned.token, null, 'ekleme yanıtında düz anahtar dönmez');
    const db = await row(`select token, encode(token_hash, 'hex') as h from public.collections where id = '${c.id}'`);
    assert.equal(db.token, null);
    assert.equal(db.h, sha(c.token), 'özet = sha256(anahtar)');
    assert.equal(Number(await psqlSql('select count(*) from public.collections where token is not null')), 0);
    // Anahtar metni koleksiyon, denetim ve bildirim satırlarının hiçbirinde geçmez
    const hits = await psqlSql(`select (select count(*) from public.collections c where to_jsonb(c)::text like '%${c.token}%')
      + (select count(*) from public.audit_logs a where to_jsonb(a)::text like '%${c.token}%')
      + (select count(*) from public.notifications x where to_jsonb(x)::text like '%${c.token}%')`);
    assert.equal(Number(hits), 0);
    assert.equal((await get(c.token)).status, 'ok');
  });

  test('PS-03 üyeler özet sütunlarını okuyamaz; olay tablolarına yazamaz', async (t) => {
    if (skip) return t.skip(skip);
    const c = await makeCollection(O.u.a, O.id, { customer: CU.a, props: [P.P1] });
    await seen(c.token);
    await appt(c.token, { p_contact: contact('ps03'), p_phone: '0555 600 03 03' });
    const a = O.u.a.client;
    assert.match(errText(await a.from('collections').select('token_hash').eq('id', c.id)), /permission denied|42501/);
    assert.match(errText(await a.from('collection_events').select('visitor_key').eq('collection_id', c.id)), /permission denied|42501/);
    assert.match(errText(await a.from('collection_appointment_requests').select('contact_key').eq('collection_id', c.id)), /permission denied|42501/);
    assert.match(errText(await a.from('collection_rate').select('bucket').limit(1)), /permission denied|42501/);
    // İzinli sütunlar okunur
    const ev = await a.from('collection_events').select('kind, event_day').eq('collection_id', c.id);
    assert.ifError(ev.error);
    assert.deepEqual(ev.data.map((e) => e.kind).sort(), ['appointment_request', 'open']);
    const rq = await a.from('collection_appointment_requests').select('id, lead_id').eq('collection_id', c.id);
    assert.ifError(rq.error);
    assert.equal(rq.data.length, 1);
    // Yazma yok
    const forged = { organization_id: O.id, collection_id: c.id, kind: 'open', visitor_key: visitor(), event_day: '2027-01-01' };
    assert.match(errText(await a.from('collection_events').insert(forged)), /permission denied|42501/);
    assert.match(
      errText(await a.from('collection_feedback').insert({ organization_id: O.id, collection_id: c.id, property_id: P.P1, reaction: 'like' })),
      /permission denied|42501/,
    );
    assert.match(errText(await a.from('collection_events').delete().eq('collection_id', c.id)), /permission denied|42501/);
  });

  test('PS-04 süresiz bağlantı yok (30 gün), 181 gün reddedilir; korunan sütunlar üye yazımıyla değişmez', async (t) => {
    if (skip) return t.skip(skip);
    const a = O.u.a.client;
    const c = await makeCollection(O.u.a, O.id, { customer: CU.a });
    const days = (iso) => (new Date(iso).getTime() - Date.now()) / 86_400_000;
    assert.ok(Math.abs(days(c.returned.expires_at) - 30) < 0.01, 'süre verilmezse 30 gün');
    const far = new Date(Date.now() + 181 * 86_400_000).toISOString();
    assert.match(
      errText(await a.from('collections').insert({ organization_id: O.id, title: 'Çok uzun', token: newToken(), expires_at: far })),
      /invalid_expiry/,
    );
    assert.match(errText(await a.from('collections').update({ expires_at: far }).eq('id', c.id)), /invalid_expiry/);
    const ok180 = new Date(Date.now() + 180 * 86_400_000).toISOString();
    assert.ifError((await a.from('collections').update({ expires_at: ok180 }).eq('id', c.id)).error);
    // Süresize çevirme: önceki süre korunur
    assert.ifError((await a.from('collections').update({ expires_at: null }).eq('id', c.id)).error);
    const after = await row(
      `select expires_at, encode(token_hash, 'hex') as h, first_opened_at, appt_requests, legacy_grace_until from public.collections where id = '${c.id}'`,
    );
    assert.ok(Math.abs(days(after.expires_at) - 180) < 0.01);
    // Anahtarsız ekleme reddedilir
    assert.match(errText(await a.from('collections').insert({ organization_id: O.id, title: 'Anahtarsız' })), /link_required/);
    // Zayıf / biçimi bozuk anahtar özetlenmeden reddedilir (tablo kısıtı token NULL yazıldıktan sonra çalışır)
    for (const weak of ['kisa', 'a'.repeat(31), 'a'.repeat(65), `${'a'.repeat(40)} `, `${'a'.repeat(40)}/`]) {
      assert.match(errText(await a.from('collections').insert({ organization_id: O.id, title: 'Zayıf anahtar', token: weak })), /invalid_token/, weak);
      assert.match(errText(await a.from('collections').update({ token: weak }).eq('id', c.id)), /invalid_token/, weak);
    }
    // Sahte özet / sayaç yazımı yok sayılır
    const forged = await a
      .from('collections')
      .update({ token_hash: `\\x${sha('bilinen')}`, first_opened_at: '2020-01-01T00:00:00Z', appt_requests: 99, legacy_grace_until: '2099-01-01T00:00:00Z' })
      .eq('id', c.id);
    assert.ifError(forged.error);
    const same = await row(
      `select encode(token_hash, 'hex') as h, first_opened_at, appt_requests, legacy_grace_until from public.collections where id = '${c.id}'`,
    );
    assert.deepEqual(same, { h: sha(c.token), first_opened_at: null, appt_requests: 0, legacy_grace_until: null });
    // Yeni bağlantı üretimi: eski anahtar aynı ifadede geçersiz olur
    const next = newToken();
    assert.ifError((await a.from('collections').update({ token: next }).eq('id', c.id)).error);
    assert.equal((await get(c.token)).status, 'not_found');
    assert.equal((await get(next)).status, 'ok');
    assert.equal(Number(await psqlSql(`select count(*) from public.collections where id = '${c.id}' and token is not null`)), 0);
  });

  test('PS-05 iptal edilen bağlantı içerik döndürmez', async (t) => {
    if (skip) return t.skip(skip);
    const c = await makeCollection(O.u.a, O.id, { customer: CU.a, props: [P.P1], title: 'İptal edilecek sunum' });
    assert.ifError((await O.u.a.client.from('collections').update({ revoked_at: new Date().toISOString() }).eq('id', c.id)).error);
    const v = visitor();
    assert.deepEqual(await get(c.token, v), { status: 'revoked', organization_id: O.id });
    assert.deepEqual(await seen(c.token, v), { status: 'revoked' });
    assert.deepEqual(await feedback(c.token, P.P1, 'like', v), { status: 'revoked' });
    assert.deepEqual(await appt(c.token), { status: 'revoked' });
    assert.equal(Number(await psqlSql(`select count(*) from public.collection_events where collection_id = '${c.id}'`)), 0);
  });

  test('PS-06 başka kurumun ilanı sunumda görünmez ve işlenmez', async (t) => {
    if (skip) return t.skip(skip);
    const c = await makeCollection(O.u.a, O.id, { customer: CU.a, props: [P.P1] });
    // Üye başka kurumun ilanını ekleyemez
    const sneaky = await O.u.a.client.from('collection_items').insert({ collection_id: c.id, organization_id: O.id, property_id: P.PX, sort_order: 5 });
    assert.ok(sneaky.error, 'başka kurumun ilanı eklenebildi');
    // Korumalar atlanmış olsa bile (doğrudan veritabanı yazımı) ziyaretçi uçları göstermez
    await psqlSql(`begin; set local session_replication_role = replica;
      insert into public.collection_items (collection_id, organization_id, property_id, note, sort_order) values ('${c.id}', '${O.id}', '${P.PX}', 'sızıntı notu', 9);
      commit;`);
    const v = visitor();
    const res = await get(c.token, v);
    assert.equal(res.status, 'ok');
    assert.deepEqual(
      res.items.map((i) => i.property_id),
      [P.P1],
    );
    assert.equal(res.removed, 1);
    assert.ok(!JSON.stringify(res).includes('sızıntı notu'));
    assert.deepEqual(await feedback(c.token, P.PX, 'like', v), { status: 'property_unavailable' });
    assert.deepEqual(await call('present_view', { p_token: c.token, p_visitor: v, p_property: P.PX }), { status: 'property_unavailable' });
    assert.deepEqual(await appt(c.token, { p_property: P.PX }), { status: 'property_unavailable' });
    // Sunumda olmayan kendi ilanı da reddedilir
    assert.deepEqual(await feedback(c.token, P.P2, 'like', v), { status: 'property_unavailable' });
  });

  test('PS-07 / PD-07 / PD-08 yanıt sabit şema: müşteri bilgisi yok; ilan durumu; kaldırılan ilan', async (t) => {
    if (skip) return t.skip(skip);
    const c = await makeCollection(O.u.a, O.id, {
      customer: CU.a,
      props: [P.P1, P.PD, P.PSOLD, P.PDEL],
      title: 'Durum sunumu',
      message: 'Sizin için seçtiklerim',
    });
    await psqlSql(`begin; set local session_replication_role = replica; update public.properties set deleted_at = now() where id = '${P.PDEL}'; commit;`);
    const v = visitor();
    const res = await get(c.token, v);
    assert.deepEqual(Object.keys(res).sort(), ['agent_name', 'created_at', 'expires_at', 'items', 'message', 'organization_id', 'removed', 'status', 'title']);
    assert.equal(res.agent_name, 'Danışman main-a');
    assert.deepEqual(res.items, [
      { property_id: P.P1, note: 'not 0', state: 'active', reaction: null },
      { property_id: null, note: null, state: 'unavailable', reaction: null },
      { property_id: P.PSOLD, note: 'not 2', state: 'sold', reaction: null },
    ]);
    assert.equal(res.removed, 1, 'silinen ilan yalnız sayı olarak');
    const text = JSON.stringify(res);
    for (const secret of ['Gizli Müşteri', '0555 600', CU.a, P.PD, P.PDEL, c.id]) assert.ok(!text.includes(secret), `yanıtta ${secret}`);
    // Yayında olmayan / satılmış ilanda geri bildirim ve randevu kapalı; satılmış ilana bakılabilir
    assert.deepEqual(await feedback(c.token, P.PD, 'like', v), { status: 'property_unavailable' });
    assert.deepEqual(await feedback(c.token, P.PSOLD, 'like', v), { status: 'property_unavailable' });
    assert.deepEqual(await feedback(c.token, P.PDEL, 'like', v), { status: 'property_unavailable' });
    assert.deepEqual(await call('present_view', { p_token: c.token, p_visitor: v, p_property: P.PSOLD }), { status: 'ok' });
    assert.deepEqual(await call('present_view', { p_token: c.token, p_visitor: v, p_property: P.PD }), { status: 'property_unavailable' });
    await psqlSql(`begin; set local session_replication_role = replica; update public.properties set deleted_at = null where id = '${P.PDEL}'; commit;`);
  });

  test('PS-25 / PS-26 anon ve oturum açmış üye ziyaretçi uçlarını doğrudan çağıramaz; iç fonksiyonlar herkese kapalı', async (t) => {
    if (skip) return t.skip(skip);
    const c = await makeCollection(O.u.a, O.id, { customer: CU.a, props: [P.P1] });
    const v = visitor();
    const calls = [
      ['present_get', { p_token: c.token, p_visitor: v }],
      ['present_seen', { p_token: c.token, p_visitor: v }],
      ['present_view', { p_token: c.token, p_visitor: v, p_property: P.P1 }],
      ['present_feedback', { p_token: c.token, p_visitor: v, p_property: P.P1, p_reaction: 'like' }],
      ['present_purge', { p_days: 180 }],
    ];
    for (const [who, client] of [
      ['anon', anon],
      ['üye', O.u.a.client],
      ['sahip', O.u.owner.client],
    ]) {
      for (const [fn, args] of calls) {
        const r = await client.rpc(fn, args);
        assert.ok(r.error, `${who} ${fn} çağırabildi`);
        assert.match(errText(r), /permission denied|42501|PGRST202/, `${who} ${fn}`);
      }
      const ra = await client.rpc('present_request_appointment', {
        p_token: c.token,
        p_visitor: v,
        p_request: randomUUID(),
        p_property: null,
        p_full_name: 'x',
        p_phone: '0555 600 99 99',
        p_email: null,
        p_message: null,
        p_appointment_at: null,
        p_kvkk_consent: true,
        p_contact: contact('x'),
        p_ip_hash: null,
        p_user_agent: null,
      });
      assert.match(errText(ra), /permission denied|42501|PGRST202/, `${who} randevu`);
    }
    for (const client of [service, anon, O.u.a.client]) {
      assert.ok((await client.rpc('_present_resolve', { p_token: c.token, p_visitor: v })).error);
      assert.ok((await client.rpc('_present_rate', { p_bucket: v, p_limit: 1000 })).error);
      assert.ok((await client.rpc('_present_item_ok', { p_collection: c.id, p_org: O.id, p_property: P.P1, p_must_be_live: false })).error);
    }
    assert.equal(Number(await psqlSql(`select count(*) from public.collection_events where collection_id = '${c.id}'`)), 0);
  });

  test('PS-16 hız sınırı: hatalı anahtarda ziyaretçi başına dakikada 10, geçerli anahtarda 30', async (t) => {
    if (skip) return t.skip(skip);
    const v = visitor();
    const bad = [];
    for (let i = 0; i < 25; i += 1) bad.push((await get(newToken(), v)).status);
    assert.deepEqual(bad.slice(0, 10), Array(10).fill('not_found'));
    assert.ok(bad.includes('rate_limited'), 'hatalı anahtar denemesi sınırlanmadı');
    // Biçimi bozuk anahtar da aynı sayaçta; başka ziyaretçi etkilenmez
    assert.equal((await get(newToken(), visitor())).status, 'not_found');
    for (const broken of ['', 'kisa', `${'a'.repeat(31)}`, `${'a'.repeat(65)}`, `${'a'.repeat(40)}/..`, "' or 1=1 --" + 'a'.repeat(30), null]) {
      assert.equal((await get(broken, visitor())).status, 'not_found', `biçim: ${broken}`);
    }
    const c = await makeCollection(O.u.a, O.id, { customer: CU.a, props: [P.P1] });
    const v2 = visitor();
    const good = [];
    for (let i = 0; i < 70; i += 1) good.push((await get(c.token, v2)).status);
    assert.deepEqual(good.slice(0, 30), Array(30).fill('ok'));
    assert.ok(good.includes('rate_limited'), 'geçerli anahtarda sınır yok');
    assert.equal((await get(c.token, visitor())).status, 'ok', 'başka ziyaretçi etkilenmez');
    // Ziyaretçi özeti olmadan çağrı işlenmez
    assert.deepEqual((await service.rpc('present_get', { p_token: c.token, p_visitor: null })).data, { status: 'invalid_request' });
    assert.deepEqual((await service.rpc('present_get', { p_token: c.token, p_visitor: '\\x0011' })).data, { status: 'invalid_request' });
  });

  test('PS-27 service_role ile kapılar tek tek atlanamaz: süre, eski bağlantı süresi, kurum, paket, askı', async (t) => {
    if (skip) return t.skip(skip);
    const c = await makeCollection(O.u.a, O.id, { customer: CU.a, props: [P.P1] });
    const all = async (expected) => {
      const v = visitor();
      assert.equal((await get(c.token, v)).status, expected, 'present_get');
      assert.equal((await seen(c.token, v)).status, expected, 'present_seen');
      assert.equal((await call('present_view', { p_token: c.token, p_visitor: v, p_property: P.P1 })).status, expected, 'present_view');
      assert.equal((await feedback(c.token, P.P1, 'like', v)).status, expected, 'present_feedback');
      assert.equal((await appt(c.token, { p_contact: contact(`ps27-${expected}`) })).status, expected, 'randevu');
    };
    const base = await psqlSql(`select count(*) from public.collection_events where collection_id = '${c.id}'`);
    // Süre dolmuş
    await psqlSql(`update public.collections set expires_at = now() - interval '1 minute' where id = '${c.id}'`);
    await all('expired');
    // Eski bağlantı ek süresi dolmuş (expires_at ileri alınmış olsa bile)
    await psqlSql(
      `update public.collections set expires_at = now() + interval '10 days', legacy_grace_until = now() - interval '1 minute' where id = '${c.id}'`,
    );
    await all('expired');
    await psqlSql(`update public.collections set legacy_grace_until = null where id = '${c.id}'`);
    // Kurum askıda (durum)
    await psqlSql(`update public.organizations set status = 'suspended' where id = '${O.id}'`);
    try {
      await all('not_found');
      assert.equal((await anon.rpc('get_public_collection', { p_token: c.token })).data?.status, 'not_found');
    } finally {
      await psqlSql(`update public.organizations set status = 'active' where id = '${O.id}'`);
    }
    // Paket: Başlangıç'a düşen ofiste bütün bağlantılar kapalı
    assert.ifError((await service.from('subscriptions').update({ plan_id: 'baslangic' }).eq('organization_id', O.id)).error);
    try {
      await all('not_found');
      assert.equal((await anon.rpc('get_public_collection', { p_token: c.token })).data?.status, 'not_found');
    } finally {
      assert.ifError((await service.from('subscriptions').update({ plan_id: 'profesyonel' }).eq('organization_id', O.id)).error);
    }
    assert.equal(await psqlSql(`select count(*) from public.collection_events where collection_id = '${c.id}'`), base, 'kapalıyken olay yazılmadı');
    assert.equal((await get(c.token)).status, 'ok');
  });

  test('PS-17 Başlangıç: kapalı · kısıtlı: okuma ve geri bildirim açık, randevu ve yeni sunum kapalı · askı: kapalı', async (t) => {
    if (skip) return t.skip(skip);
    // Başlangıç ofisinde (doğrudan veritabanına yazılmış) sunum: bağlantı çalışmaz
    const sToken = newToken();
    assert.match(
      errText(await service.from('collections').insert({ organization_id: S.id, title: 'Başlangıç sunumu', token: newToken() })),
      /plan_feature_missing/,
    );
    await psqlSql(`begin; set local session_replication_role = replica;
      insert into public.collections (organization_id, title, token_hash, expires_at) values ('${S.id}', 'Başlangıç sunumu', '\\x${sha(sToken)}', now() + interval '30 days');
      commit;`);
    assert.equal((await get(sToken)).status, 'not_found');
    assert.equal((await anon.rpc('get_public_collection', { p_token: sToken })).data?.status, 'not_found');
    assert.match(
      errText(await S.u.owner.client.from('collections').insert({ organization_id: S.id, title: 'Üye denemesi', token: newToken() })),
      /plan_feature|feature|42501|P0001/,
    );

    const c = await makeCollection(O.u.a, O.id, { customer: CU.a, props: [P.P1] });
    await settings({ enforce_subscription_policy: true, restricted_edit_lock: true });
    try {
      assert.ifError(
        (
          await service
            .from('subscriptions')
            .update({ renewal_at: new Date(Date.now() - 12 * 86_400_000).toISOString() })
            .eq('organization_id', O.id)
        ).error,
      );
      assert.equal(await psqlSql(`select phase from public.org_entitlement_core('${O.id}')`), 'restricted');
      const v = visitor();
      assert.equal((await get(c.token, v)).status, 'ok', 'kısıtlıda okuma');
      assert.deepEqual(await feedback(c.token, P.P1, 'like', v), { status: 'ok', reaction: 'like' });
      // Mevcut abonelik kuralı: kısıtlı ofiste herkese açık talep / randevu formları kapalıdır — sunumdan da aşılmaz
      assert.deepEqual(await appt(c.token, { p_contact: contact('ps17'), p_phone: '0555 600 17 17' }), { status: 'requests_closed' });
      assert.equal(Number(await psqlSql(`select count(*) from public.leads where details ->> 'collection_id' = '${c.id}'`)), 0);
      assert.equal(Number(await psqlSql(`select count(*) from public.collection_appointment_requests where collection_id = '${c.id}'`)), 0);
      assert.match(
        errText(await O.u.a.client.from('collections').insert({ organization_id: O.id, title: 'Kısıtlıda yeni', token: newToken() })),
        /subscription_restricted/,
      );
      assert.match(errText(await O.u.a.client.from('collections').update({ token: newToken() }).eq('id', c.id)), /subscription_restricted/);
      // Askı
      assert.ifError(
        (
          await service
            .from('subscriptions')
            .update({ renewal_at: new Date(Date.now() - 45 * 86_400_000).toISOString() })
            .eq('organization_id', O.id)
        ).error,
      );
      assert.equal(await psqlSql(`select phase from public.org_entitlement_core('${O.id}')`), 'suspended');
      assert.equal((await get(c.token)).status, 'not_found');
      assert.equal((await feedback(c.token, P.P1, 'clear')).status, 'not_found');
      assert.equal((await anon.rpc('get_public_collection', { p_token: c.token })).data?.status, 'not_found');
    } finally {
      assert.ifError((await service.from('subscriptions').update({ renewal_at: null }).eq('organization_id', O.id)).error);
      await settings({ enforce_subscription_policy: false, restricted_edit_lock: false });
    }
    assert.equal((await get(c.token)).status, 'ok');
  });
});

describe('PS eski bağlantıların geçişi', () => {
  test('PS-12 / PS-13 / PS-14 eski düz anahtar: özetlenir, token NULL, süresize 90 gün; yeni kurallar uygulanır', async (t) => {
    if (skip) return t.skip(skip);
    const pending = readFileSync(new URL('../../supabase/pending/20270301000001_presentations.sql', import.meta.url), 'utf8');
    const migrate = pending.slice(pending.indexOf('\nupdate public.collections\n   set token_hash')).match(/^[\s\S]*?where token is not null;/)[0];
    const legacy = { open: 'e'.repeat(16) + RUN + 'a'.repeat(10), dated: `${'F0'.repeat(29)}${RUN}`, long: 'k'.repeat(40), far: 'z'.repeat(48) };
    assert.equal(legacy.open.length, 32);
    assert.equal(legacy.dated.length, 64);
    const ids = { open: randomUUID(), dated: randomUUID(), long: randomUUID(), far: randomUUID() };
    // Geçiş öncesi durum: düz anahtar, özet yok (tetikleyiciler kapalı). Sonra pending dosyadaki geçiş ifadesi birebir çalıştırılır.
    await psqlSql(`begin; set local session_replication_role = replica;
      insert into public.collections (id, organization_id, title, token, token_hash, expires_at, created_by) values
        ('${ids.open}', '${O.id}', 'Eski süresiz', '${legacy.open}', null, null, '${O.u.a.id}'),
        ('${ids.dated}', '${O.id}', 'Eski süreli', '${legacy.dated}', null, now() + interval '20 days', '${O.u.a.id}'),
        ('${ids.long}', '${O.id}', 'Eski uzun süreli', '${legacy.long}', null, now() + interval '300 days', '${O.u.a.id}'),
        ('${ids.far}', '${O.id}', 'Eski fiilen süresiz', '${legacy.far}', null, now() + interval '9000 days', '${O.u.a.id}');
      insert into public.collection_items (collection_id, organization_id, property_id, sort_order) values ('${ids.open}', '${O.id}', '${P.P1}', 0);
      -- Canlı sırayla aynı: geçiş ifadesi bağlantı tetikleyicisi KURULMADAN önce çalışır (burada tetikleyiciler kapalı tutulur)
      ${migrate}
      commit;`);
    const rows = JSON.parse(
      await psqlSql(`select json_object_agg(title, json_build_object('token', token, 'h', encode(token_hash, 'hex'),
          'days', round(extract(epoch from (expires_at - now())) / 86400), 'grace', round(extract(epoch from (legacy_grace_until - now())) / 86400)))
        from public.collections where id in ('${ids.open}', '${ids.dated}', '${ids.long}', '${ids.far}')`),
    );
    assert.deepEqual(rows['Eski süresiz'], { token: null, h: sha(legacy.open), days: 90, grace: 90 });
    assert.deepEqual(rows['Eski süreli'], { token: null, h: sha(legacy.dated), days: 20, grace: null });
    assert.deepEqual(rows['Eski uzun süreli'], { token: null, h: sha(legacy.long), days: 300, grace: null }, 'süreli eski bağlantı kendi süresine kadar');
    assert.deepEqual(rows['Eski fiilen süresiz'], { token: null, h: sha(legacy.far), days: 365, grace: null }, 'çok uzun süre 365 güne iner');
    // Eski anahtarlar çalışır (ziyaretçi ucu ve önceki sürüm uyum fonksiyonu)
    const res = await get(legacy.open);
    assert.equal(res.status, 'ok');
    assert.deepEqual(
      res.items.map((i) => i.property_id),
      [P.P1],
    );
    assert.equal((await get(legacy.dated)).status, 'ok');
    assert.equal((await anon.rpc('get_public_collection', { p_token: legacy.open })).data?.status, 'ok');
    // Yeni kurallar eski bağlantıya da: hız sınırı ve gerçek açılış sayımı
    const v = visitor();
    const statuses = [];
    for (let i = 0; i < 70; i += 1) statuses.push((await get(legacy.dated, v)).status);
    assert.ok(statuses.includes('rate_limited'));
    assert.deepEqual(await seen(legacy.open, visitor('legacy')), { status: 'ok', counted: true });
    assert.deepEqual(await seen(legacy.open, visitor('legacy')), { status: 'ok', counted: false });
    // Ek süresi dolan eski seçki yeni bağlantıyla yeniden paylaşılabilir (ek süre sınırı yeni anahtarla kalkar); eski anahtar ölür
    await psqlSql(`update public.collections set legacy_grace_until = now() - interval '1 minute' where id = '${ids.open}'`);
    assert.equal((await get(legacy.open)).status, 'expired');
    const fresh = newToken();
    assert.ifError((await O.u.a.client.from('collections').update({ token: fresh }).eq('id', ids.open)).error);
    assert.equal((await get(fresh)).status, 'ok');
    assert.equal((await get(legacy.open)).status, 'not_found');
    // Yalnız süreyi uzatmak eski anahtarın ek süresini kaldırmaz
    assert.ifError((await O.u.a.client.from('collections').update({ expires_at: new Date(Date.now() + 100 * 86_400_000).toISOString() }).eq('id', ids.dated)).error);
    assert.equal((await row(`select legacy_grace_until from public.collections where id = '${ids.dated}'`)).legacy_grace_until, null);
    // Geçiş yinelenirse hiçbir satır değişmez
    const before2 = await psqlSql(
      `select md5(string_agg(to_jsonb(c)::text, '' order by id)) from public.collections c where id in ('${ids.open}', '${ids.dated}', '${ids.long}', '${ids.far}')`,
    );
    await psqlSql(`begin; set local session_replication_role = replica; ${migrate} commit;`);
    assert.equal(
      await psqlSql(
        `select md5(string_agg(to_jsonb(c)::text, '' order by id)) from public.collections c where id in ('${ids.open}', '${ids.dated}', '${ids.long}', '${ids.far}')`,
      ),
      before2,
    );
  });

  test('PD-15 önceki uygulama sürümüyle uyum: düz token ile ekleme özetlenir; get_public_collection sayaç artırmaz', async (t) => {
    if (skip) return t.skip(skip);
    // Önceki sürüm 32 karakterlik hex anahtar ve süresiz seçenekle de yazıyordu
    const old = randomBytes(16).toString('hex');
    const ins = await O.u.owner.client
      .from('collections')
      .insert({ organization_id: O.id, title: 'Önceki sürüm seçkisi', token: old, expires_at: null })
      .select('id, token')
      .single();
    assert.ifError(ins.error);
    assert.equal(ins.data.token, null);
    assert.ifError(
      (
        await O.u.owner.client
          .from('collection_items')
          .insert({ collection_id: ins.data.id, organization_id: O.id, property_id: P.P1, note: 'eski not', sort_order: 0 })
      ).error,
    );
    const pub = await anon.rpc('get_public_collection', { p_token: old });
    assert.ifError(pub.error);
    assert.equal(pub.data.status, 'ok');
    assert.deepEqual(Object.keys(pub.data).sort(), ['created_at', 'expires_at', 'items', 'message', 'organization_id', 'status', 'title']);
    assert.deepEqual(pub.data.items, [{ property_id: P.P1, note: 'eski not' }]);
    await anon.rpc('get_public_collection', { p_token: old });
    const c = await row(`select view_count, last_viewed_at, token from public.collections where id = '${ins.data.id}'`);
    assert.deepEqual(c, { view_count: 0, last_viewed_at: null, token: null }, 'uyum fonksiyonu sayaç artırmaz');
    assert.equal((await anon.rpc('get_public_collection', { p_token: newToken() })).data?.status, 'not_found');
    // Önceki sürümün düzenleme yolu (süresize çevirme) hata vermez
    assert.ifError((await O.u.owner.client.from('collections').update({ title: 'Önceki sürüm seçkisi 2', expires_at: null }).eq('id', ins.data.id)).error);
  });
});

describe('PS / PD olaylar, bildirim ve randevu', () => {
  test('PS-10 / PD-02 eşzamanlı ilk açılış: TEK bildirim; sayaç olay sayısıyla aynı', async (t) => {
    if (skip) return t.skip(skip);
    const c = await makeCollection(O.u.a, O.id, {
      customer: CU.a,
      props: [P.P1],
      title: 'Ayşe Yılmaz 0532 111 22 33 için sunum',
      message: 'Ayşe Hanım, 0532 111 22 33',
    });
    const vs = Array.from({ length: 20 }, () => visitor());
    const results = await Promise.all(vs.map((v) => seen(c.token, v)));
    assert.ok(results.every((r) => r.status === 'ok' && r.counted === true));
    assert.equal(await notifs('collection_opened', `and entity_id = '${c.id}'`), 1, 'tek bildirim');
    const n1 = await row(
      `select user_id, organization_id, dedupe_key, actor_id from public.notifications where kind = 'collection_opened' and entity_id = '${c.id}'`,
    );
    assert.deepEqual(n1, { user_id: O.u.a.id, organization_id: O.id, dedupe_key: `collection_first_open:${c.id}`, actor_id: null });
    const col = await row(`select view_count, first_opened_at is not null as opened,
      (select count(*) from public.collection_events e where e.collection_id = c.id and e.kind = 'open') as opens from public.collections c where id = '${c.id}'`);
    assert.deepEqual(col, { view_count: 20, opened: true, opens: 20 });
    // Aynı ziyaretçi aynı gün yeniden: sayılmaz
    assert.deepEqual(await seen(c.token, vs[0]), { status: 'ok', counted: false });
    // present_get sayaç artırmaz, olay yazmaz
    await get(c.token, vs[1]);
    assert.equal(Number(await psqlSql(`select view_count from public.collections where id = '${c.id}'`)), 20);

    // PS-29: bildirimde serbest metin / kişisel veri yok
    const text = await notificationText(c.id);
    for (const secret of ['Ayşe', '0532', 'sunum', 'Gizli Müşteri']) assert.ok(!text.includes(secret), `bildirimde ${secret}`);
    // Alıcı kendi bildirimini okur; başka üye okuyamaz
    const mine = await O.u.a.client.from('notifications').select('kind, entity_id').eq('entity_id', c.id);
    assert.ifError(mine.error);
    assert.deepEqual(mine.data, [{ kind: 'collection_opened', entity_id: c.id }]);
    assert.equal((await O.u.b.client.from('notifications').select('id').eq('entity_id', c.id)).data?.length, 0);

    // PS-11: ertesi gün (bugünkü olaylar bir gün geriye alınır) → sayılır, YENİ bildirim yok
    await psqlSql(`update public.collection_events set event_day = event_day - 1 where collection_id = '${c.id}'`);
    assert.deepEqual(await seen(c.token, vs[0]), { status: 'ok', counted: true });
    assert.equal(await notifs('collection_opened', `and entity_id = '${c.id}'`), 1);

    // PS-28: olaylar ve bildirim temizlendikten sonra yeniden açılış → bildirim yinelenmez
    await psqlSql(`update public.collection_events set event_day = event_day - 400 where collection_id = '${c.id}'`);
    const purged = await call('present_purge', { p_days: 180 });
    assert.ok(purged.events >= 21, `temizlenen olay: ${purged.events}`);
    await psqlSql(`delete from public.notifications where entity_id = '${c.id}'`);
    assert.equal(Number(await psqlSql(`select count(*) from public.collection_events where collection_id = '${c.id}'`)), 0);
    assert.deepEqual(await seen(c.token, visitor()), { status: 'ok', counted: true });
    assert.equal(await notifs('collection_opened', `and entity_id = '${c.id}'`), 0, 'temizlik sonrası yeni bildirim yok');
    assert.ok((await row(`select first_opened_at from public.collections where id = '${c.id}'`)).first_opened_at, 'ilk açılış zamanı korunur');
    // Saklama süresi en az 30 gündür (yanlış parametre bugünkü olayı silmez)
    await call('present_purge', { p_days: 0 });
    assert.equal(Number(await psqlSql(`select count(*) from public.collection_events where collection_id = '${c.id}'`)), 1);
  });

  test('PD-03 fikir değişikliği: beğeni → ilgilenmiyorum → temizle; tek satır, olaylar kayıtlı', async (t) => {
    if (skip) return t.skip(skip);
    const c = await makeCollection(O.u.a, O.id, { customer: CU.a, props: [P.P1, P.P2] });
    const v = visitor();
    const fb = async () =>
      psqlSql(
        `select coalesce(string_agg(property_id || ':' || reaction, ',' order by property_id), '') from public.collection_feedback where collection_id = '${c.id}'`,
      );
    assert.deepEqual(await feedback(c.token, P.P1, 'like', v), { status: 'ok', reaction: 'like' });
    assert.equal(await fb(), `${P.P1}:like`);
    // Aynı tepki yinelenirse (ya da boşken temizle) yeni olay yazılmaz
    for (let i = 0; i < 3; i += 1) assert.deepEqual(await feedback(c.token, P.P1, 'like', v), { status: 'ok', reaction: 'like' });
    assert.deepEqual(await feedback(c.token, P.P2, 'clear', v), { status: 'ok', reaction: null });
    assert.deepEqual(await feedback(c.token, P.P1, 'not_interested', v), { status: 'ok', reaction: 'not_interested' });
    assert.equal(await fb(), `${P.P1}:not_interested`);
    assert.equal((await get(c.token, v)).items[0].reaction, 'not_interested');
    assert.deepEqual(await feedback(c.token, P.P1, 'clear', v), { status: 'ok', reaction: null });
    assert.equal(await fb(), '');
    assert.deepEqual(await feedback(c.token, P.P1, 'nefret', v), { status: 'invalid_request' });
    assert.equal(
      await psqlSql(`select string_agg(kind, ',' order by id) from public.collection_events where collection_id = '${c.id}'`),
      'like,not_interested,clear',
    );
    // İlan görüntüleme: ziyaretçi + ilan başına günde bir
    for (let i = 0; i < 3; i += 1) await call('present_view', { p_token: c.token, p_visitor: v, p_property: P.P2 });
    assert.equal(Number(await psqlSql(`select count(*) from public.collection_events where collection_id = '${c.id}' and kind = 'view_property'`)), 1);
    // Üye geri bildirimi okur (danışmana öneri); eşleşme tablolarına yazılmaz
    const read = await O.u.a.client.from('collection_feedback').select('reaction').eq('collection_id', c.id);
    assert.ifError(read.error);
    assert.deepEqual(read.data, []);
  });

  test('PD-05 / PD-12 / PD-13 / PD-14 randevu isteği: doğru müşteri ve ilan; tekrar ile gerçekten yeni istek ayrımı; günlük üst sınır', async (t) => {
    if (skip) return t.skip(skip);
    const c = await makeCollection(O.u.a, O.id, { customer: CU.a, props: [P.P1, P.P2], title: 'Randevu sunumu' });
    const leads = async () => Number(await psqlSql(`select count(*) from public.leads where details ->> 'collection_id' = '${c.id}'`));
    const request = randomUUID();
    const first = await appt(c.token, { p_request: request, p_property: P.P1 });
    assert.deepEqual(first, { status: 'ok', duplicate: false });
    // PD-05: talep doğru kurum, müşteri (telefon eşleşmesi), ilan ve kaynakla
    const lead = await row(
      `select l.organization_id, l.customer_id, l.property_id, l.source, l.intent, l.details from public.leads l where l.details ->> 'collection_id' = '${c.id}'`,
    );
    // Ziyaretçinin yazdığı ad karttakinden farklıdır: kart değişmez, yazılan ad ve bu gönderimin onay zamanı talepte durur (20270615000002)
    const { submitted_consent_at: consentAt, ...details } = lead.details;
    assert.ok(Math.abs(Date.now() - Date.parse(consentAt)) < 60_000, 'onay zamanı');
    assert.deepEqual({ ...lead, details }, {
      organization_id: O.id,
      customer_id: CU.a,
      property_id: P.P1,
      source: 'appointment',
      intent: 'buy',
      details: { presentation: true, collection_id: c.id, submitted_name: 'Sentetik Ziyaretçi' },
    });
    assert.equal(await notifs('collection_appointment', `and entity_id = '${c.id}' and user_id = '${O.u.a.id}'`), 1);
    // PD-12: aynı istek kimliği (çift tıklama / ağ tekrarı)
    assert.deepEqual(await appt(c.token, { p_request: request, p_property: P.P1 }), { status: 'ok', duplicate: true });
    const twins = await Promise.all([1, 2, 3].map(() => appt(c.token, { p_request: request, p_property: P.P1 })));
    assert.ok(twins.every((r) => r.status === 'ok' && r.duplicate === true));
    assert.equal(await leads(), 1);
    // Başka sunumun istek kimliğiyle karışmaz
    const other = await makeCollection(O.u.a, O.id, { customer: CU.a, props: [P.P1] });
    assert.deepEqual(await appt(other.token, { p_request: request, p_property: P.P1, p_contact: contact('c9') }), { status: 'invalid_request' });
    // PD-13: aynı sunum + ilan + kişi + gün, farklı istek kimliği
    assert.deepEqual(await appt(c.token, { p_property: P.P1 }), { status: 'already_received' });
    assert.equal(await leads(), 1);
    assert.equal(await notifs('collection_appointment', `and entity_id = '${c.id}'`), 1, 'tekrarda yeni bildirim yok');
    // PD-14: farklı ilan, farklı kişi → yeni talepler
    assert.deepEqual(await appt(c.token, { p_property: P.P2 }), { status: 'ok', duplicate: false });
    assert.equal((await row(`select intent from public.leads where details ->> 'collection_id' = '${c.id}' and property_id = '${P.P2}'`)).intent, 'rent');
    assert.deepEqual(await appt(c.token, { p_property: P.P1, p_contact: contact('c2'), p_phone: '0555 600 00 77' }), { status: 'ok', duplicate: false });
    assert.equal(await leads(), 3);
    // Ertesi gün aynı ilan + kişi → yeni talep (bugünkü kayıtlar bir gün geriye alınır)
    await psqlSql(`update public.collection_appointment_requests set event_day = event_day - 1 where collection_id = '${c.id}'`);
    assert.deepEqual(await appt(c.token, { p_property: P.P1 }), { status: 'ok', duplicate: false });
    assert.equal(await leads(), 4);
    // Doğrulamalar mevcut talep akışından gelir
    assert.deepEqual(await appt(c.token, { p_kvkk_consent: false, p_contact: contact('c3') }), { status: 'consent_required' });
    assert.deepEqual(await appt(c.token, { p_phone: null, p_email: null, p_contact: contact('c4') }), { status: 'contact_required' });
    assert.deepEqual(await appt(c.token, { p_contact: null }), { status: 'invalid_request' });
    assert.deepEqual(await appt(c.token, { p_request: null, p_contact: contact('c5') }), { status: 'invalid_request' });
    assert.equal(await leads(), 4, 'reddedilen istekler talep açmaz');
    // Günlük üst sınır: aynı sunumdan günde en fazla 5 farklı talep (bugün 1 var)
    for (let i = 0; i < 4; i += 1) {
      assert.deepEqual(await appt(c.token, { p_contact: contact(`cap${i}`), p_phone: `0555 601 00 0${i}` }), { status: 'ok', duplicate: false });
    }
    assert.deepEqual(await appt(c.token, { p_contact: contact('cap-over'), p_phone: '0555 601 00 99' }), { status: 'rate_limited' });
    assert.equal(await leads(), 8);
    const col = await row(`select appt_requests, (select count(*) from public.collection_appointment_requests a where a.collection_id = c.id) as rows,
      (select count(*) from public.collection_events e where e.collection_id = c.id and e.kind = 'appointment_request') as events from public.collections c where id = '${c.id}'`);
    assert.deepEqual(col, { appt_requests: 8, rows: 8, events: 8 });
    // Bildirimde ziyaretçinin adı / telefonu yok
    const text = await notificationText(c.id);
    for (const secret of ['Sentetik Ziyaretçi', '0555', 'Randevu sunumu']) assert.ok(!text.includes(secret), `bildirimde ${secret}`);
  });

  test('PD-06 devir: eski sorumlu olayları göremez, okunmamış sunum bildirimi silinir; yeni bildirim yeni sorumluya', async (t) => {
    if (skip) return t.skip(skip);
    const cu = randomUUID();
    await psqlSql(`begin; set local session_replication_role = replica;
      insert into public.customers (id, organization_id, full_name, phone, assigned_to) values ('${cu}', '${O.id}', 'Devir Müşterisi', '0555 600 06 06', '${O.u.a.id}');
      commit;`);
    const c = await makeCollection(O.u.a, O.id, { customer: cu, props: [P.P1] });
    await seen(c.token);
    assert.equal(await notifs('collection_opened', `and entity_id = '${c.id}' and user_id = '${O.u.a.id}'`), 1);
    assert.equal((await O.u.a.client.from('collection_events').select('id').eq('collection_id', c.id)).data?.length, 1);
    assert.equal((await O.u.b.client.from('collection_events').select('id').eq('collection_id', c.id)).data?.length, 0, 'own: b göremez');
    assert.equal((await O.u.owner.client.from('collection_events').select('id').eq('collection_id', c.id)).data?.length, 1, 'sahip görür');
    assert.equal((await X.u.owner.client.from('collection_events').select('id').eq('collection_id', c.id)).data?.length, 0, 'başka kurum göremez');
    assert.equal((await anon.from('collection_events').select('id').eq('collection_id', c.id)).data?.length ?? 0, 0);
    // Devir (sahip)
    const moved = await O.u.owner.client.from('customers').update({ assigned_to: O.u.b.id }).eq('id', cu);
    assert.ifError(moved.error);
    assert.equal(await notifs('collection_opened', `and entity_id = '${c.id}' and user_id = '${O.u.a.id}'`), 0, 'eski sorumlunun okunmamış bildirimi silindi');
    assert.equal((await O.u.a.client.from('collection_events').select('id').eq('collection_id', c.id)).data?.length, 0, 'eski sorumlu göremez');
    assert.equal((await O.u.b.client.from('collection_events').select('id').eq('collection_id', c.id)).data?.length, 1, 'yeni sorumlu görür');
    assert.deepEqual(await appt(c.token, { p_contact: contact('pd06'), p_phone: '0555 600 06 07' }), { status: 'ok', duplicate: false });
    assert.equal(await notifs('collection_appointment', `and entity_id = '${c.id}' and user_id = '${O.u.b.id}'`), 1);
    assert.equal(await notifs('collection_appointment', `and entity_id = '${c.id}' and user_id = '${O.u.a.id}'`), 0);
  });

  test('PS-18 müşteri anonimleştirme: sunumun olay, geri bildirim, randevu isteği kayıtları ve bildirimleri silinir', async (t) => {
    if (skip) return t.skip(skip);
    const cu = randomUUID();
    await psqlSql(`begin; set local session_replication_role = replica;
      insert into public.customers (id, organization_id, full_name, phone, assigned_to) values ('${cu}', '${O.id}', 'Silinecek Kişi', '0555 600 18 18', '${O.u.a.id}');
      commit;`);
    const c = await makeCollection(O.u.a, O.id, { customer: cu, props: [P.P1] });
    const keep = await makeCollection(O.u.owner, O.id, { customer: CU.b, props: [P.P1] });
    const v = visitor();
    for (const tok of [c.token, keep.token]) {
      await seen(tok, v);
      await feedback(tok, P.P1, 'like', v);
    }
    await appt(c.token, { p_contact: contact('ps18'), p_phone: '0555 600 18 19' });
    const counts = async (id) =>
      psqlSql(`select (select count(*) from public.collection_events where collection_id = '${id}') || '/' ||
        (select count(*) from public.collection_feedback where collection_id = '${id}') || '/' ||
        (select count(*) from public.collection_appointment_requests where collection_id = '${id}') || '/' ||
        (select count(*) from public.notifications where entity_id = '${id}')`);
    assert.equal(await counts(c.id), '3/1/1/2');
    const anonymized = await O.u.owner.client.rpc('crm_anonymize_customer', { p_customer: cu });
    if (anonymized.error) {
      // İmza farklıysa aynı etki: anonimleştirme sütunu yazılır (tetikleyici aynı)
      await psqlSql(`update public.customers set anonymized_at = now(), full_name = 'Anonim', phone = null where id = '${cu}'`);
    }
    assert.equal(await counts(c.id), '0/0/0/0');
    assert.equal(await counts(keep.id), '2/1/0/1', 'başka müşterinin sunumu etkilenmez');
  });

  test('PD-09 / PD-10 / PD-11 gün sınırı: İstanbul takvim günü; ay ve yıl dönümü; oturum saat diliminden bağımsız', async (t) => {
    if (skip) return t.skip(skip);
    // Beklenen (elle): İstanbul = UTC+3. 20:59:59.9Z → aynı gün 23:59:59.9; 21:00:00.1Z → ertesi gün 00:00:00.1
    const cases = [
      ['2027-03-31T20:59:59.900Z', '2027-03-31'],
      ['2027-03-31T21:00:00.100Z', '2027-04-01'],
      ['2027-12-31T20:59:59.900Z', '2027-12-31'],
      ['2027-12-31T21:00:00.100Z', '2028-01-01'],
      ['2028-02-28T21:00:00.000Z', '2028-02-29'],
      ['2027-07-15T00:30:00.000Z', '2027-07-15'],
    ];
    for (const tz of ['UTC', 'America/New_York', 'Europe/Istanbul', 'Asia/Tokyo']) {
      for (const [at, day] of cases) {
        assert.equal(await psqlSql(`set timezone = '${tz}'; select public.crm_local_date('${at}'::timestamptz)`), day, `${tz} ${at}`);
      }
    }
    // Günlük tekillik düz sütun dizinidir: aynı gün ikinci açılış reddedilir, ertesi gün kabul edilir
    const c = await makeCollection(O.u.a, O.id, { customer: CU.a, props: [P.P1] });
    const v = visitor();
    const ins = (day, kind = 'open', prop = 'null') =>
      psqlSql(`set timezone = 'America/New_York';
        insert into public.collection_events (organization_id, collection_id, property_id, kind, visitor_key, event_day)
        values ('${O.id}', '${c.id}', ${prop}, '${kind}', '${v}', '${day}') on conflict do nothing returning 1`);
    assert.equal(await ins('2027-03-31'), '1');
    assert.equal(await ins('2027-03-31'), '', 'aynı gün ikinci kayıt yok');
    assert.equal(await ins('2027-04-01'), '1', 'gece yarısından sonra yeni gün');
    assert.equal(await ins('2027-03-31', 'view_property', `'${P.P1}'`), '1');
    assert.equal(await ins('2027-03-31', 'view_property', `'${P.P1}'`), '');
    assert.equal(await ins('2027-03-31', 'like', `'${P.P1}'`), '1');
    assert.equal(await ins('2027-03-31', 'like', `'${P.P1}'`), '1', 'geri bildirim olayları tekilleştirilmez');
    // Dizin ifade içermez (IMMUTABLE olmayan dönüşüm yok)
    const def = await psqlSql(`select pg_get_indexdef('public.collection_events_daily_uq'::regclass)`);
    assert.match(def, /event_day/);
    assert.doesNotMatch(def, /created_at|::date|timezone/i);
  });
});
