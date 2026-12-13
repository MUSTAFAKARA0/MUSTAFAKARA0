/**
 * P3-1 · KARAYS MATCH çekirdeği (supabase/pending/20270208000001_match_core.sql)
 *
 * Beklenen sonuçlar ELLE hesaplanmıştır (her kriterin yanındaki açıklama); test, üretim fonksiyonunun mantığını tekrar etmez.
 * Veri seti psql ile (tetikleyiciler kapalı) sentetik olarak kurulur; yalnız yerel veritabanı.
 *
 *   MA-01  tam kriter: tür, konum (ilçe), bütçe aralığı, m² (brüt), oda, zorunlu özellik → yalnız P1; tercih 1 / 2
 *   MA-02  boş / belirtilmemiş kriter yalnız ilan türüne göre süzer (taslak, silinmiş, kiralık hariç)
 *   MA-03  tek taraflı bütçe (yalnız üst sınır) + bütçeye yakın (±%10) ayrı; farklı para birimi eşleşmez
 *   MA-04  m²: brüt yoksa net karşılaştırılır ve türü döner; m² yoksa belirtilmiş m² koşulu tutmaz; m² belirtilmemişse engellemez
 *   MA-05  oda: stüdyo (0), 10+, arsa için oda koşulu uygulanmaz
 *   MA-06  konum hiyerarşisi: yalnız il → bütün ilçeler; mahalle → yalnız o mahalle
 *   MA-07  alt sınır 0 ve sınır değerleri (eşit fiyat dahil)
 *   MA-08  süresi dolmuş, beklemede kriter ve anonimleştirilmiş müşteri eşleşmez
 *   MA-09  sıralama deterministik: kesin önce, tercih ↓, bütçe ortasına uzaklık ↑, sonra kimlik
 *   MA-10  zorunlu özelliğin biri eksikse eşleşme yok
 *   MA-11  fiyatı NULL ilan bütçe belirtilmişse eşleşmez, belirtilmemişse eşleşir
 *   MA-12  iki yön aynı sonucu verir (her kriter × her ilan çifti)
 *   MA-13  oda: 2+0 "2 oda" değildir; salon girilmemiş 1 oda 1+1 sayılır, stüdyo değildir
 *   MS-01  Başlangıç paketi feature_unavailable; askıdaki (süresi bitmiş) ofis subscription_suspended — iç fonksiyon
 *          (_crm_match_pairs) doğrudan çağrıldığında da (veritabanında)
 *   MS-02  own kapsamında danışman başka danışmanın müşterisinin kriterini ve eşleşmesini göremez
 *   MS-03  ofisler arası: başka ofisin kriteri / ilanı bulunamaz; ziyaretçi çağıramaz
 *   MS-04  kısıtlı abonelik okuyabilir
 *   MS-05  sorumlu değişince eski sorumlu eşleşmeyi göremez
 *   MS-06  sonuçta iletişim bilgisi ve serbest metin (kriter başlığı, not) yok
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
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; eşleştirme testleri yalnızca yerel Supabase ile çalışır`);
}
if (dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) throw new Error('DB_URL yerel değil');
if (process.env.CI && !dbUrl) throw new Error('CI: DB_URL tanımlı değil (eşleştirme veri seti psql ile kurulur)');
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
const PASSWORD = `Mc-${randomBytes(8).toString('hex')}-7a`;
const users = [];
const orgs = [];
let prev;
let n = 0;
const P = {}; // ilan kimlikleri
const C = {}; // kriter kimlikleri
const CU = {}; // müşteri kimlikleri
let O; // ana ofis
let tax; // il / ilçe / mahalle
let refSeq = 0;

async function makeUser(label) {
  const email = `mc-${RUN}-${label}-${++n}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id: data.user.id, client };
}

async function makeOrg(label, roles, plan = 'profesyonel', sub = { status: 'active' }, scope = 'own') {
  const org = await service
    .from('organizations')
    .insert({ slug: `mctest-${RUN}-${label}`, name: `Eşleşme ${label}`, reference_prefix: await freePrefix(service, 'E'), status: 'active' })
    .select('id')
    .single();
  assert.ifError(org.error);
  orgs.push(org.data.id);
  assert.ifError((await service.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Eşleşme ${label}` })).error);
  assert.ifError((await service.from('subscriptions').insert({ organization_id: org.data.id, plan_id: plan, ...sub })).error);
  assert.ifError((await service.from('crm_settings').update({ agent_scope: scope }).eq('organization_id', org.data.id)).error);
  const u = {};
  for (const [name, role] of Object.entries(roles)) {
    u[name] = await makeUser(`${label}-${name}`);
    assert.ifError((await service.from('organization_members').insert({ organization_id: org.data.id, user_id: u[name].id, role, status: 'active' })).error);
  }
  return { id: org.data.id, u };
}

const q = (v) => (v === null || v === undefined ? 'null' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const arr = (a, t) => (a === null ? 'null' : `'{${a.join(',')}}'::${t}[]`);

/** İlan (yayında varsayılan); psql, tetikleyiciler kapalı */
function propSql(org, key, p) {
  const id = randomUUID();
  P[key] = id;
  const feats = (p.features ?? []).map((f) => `('${id}', ${f}, '${org}')`).join(', ');
  return `insert into public.properties (id, organization_id, slug, title, reference_no, listing_type, category, property_type_id, status, price, currency,
      city_id, district_id, neighborhood_id, gross_m2, net_m2, room_count, living_room_count, published_at, deleted_at)
    values ('${id}', '${org}', 'mc-${RUN}-${key.toLowerCase()}', 'Eşleşme ${key}', 'MCX-2026-${String(++refSeq).padStart(4, '0')}${parseInt(RUN, 16) % 100000}', '${p.lt ?? 'sale'}', '${p.cat ?? 'konut'}', ${p.type ?? 1},
      '${p.status ?? 'published'}', ${q(p.price)}, '${p.cur ?? 'TRY'}', ${tax.city}, ${q(p.d === undefined ? tax.d1 : p.d)}, ${q(p.nb === undefined ? null : p.nb)},
      ${q(p.gross)}, ${q(p.net)}, ${q(p.rooms)}, ${q(p.living)}, ${q(p.pub ?? '2026-12-01T10:00:00+03')}, ${p.deleted ? 'now()' : 'null'});
    ${feats ? `insert into public.property_features (property_id, feature_id, organization_id) values ${feats};` : ''}`;
}

/** Kriter + konumlar */
function critSql(org, key, customer, c) {
  const id = randomUUID();
  C[key] = id;
  const locs = (c.locs ?? []).map((l) => `('${id}', '${org}', ${l.city}, ${q(l.d)}, ${q(l.nb)})`).join(', ');
  return `insert into public.search_criteria (id, organization_id, customer_id, title, listing_type, category, property_type_ids, location_any,
      budget_min, budget_max, currency, budget_any, m2_min, m2_max, m2_any, room_counts, required_feature_ids, preferred_feature_ids, valid_until, status, notes)
    values ('${id}', '${org}', '${customer}', 'Gizli başlık ${key}', '${c.lt ?? 'sale'}', ${q(c.cat ?? null)}, ${arr(c.types ?? null, 'integer')}, ${c.locAny ? 'true' : 'false'},
      ${q(c.bmin)}, ${q(c.bmax)}, '${c.cur ?? 'TRY'}', ${c.bAny ? 'true' : 'false'}, ${q(c.mmin)}, ${q(c.mmax)}, ${c.mAny ? 'true' : 'false'},
      ${arr(c.rooms ?? null, 'smallint')}, '{${(c.req ?? []).join(',')}}', '{${(c.pref ?? []).join(',')}}', ${q(c.until ?? null)}, '${c.status ?? 'active'}', 'gizli not');
    ${locs ? `insert into public.search_criteria_locations (criteria_id, organization_id, city_id, district_id, neighborhood_id) values ${locs};` : ''}`;
}

const forCrit = (client, id, near = true) => client.rpc('crm_match_for_criteria', { p_criteria: id, p_include_near: near });
const forProp = (client, id, near = true) => client.rpc('crm_match_for_property', { p_property: id, p_include_near: near });
const errText = (r) => (r.error ? `${r.error.message} ${r.error.hint ?? ''} ${r.error.code ?? ''}` : '');
const keyOf = (id) => Object.keys(P).find((k) => P[k] === id) ?? Object.keys(C).find((k) => C[k] === id) ?? id;
const exactKeys = (d) => d.matches.filter((m) => m.kind === 'exact').map((m) => keyOf(m.property_id));
const nearKeys = (d) => d.matches.filter((m) => m.kind === 'near').map((m) => keyOf(m.property_id));
const sorted = (a) => [...a].sort();
const settings = async (patch) => assert.ifError((await service.from('platform_settings').update(patch).eq('id', true)).error);

before(async () => {
  if (skip) return;
  const probe = await service.rpc('crm_match_for_criteria', { p_criteria: randomUUID(), p_include_near: true });
  if (probe.error && /PGRST202|42883|Could not find/.test(errText(probe))) {
    if (process.env.CI) throw new Error('CI: P3-1 bekleyen migration (match_core) uygulanmamış');
    skip = 'crm_match_for_criteria bu veritabanında yok (supabase/pending)';
    return;
  }
  prev = (await service.from('platform_settings').select('enforce_feature_matrix, restricted_edit_lock, enforce_subscription_policy').eq('id', true).single())
    .data;
  await settings({ enforce_feature_matrix: true, restricted_edit_lock: false, enforce_subscription_policy: false });
  const t = (
    await psqlSql(`select d1.city_id, d1.id, d2.id, nb.id, nb2.id
      from public.districts d1 join public.districts d2 on d2.city_id = d1.city_id and d2.id <> d1.id
      join public.neighborhoods nb on nb.district_id = d1.id join public.neighborhoods nb2 on nb2.district_id = d1.id and nb2.id <> nb.id
     order by d1.id, d2.id, nb.id, nb2.id limit 1`)
  )
    .split('|')
    .map(Number);
  tax = { city: t[0], d1: t[1], d2: t[2], nb1: t[3], nb2: t[4] };
  O = await makeOrg('main', { owner: 'owner', a: 'agent', b: 'agent' });
  CU.a = randomUUID();
  CU.b = randomUUID();
  CU.anon = randomUUID();
  const props = [
    // P1: satılık daire, ilçe 1 / mahalle 1, 3.000.000 TRY, brüt 120 / net 100, 3+1, özellik 1 ve 2
    propSql(O.id, 'P1', { price: 3000000, gross: 120, net: 100, rooms: 3, living: 1, nb: tax.nb1, features: [1, 2], pub: '2026-12-02T10:00:00+03' }),
    // P2: ilçe 2, 3.250.000 TRY, brüt yok / net 95, 3+1, özellik 1
    propSql(O.id, 'P2', { price: 3250000, net: 95, rooms: 3, living: 1, d: tax.d2, features: [1] }),
    // P3: 2.000.000 USD, rezidans
    propSql(O.id, 'P3', { price: 2000000, cur: 'USD', type: 2, gross: 150, rooms: 4, living: 1 }),
    // P4: kiralık
    propSql(O.id, 'P4', { lt: 'rent', price: 30000, gross: 90, rooms: 2, living: 1 }),
    // P5: arsa, m² ve oda yok
    propSql(O.id, 'P5', { cat: 'arsa', type: 11, price: 1000000 }),
    // P6: taslak; P7: silinmiş
    propSql(O.id, 'P6', { status: 'draft', price: 3000000, gross: 120, rooms: 3, living: 1, features: [1] }),
    propSql(O.id, 'P7', { deleted: true, price: 3000000, gross: 120, rooms: 3, living: 1, features: [1] }),
    // P8: stüdyo 1+0, mahalle 2, 1.500.000
    propSql(O.id, 'P8', { price: 1500000, gross: 40, rooms: 1, living: 0, nb: tax.nb2 }),
    // P9: 10+1, 9.000.000
    propSql(O.id, 'P9', { price: 9000000, gross: 400, rooms: 10, living: 1 }),
    // P10: fiyatı NULL
    propSql(O.id, 'P10', { price: null, gross: 100, rooms: 3, living: 1, pub: '2026-11-01T10:00:00+03' }),
    // P11: 2+0 (salonsuz), 5.000.000, brüt 70; P12: 1 oda, salon girilmemiş, 5.500.000, brüt 60
    propSql(O.id, 'P11', { price: 5000000, gross: 70, rooms: 2, living: 0 }),
    propSql(O.id, 'P12', { price: 5500000, gross: 60, rooms: 1, living: null }),
  ].join('\n');
  const L = (d, nb) => ({ city: tax.city, d, nb });
  const crits = [
    // C1 (a): daire, ilçe 1, 2,5–3,0 M TRY, m² 100–150, 3 oda, zorunlu {1}, tercih {2,3} → kesin P1 (brüt 120, tercih 1/2). P2 ilçe 2 → yok
    critSql(O.id, 'C1', CU.a, {
      cat: 'konut',
      types: [1],
      locs: [L(tax.d1, null)],
      bmin: 2500000,
      bmax: 3000000,
      mmin: 100,
      mmax: 150,
      rooms: [3],
      req: [1],
      pref: [2, 3],
    }),
    // C2 (a): her şey belirtilmemiş → yayında satılık: P1 P2 P3 P5 P8 P9 P10 P11 P12 (P4 kiralık, P6 taslak, P7 silinmiş hariç)
    critSql(O.id, 'C2', CU.a, {}),
    // C3 (a): yalnız üst sınır 3,0 M TRY → kesin P1 (eşit), P5 (1 M), P8 (1,5 M); yakın P2 (3,25 M ≤ 3,3 M); P9 dışarıda; P3 USD; P10 fiyatsız
    critSql(O.id, 'C3', CU.a, { bmax: 3000000 }),
    // C4 (a): m² en az 90 → P1 (brüt 120), P2 (NET 95), P3 (150), P9 (400), P10 (100); P5 m² yok → yok; P8 40 → yok
    critSql(O.id, 'C4', CU.a, { mmin: 90 }),
    // C5 (a): stüdyo → P8; C6 (a): 10+ → P9; C7: arsa + oda listesi boş değil olamaz (şema) → arsa + m² fark etmez → P5
    critSql(O.id, 'C5', CU.a, { cat: 'konut', rooms: [0] }),
    critSql(O.id, 'C6', CU.a, { cat: 'konut', rooms: [10] }),
    critSql(O.id, 'C7', CU.a, { cat: 'arsa', mAny: true }),
    // C8 (a): USD 1,5–2,5 M → P3
    critSql(O.id, 'C8', CU.a, { bmin: 1500000, bmax: 2500000, cur: 'USD' }),
    // C9 (a): yalnız il → ilçe 1 ve 2 bütün yayındaki satılıklar (= C2 kümesi); C10: mahalle 1 → P1
    critSql(O.id, 'C9', CU.a, { locs: [L(null, null)] }),
    critSql(O.id, 'C10', CU.a, { locs: [L(tax.d1, tax.nb1)] }),
    // C11 (a): alt sınır 0, üst 1.000.000 → P5 (eşit sınır); yakın yok (P8 1,5 M > 1,1 M)
    critSql(O.id, 'C11', CU.a, { bmin: 0, bmax: 1000000 }),
    // C12: süresi dolmuş; C13: beklemede → hiçbir şey
    critSql(O.id, 'C12', CU.a, { until: '2020-01-01' }),
    critSql(O.id, 'C13', CU.a, { status: 'on_hold' }),
    // C14 (b'nin müşterisi): zorunlu {1, 2} → P1 (P2'de 2 yok, P6 taslak)
    critSql(O.id, 'C14', CU.b, { req: [1, 2] }),
    // C15 (anonimleştirilmiş müşteri) → hiçbir şey
    critSql(O.id, 'C15', CU.anon, {}),
    // C16: 2 oda → yok (P11 2+0 salonsuz "2 oda" değildir); C17: 1 oda → P12 (salon girilmemiş = 1+1); P8 1+0 stüdyo değil
    critSql(O.id, 'C16', CU.a, { cat: 'konut', rooms: [2] }),
    critSql(O.id, 'C17', CU.a, { cat: 'konut', rooms: [1] }),
  ].join('\n');
  await psqlSql(`begin; set local session_replication_role = replica;
    insert into public.customers (id, organization_id, full_name, phone, assigned_to) values
      ('${CU.a}', '${O.id}', 'Eşleşme Müşteri A', '0555 777 11 ${RUN.slice(0, 2)}', '${O.u.a.id}'),
      ('${CU.b}', '${O.id}', 'Eşleşme Müşteri B', '0555 777 22 ${RUN.slice(0, 2)}', '${O.u.b.id}');
    insert into public.customers (id, organization_id, full_name, phone, assigned_to, anonymized_at) values
      ('${CU.anon}', '${O.id}', 'Anonim', null, '${O.u.a.id}', now());
    ${props}
    ${crits}
    commit;`);
});

after(async () => {
  if (missing) return;
  if (prev) await settings(prev);
  for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

describe('MA eşleştirme doğruluğu', () => {
  test('MA-01 tam kriter → yalnız P1, gerekçe ve tercih sayısı', async (t) => {
    if (skip) return t.skip(skip);
    const r = await forCrit(O.u.owner.client, C.C1);
    assert.ifError(r.error);
    assert.deepEqual(exactKeys(r.data), ['P1']);
    assert.deepEqual(nearKeys(r.data), []);
    assert.equal(r.data.exact_count, 1);
    const m = r.data.matches[0];
    assert.equal(m.m2_basis, 'gross');
    assert.equal(m.m2, 120);
    assert.equal(m.preferred_hit, 1);
    assert.equal(m.preferred_total, 2);
    assert.deepEqual(m.checks, {
      listing_type: 'ok',
      category: 'ok',
      property_type: 'ok',
      location: 'ok',
      budget: 'ok',
      m2: 'ok',
      rooms: 'ok',
      required_features: 'ok',
    });
  });

  test('MA-02 belirtilmemiş kriter yalnız ilan türüne göre süzer', async (t) => {
    if (skip) return t.skip(skip);
    const r = await forCrit(O.u.owner.client, C.C2);
    assert.ifError(r.error);
    assert.deepEqual(sorted(exactKeys(r.data)), sorted(['P1', 'P2', 'P3', 'P5', 'P8', 'P9', 'P10', 'P11', 'P12']));
    assert.equal(r.data.matches[0].checks.budget, 'unknown');
    assert.equal(r.data.matches[0].checks.location, 'unknown');
  });

  test('MA-03 tek taraflı bütçe, bütçeye yakın ayrı, farklı para birimi yok', async (t) => {
    if (skip) return t.skip(skip);
    const r = await forCrit(O.u.owner.client, C.C3);
    assert.ifError(r.error);
    assert.deepEqual(sorted(exactKeys(r.data)), sorted(['P1', 'P5', 'P8']));
    assert.deepEqual(nearKeys(r.data), ['P2']);
    assert.equal(r.data.exact_count, 3, 'yakın sonuç kesin sayıya katılmaz');
    assert.equal(Number(r.data.matches.find((m) => m.kind === 'near').budget_gap), 250000);
    const exactOnly = await forCrit(O.u.owner.client, C.C3, false);
    assert.deepEqual(nearKeys(exactOnly.data), [], 'yakınsız istek');
    const usd = await forCrit(O.u.owner.client, C.C8);
    assert.deepEqual(exactKeys(usd.data), ['P3']);
  });

  test('MA-04 m²: brüt yoksa net (türü döner); m² yoksa belirtilmiş koşul tutmaz', async (t) => {
    if (skip) return t.skip(skip);
    const r = await forCrit(O.u.owner.client, C.C4);
    assert.ifError(r.error);
    assert.deepEqual(sorted(exactKeys(r.data)), sorted(['P1', 'P2', 'P3', 'P9', 'P10']));
    const p2 = r.data.matches.find((m) => m.property_id === P.P2);
    assert.equal(p2.m2_basis, 'net');
    assert.equal(p2.m2, 95);
    // m² belirtilmemişse m²'siz ilan (P5) eşleşir (MA-02 kümesinde var)
  });

  test('MA-05 oda: stüdyo, 10+, arsa', async (t) => {
    if (skip) return t.skip(skip);
    assert.deepEqual(exactKeys((await forCrit(O.u.owner.client, C.C5)).data), ['P8']);
    assert.deepEqual(exactKeys((await forCrit(O.u.owner.client, C.C6)).data), ['P9']);
    const land = (await forCrit(O.u.owner.client, C.C7)).data;
    assert.deepEqual(exactKeys(land), ['P5']);
    assert.equal(land.matches[0].checks.m2, 'any');
  });

  test('MA-06 konum hiyerarşisi', async (t) => {
    if (skip) return t.skip(skip);
    assert.deepEqual(sorted(exactKeys((await forCrit(O.u.owner.client, C.C9)).data)), sorted(['P1', 'P2', 'P3', 'P5', 'P8', 'P9', 'P10', 'P11', 'P12']));
    assert.deepEqual(exactKeys((await forCrit(O.u.owner.client, C.C10)).data), ['P1']);
  });

  test('MA-07 alt sınır 0 ve eşit sınır', async (t) => {
    if (skip) return t.skip(skip);
    const r = (await forCrit(O.u.owner.client, C.C11)).data;
    assert.deepEqual(exactKeys(r), ['P5']);
    assert.deepEqual(nearKeys(r), []);
  });

  test('MA-08 süresi dolmuş, beklemede ve anonim müşteri', async (t) => {
    if (skip) return t.skip(skip);
    for (const k of ['C12', 'C13', 'C15']) {
      const r = await forCrit(O.u.owner.client, C[k]);
      assert.ifError(r.error);
      assert.equal(r.data.matches.length, 0, k);
    }
  });

  test('MA-09 sıralama deterministik', async (t) => {
    if (skip) return t.skip(skip);
    const a = (await forCrit(O.u.owner.client, C.C3)).data.matches.map((m) => keyOf(m.property_id));
    // kesin: bütçe ortası 1,5 M (alt sınır yok → üst sınırla aynı ölçek: ortası = 3,0 M) → uzaklık P1 0, P8 1,5 M, P5 2,0 M; sonra yakın P2
    assert.deepEqual(a, ['P1', 'P8', 'P5', 'P2']);
    const b = (await forCrit(O.u.owner.client, C.C3)).data.matches.map((m) => keyOf(m.property_id));
    assert.deepEqual(a, b);
  });

  test('MA-10 zorunlu özellik eksikse eşleşme yok', async (t) => {
    if (skip) return t.skip(skip);
    assert.deepEqual(exactKeys((await forCrit(O.u.owner.client, C.C14)).data), ['P1']);
  });

  test('MA-11 fiyatı olmayan ilan', async (t) => {
    if (skip) return t.skip(skip);
    assert.ok(!exactKeys((await forCrit(O.u.owner.client, C.C3)).data).includes('P10'), 'bütçe belirtilmiş → yok');
    assert.ok(exactKeys((await forCrit(O.u.owner.client, C.C2)).data).includes('P10'), 'bütçe belirtilmemiş → var');
  });

  test('MA-13 oda: salonsuz 2+0 "2 oda" değildir; salon girilmemiş 1 oda = 1+1, stüdyo değil', async (t) => {
    if (skip) return t.skip(skip);
    assert.deepEqual(exactKeys((await forCrit(O.u.owner.client, C.C16)).data), []);
    assert.deepEqual(exactKeys((await forCrit(O.u.owner.client, C.C17)).data), ['P12']);
    assert.deepEqual(exactKeys((await forCrit(O.u.owner.client, C.C5)).data), ['P8'], 'stüdyo yalnız salon sayısı açıkça 0 olan');
  });

  test('MA-12 iki yön aynı sonucu verir', async (t) => {
    if (skip) return t.skip(skip);
    const fromCrit = new Set();
    for (const k of Object.keys(C)) {
      const r = await forCrit(O.u.owner.client, C[k]);
      assert.ifError(r.error);
      for (const m of r.data.matches) fromCrit.add(`${C[k]}|${m.property_id}|${m.kind}`);
    }
    const fromProp = new Set();
    for (const k of Object.keys(P)) {
      const r = await forProp(O.u.owner.client, P[k]);
      if (k === 'P6' || k === 'P7') {
        // taslak / silinmiş ilan: fonksiyon ilanı bulur ama eşleşme yok
        assert.equal(r.data?.matches?.length ?? 0, 0, k);
        continue;
      }
      assert.ifError(r.error);
      for (const m of r.data.matches) fromProp.add(`${m.criteria_id}|${P[k]}|${m.kind}`);
    }
    assert.deepEqual([...fromProp].sort(), [...fromCrit].sort());
  });
});

describe('MS eşleştirme güvenliği', () => {
  test('MS-01 Başlangıç ve süresi bitmiş abonelik reddedilir', async (t) => {
    if (skip) return t.skip(skip);
    const basic = await makeOrg('basic', { owner: 'owner' }, 'baslangic');
    const cu = randomUUID();
    await psqlSql(`begin; set local session_replication_role = replica;
      insert into public.customers (id, organization_id, full_name, phone) values ('${cu}', '${basic.id}', 'Başlangıç', '0555 777 33 ${RUN.slice(0, 2)}');
      ${critSql(basic.id, 'B1', cu, {})}
      ${propSql(basic.id, 'BP1', { price: 1000 })}
      commit;`);
    const r = await forCrit(basic.u.owner.client, C.B1);
    assert.match(errText(r), /feature_unavailable/);
    // İç fonksiyon doğrudan çağrılsa da kapı uygulanır (bağımsız inceleme bulgusu)
    const direct = await basic.u.owner.client.rpc('_crm_match_pairs', { p_org: basic.id, p_criteria: null, p_property: null });
    assert.match(errText(direct), /feature_unavailable/, 'iç fonksiyon doğrudan');
    assert.match(errText(await forProp(basic.u.owner.client, P.BP1)), /feature_unavailable/);
    // Süresi bitmiş: paket hakkı yok
    await settings({ enforce_subscription_policy: true });
    try {
      assert.ifError(
        (
          await service
            .from('subscriptions')
            .update({ status: 'expired', renewal_at: new Date(Date.now() - 60 * 86_400_000).toISOString() })
            .eq('organization_id', O.id)
        ).error,
      );
      const ex = await forCrit(O.u.owner.client, C.C1);
      assert.match(errText(ex), /subscription_suspended/, 'askı: CRM kapalı, eşleştirme de kapalı');
      assert.match(
        errText(await O.u.owner.client.rpc('_crm_match_pairs', { p_org: O.id, p_criteria: null, p_property: null })),
        /subscription_suspended/,
        'askı: iç fonksiyon doğrudan',
      );
    } finally {
      assert.ifError((await service.from('subscriptions').update({ status: 'active', renewal_at: null }).eq('organization_id', O.id)).error);
      await settings({ enforce_subscription_policy: false });
    }
  });

  test('MS-02 own: danışman başkasının müşterisini göremez', async (t) => {
    if (skip) return t.skip(skip);
    const own = await forCrit(O.u.a.client, C.C1);
    assert.ifError(own.error);
    assert.deepEqual(exactKeys(own.data), ['P1']);
    assert.match(errText(await forCrit(O.u.b.client, C.C1)), /criteria_not_found/);
    const fromP1 = (await forProp(O.u.b.client, P.P1)).data;
    assert.deepEqual(
      fromP1.matches.map((m) => keyOf(m.criteria_id)),
      ['C14'],
      'b yalnız kendi müşterisinin kriterini görür',
    );
  });

  test('MS-03 ofisler arası ve ziyaretçi', async (t) => {
    if (skip) return t.skip(skip);
    const other = await makeOrg('other', { owner: 'owner' });
    assert.match(errText(await forCrit(other.u.owner.client, C.C1)), /criteria_not_found/);
    assert.match(errText(await forProp(other.u.owner.client, P.P1)), /property_not_found|forbidden/);
    assert.ok((await forCrit(anon, C.C1)).error, 'ziyaretçi');
    assert.ok((await anon.rpc('_crm_match_pairs', { p_org: O.id, p_criteria: null, p_property: null })).error, 'ziyaretçi iç fonksiyon');
  });

  test('MS-04 kısıtlı abonelik okuyabilir', async (t) => {
    if (skip) return t.skip(skip);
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
      const r = await forCrit(O.u.owner.client, C.C1);
      assert.ifError(r.error);
      assert.deepEqual(exactKeys(r.data), ['P1']);
    } finally {
      assert.ifError((await service.from('subscriptions').update({ renewal_at: null }).eq('organization_id', O.id)).error);
      await settings({ enforce_subscription_policy: false, restricted_edit_lock: false });
    }
  });

  test('MS-05 sorumlu değişince eski sorumlu göremez', async (t) => {
    if (skip) return t.skip(skip);
    const cu = randomUUID();
    await psqlSql(`begin; set local session_replication_role = replica;
      insert into public.customers (id, organization_id, full_name, phone, assigned_to) values ('${cu}', '${O.id}', 'Devir', '0555 777 44 ${RUN.slice(0, 2)}', '${O.u.a.id}');
      ${critSql(O.id, 'CT', cu, {})}
      commit;`);
    assert.ifError((await forCrit(O.u.a.client, C.CT)).error);
    assert.ifError((await service.from('customers').update({ assigned_to: O.u.b.id }).eq('id', cu)).error);
    assert.match(errText(await forCrit(O.u.a.client, C.CT)), /criteria_not_found/);
    assert.ifError((await forCrit(O.u.b.client, C.CT)).error);
  });

  test('MS-06 sonuçta iletişim bilgisi ve serbest metin yok', async (t) => {
    if (skip) return t.skip(skip);
    const a = JSON.stringify((await forCrit(O.u.owner.client, C.C1)).data);
    const b = JSON.stringify((await forProp(O.u.owner.client, P.P1)).data);
    for (const s of [a, b]) {
      assert.doesNotMatch(s, /Gizli başlık|gizli not|0555 777|"phone"|"email"|"notes"|"title"/);
    }
  });
});
