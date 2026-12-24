/**
 * P5-3 · Talep Radar boşluk (supabase/pending/20270517000001_demand_radar_gap.sql) — yetki, gizlilik ve doğruluk.
 *
 * Beklenen değerler aşağıdaki sentetik veri setinden ELLE hesaplanmıştır (her grubun yanındaki açıklama); test, üretim
 * fonksiyonunun mantığını tekrar ETMEZ. Tek eşleştirme kuralı KARAYS Match'tir: elle hesap kuralla çelişirse kural esastır
 * (TG-05 beklentiyi kuralın kendi çıktısıyla ayrıca karşılaştırır). Veri psql ile (tetikleyiciler kapalı) kurulur; fonksiyon
 * gerçek kullanıcı oturumuyla (RLS) çağrılır. Yalnız yerel veritabanı.
 *
 * Doğruluk (plan TD-09 / TD-11 karşılığı; Ankara benzeri test ili C, ilçeler D1 D2 D3, D1 içinde N1 N2; satılık konut TRY)
 *   TG-01  üst kartlar (M-14a): etkin 23, hiçbir ilanla tam eşleşmeyen 15; il süzgecinde 22 / 15 (konum fark etmez hariç)
 *   TG-02  bölgeler (M-14b/c): il düzeyi; ilçe düzeyi D1 11/5 "İlan var, kriterlere uyan yok", D3 5/5 "Portföyde ilan yok",
 *          D2 6/<5 (karşılanan 1 → ikincil bastırma); mahalle düzeyi N2 <5/<5
 *   TG-03  en çok aranan ilanlar (M-15): P1 6, P7 6 (eşitlikte yeni yayın önce), P3 1–4 (konum fark etmez müşteri dahil);
 *          taslak / silinmiş / eşleşmesiz ilan yok; ilçe süzgeci yalnız o ilçenin ilanları
 *   TG-04  yakın (±%10) eşleşme HİÇBİR sayıya girmez (OD-16): P2 yalnız yakın → listede yok, müşterileri karşılanmamış
 *   TG-05  karşılanan küme = KARAYS Match'in tam çiftleri (aynı oturum): müşteri ve ilan sayıları kuralın çıktısıyla aynı
 *   TG-06  kiralık ve satılık karışmaz; beklemede / süresi dolmuş değil, silinmiş müşteri sayılmaz
 * Yetki ve gizlilik (plan TR-11 karşılığı + yalıtım)
 *   TGR-01 dar süzgeç bastırılmış hücreyi açmaz (D2 ilçe süzgecinde de karşılanmamış bastırılır)
 *   TGR-02 danışman (own): yalnız kendi müşterileri (P1 5 / sahip 6); "mine" kapsamı; sahip "mine" boş
 *   TGR-03 başka ofis forbidden (iki yön); ziyaretçi (anon) çağıramaz; editör forbidden; rol düşürülünce red
 *   TGR-04 paket: Başlangıç + ofise özel analytics.demand → Radar çalışır, boşluk feature_unavailable (KARAYS Match);
 *          Kurumsal çalışır; askıdaki ofis subscription_suspended
 *   TGR-05 katalog: crm_radar_gap invoker (prosecdef = false), boş search_path, stable; anon / PUBLIC çalıştıramaz
 *   TGR-06 çıktıda müşteri / kriter kimliği, ad, iletişim, başlık, not ve kriter sayısı YOK (anahtar beyaz listesi)
 *   TGR-07 invalid_filter
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomBytes, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { drawWithout, scanText, uuidWithout } from '../support/leak-scan.mjs';
import { freePrefix } from '../support/org-prefix.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; Talep Radar boşluk testleri yalnızca yerel Supabase ile çalışır`);
}
if (dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) throw new Error('DB_URL yerel değil');
if (process.env.CI && !dbUrl) throw new Error('CI: DB_URL tanımlı değil (Talep Radar boşluk veri seti psql ile kurulur)');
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

const PHONE = '0555'; // örnek müşteri telefonlarının başı (TGR-06 bunu çıktıda arar)
/** İlan no: 'DGX-2026-' + sıra (4 hane) + koşu numarası */
const refNo = (seq, run) => `DGX-2026-${String(seq).padStart(4, '0')}${parseInt(run, 16) % 100000}`;
// Koşu numarası, ilk 500 ilan no'nun hiçbirinde PHONE oluşturmayacak biçimde seçilir (ör. sıra 0005 + 55123 → '000555123')
const RUN = drawWithout(
  () => randomBytes(3).toString('hex'),
  (run) => Array.from({ length: 500 }, (_, i) => refNo(i + 1, run)).some((x) => x.includes(PHONE)),
);
const PASSWORD = `Dg-${randomBytes(8).toString('hex')}-7a`;
const users = [];
const orgs = [];
let prev;
let n = 0;
let tax;
const CU = {}; // müşteri kimlikleri (gizlilik denetimi)
const CR = {}; // kriter kimlikleri
const PR = {}; // ilan kimlikleri
let O; // ana ofis (Profesyonel, danışman görünürlüğü own)

async function makeUser(label) {
  const email = `dg-${RUN}-${label}-${++n}@example.test`;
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
    .insert({ slug: `dgtest-${RUN}-${label}`, name: `Boşluk ${label}`, reference_prefix: await freePrefix(service, 'G'), status: 'active' })
    .select('id')
    .single();
  assert.ifError(org.error);
  orgs.push(org.data.id);
  assert.ifError((await service.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Boşluk ${label}` })).error);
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
const settings = async (patch) => assert.ifError((await service.from('platform_settings').update(patch).eq('id', true)).error);

function custSql(org, key, c = {}) {
  const id = randomUUID();
  CU[key] = id;
  return `insert into public.customers (id, organization_id, full_name, phone, assigned_to, deleted_at, created_at)
    values ('${id}', '${org}', 'Boşluk Gizli ${key}', '${PHONE} 88${String(++n).padStart(5, '0')}', ${q(c.who)}, ${c.deleted ? 'now()' : 'null'},
            '2026-09-01T10:00:00+03');`;
}

/** Kriter: oda / tür / m² / özellik belirtilmemiş (Match'te "unknown" — eşleşmeyi engellemez) */
function critSql(org, key, customer, c = {}) {
  const id = randomUUID();
  CR[key] = id;
  const locs = (c.locs ?? []).map((l) => `('${id}', '${org}', ${l.city}, ${q(l.d)}, ${q(l.nb)})`).join(', ');
  return `insert into public.search_criteria (id, organization_id, customer_id, title, listing_type, category, property_type_ids, location_any,
      budget_min, budget_max, currency, budget_any, m2_any, room_counts, required_feature_ids, preferred_feature_ids, valid_until, status, notes,
      source, created_at, updated_at)
    values ('${id}', '${org}', '${customer}', 'Gizli başlık ${key}', '${c.lt ?? 'sale'}', 'konut', null, ${c.locAny ? 'true' : 'false'},
      ${q(c.bmin)}, ${q(c.bmax)}, 'TRY', false, false, null, '{}', '{}', null, '${c.status ?? 'active'}', 'gizli not', 'panel',
      '2026-10-01T10:00:00+03', '2026-10-01T10:00:00+03');
    ${locs ? `insert into public.search_criteria_locations (criteria_id, organization_id, city_id, district_id, neighborhood_id) values ${locs};` : ''}`;
}

let refSeq = 0;
function propSql(org, key, p) {
  const id = uuidWithout(PHONE); // ilan kimliği çıktıda yer alır ve taranır
  PR[key] = id;
  return `insert into public.properties (id, organization_id, slug, title, reference_no, listing_type, category, property_type_id, status, price, currency,
      city_id, district_id, neighborhood_id, gross_m2, room_count, living_room_count, published_at, deleted_at)
    values ('${id}', '${org}', 'dg-${RUN}-${key.toLowerCase()}-${++refSeq}', 'Boşluk İlan ${key}', '${refNo(refSeq, RUN)}',
      '${p.lt ?? 'sale'}', 'konut', 1, '${p.status ?? 'published'}', ${p.price}, 'TRY', ${tax.city}, ${p.d}, ${q(p.nb ?? null)}, 120, 3, 1,
      ${q(p.at ?? '2026-12-01T10:00:00+03')}, ${p.deleted ? 'now()' : 'null'});`;
}

const gap = (client, org, filters = {}) => client.rpc('crm_radar_gap', { p_org: org, p_filters: { listing_type: 'sale', ...filters } });
const errText = (r) => (r.error ? `${r.error.message} ${r.error.hint ?? ''} ${r.error.code ?? ''}` : '');
const ok = (r) => {
  assert.ifError(r.error);
  return r.data;
};
const cnt = (customers) => ({ customers, suppressed: false });
const HID = { customers: null, suppressed: true };
const region = (d, id) => d.regions.find((r) => r.id === id);
const listingIds = (d) => d.listings.map((l) => l.id);

before(async () => {
  if (skip) return;
  const probe = await service.rpc('crm_radar_gap', { p_org: '00000000-0000-0000-0000-000000000000', p_filters: { listing_type: 'sale' } });
  if (probe.error && /PGRST202|42883|Could not find/.test(errText(probe))) {
    if (process.env.CI) throw new Error('CI: P5-3 bekleyen migration (demand_radar_gap) uygulanmamış');
    skip = 'crm_radar_gap bu veritabanında yok (supabase/pending)';
    return;
  }
  prev = (await service.from('platform_settings').select('enforce_feature_matrix, restricted_edit_lock, enforce_subscription_policy').eq('id', true).single())
    .data;
  await settings({ enforce_feature_matrix: true, restricted_edit_lock: false, enforce_subscription_policy: false });
  const t = (
    await psqlSql(`select d1.city_id, d1.id, d2.id, d3.id, nb.id, nb2.id
      from public.districts d1 join public.districts d2 on d2.city_id = d1.city_id and d2.id <> d1.id
      join public.districts d3 on d3.city_id = d1.city_id and d3.id not in (d1.id, d2.id)
      join public.neighborhoods nb on nb.district_id = d1.id join public.neighborhoods nb2 on nb2.district_id = d1.id and nb2.id <> nb.id
     order by d1.id, d2.id, d3.id, nb.id, nb2.id limit 1`)
  ).split('|');
  tax = { city: Number(t[0]), d1: Number(t[1]), d2: Number(t[2]), d3: Number(t[3]), nb1: Number(t[4]), nb2: Number(t[5]) };
  O = await makeOrg('main', { owner: 'owner', a: 'agent', e: 'editor' });
  const { a } = O.u;
  const D1 = { city: tax.city, d: tax.d1 };
  const D2 = { city: tax.city, d: tax.d2 };
  const D3 = { city: tax.city, d: tax.d3 };
  const N2 = { city: tax.city, d: tax.d1, nb: tax.nb2 };
  const keys = Array.from({ length: 26 }, (_, i) => `C${String(i + 1).padStart(2, '0')}`);
  // Danışman a (own): C01–C05, C07, C23 · diğerleri sorumlusuz
  const who = (k) => (['C01', 'C02', 'C03', 'C04', 'C05', 'C07', 'C23'].includes(k) ? a.id : null);
  const custs = keys.map((k) => custSql(O.id, k, { who: who(k), deleted: k === 'C26' })).join('\n');
  const crits = [
    // A · C01–C06: D1, üst 3.200.000 → P1 (3,0 M) ve P7 (3,1 M) TAM; P2 (5,0 M > 3,52 M) yok
    ...['C01', 'C02', 'C03', 'C04', 'C05', 'C06'].map((k) => critSql(O.id, k, CU[k], { locs: [D1], bmax: 3200000 })),
    // B · C07–C08: N2, üst 4.000.000 → P2 (5,0 M > 4,4 M) yok; P1 / P7 N1'de → karşılanmamış
    ...['C07', 'C08'].map((k) => critSql(O.id, k, CU[k], { locs: [N2], bmax: 4000000 })),
    // C · C09–C11: D1, 4.000.000–4.700.000 → P2 (5,0 M ≤ 5,17 M) yalnız YAKIN; P1 / P7 (< 3,6 M) yok → karşılanmamış (OD-16)
    ...['C09', 'C10', 'C11'].map((k) => critSql(O.id, k, CU[k], { locs: [D1], bmin: 4000000, bmax: 4700000 })),
    // D · C12–C16: D2, üst 1.500.000 → P3 (2,0 M > 1,65 M) yok → karşılanmamış, D2'de arz var
    ...['C12', 'C13', 'C14', 'C15', 'C16'].map((k) => critSql(O.id, k, CU[k], { locs: [D2], bmax: 1500000 })),
    // E · C17–C21: D3, üst 9.000.000 → D3'te ilan yok → karşılanmamış, "Portföyde ilan yok"
    ...['C17', 'C18', 'C19', 'C20', 'C21'].map((k) => critSql(O.id, k, CU[k], { locs: [D3], bmax: 9000000 })),
    // C22: konum fark etmez, üst 2.100.000 → P3 (2,0 M) TAM
    critSql(O.id, 'C22', CU.C22, { locAny: true, bmax: 2100000 }),
    // C23: D2, üst 2.000.000 → P3 (2,0 M; sınır dahil) TAM
    critSql(O.id, 'C23', CU.C23, { locs: [D2], bmax: 2000000 }),
    // Sayılmaz: C24 kiralık (P6 ile tam) · C25 beklemede (P1'e uyardı) · C26 silinmiş müşteri (P1'e uyardı)
    critSql(O.id, 'C24', CU.C24, { locs: [D1], lt: 'rent', bmax: 40000 }),
    critSql(O.id, 'C25', CU.C25, { locs: [D1], bmax: 3200000, status: 'on_hold' }),
    critSql(O.id, 'C26', CU.C26, { locs: [D1], bmax: 3200000 }),
  ].join('\n');
  // İlanlar: P1 D1/N1 3,0 M (05.12) · P7 D1/N1 3,1 M (01.12) · P2 D1/N2 5,0 M · P3 D2 2,0 M · P4 D1 taslak · P5 D1 silinmiş · P6 D1 kiralık 30.000
  const props = [
    propSql(O.id, 'P1', { d: tax.d1, nb: tax.nb1, price: 3000000, at: '2026-12-05T10:00:00+03' }),
    propSql(O.id, 'P7', { d: tax.d1, nb: tax.nb1, price: 3100000, at: '2026-12-01T10:00:00+03' }),
    propSql(O.id, 'P2', { d: tax.d1, nb: tax.nb2, price: 5000000 }),
    propSql(O.id, 'P3', { d: tax.d2, price: 2000000 }),
    propSql(O.id, 'P4', { d: tax.d1, nb: tax.nb1, price: 3000000, status: 'draft' }),
    propSql(O.id, 'P5', { d: tax.d1, nb: tax.nb1, price: 3000000, deleted: true }),
    propSql(O.id, 'P6', { d: tax.d1, lt: 'rent', price: 30000 }),
  ].join('\n');
  await psqlSql(`begin; set local session_replication_role = replica;
    ${custs}
    ${crits}
    ${props}
    commit;`);
});

after(async () => {
  if (missing) return;
  if (prev) await settings(prev);
  for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

describe('TG Talep Radar boşluk doğruluğu', () => {
  test('TG-01 üst kartlar (M-14a)', async (t) => {
    if (skip) return t.skip(skip);
    const d = ok(await gap(O.u.owner.client, O.id));
    // Etkin: C01–C23 = 23 · tam eşleşen: A (6) + C22 + C23 = 8 · karşılanmamış 15 (B 2 + C 3 + D 5 + E 5); {15, 8} görünür
    assert.deepEqual(d.totals, { active: cnt(23), unmet: cnt(15) });
    assert.equal(d.meta.level, 'city');
    assert.equal(d.meta.match, 'exact');
    assert.equal(d.meta.k, 5);
    assert.equal(d.meta.scope, 'office');
    assert.equal(d.meta.path, 'full');
    assert.equal(d.meta.listing_limit, 50);
    // İl süzgeci: konum fark etmez C22 bölgesel kümede değil → 22; tam eşleşen A + C23 = 7 → 15
    const c = ok(await gap(O.u.owner.client, O.id, { city_id: tax.city }));
    assert.deepEqual(c.totals, { active: cnt(22), unmet: cnt(15) });
  });

  test('TG-02 bölgeler (M-14b/c) ve ikincil bastırma', async (t) => {
    if (skip) return t.skip(skip);
    const city = ok(await gap(O.u.owner.client, O.id));
    // İl düzeyi: talep 22 (C22 hariç), il içindeki ilanla tam eşleşen 7 → 15; arz P1, P7, P2, P3 = 4
    assert.deepEqual(
      city.regions.filter((r) => r.id === tax.city),
      [{ id: tax.city, name: city.regions[0].name, demand: cnt(22), unmet: cnt(15), supply: 4, no_supply: false, reason: 'no_match' }],
    );
    const d = ok(await gap(O.u.owner.client, O.id, { city_id: tax.city }));
    assert.equal(d.meta.level, 'district');
    // D1: A 6 + B 2 (N2 satırı ilçe düzeyinde D1) + C 3 = 11; D1 ilanıyla tam: A 6 → 5; arz P1, P7, P2
    assert.deepEqual(region(d, tax.d1), { ...region(d, tax.d1), demand: cnt(11), unmet: cnt(5), supply: 3, no_supply: false, reason: 'no_match' });
    // D3: E 5, arz 0 → "Portföyde ilan yok"
    assert.deepEqual(region(d, tax.d3), { ...region(d, tax.d3), demand: cnt(5), unmet: cnt(5), supply: 0, no_supply: true, reason: 'no_supply' });
    // D2: D 5 + C23 = 6; karşılanan C23 (1 → bastırılır) → bölüntü {5, 1}: karşılanmamış da gizlenir (talepten çıkarılamasın)
    assert.deepEqual(region(d, tax.d2), { ...region(d, tax.d2), demand: cnt(6), unmet: HID, supply: 1, no_supply: false, reason: 'no_match' });
    assert.equal(d.regions.length, 3, 'yalnız talebi olan bölgeler');
    // Sıra: görünür karşılanmamış (azalan) önce, bastırılmış sonda (sayıya göre dizilmez)
    assert.equal(d.regions.at(-1).id, tax.d2);
    assert.deepEqual(new Set(d.regions.slice(0, 2).map((r) => r.id)), new Set([tax.d1, tax.d3]));
    // Mahalle düzeyi (D1): yalnız N2 (B 2) → talep ve karşılanmamış < 5; N1'de talep satırı yok (A ilçe düzeyinde)
    const nb = ok(await gap(O.u.owner.client, O.id, { city_id: tax.city, district_id: tax.d1 }));
    assert.equal(nb.meta.level, 'neighborhood');
    assert.deepEqual(nb.regions, [{ id: tax.nb2, name: nb.regions[0].name, demand: HID, unmet: HID, supply: 1, no_supply: false, reason: 'no_match' }]);
    // İlçe süzgeci (D1) üst kartı: A 6 + B 2 + C 3 = 11; tam eşleşen A → 5
    assert.deepEqual(nb.totals, { active: cnt(11), unmet: cnt(5) });
  });

  test('TG-03 en çok aranan ilanlar (M-15)', async (t) => {
    if (skip) return t.skip(skip);
    const d = ok(await gap(O.u.owner.client, O.id));
    // P1 6 (A) ve P7 6 (A): eşitlikte yeni yayın (P1, 05.12) önce · P3: C22 (konum fark etmez) + C23 = 2 → "1–4"
    assert.deepEqual(listingIds(d), [PR.P1, PR.P7, PR.P3]);
    assert.deepEqual(
      d.listings.map((l) => l.customers),
      [cnt(6), cnt(6), HID],
    );
    const p1 = d.listings[0];
    assert.equal(p1.title, 'Boşluk İlan P1');
    assert.match(p1.reference_no, /^DGX-2026-/);
    assert.ok(p1.district && p1.neighborhood && p1.city, 'yer adları');
    for (const k of ['P2', 'P4', 'P5', 'P6']) assert.ok(!listingIds(d).includes(PR[k]), `${k} listede yok`);
    // İlçe süzgeci: yalnız o ilçenin ilanları (D2 → P3; konum fark etmez C22 dahil → 2 → bastırılır)
    const d2 = ok(await gap(O.u.owner.client, O.id, { city_id: tax.city, district_id: tax.d2 }));
    assert.deepEqual(listingIds(d2), [PR.P3]);
    assert.deepEqual(d2.listings[0].customers, HID);
    const d1 = ok(await gap(O.u.owner.client, O.id, { city_id: tax.city, district_id: tax.d1 }));
    assert.deepEqual(listingIds(d1), [PR.P1, PR.P7]);
  });

  test('TG-04 yakın (±%10) eşleşme hiçbir sayıya girmez', async (t) => {
    if (skip) return t.skip(skip);
    // Kural P2 için C09–C11'i YAKIN döndürür (tam yok)
    const m = ok(await O.u.owner.client.rpc('crm_match_for_property', { p_property: PR.P2, p_include_near: true }));
    assert.equal(m.exact_count, 0);
    assert.deepEqual(new Set(m.matches.map((x) => x.criteria_id)), new Set([CR.C09, CR.C10, CR.C11]));
    assert.ok(m.matches.every((x) => x.kind === 'near'));
    const d = ok(await gap(O.u.owner.client, O.id, { city_id: tax.city }));
    assert.ok(!listingIds(d).includes(PR.P2), 'yalnız yakın eşleşen ilan listede yok');
    // Yakın sayılsaydı D1 karşılanmamış 2 (bastırılmış) olurdu; 5 olmalı
    assert.deepEqual(region(d, tax.d1).unmet, cnt(5));
  });

  test('TG-05 karşılanan küme = KARAYS Match tam çiftleri (kural esastır)', async (t) => {
    if (skip) return t.skip(skip);
    const pairs = ok(await O.u.owner.client.rpc('_crm_match_pairs', { p_org: O.id, p_criteria: null, p_property: null }));
    const saleCrit = new Set(
      [
        'C01',
        'C02',
        'C03',
        'C04',
        'C05',
        'C06',
        'C07',
        'C08',
        'C09',
        'C10',
        'C11',
        'C12',
        'C13',
        'C14',
        'C15',
        'C16',
        'C17',
        'C18',
        'C19',
        'C20',
        'C21',
        'C22',
        'C23',
      ].map((k) => CR[k]),
    );
    const exact = pairs.filter((p) => p.kind === 'exact' && saleCrit.has(p.criteria_id));
    const met = new Set(exact.map((p) => p.customer_id));
    const d = ok(await gap(O.u.owner.client, O.id));
    assert.equal(met.size, 8, 'elle hesap: A 6 + C22 + C23');
    assert.equal(d.totals.active.customers - d.totals.unmet.customers, met.size);
    const per = (pid) => new Set(exact.filter((p) => p.property_id === pid).map((p) => p.customer_id)).size;
    assert.deepEqual([per(PR.P1), per(PR.P7), per(PR.P3), per(PR.P2)], [6, 6, 2, 0]);
  });

  test('TG-06 kiralık ayrı; beklemede ve silinmiş müşteri sayılmaz', async (t) => {
    if (skip) return t.skip(skip);
    const r = ok(await gap(O.u.owner.client, O.id, { listing_type: 'rent' }));
    // Kiralık: yalnız C24 (P6 ile tam) → etkin 1 (bastırılır); karşılanmamış 0; P6 1 → "1–4"
    assert.deepEqual(r.totals, { active: HID, unmet: cnt(0) });
    assert.deepEqual(listingIds(r), [PR.P6]);
    assert.deepEqual(r.listings[0].customers, HID);
    // Satılık P1 sayısı 6: C25 (beklemede) ve C26 (silinmiş müşteri) P1'e uyardı ama sayılmaz
    const s = ok(await gap(O.u.owner.client, O.id));
    assert.deepEqual(s.listings[0], { ...s.listings[0], id: PR.P1, customers: cnt(6) });
  });
});

describe('TG-07 ön süzgeç yolu', () => {
  test('ön süzgeç (kriter başına Match) tam yolla AYNI sonucu verir (sahip ve danışman, her düzey)', async (t) => {
    if (skip) return t.skip(skip);
    // Aynı işlemde: önce gerçek fonksiyon (tam yol), sonra tam yol sınırı -1 olan kopyası (her zaman ön süzgeç); geri alınır
    const src = (await import('node:fs')).readFileSync(new URL('../../supabase/pending/20270517000001_demand_radar_gap.sql', import.meta.url), 'utf8');
    const fn = src.slice(src.indexOf('create or replace function public.crm_radar_gap'), src.indexOf('revoke all on function public.crm_radar_gap'));
    assert.match(fn, /v_full_cap bigint := \d+;/);
    assert.match(fn, /v_full_cap := \d+;/, 'own / own_pool sınırı');
    const forced = fn.replace(/v_full_cap bigint := \d+;/, 'v_full_cap bigint := -1;').replace(/v_full_cap := \d+;/, 'v_full_cap := -1;');
    const filters = [
      {},
      { city_id: tax.city },
      { city_id: tax.city, district_id: tax.d1 },
      { city_id: tax.city, district_id: tax.d2 },
      { listing_type: 'rent' },
      { scope: 'mine' },
    ].map((f) => JSON.stringify({ listing_type: 'sale', ...f }).replace(/'/g, "''"));
    for (const who of [O.u.owner, O.u.a]) {
      const calls = filters.map((f) => `select public.crm_radar_gap('${O.id}', '${f}')::text;`).join('\n');
      const out = (
        await psqlSql(`begin;
          select set_config('request.jwt.claims', '{"sub":"${who.id}","role":"authenticated","aal":"aal1"}', true) \\g /dev/null
          set local role authenticated;
          ${calls}
          reset role;
          ${forced}
          set local role authenticated;
          ${calls}
          rollback;`)
      )
        .split('\n')
        .filter((l) => l.startsWith('{'))
        .map((l) => JSON.parse(l));
      assert.equal(out.length, filters.length * 2);
      for (let i = 0; i < filters.length; i++) {
        const [full, pre] = [out[i], out[i + filters.length]];
        assert.equal(full.meta.path, 'full');
        assert.equal(pre.meta.path, 'prefilter');
        const norm = (o) => ({ ...o, meta: { ...o.meta, as_of: null, path: null } });
        assert.deepEqual(norm(pre), norm(full), `${filters[i]}`);
      }
    }
  });
});

describe('TGR Talep Radar boşluk yetki ve gizlilik', () => {
  test('TGR-01 dar süzgeç bastırılmış hücreyi açmaz', async (t) => {
    if (skip) return t.skip(skip);
    // D2 ilçe süzgeci: etkin D 5 + C23 = 6, tam eşleşen yalnız C23 (1) → {5, 1} → karşılanmamış bastırılır (il görünümündeki D2 ile aynı)
    const d = ok(await gap(O.u.owner.client, O.id, { city_id: tax.city, district_id: tax.d2 }));
    assert.deepEqual(d.totals, { active: cnt(6), unmet: HID });
    assert.deepEqual(d.regions, [], 'D2 mahalle satırı yok');
  });

  test('TGR-02 danışman (own) yalnız kendi müşterileri; mine kapsamı', async (t) => {
    if (skip) return t.skip(skip);
    const d = ok(await gap(O.u.a.client, O.id));
    // a: C01–C05, C07, C23 → etkin 7; tam eşleşen C01–C05 + C23 = 6; karşılanmamış 1 → bastırılır
    assert.deepEqual(d.totals, { active: cnt(7), unmet: HID });
    // P1 ve P7: yalnız C01–C05 → 5 (sahipte 6) · P3: C23 → "1–4" (C22 sorumlusuz, danışman görmez)
    assert.deepEqual(listingIds(d), [PR.P1, PR.P7, PR.P3]);
    assert.deepEqual(
      d.listings.map((l) => l.customers),
      [cnt(5), cnt(5), HID],
    );
    const dd = ok(await gap(O.u.a.client, O.id, { city_id: tax.city }));
    // D1: C01–C05 + C07 = 6, karşılanan 5, karşılanmamış 1 → bastırılır · D2: C23 → talep < 5, karşılanmamış 0
    assert.deepEqual([region(dd, tax.d1).demand, region(dd, tax.d1).unmet], [cnt(6), HID]);
    assert.deepEqual([region(dd, tax.d2).demand, region(dd, tax.d2).unmet, region(dd, tax.d2).reason], [HID, cnt(0), null]);
    assert.equal(region(dd, tax.d3), undefined, 'danışmanın D3 müşterisi yok');
    const mine = ok(await gap(O.u.a.client, O.id, { scope: 'mine' }));
    assert.equal(mine.meta.scope, 'mine');
    assert.deepEqual(mine.totals, d.totals);
    const ownerMine = ok(await gap(O.u.owner.client, O.id, { scope: 'mine' }));
    assert.deepEqual(ownerMine.totals, { active: cnt(0), unmet: cnt(0) }, 'sahibe atanmış müşteri yok');
    assert.deepEqual(ownerMine.listings, []);
  });

  test('TGR-03 başka ofis, ziyaretçi, editör, rol düşürme', async (t) => {
    if (skip) return t.skip(skip);
    const other = await makeOrg('other', { owner: 'owner', m: 'agent' });
    assert.match(errText(await gap(other.u.owner.client, O.id)), /forbidden/);
    assert.match(errText(await gap(O.u.owner.client, other.id)), /forbidden/);
    const a = await gap(anon, O.id);
    assert.ok(a.error, 'ziyaretçi');
    assert.equal(a.data, null);
    assert.match(errText(await gap(O.u.e.client, O.id)), /forbidden/, 'editör: leads.read / analytics.read yok');
    assert.ifError((await gap(other.u.m.client, other.id)).error);
    assert.ifError((await service.from('organization_members').update({ role: 'editor' }).eq('organization_id', other.id).eq('user_id', other.u.m.id)).error);
    assert.match(errText(await gap(other.u.m.client, other.id)), /forbidden/);
  });

  test('TGR-04 paketler ve askı', async (t) => {
    if (skip) return t.skip(skip);
    const basic = await makeOrg('basic', { owner: 'owner' }, 'baslangic');
    assert.match(errText(await gap(basic.u.owner.client, basic.id)), /feature_unavailable/);
    // Ofise özel analytics.demand hakkı: Radar açılır, boşluk KARAYS Match (match.core) ister
    assert.ifError(
      (await service.from('org_feature_grants').insert({ organization_id: basic.id, feature_key: 'analytics.demand', enabled: true, reason: 'p53-test' }))
        .error,
    );
    assert.ifError((await basic.u.owner.client.rpc('crm_radar', { p_org: basic.id, p_filters: { listing_type: 'sale' } })).error, 'Radar açık');
    const g = await gap(basic.u.owner.client, basic.id);
    assert.match(errText(g), /feature_unavailable/);
    assert.match(errText(g), /KARAYS Match/);
    const corp = await makeOrg('corp', { owner: 'owner' }, 'kurumsal');
    assert.deepEqual(ok(await gap(corp.u.owner.client, corp.id)).totals, { active: cnt(0), unmet: cnt(0) });
    const x = await makeOrg('sub', { owner: 'owner' });
    await settings({ enforce_subscription_policy: true, restricted_edit_lock: true });
    try {
      assert.ifError(
        (
          await service
            .from('subscriptions')
            .update({ status: 'expired', renewal_at: new Date(Date.now() - 60 * 86_400_000).toISOString() })
            .eq('organization_id', x.id)
        ).error,
      );
      assert.match(errText(await gap(x.u.owner.client, x.id)), /subscription_suspended/);
    } finally {
      await settings({ enforce_subscription_policy: false, restricted_edit_lock: false });
    }
  });

  test('TGR-05 katalog: invoker, boş search_path, ziyaretçi / PUBLIC yetkisi yok', async (t) => {
    if (skip) return t.skip(skip);
    const row = (
      await psqlSql(`select p.prosecdef || '|' || coalesce(array_to_string(p.proconfig, ','), '') || '|' || p.provolatile::text || '|'
               || has_function_privilege('anon', p.oid, 'execute') || '|' || has_function_privilege('authenticated', p.oid, 'execute') || '|'
               || coalesce((select bool_or(a.grantee = 0) from aclexplode(p.proacl) a), false)
          from pg_proc p where p.oid = to_regprocedure('public.crm_radar_gap(uuid,jsonb)')`)
    ).split('|');
    assert.deepEqual(row, ['false', 'search_path=""', 's', 'false', 'true', 'false']);
    // Match kapısı fonksiyon sahibi (postgres) çağırınca atlanır: boşluk invoker olduğu için istemci oturumunda kapı uygulanır
    const src = await psqlSql(`select prosrc from pg_proc where oid = to_regprocedure('public.crm_radar_gap(uuid,jsonb)')`);
    assert.match(src, /perform public\._crm_radar_gate\(p_org\);\s*perform public\._crm_match_gate\(p_org\);/);
    assert.match(src, /kind = 'exact'/);
  });

  test('TGR-06 çıktıda kişi verisi ve kriter sayısı yok', async (t) => {
    if (skip) return t.skip(skip);
    const outs = [
      ok(await gap(O.u.owner.client, O.id)),
      ok(await gap(O.u.owner.client, O.id, { city_id: tax.city })),
      ok(await gap(O.u.owner.client, O.id, { city_id: tax.city, district_id: tax.d1 })),
      ok(await gap(O.u.a.client, O.id)),
      ok(await gap(O.u.owner.client, O.id, { listing_type: 'rent' })),
    ];
    const allowed = new Set([
      'meta',
      'as_of',
      'today',
      'scope',
      'k',
      'level',
      'match',
      'path',
      'listing_limit',
      'filters',
      'listing_type',
      'category',
      'city_id',
      'district_id',
      'totals',
      'active',
      'unmet',
      'customers',
      'suppressed',
      'regions',
      'id',
      'name',
      'demand',
      'supply',
      'no_supply',
      'reason',
      'listings',
      'title',
      'reference_no',
      'city',
      'district',
      'neighborhood',
      'published_at',
    ]);
    const walk = (v) => {
      if (Array.isArray(v)) return v.forEach(walk);
      if (!v || typeof v !== 'object') return;
      for (const [k, x] of Object.entries(v)) {
        assert.ok(allowed.has(k), `beklenmeyen anahtar: ${k}`);
        walk(x);
      }
    };
    const props = new Set(Object.values(PR));
    const LEAK = new RegExp(`Boşluk Gizli|Gizli başlık|gizli not|${PHONE}`);
    const TIME_KEYS = ['as_of', 'published_at'];
    const scan = (o) => scanText(o, TIME_KEYS);
    for (const o of outs) {
      walk(o);
      const s = scan(o);
      for (const id of [...Object.values(CU), ...Object.values(CR)]) assert.ok(!s.includes(id), 'müşteri / kriter kimliği yok');
      assert.doesNotMatch(s, LEAK);
      for (const l of o.listings) assert.ok(props.has(l.id), 'listing id = ilan kimliği');
    }

    // Kanıt 1: içinde 0555 geçen geçerli saat damgası yanlış alarm vermez (bütün tarih alanlarında, gerçek çıktı üzerinde)
    const real = outs.find((o) => o.listings.length > 0);
    assert.ok(real, 'ilan içeren çıktı var');
    const at = '2026-12-24T10:26:02.055572+00:00';
    const clash = { ...real, meta: { ...real.meta, as_of: at }, listings: real.listings.map((l) => ({ ...l, published_at: at })) };
    assert.match(JSON.stringify(clash), LEAK, 'eski tarama burada düşüyordu');
    assert.doesNotMatch(scan(clash), LEAK);
    // Kanıt 2: tarih dışındaki HER alana konan sahte numara yakalanır; tarih alanına yazılan numara da kabul edilmez
    const paths = [];
    const collect = (v, path) => {
      if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) collect(x, [...path, k]);
      else paths.push(path);
    };
    collect(real, []);
    let dates = 0;
    for (const path of paths) {
      const fake = structuredClone(real);
      const last = path.at(-1);
      path.slice(0, -1).reduce((v, k) => v[k], fake)[last] = '0555 000 00 00';
      if (TIME_KEYS.includes(last)) {
        dates += 1;
        assert.throws(() => scan(fake), /ISO saat damgası değil/, path.join('.'));
      } else assert.match(scan(fake), LEAK, path.join('.'));
    }
    assert.equal(dates, 1 + real.listings.length, 'taramanın dışında yalnız as_of ve ilanların published_at alanı kalır');
  });

  test('TGR-07 invalid_filter', async (t) => {
    if (skip) return t.skip(skip);
    assert.match(errText(await gap(O.u.owner.client, O.id, { customer_id: CU.C01 })), /invalid_filter/);
    assert.match(errText(await O.u.owner.client.rpc('crm_radar_gap', { p_org: O.id, p_filters: {} })), /invalid_filter/);
    assert.match(errText(await gap(O.u.owner.client, O.id, { district_id: 999999999 })), /invalid_filter/);
  });
});
