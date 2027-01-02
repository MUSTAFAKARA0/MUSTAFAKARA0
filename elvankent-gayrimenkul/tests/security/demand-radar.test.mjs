/**
 * P5-1 · Talep Radar SQL çekirdeği (supabase/pending/20270510000001_demand_radar.sql) — yetki, gizlilik ve doğruluk.
 *
 * Beklenen değerler aşağıdaki sentetik veri setinden ELLE hesaplanmıştır (her satırın yanındaki açıklama); test, üretim
 * fonksiyonunun mantığını tekrar ETMEZ. Veri seti psql ile (tetikleyiciler kapalı, tam zaman damgalarıyla) kurulur; fonksiyonlar
 * gerçek kullanıcı oturumuyla (RLS) çağrılır. Yalnız yerel veritabanı.
 *
 * Yetki ve gizlilik
 *   TR-01  Başlangıç paketi: feature_unavailable (iç küme fonksiyonu doğrudan çağrıldığında da)
 *   TR-02  Profesyonel ve Kurumsal çalışır
 *   TR-03  başka ofis: forbidden (iki yön); ziyaretçi (anon) çağıramaz
 *   TR-04  danışman: own yalnız kendi müşterileri, own_pool + sorumlusuz, all ofis; 'mine' kapsamı
 *   TR-05  izleyici: own boş, all ofis; editör (leads.read / analytics.read yok) forbidden
 *   TR-06  rol düşürülünce / üyelik kapatılınca bir sonraki çağrı reddedilir
 *   TR-07  kısıtlı abonelik okur; askıdaki ofis subscription_suspended (iki fonksiyon, iç fonksiyon)
 *   TR-08  katalog: bütün Radar fonksiyonları invoker (prosecdef = false), boş search_path; anon / PUBLIC çalıştıramaz
 *   TR-09  çıktı anahtar beyaz listesi: müşteri / kriter kimliği, ad, iletişim, başlık, not HİÇBİR düzeyde yok
 *   TR-10  invalid_filter / invalid_range
 *   TR-11  üst kart da k-anonim: bastırılmış bölge hücresi dar süzgeçle (ilçe) üst karttan okunamaz; eğilimde tek gün toplamı
 *          da bastırılır (gizlilik incelemesi H1; OD-4 "üst kartlar her zaman gösterilir" geçersiz)
 *   TR-12  bütçe istatistiği: tek müşterinin 5 kriteri → medyan / %90 yok; medyan ≥ 5, %90 ≥ 10 tekil müşteri; n yok (H2)
 *   TR-13  ikincil bastırma: bölüntüde tek bastırılmış hücre varsa en küçük görünür hücre de bastırılır (M1)
 *   TR-14  eğilim indeksi var ve pencere sorgusu indeksi kullanır (M2)
 * Doğruluk (Ankara = test ili; D1, D2 ilçe; N1, N2 D1'in mahalleleri; aksi yazılmadıkça satılık konut TRY)
 *   TD-01  üst kartlar: etkin müşteri 18, etkin kriter 19, beklemede 1 (bastırılır)
 *   TD-02  il görünümü: Ankara 16; fark etmez < 5; belirtilmemiş < 5
 *   TD-03  ilçe görünümü: D1 10 müşteri / 11 kriter, D2 5 / 5, il geneli < 5
 *   TD-04  mahalle görünümü (D1): N1 < 5, N2 < 5, ilçe geneli 8
 *   TD-05  D1 bütçe bantları: [2M,4M) 6, [4M,6M) < 5, [6M,10M) < 5; USD "diğer para birimleri: yetersiz veri"
 *   TD-06  D1 TRY bütçe üst sınırı: medyan 3.000.000; %90 YOK (10 kriter ama 9 tekil müşteri < 10 — H2); ofis geneli %90 5.000.000
 *   TD-07  D1 oda: 3 → 8, 2 → < 5, belirtilmemiş < 5
 *   TD-08  arz: D1 2, D2 0 → "Portföyde ilan yok"; talep / arz D1 10 / 2
 *   TD-10  etkin küme = KARAYS Match'in gördüğü küme (aynı oturum, aynı ofis)
 *   TD-12  eğilim gün sınırı (İstanbul) ve kriterin 1. sürüm konumu
 *   TD-13  karşılanan / iptal: kriter başına son olay; anonimleştirme iptali ve as_of sonrası olay sayılmaz; silinmiş müşteri
 *          eğilimde de sayılmaz (M3)
 *   TD-14  danışman own: D1 < 5, D2 < 5, üst kart 4 → artık bastırılır (TR-11; plan beklentisi gizlilik kararıyla değişti)
 *   TD-15  üst kart tutarlılığı (görünümler arası)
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
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; Talep Radar testleri yalnızca yerel Supabase ile çalışır`);
}
if (dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) throw new Error('DB_URL yerel değil');
if (process.env.CI && !dbUrl) throw new Error('CI: DB_URL tanımlı değil (Talep Radar veri seti psql ile kurulur)');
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
const PASSWORD = `Dr-${randomBytes(8).toString('hex')}-7a`;
const users = [];
const orgs = [];
let prev;
let n = 0;
let tax; // il / ilçe / mahalle
const CU = {}; // müşteri kimlikleri (gizlilik denetimi için)
const CR = {}; // kriter kimlikleri
let O; // ana ofis (Profesyonel)

async function makeUser(label) {
  const email = `dr-${RUN}-${label}-${++n}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id: data.user.id, client };
}

async function makeOrg(label, roles, plan = 'profesyonel', scope = 'all') {
  const org = await service
    .from('organizations')
    .insert({ slug: `drtest-${RUN}-${label}`, name: `Radar ${label}`, reference_prefix: await freePrefix(service, 'R'), status: 'active' })
    .select('id')
    .single();
  assert.ifError(org.error);
  orgs.push(org.data.id);
  assert.ifError((await service.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Radar ${label}` })).error);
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
const arr = (a, t) => (a === null || a === undefined ? 'null' : `'{${a.join(',')}}'::${t}[]`);
const settings = async (patch) => assert.ifError((await service.from('platform_settings').update(patch).eq('id', true)).error);
const setScope = async (org, scope) => assert.ifError((await service.from('crm_settings').update({ agent_scope: scope }).eq('organization_id', org)).error);

/** Müşteri: psql (tetikleyiciler kapalı) */
function custSql(org, key, c = {}) {
  const id = randomUUID();
  CU[key] = id;
  return `insert into public.customers (id, organization_id, full_name, phone, assigned_to, anonymized_at, deleted_at, merged_into, created_at)
    values ('${id}', '${org}', 'Radar Gizli ${key}', '0555 66${String(++n).padStart(5, '0')}', ${q(c.who)}, ${c.anon ? 'now()' : 'null'},
            ${c.deleted ? 'now()' : 'null'}, ${q(c.merged)}, '2026-09-01T10:00:00+03');`;
}

/** Kriter + konumlar. until: SQL ifadesi (ör. "public.crm_local_date(now()) - 1") */
function critSql(org, key, customer, c = {}) {
  const id = randomUUID();
  CR[key] = id;
  const locs = (c.locs ?? []).map((l) => `('${id}', '${org}', ${l.city}, ${q(l.d)}, ${q(l.nb)})`).join(', ');
  return `insert into public.search_criteria (id, organization_id, customer_id, title, listing_type, category, property_type_ids, location_any,
      budget_min, budget_max, currency, budget_any, m2_min, m2_max, m2_any, room_counts, required_feature_ids, preferred_feature_ids,
      valid_until, status, notes, source, created_at, updated_at)
    values ('${id}', '${org}', '${customer}', 'Gizli başlık ${key}', '${c.lt ?? 'sale'}', ${c.cat === undefined ? "'konut'" : q(c.cat)},
      ${arr(c.types, 'integer')}, ${c.locAny ? 'true' : 'false'}, ${q(c.bmin)}, ${q(c.bmax)}, '${c.cur ?? 'TRY'}', ${c.bAny ? 'true' : 'false'},
      ${q(c.mmin)}, ${q(c.mmax)}, false, ${arr(c.rooms, 'smallint')}, '{${(c.req ?? []).join(',')}}', '{}', ${c.until ?? 'null'},
      '${c.status ?? 'active'}', 'gizli not', '${c.src ?? 'panel'}', ${q(c.at ?? '2026-10-01T10:00:00+03')}, ${q(c.at ?? '2026-10-01T10:00:00+03')});
    ${locs ? `insert into public.search_criteria_locations (criteria_id, organization_id, city_id, district_id, neighborhood_id) values ${locs};` : ''}`;
}

let refSeq = 0;
function propSql(org, key, p) {
  const id = randomUUID();
  return `insert into public.properties (id, organization_id, slug, title, reference_no, listing_type, category, property_type_id, status, price, currency,
      city_id, district_id, neighborhood_id, gross_m2, room_count, living_room_count, published_at, deleted_at)
    values ('${id}', '${org}', 'dr-${RUN}-${key.toLowerCase()}-${++refSeq}', 'Radar ${key}', 'DRX-2026-${String(refSeq).padStart(4, '0')}${parseInt(RUN, 16) % 100000}',
      '${p.lt ?? 'sale'}', 'konut', 1, '${p.status ?? 'published'}', ${q(p.price ?? 1000000)}, 'TRY', ${tax.city}, ${q(p.d === undefined ? tax.d1 : p.d)},
      ${q(p.nb ?? null)}, 100, ${q(p.rooms ?? 3)}, 1, '2026-12-01T10:00:00+03', ${p.deleted ? 'now()' : 'null'}) returning id;`;
}

const radar = (client, org, filters = {}) => client.rpc('crm_radar', { p_org: org, p_filters: { listing_type: 'sale', ...filters } });
const trend = (client, org, extra = {}) =>
  client.rpc('crm_radar_trend', {
    p_org: org,
    p_from: extra.from ?? '2026-09-01',
    p_to: extra.to ?? '2026-12-10',
    p_as_of: extra.asOf ?? '2026-12-10T12:00:00+03:00',
    p_filters: { listing_type: 'sale', ...(extra.filters ?? {}) },
  });
const errText = (r) => (r.error ? `${r.error.message} ${r.error.hint ?? ''} ${r.error.code ?? ''}` : '');
const ok = (r) => {
  assert.ifError(r.error);
  return r.data;
};
const cell = (customers, criteria = customers) => ({ customers, criteria, suppressed: false });
const HIDDEN = { customers: null, criteria: null, suppressed: true };
const strip = (c) => ({ customers: c.customers, criteria: c.criteria, suppressed: c.suppressed });
const region = (d, id) => d.regions.find((r) => r.id === id);
// Bölüntü dışı hücreler (bölge, üst bölge, konum kovaları, tür / oda / özellik): yalnız müşteri sayısı (inceleme N1)
const cnt = (customers) => ({ customers, suppressed: false });
const HID = { customers: null, suppressed: true };
const stripC = (c) => ({ customers: c.customers, suppressed: c.suppressed });

before(async () => {
  if (skip) return;
  const probe = await service.rpc('crm_radar', { p_org: '00000000-0000-0000-0000-000000000000', p_filters: { listing_type: 'sale' } });
  if (probe.error && /PGRST202|42883|Could not find/.test(errText(probe))) {
    if (process.env.CI) throw new Error('CI: P5-1 bekleyen migration (demand_radar) uygulanmamış');
    skip = 'crm_radar bu veritabanında yok (supabase/pending)';
    return;
  }
  prev = (await service.from('platform_settings').select('enforce_feature_matrix, restricted_edit_lock, enforce_subscription_policy').eq('id', true).single())
    .data;
  await settings({ enforce_feature_matrix: true, restricted_edit_lock: false, enforce_subscription_policy: false });
  const t = (
    await psqlSql(`select d1.city_id, d1.id, d2.id, nb.id, nb2.id, (select c.name from public.cities c where c.id = d1.city_id)
      from public.districts d1 join public.districts d2 on d2.city_id = d1.city_id and d2.id <> d1.id
      join public.neighborhoods nb on nb.district_id = d1.id join public.neighborhoods nb2 on nb2.district_id = d1.id and nb2.id <> nb.id
     order by d1.id, d2.id, nb.id, nb2.id limit 1`)
  ).split('|');
  tax = { city: Number(t[0]), d1: Number(t[1]), d2: Number(t[2]), nb1: Number(t[3]), nb2: Number(t[4]), cityName: t[5] };
  O = await makeOrg('main', { owner: 'owner', a: 'agent', b: 'agent', v: 'viewer', e: 'editor' });
  const { a, b } = O.u;
  const D1 = { city: tax.city, d: tax.d1 };
  const D2 = { city: tax.city, d: tax.d2 };
  const N1 = { city: tax.city, d: tax.d1, nb: tax.nb1 };
  const N2 = { city: tax.city, d: tax.d1, nb: tax.nb2 };
  const IL = { city: tax.city };
  const yesterday = 'public.crm_local_date(now()) - 1';
  // Sorumlular: a → K01–K03, K11 · sorumlusuz → K16, K17, K23 · b → diğerleri
  const who = (k) => (['K01', 'K02', 'K03', 'K11'].includes(k) ? a.id : ['K16', 'K17', 'K23'].includes(k) ? null : b.id);
  const keys = Array.from({ length: 23 }, (_, i) => `K${String(i + 1).padStart(2, '0')}`);
  const custs = keys.map((k) => custSql(O.id, k, { who: who(k), anon: k === 'K20', deleted: k === 'K21' })).join('\n');
  const crits = [
    // K01–K06: D1, üst 3.000.000, oda {3}, tür {daire}, zorunlu özellik {1}, m² en çok 120
    ...['K01', 'K02', 'K03', 'K04', 'K05', 'K06'].map((k) =>
      critSql(O.id, k, CU[k], { locs: [D1], bmax: 3000000, rooms: [3], types: [1], req: [1], mmax: 120 }),
    ),
    // K07, K08: N1, üst 5.000.000, oda {2,3}
    ...['K07', 'K08'].map((k) => critSql(O.id, k, CU[k], { locs: [N1], bmax: 5000000, rooms: [2, 3] })),
    // K09: iki kriter — K09a D1 üst 8.000.000, K09b N2 üst 4.000.000 (sınır → [4M,6M)); oda belirtilmemiş
    critSql(O.id, 'K09a', CU.K09, { locs: [D1], bmax: 8000000 }),
    critSql(O.id, 'K09b', CU.K09, { locs: [N2], bmax: 4000000 }),
    // K10: yalnız il; bütçe / oda yok
    critSql(O.id, 'K10', CU.K10, { locs: [IL] }),
    // K11–K15: D2, üst 2.000.000, oda {1}, kaynak web
    ...['K11', 'K12', 'K13', 'K14', 'K15'].map((k) => critSql(O.id, k, CU[k], { locs: [D2], bmax: 2000000, rooms: [1], src: 'web' })),
    // K16: konum fark etmez · K17: konum yok (belirtilmemiş)
    critSql(O.id, 'K16', CU.K16, { locAny: true }),
    critSql(O.id, 'K17', CU.K17, {}),
    // Etkin DEĞİL: K18 beklemede · K19 geçerlilik dün · K20 anonimleştirilmiş · K21 silinmiş müşteri · K22 kiralık
    critSql(O.id, 'K18', CU.K18, { locs: [D1], bmax: 3000000, status: 'on_hold' }),
    critSql(O.id, 'K19', CU.K19, { locs: [D1], bmax: 3000000, until: yesterday }),
    critSql(O.id, 'K20', CU.K20, { locs: [D1], bmax: 3000000 }),
    critSql(O.id, 'K21', CU.K21, { locs: [D1], bmax: 3000000 }),
    critSql(O.id, 'K22', CU.K22, { locs: [D1], lt: 'rent', bmax: 30000 }),
    // K23: D1, USD üst 200.000
    critSql(O.id, 'K23', CU.K23, { locs: [D1], bmax: 200000, cur: 'USD' }),
  ].join('\n');
  // İlanlar: P1 D1/N1 yayında · P2 D1/N2 yayında · P3 D2 kiralık yayında · P4 D1 taslak · P5 D1 yayında ama silinmiş
  const props = [
    propSql(O.id, 'P1', { nb: tax.nb1, price: 2900000, rooms: 3 }),
    propSql(O.id, 'P2', { nb: tax.nb2, price: 3500000, rooms: 2 }),
    propSql(O.id, 'P3', { lt: 'rent', d: tax.d2, price: 30000 }),
    propSql(O.id, 'P4', { status: 'draft' }),
    propSql(O.id, 'P5', { deleted: true }),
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

describe('TD Talep Radar doğruluğu', () => {
  test('TD-01 / TD-02 üst kartlar ve il görünümü', async (t) => {
    if (skip) return t.skip(skip);
    const d = ok(await radar(O.u.owner.client, O.id));
    // Etkin: K01–K17 + K23 = 18 müşteri; K09 iki kriter → 19. Beklemede K18. (K19–K22 etkin değil / kiralık)
    assert.deepEqual(d.totals, { ...cell(18, 19), on_hold: HIDDEN }, 'beklemede 1 müşteri → üst kart da bastırılır');
    assert.equal(d.meta.level, 'city');
    assert.equal(d.meta.k, 5);
    assert.equal(d.meta.scope, 'office');
    assert.equal(d.meta.filters.currency, 'TRY');
    assert.ok(d.meta.today && d.meta.as_of && d.meta.data_since);
    // Ankara: K01–K15 (K09 bir müşteri) + K23 = 16 müşteri; kriter 6 + 2 + 2 + 1 + 5 + 1 = 17. Arz P1, P2 → oran 16 / 2 = 8
    assert.equal(d.regions.length, 1);
    assert.deepEqual(d.regions[0], { id: tax.city, name: tax.cityName, ...cnt(16), supply: 2, demand_supply: 8, no_supply: false });
    assert.equal(d.upper, null, 'il görünümünde üst bölge yok');
    // K16 fark etmez, K17 belirtilmemiş → tek müşteri: bastırılır
    assert.deepEqual(d.buckets, { location_any: HID, location_unknown: HID });
  });

  test('TD-03 ilçe görünümü ve TD-08 arz', async (t) => {
    if (skip) return t.skip(skip);
    const d = ok(await radar(O.u.owner.client, O.id, { city_id: tax.city }));
    assert.equal(d.meta.level, 'district');
    // D1: K01–K06, K07, K08 (N1), K09 (a: D1, b: N2), K23 → 10 müşteri / 11 kriter. Arz P1, P2 (P3 kiralık, P4 taslak, P5 silinmiş) → 10 / 2 = 5
    assert.deepEqual(region(d, tax.d1), { id: tax.d1, name: region(d, tax.d1).name, ...cnt(10), supply: 2, demand_supply: 5, no_supply: false });
    // D2: K11–K15 → 5 / 5; satılık arz yok → "Portföyde ilan yok", oran yok
    assert.deepEqual(stripC(region(d, tax.d2)), cnt(5));
    assert.equal(region(d, tax.d2).supply, 0);
    assert.equal(region(d, tax.d2).no_supply, true);
    assert.equal(region(d, tax.d2).demand_supply, null);
    assert.equal(d.regions.length, 2);
    // İl geneli: K10 → 1 müşteri, bastırılır; üst bölge alt bölgelere dağıtılmaz
    assert.deepEqual(d.upper, { level: 'city', id: tax.city, name: tax.cityName, supply_unspecified: 0, ...HID });
    // Sıra: bastırılmamış önce, müşteri sayısına göre
    assert.deepEqual(
      d.regions.map((r) => r.id),
      [tax.d1, tax.d2],
    );
    // Kiralık görünüm: K22 D1 (1 müşteri → bastırılır), P3 D2 arz 1
    const rent = ok(await radar(O.u.owner.client, O.id, { listing_type: 'rent', city_id: tax.city }));
    assert.deepEqual(stripC(region(rent, tax.d1)), HID);
    assert.equal(region(rent, tax.d1).demand_supply, null, 'pay bastırılmış → oran yok');
    assert.deepEqual([region(rent, tax.d2).supply, region(rent, tax.d2).customers], [1, 0]);
    assert.equal(region(rent, tax.d2).demand_supply, 0);
  });

  test('TD-04 mahalle görünümü', async (t) => {
    if (skip) return t.skip(skip);
    const d = ok(await radar(O.u.owner.client, O.id, { city_id: tax.city, district_id: tax.d1 }));
    assert.equal(d.meta.level, 'neighborhood');
    // N1: K07, K08 → bastırılır (arz P1) · N2: K09b → bastırılır (arz P2)
    assert.deepEqual(stripC(region(d, tax.nb1)), HID);
    assert.deepEqual(stripC(region(d, tax.nb2)), HID);
    assert.deepEqual([region(d, tax.nb1).supply, region(d, tax.nb2).supply], [1, 1]);
    assert.deepEqual([region(d, tax.nb1).demand_supply, region(d, tax.nb2).demand_supply], [null, null]);
    // İlçe geneli (mahallesi boş): K01–K06, K09a, K23 → 8 müşteri / 8 kriter
    assert.deepEqual(stripC(d.upper), cnt(8));
    assert.equal('criteria' in d.upper, false);
    assert.deepEqual([d.upper.level, d.upper.id, d.upper.supply_unspecified], ['district', tax.d1, 0]);
    // İlçe süzgeci il olmadan da verilebilir (il ilçeden çözülür)
    const alone = ok(await radar(O.u.owner.client, O.id, { district_id: tax.d1 }));
    assert.equal(alone.meta.filters.city_id, tax.city);
    assert.deepEqual(alone.totals, d.totals);
  });

  test('TD-05 / TD-06 bütçe bantları ve istatistik (D1)', async (t) => {
    if (skip) return t.skip(skip);
    const d = ok(await radar(O.u.owner.client, O.id, { city_id: tax.city, district_id: tax.d1 }));
    const b = d.profile.budget;
    assert.equal(b.currency, 'TRY');
    // TRY üst sınırları (kriter): K01–K06 3M ×6 · K07, K08 5M · K09a 8M · K09b 4M (sınır üst banda)
    // Müşteri: [2M,4M) K01–K06 = 6 · [4M,6M) K07 K08 K09 = 3 → bastırılır · [6M,10M) K09 = 1 → bastırılır
    assert.deepEqual(
      b.bands.map((x) => [x.min, x.max, x.suppressed ? 'gizli' : x.customers]),
      [
        [0, 2000000, 0],
        [2000000, 4000000, 6],
        [4000000, 6000000, 'gizli'],
        [6000000, 10000000, 'gizli'],
        [10000000, 20000000, 0],
        [20000000, null, 0],
      ],
    );
    assert.deepEqual(strip(b.bands[1]), cell(6, 6));
    assert.deepEqual([strip(b.min_only), strip(b.any), strip(b.unspecified)], [cell(0), cell(0), cell(0)]);
    // K23 USD: TRY ile toplanmaz; grup < 5 müşteri → tek "yetersiz veri" satırı
    assert.deepEqual(b.other_currencies, [{ currency: null, insufficient: true }]);
    // TD-06: n = 10 kriter; sıralı 3 3 3 3 3 3 4 5 5 8 (M) → medyan 3M; %90 = 5 + 0,1 × (8 − 5) = 5,3M
    // Örneklem n çıktıda yok. Medyan tekil müşteri ≥ 5 (9) → var; %90 ≥ 10 ister → yok
    assert.deepEqual(b.stats, { median: 3000000, p90: null });
    // Ofis geneli: + K11–K15 2M → 15 kriter, 14 müşteri. Sıralı 2×5, 3×6, 4, 5, 5, 8 → medyan 3M; %90 = v[12] + 0,6 × (v[13] − v[12]) = 5M
    assert.deepEqual(ok(await radar(O.u.owner.client, O.id)).profile.budget.stats, { median: 3000000, p90: 5000000 });
    // USD seçilirse TRY bantları yok; USD istatistiği n < 5 → NULL; TRY "diğer" grubu ≥ 5 müşteri → para birimi satırı
    const usd = ok(await radar(O.u.owner.client, O.id, { city_id: tax.city, district_id: tax.d1, currency: 'USD' })).profile.budget;
    // TRY dışı: tek açık bant (bölüntü eksiksiz kalsın; aksi halde USD sayısı üst karttan çıkarılabilirdi). K23 → bastırılır;
    // bölüntüde tek bastırılmış hücre → en küçük görünür hücre (TRY satırı 9 müşteri) de bastırılır (ikincil)
    assert.deepEqual(usd.bands, [{ min: 0, max: null, ...HIDDEN }]);
    assert.deepEqual(usd.stats, { median: null, p90: null });
    assert.deepEqual(usd.other_currencies, [{ currency: 'TRY', insufficient: false, ...HIDDEN }]);
  });

  test('TD-07 oda, tür, özellik, m², kaynak (D1)', async (t) => {
    if (skip) return t.skip(skip);
    const p = ok(await radar(O.u.owner.client, O.id, { city_id: tax.city, district_id: tax.d1 })).profile;
    // Oda 3: K01–K06, K07, K08 = 8 · oda 2: K07, K08 → bastırılır · belirtilmemiş: K09 (2 kriter), K23 → 2 müşteri → bastırılır
    assert.deepEqual(
      p.rooms.items.map((x) => [x.rooms, x.suppressed ? 'gizli' : x.customers]),
      [
        [2, 'gizli'],
        [3, 8],
      ],
    );
    assert.deepEqual(p.rooms.items[1], { rooms: 3, ...cnt(8) });
    assert.deepEqual([p.rooms.unspecified, p.rooms.any], [HID, cnt(0)]);
    // Tür {daire}: K01–K06 = 6; diğerleri belirtilmemiş: K07 K08 K09 K23 = 4 müşteri → bastırılır
    assert.deepEqual(p.property_types.items, [{ id: 1, ...cnt(6) }]);
    assert.deepEqual(p.property_types.unspecified, HID);
    assert.deepEqual(p.features, { required: [{ id: 1, ...cnt(6) }], preferred: [] });
    // m² en çok 120: K01–K06 → [100,150) = 6; diğerleri belirtilmemiş 4 → bastırılır
    // m² bölüntüsünde tek bastırılmış hücre (belirtilmemiş 4) → [100,150) 6 da ikincil olarak bastırılır (11 − 6 = 5 çıkarılamasın)
    assert.deepEqual(strip(p.m2.bands.find((x) => x.min === 100)), HIDDEN);
    assert.deepEqual(strip(p.m2.unspecified), HIDDEN);
    assert.equal(p.m2.bands.filter((x) => x.suppressed).length, 1);
    assert.deepEqual(p.sources, { panel: cell(10, 11), web: cell(0), lead: cell(0) });
    // Ofis geneli: web K11–K15 = 5
    const all = ok(await radar(O.u.owner.client, O.id)).profile;
    assert.deepEqual(all.sources.web, cell(5));
    // Konut dışı kategori: oda kırılımı yok
    assert.equal(ok(await radar(O.u.owner.client, O.id, { category: 'arsa' })).profile.rooms, null);
  });

  test('TD-14 / TR-04 danışman kapsamı (own, own_pool, all, mine)', async (t) => {
    if (skip) return t.skip(skip);
    try {
      await setScope(O.id, 'own');
      // a: K01–K03 (D1), K11 (D2)
      const own = ok(await radar(O.u.a.client, O.id, { city_id: tax.city }));
      assert.deepEqual(strip(own.totals), HIDDEN, 'üst kart 4 → bastırılır (TR-11)');
      assert.deepEqual(stripC(region(own, tax.d1)), HID);
      assert.deepEqual(stripC(region(own, tax.d2)), HID);
      // b (own): K04–K10, K12–K15 = 11 (K18 beklemede ayrı)
      const ownB = ok(await radar(O.u.b.client, O.id));
      assert.deepEqual([ownB.totals.customers, ownB.totals.on_hold], [11, HIDDEN]);
      await setScope(O.id, 'own_pool');
      // own_pool: kendi 4 + sorumlusuz K16, K17, K23 = 7
      const pool = ok(await radar(O.u.a.client, O.id));
      assert.deepEqual([pool.totals.customers, pool.totals.criteria], [7, 7]);
      await setScope(O.id, 'all');
      assert.equal(ok(await radar(O.u.a.client, O.id)).totals.customers, 18);
      // 'mine' kapsamı: yalnız sorumlusu çağıran olan müşteriler
      const mine = ok(await radar(O.u.a.client, O.id, { scope: 'mine' }));
      assert.deepEqual([mine.meta.scope, strip(mine.totals)], ['mine', HIDDEN]);
    } finally {
      await setScope(O.id, 'all');
    }
  });

  test('TD-15 üst kart tutarlılığı', async (t) => {
    if (skip) return t.skip(skip);
    const country = ok(await radar(O.u.owner.client, O.id));
    const city = ok(await radar(O.u.owner.client, O.id, { city_id: tax.city }));
    const dist = ok(await radar(O.u.owner.client, O.id, { city_id: tax.city, district_id: tax.d1 }));
    // Seçili coğrafyanın üst kartı = bir üst görünümdeki satırı
    assert.equal(city.totals.customers, country.regions[0].customers);
    assert.equal(dist.totals.customers, region(city, tax.d1).customers);
    // Ofis geneli = Ankara 16 + fark etmez 1 + belirtilmemiş 1 (ayrık kümeler)
    assert.equal(country.totals.customers, 16 + 1 + 1);
    // Beklemede kartı coğrafyaya göre (K18 D1)
    assert.deepEqual([country.totals.on_hold, city.totals.on_hold, dist.totals.on_hold], [HIDDEN, HIDDEN, HIDDEN]);
    // Profil aynı kümeden: bütçe kovalarındaki kriterler toplamı = kriter kartı (bir kriter tek kovada)
    // Bütçe bölüntüsü eksiksiz: görünür hücrelerin kriter toplamı ≤ kriter kartı; örneklem sayısı çıktıda yok
    const b = dist.profile.budget;
    const cells = [...b.bands, b.min_only, b.any, b.unspecified, ...b.other_currencies];
    assert.ok(cells.reduce((t2, c) => t2 + (c.criteria ?? 0), 0) <= dist.totals.criteria);
    assert.equal('n' in b.stats, false);
    // Kaynak hücreleri (bastırılmamış) kriter kartını aşmaz; konumsuz kovalar coğrafi süzgeçten bağımsız
    assert.deepEqual(dist.buckets, country.buckets);
    for (const v of [country, city, dist]) {
      for (const r of v.regions) if (!r.suppressed) assert.ok(r.customers <= country.totals.customers);
    }
  });

  test('TD-10 etkin küme = KARAYS Match kümesi', async (t) => {
    if (skip) return t.skip(skip);
    const x = await makeOrg('td10', { owner: 'owner' });
    const keys = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10', 'A11'];
    const c = keys.map((k) => custSql(x.id, `T${k}`, { anon: k === 'A5', deleted: k === 'A6' })).join('\n');
    const pid = randomUUID();
    await psqlSql(`begin; set local session_replication_role = replica;
      ${c}
      update public.customers set merged_into = '${CU.TA1}' where id = '${CU.TA7}';
      ${critSql(x.id, 'A1', CU.TA1, { locAny: true })}
      ${critSql(x.id, 'A2', CU.TA2, { locAny: true, status: 'on_hold' })}
      ${critSql(x.id, 'A3', CU.TA3, { locAny: true, until: 'public.crm_local_date(now()) - 1' })}
      ${critSql(x.id, 'A4', CU.TA4, { locAny: true, until: 'public.crm_local_date(now())' })}
      ${critSql(x.id, 'A5', CU.TA5, { locAny: true })}
      ${critSql(x.id, 'A6', CU.TA6, { locAny: true })}
      ${critSql(x.id, 'A7', CU.TA7, { locAny: true })}
      ${critSql(x.id, 'A8', CU.TA8, { locAny: true, status: 'cancelled' })}
      ${critSql(x.id, 'A9', CU.TA9, { locAny: true, status: 'fulfilled' })}
      ${critSql(x.id, 'A10', CU.TA10, { locAny: true, cat: null })}
      ${critSql(x.id, 'A11', CU.TA11, { locAny: true, lt: 'rent' })}
      insert into public.properties (id, organization_id, slug, title, reference_no, listing_type, category, property_type_id, status, price, currency, city_id, district_id, published_at)
        values ('${pid}', '${x.id}', 'dr-${RUN}-td10', 'Radar TD10', 'DRT-2026-0001${parseInt(RUN, 16) % 100000}', 'sale', 'konut', 1, 'published', 1000000, 'TRY', ${tax.city}, ${tax.d1}, now());
      commit;`);
    const owner = x.u.owner.client;
    const radarSet = ok(await owner.rpc('_crm_radar_active', { p_org: x.id, p_listing_type: 'sale', p_category: null, p_mine: false }))
      .map((r) => r.criteria_id)
      .sort();
    const matchSet = ok(await owner.rpc('_crm_match_pairs', { p_org: x.id, p_criteria: null, p_property: pid }))
      .map((r) => r.criteria_id)
      .sort();
    // Elle: A1 etkin, A4 geçerlilik bugün (dahil), A10 kategorisiz (her kategori) → 3; diğerleri R-ETKIN dışı ya da kiralık
    assert.deepEqual(radarSet, [CR.A1, CR.A4, CR.A10].sort());
    assert.deepEqual(radarSet, matchSet, 'Radar ve Match aynı etkin kümeyi görür');
    assert.deepEqual(ok(await radar(owner, x.id)).totals, { ...HIDDEN, on_hold: HIDDEN }, '3 ve 1 müşteri → bastırılır');
  });
});

describe('TD eğilim (crm_radar_trend)', () => {
  let x;
  before(async () => {
    if (skip) return;
    x = await makeOrg('trend', { owner: 'owner' });
    const D1 = [{ city_id: tax.city, district_id: tax.d1, neighborhood_id: null }];
    const D2 = [{ city_id: tax.city, district_id: tax.d2, neighborhood_id: null }];
    const snap = (locs, status = 'active') => q(JSON.stringify({ listing_type: 'sale', category: 'konut', status, locations: locs }));
    const parts = [];
    const ev = (key, version, action, at, locs, status) =>
      `insert into public.search_criteria_events (organization_id, criteria_id, version, action, snapshot, created_at)
        values ('${x.id}', '${CR[key]}', ${version}, '${action}', ${snap(locs, status)}::jsonb, '${at}');`;
    const make = (key, at, locsNow, status = 'active', cust = {}) => {
      parts.push(custSql(x.id, `C${key}`, cust));
      parts.push(
        critSql(x.id, key, CU[`C${key}`], {
          at,
          status,
          locs: locsNow.map((l) => ({ city: l.city_id, d: l.district_id })),
        }),
      );
    };
    // GN1–5: 29.11 (Pazar) 23:30 İstanbul (= 20:30Z) → 23.11 haftası; konum D2
    for (let i = 1; i <= 5; i++) {
      make(`GN${i}`, '2026-11-29T23:30:00+03:00', D2);
      parts.push(ev(`GN${i}`, 1, 'created', '2026-11-29T23:30:00+03:00', D2));
    }
    // GD1–5: 29.11 21:30Z (= 30.11 Pazartesi 00:30 İstanbul) → 30.11 haftası (UTC günüyle 23.11 haftası olurdu); konum D2
    for (let i = 1; i <= 5; i++) {
      make(`GD${i}`, '2026-11-29T21:30:00Z', D2);
      parts.push(ev(`GD${i}`, 1, 'created', '2026-11-29T21:30:00Z', D2));
    }
    // GL1–5: 15.10 D1'de oluşturuldu, 20.10'da konum D2 yapıldı (güncel konum D2) → eğilimde 1. sürüm (D1)
    for (let i = 1; i <= 5; i++) {
      make(`GL${i}`, '2026-10-15T10:00:00+03:00', D2);
      parts.push(ev(`GL${i}`, 1, 'created', '2026-10-15T10:00:00+03:00', D1));
      parts.push(ev(`GL${i}`, 2, 'updated', '2026-10-20T10:00:00+03:00', D2));
    }
    // GX1: 16.10 D1'de oluşturuldu ama müşterisi SİLİNMİŞ → eğilimde sayılmaz (Ekim yine 5; anlık görünümle tutarlı)
    make('GX1', '2026-10-16T10:00:00+03:00', D1, 'active', { deleted: true });
    parts.push(ev('GX1', 1, 'created', '2026-10-16T10:00:00+03:00', D1));
    // Pencere öncesi (01.08) oluşturulan, D1: GF1–5 karşılandı 10.11 · GC1–5 iptal 12.11
    for (let i = 1; i <= 5; i++) {
      make(`GF${i}`, '2026-08-01T10:00:00+03:00', D1, 'fulfilled');
      parts.push(ev(`GF${i}`, 1, 'created', '2026-08-01T10:00:00+03:00', D1));
      parts.push(ev(`GF${i}`, 2, 'status', '2026-11-10T10:00:00+03:00', D1, 'fulfilled'));
      make(`GC${i}`, '2026-08-01T10:00:00+03:00', D1, 'cancelled');
      parts.push(ev(`GC${i}`, 1, 'created', '2026-08-01T10:00:00+03:00', D1));
      parts.push(ev(`GC${i}`, 2, 'status', '2026-11-12T10:00:00+03:00', D1, 'cancelled'));
    }
    // R1: 05.11 karşılandı, 20.11 yeniden etkin → kriter başına SON olay etkin: sayılmaz
    make('R1', '2026-08-01T10:00:00+03:00', D1);
    parts.push(ev('R1', 1, 'created', '2026-08-01T10:00:00+03:00', D1));
    parts.push(ev('R1', 2, 'status', '2026-11-05T10:00:00+03:00', D1, 'fulfilled'));
    parts.push(ev('R1', 3, 'status', '2026-11-20T10:00:00+03:00', D1, 'active'));
    // AN1: müşteri anonimleştirildi (15.11) → kriter iptal edildi ama 'anonymized' olayı: sayılmaz
    make('AN1', '2026-08-01T10:00:00+03:00', D1, 'cancelled', { anon: true });
    parts.push(ev('AN1', 1, 'created', '2026-08-01T10:00:00+03:00', D1));
    parts.push(ev('AN1', 2, 'anonymized', '2026-11-15T10:00:00+03:00', D1, 'cancelled'));
    // LATE1: 10.12 15:00 karşılandı → as_of (10.12 12:00) SONRASI: sayılmaz; as_of 14.12 olunca haftalık seride sayılır
    make('LATE1', '2026-08-01T10:00:00+03:00', D1, 'fulfilled');
    parts.push(ev('LATE1', 1, 'created', '2026-08-01T10:00:00+03:00', D1));
    parts.push(ev('LATE1', 2, 'status', '2026-12-10T15:00:00+03:00', D1, 'fulfilled'));
    await psqlSql(`begin; set local session_replication_role = replica;\n${parts.join('\n')}\ncommit;`);
  });

  test('TD-12 gün sınırı (İstanbul), yalnız tamamlanmış kovalar ve 1. sürüm konumu', async (t) => {
    if (skip) return t.skip(skip);
    const d = ok(await trend(x.u.owner.client, x.id));
    assert.equal(d.meta.granularity, 'month', '101 gün → aylık');
    // Pencere kova sınırlarına genişler (01.09–31.12); as_of 10.12 → Aralık kovası tamamlanmadı: yalnız Eylül–Kasım raporlanır
    assert.deepEqual(
      [d.meta.window.from, d.meta.window.to, d.meta.window.requested_to, d.meta.as_of_day, d.meta.complete_until],
      ['2026-09-01', '2026-12-31', '2026-12-10', '2026-12-10', '2026-11-30'],
    );
    assert.equal(d.meta.window.end.slice(0, 19), '2026-11-30T21:00:00', 'pencere sonu: as_of kovasının başı (01.12 00:00 İstanbul)');
    // Yeni: Eylül 0 · Ekim GL 5 · Kasım GN 5 + GD 5
    assert.deepEqual(
      d.series.map((s) => [s.start, s.end, s.new.suppressed ? 'gizli' : s.new.customers]),
      [
        ['2026-09-01', '2026-09-30', 0],
        ['2026-10-01', '2026-10-31', 5],
        ['2026-11-01', '2026-11-30', 10],
      ],
    );
    assert.deepEqual(d.totals.new, cnt(15), 'GX1 (silinmiş müşteri) sayılmaz');
    // 1. sürüm konumu: GL D1'de oluşturuldu (sonra D2) → D1 süzgecinde Ekim 5; D2 süzgecinde Ekim 0, Kasım 10
    const d1 = ok(await trend(x.u.owner.client, x.id, { filters: { city_id: tax.city, district_id: tax.d1 } }));
    assert.deepEqual(
      d1.series.map((s) => s.new.customers),
      [0, 5, 0],
    );
    const d2 = ok(await trend(x.u.owner.client, x.id, { filters: { district_id: tax.d2 } }));
    assert.deepEqual(
      d2.series.map((s) => s.new.customers),
      [0, 0, 10],
    );
    // Haftalık, İstanbul gün sınırı: GN (29.11 23:30) 23.11 haftasında, GD (30.11 00:30 İstanbul = 29.11 21:30Z) 30.11 haftasında
    const w = ok(await trend(x.u.owner.client, x.id, { from: '2026-11-09', to: '2026-12-06' }));
    assert.equal(w.meta.granularity, 'week');
    assert.deepEqual(
      w.series.map((s) => [s.start, s.end, s.new.customers]),
      [
        ['2026-11-09', '2026-11-15', 0],
        ['2026-11-16', '2026-11-22', 0],
        ['2026-11-23', '2026-11-29', 5],
        ['2026-11-30', '2026-12-06', 5],
      ],
    );
  });

  test('TD-13 karşılanan / iptal', async (t) => {
    if (skip) return t.skip(skip);
    // Sabit an (14.12 haftası): "bugün" kullanılırsa aralık bitince beklenen sayılar değişir
    const ARALIK = '2026-12-14T09:00:00.000Z';
    const d = ok(await trend(x.u.owner.client, x.id));
    // GF 5 karşılandı, GC 5 iptal (Kasım). R1 son olay etkin; AN1 anonimleştirme; LATE1 Aralık (tamamlanmamış kova) → sayılmaz
    assert.deepEqual([d.totals.fulfilled, d.totals.cancelled], [cnt(5), cnt(5)]);
    const nov = d.series.find((s) => s.start === '2026-11-01');
    assert.deepEqual([nov.fulfilled, nov.cancelled], [cnt(5), cnt(5)]);
    assert.equal(
      d.series.find((s) => s.start === '2026-12-01'),
      undefined,
      'Aralık kovası raporlanmaz',
    );
    // as_of 14.12 de Aralık içinde: LATE1 hâlâ sayılmaz
    assert.deepEqual(ok(await trend(x.u.owner.client, x.id, { asOf: ARALIK })).totals.fulfilled, cnt(5));
    // Haftalık 02.11–13.12, as_of 14.12 haftası: 09.11 haftası GF 5, 07.12 haftası LATE1 1 → bastırılır;
    // ikincil bastırma: seride tek bastırılmış hücre → en küçük görünür (09.11 haftası 5) de bastırılır; dönem toplamı 6 görünür
    const wk = ok(await trend(x.u.owner.client, x.id, { from: '2026-11-02', to: '2026-12-13', asOf: ARALIK }));
    assert.deepEqual(
      wk.series.map((s) => [s.start, s.fulfilled.suppressed ? 'gizli' : s.fulfilled.customers]),
      [
        ['2026-11-02', 0],
        ['2026-11-09', 'gizli'],
        ['2026-11-16', 0],
        ['2026-11-23', 0],
        ['2026-11-30', 0],
        ['2026-12-07', 'gizli'],
      ],
    );
    assert.deepEqual(wk.totals.fulfilled, cnt(6));
    // Aralık penceresi (tamamlanmış haftalar 30.11 ve 07.12): yalnız LATE1 → dönem toplamı da bastırılır (TR-11)
    const dec = ok(await trend(x.u.owner.client, x.id, { from: '2026-12-01', to: '2026-12-31', asOf: ARALIK }));
    assert.deepEqual(dec.totals.fulfilled, HID);
    // 19.10–15.11 (dört hafta): R1'in pencere içindeki son olayı (05.11 karşılandı) → sayılır (tekrar üretilebilir geçmiş)
    const mid = ok(await trend(x.u.owner.client, x.id, { from: '2026-10-19', to: '2026-11-15' }));
    assert.deepEqual(mid.totals.fulfilled, cnt(6), 'GF 5 + R1');
    assert.deepEqual(mid.totals.cancelled, cnt(5), 'AN1 anonimleştirme iptali sayılmaz');
  });

  test('TD-16 fark alma koruması: kova sınırı, en az 28 gün, yalnız tamamlanmış kovalar (inceleme N2, N2b)', async (t) => {
    if (skip) return t.skip(skip);
    const c = x.u.owner.client;
    // Tek gün ve haftalık kısa pencereler reddedilir (genişletilmiş pencere < 28 gün)
    for (const [from, to] of [
      ['2026-11-30', '2026-11-30'],
      ['2026-11-23', '2026-12-06'],
      ['2026-11-04', '2026-11-22'],
    ]) {
      assert.match(errText(await trend(c, x.id, { from, to })), /invalid_range/, `${from}…${to}`);
    }
    // Tamamlanmış kova yoksa (as_of 03.12 → 30.11 haftası sürüyor) reddedilir
    assert.match(errText(await trend(c, x.id, { from: '2026-12-01', to: '2026-12-31', asOf: '2026-12-03T12:00:00+03:00' })), /invalid_range/);
    // 27 gün (03.11 Salı – 29.11 Pazar) → 02.11 Pazartesi'ye genişler: 28 gün, kabul
    const a = ok(await trend(c, x.id, { from: '2026-11-03', to: '2026-11-29' }));
    assert.deepEqual([a.meta.window.from, a.meta.window.to, a.meta.window.requested_from], ['2026-11-02', '2026-11-29', '2026-11-03']);
    // Bir gün farklı iki pencere aynı genişletilmiş pencereye düşer → toplamlar ve seri BİREBİR aynı
    const b = ok(await trend(c, x.id, { from: '2026-11-02', to: '2026-11-29' }));
    const b2 = ok(await trend(c, x.id, { from: '2026-11-02', to: '2026-11-28' }));
    assert.deepEqual([b.totals, b.series], [a.totals, a.series]);
    assert.deepEqual([b2.totals, b2.series], [a.totals, a.series]);
    const m1 = ok(await trend(c, x.id, { from: '2026-09-05', to: '2026-12-09' }));
    const m2 = ok(await trend(c, x.id));
    assert.deepEqual(
      [m1.meta.window, m1.totals, m1.series],
      [{ ...m2.meta.window, requested_from: '2026-09-05', requested_to: '2026-12-09' }, m2.totals, m2.series],
    );
    // as_of D ve D−1 aynı kova içinde (07.12 haftası: 08.12 ve 13.12) → BİREBİR aynı; LATE1 (10.12) sayılmaz
    const win = { from: '2026-11-30', to: '2026-12-27' };
    const e1 = ok(await trend(c, x.id, { ...win, asOf: '2026-12-08T09:00:00+03:00' }));
    const e2 = ok(await trend(c, x.id, { ...win, asOf: '2026-12-13T23:30:00+03:00' }));
    assert.deepEqual([e2.totals, e2.series, e2.meta.window, e2.meta.complete_until], [e1.totals, e1.series, e1.meta.window, '2026-12-06']);
    assert.deepEqual(e1.totals.fulfilled, cnt(0));
    // Kova sınırını geçince (as_of 14.12) yalnız BÜTÜN bir kova eklenir: önceki seri aynen önek, LATE1 haftası eklenir
    const e3 = ok(await trend(c, x.id, { ...win, asOf: '2026-12-14T00:30:00+03:00' }));
    assert.equal(e3.series.length, e1.series.length + 1);
    assert.deepEqual(e3.series.slice(0, e1.series.length), e1.series);
    assert.deepEqual([e3.series.at(-1).start, e3.series.at(-1).fulfilled, e3.totals.fulfilled, e3.meta.complete_until], ['2026-12-07', HID, HID, '2026-12-13']);
    // 5 hafta − 4 hafta: toplam farkı yalnız son kovanın görünür değerini verir (bastırılmışsa hiçbir şey)
    const four = ok(await trend(c, x.id, { from: '2026-11-02', to: '2026-11-29' }));
    const five = ok(await trend(c, x.id, { from: '2026-11-02', to: '2026-12-06' }));
    for (const k of ['new', 'fulfilled', 'cancelled']) {
      const last = five.series.at(-1)[k];
      if (!last.suppressed && !five.totals[k].suppressed && !four.totals[k].suppressed) {
        assert.ok(five.totals[k].customers - four.totals[k].customers <= last.customers, k);
      }
    }
    assert.deepEqual([five.totals.new, four.totals.new, five.series.at(-1).new], [cnt(10), cnt(5), cnt(5)]);
    // Eğilim çıktısının hiçbir yerinde kriter sayısı yok
    for (const o of [a, b, m2, e1, e3, five]) assert.doesNotMatch(JSON.stringify(o), /"criteria"/);
  });
});

describe('TR Talep Radar yetki ve gizlilik', () => {
  test('TR-01 / TR-02 paketler', async (t) => {
    if (skip) return t.skip(skip);
    const basic = await makeOrg('basic', { owner: 'owner' }, 'baslangic');
    const r = await radar(basic.u.owner.client, basic.id);
    assert.match(errText(r), /feature_unavailable/);
    assert.equal(r.data, null);
    assert.match(errText(await trend(basic.u.owner.client, basic.id)), /feature_unavailable/);
    const direct = await basic.u.owner.client.rpc('_crm_radar_active', { p_org: basic.id, p_listing_type: 'sale', p_category: null, p_mine: false });
    assert.match(errText(direct), /feature_unavailable/, 'iç fonksiyon doğrudan');
    const corp = await makeOrg('corp', { owner: 'owner' }, 'kurumsal');
    assert.deepEqual(ok(await radar(corp.u.owner.client, corp.id)).totals, { ...cell(0), on_hold: cell(0) });
    assert.ifError((await trend(corp.u.owner.client, corp.id)).error);
    assert.ifError((await radar(O.u.owner.client, O.id)).error, 'Profesyonel');
  });

  test('TR-03 başka ofis ve ziyaretçi', async (t) => {
    if (skip) return t.skip(skip);
    const other = await makeOrg('other', { owner: 'owner' });
    assert.match(errText(await radar(other.u.owner.client, O.id)), /forbidden/);
    assert.match(errText(await radar(O.u.owner.client, other.id)), /forbidden/);
    assert.match(errText(await trend(other.u.owner.client, O.id)), /forbidden/);
    assert.match(
      errText(await other.u.owner.client.rpc('_crm_radar_active', { p_org: O.id, p_listing_type: 'sale', p_category: null, p_mine: false })),
      /forbidden/,
    );
    for (const r of [await radar(anon, O.id), await trend(anon, O.id), await anon.rpc('_crm_radar_gate', { p_org: O.id })]) {
      assert.ok(r.error, 'ziyaretçi');
      assert.equal(r.data, null);
    }
  });

  test('TR-05 izleyici ve editör', async (t) => {
    if (skip) return t.skip(skip);
    try {
      await setScope(O.id, 'own');
      assert.equal(ok(await radar(O.u.v.client, O.id)).totals.customers, 0, 'own: izleyicinin müşterisi yok');
      await setScope(O.id, 'all');
      assert.equal(ok(await radar(O.u.v.client, O.id)).totals.customers, 18);
    } finally {
      await setScope(O.id, 'all');
    }
    assert.match(errText(await radar(O.u.e.client, O.id)), /forbidden/);
    assert.match(errText(await trend(O.u.e.client, O.id)), /forbidden/);
  });

  test('TR-06 rol düşürme ve üyelik kapatma', async (t) => {
    if (skip) return t.skip(skip);
    const x = await makeOrg('role', { owner: 'owner', m: 'agent' });
    assert.ifError((await radar(x.u.m.client, x.id)).error);
    assert.ifError((await service.from('organization_members').update({ role: 'editor' }).eq('organization_id', x.id).eq('user_id', x.u.m.id)).error);
    assert.match(errText(await radar(x.u.m.client, x.id)), /forbidden/);
    assert.ifError(
      (await service.from('organization_members').update({ role: 'agent', status: 'disabled' }).eq('organization_id', x.id).eq('user_id', x.u.m.id)).error,
    );
    assert.match(errText(await radar(x.u.m.client, x.id)), /forbidden/);
  });

  test('TR-07 kısıtlı okur, askı kapalı', async (t) => {
    if (skip) return t.skip(skip);
    const x = await makeOrg('sub', { owner: 'owner' });
    await settings({ enforce_subscription_policy: true, restricted_edit_lock: true });
    try {
      // Kısıtlı: dönem sonu 12 gün önce (ek süre geçti, askı eşiği değil)
      assert.ifError(
        (
          await service
            .from('subscriptions')
            .update({ renewal_at: new Date(Date.now() - 12 * 86_400_000).toISOString() })
            .eq('organization_id', x.id)
        ).error,
      );
      assert.equal((await psqlSql(`select phase from public.org_entitlement_core('${x.id}')`)).trim(), 'restricted');
      assert.ifError((await radar(x.u.owner.client, x.id)).error, 'kısıtlı okur');
      assert.ifError((await trend(x.u.owner.client, x.id)).error);
      // Askı: süresi 60 gün önce bitmiş
      assert.ifError(
        (
          await service
            .from('subscriptions')
            .update({ status: 'expired', renewal_at: new Date(Date.now() - 60 * 86_400_000).toISOString() })
            .eq('organization_id', x.id)
        ).error,
      );
      assert.match(errText(await radar(x.u.owner.client, x.id)), /subscription_suspended/);
      assert.match(errText(await trend(x.u.owner.client, x.id)), /subscription_suspended/);
      assert.match(
        errText(await x.u.owner.client.rpc('_crm_radar_active', { p_org: x.id, p_listing_type: 'sale', p_category: null, p_mine: false })),
        /subscription_suspended/,
      );
    } finally {
      await settings({ enforce_subscription_policy: false, restricted_edit_lock: false });
    }
  });

  test('TR-08 katalog: invoker, boş search_path, ziyaretçi / PUBLIC yetkisi yok', async (t) => {
    if (skip) return t.skip(skip);
    const rows = (
      await psqlSql(`select p.proname || '|' || p.prosecdef || '|' || coalesce(array_to_string(p.proconfig, ','), '') || '|' || p.provolatile::text || '|'
               || has_function_privilege('anon', p.oid, 'execute') || '|' || has_function_privilege('authenticated', p.oid, 'execute') || '|'
               || coalesce((select bool_or(a.grantee = 0) from aclexplode(p.proacl) a), false)
          from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like '%crm_radar%')
           and p.proname <> 'crm_radar_gap' order by p.proname`)
    )
      .split('\n')
      .map((l) => l.split('|'));
    assert.deepEqual(
      rows.map((r) => r[0]),
      [
        '_crm_radar_active',
        '_crm_radar_bands',
        '_crm_radar_cell',
        '_crm_radar_count',
        '_crm_radar_filters',
        '_crm_radar_gate',
        '_crm_radar_items',
        '_crm_radar_partition',
        '_crm_radar_secondary',
        '_crm_radar_stats',
        'crm_radar',
        'crm_radar_customers',
        'crm_radar_trend',
      ],
    );
    for (const [name, definer, config, volatility, anonExec, authExec, publicExec] of rows) {
      assert.equal(definer, 'false', `${name}: SECURITY INVOKER`);
      assert.equal(config, name === 'crm_radar_customers' ? 'search_path="",plan_cache_mode=force_custom_plan' : 'search_path=""', `${name}: boş search_path`);
      const pure = [
        '_crm_radar_cell',
        '_crm_radar_count',
        '_crm_radar_bands',
        '_crm_radar_items',
        '_crm_radar_stats',
        '_crm_radar_secondary',
        '_crm_radar_partition',
      ].includes(name);
      assert.equal(volatility, pure ? 'i' : 's', `${name}: ${pure ? 'immutable' : 'stable'}`);
      assert.equal(anonExec, 'false', `${name}: anon çalıştıramaz`);
      assert.equal(publicExec, 'false', `${name}: PUBLIC yetkisi yok`);
      assert.equal(authExec, 'true', `${name}: authenticated çalıştırır`);
    }
    // Paket satırları: yalnız Profesyonel ve Kurumsal
    assert.equal(
      await psqlSql(`select string_agg(plan_id, ',' order by plan_id) from public.plan_features where feature_key = 'analytics.demand'`),
      'kurumsal,profesyonel',
    );
  });

  test('TR-09 çıktıda kişisel veri ve kimlik yok (anahtar beyaz listesi)', async (t) => {
    if (skip) return t.skip(skip);
    const outputs = [
      ok(await radar(O.u.owner.client, O.id)),
      ok(await radar(O.u.owner.client, O.id, { city_id: tax.city })),
      ok(await radar(O.u.owner.client, O.id, { city_id: tax.city, district_id: tax.d1 })),
      ok(await radar(O.u.owner.client, O.id, { listing_type: 'rent', currency: 'USD', scope: 'mine' })),
      ok(await trend(O.u.owner.client, O.id)),
    ];
    const banned = new Set([
      'customer_id',
      'customer',
      'customers_list',
      'criteria_id',
      'full_name',
      'phone',
      'email',
      'title',
      'notes',
      'assigned_to',
      'lead_id',
    ]);
    const ids = new Set([...Object.values(CU), ...Object.values(CR)]);
    const walk = (v, path) => {
      if (Array.isArray(v)) return v.forEach((x, i) => walk(x, `${path}[${i}]`));
      if (v && typeof v === 'object') {
        for (const [k, x] of Object.entries(v)) {
          assert.ok(!banned.has(k), `yasak anahtar ${path}.${k}`);
          walk(x, `${path}.${k}`);
        }
        return;
      }
      if (typeof v === 'string') {
        assert.ok(!ids.has(v), `kimlik sızdı: ${path}`);
        assert.doesNotMatch(v, /Radar Gizli|Gizli başlık|gizli not/, `metin sızdı: ${path}`);
      }
    };
    outputs.forEach((o, i) => walk(o, `#${i}`));
    // Üst düzey anahtarlar sabit
    assert.deepEqual(Object.keys(outputs[0]).sort(), ['buckets', 'meta', 'profile', 'regions', 'totals', 'upper']);
    assert.deepEqual(Object.keys(outputs[4]).sort(), ['meta', 'series', 'totals']);
    assert.doesNotMatch(JSON.stringify(outputs[4]), /"criteria"/, 'eğilimde kriter sayısı yok');
    assert.deepEqual(Object.keys(outputs[0].regions[0]).sort(), ['customers', 'demand_supply', 'id', 'name', 'no_supply', 'supply', 'suppressed']);
    // Bölüntü dışı hücrelerde kriter sayısı yok (N1): kriter kartından çıkarılarak bastırılmış hücre bulunamaz
    for (const o of outputs.slice(0, 4)) {
      const nonPartition = [
        ...o.regions,
        ...(o.upper ? [o.upper] : []),
        o.buckets.location_any,
        o.buckets.location_unknown,
        ...o.profile.property_types.items,
        o.profile.property_types.any,
        o.profile.property_types.unspecified,
        ...(o.profile.rooms ? [...o.profile.rooms.items, o.profile.rooms.any, o.profile.rooms.unspecified] : []),
        ...o.profile.features.required,
        ...o.profile.features.preferred,
      ];
      for (const c of nonPartition) assert.equal('criteria' in c, false, JSON.stringify(c));
    }
  });

  test('TR-10 invalid_filter ve invalid_range', async (t) => {
    if (skip) return t.skip(skip);
    const c = O.u.owner.client;
    const bad = async (filters) => errText(await c.rpc('crm_radar', { p_org: O.id, p_filters: filters }));
    assert.match(await bad({ listing_type: 'sale', customer_id: 'x' }), /invalid_filter/, 'bilinmeyen anahtar');
    assert.match(await bad({}), /invalid_filter/, 'ilan türü zorunlu');
    assert.match(await bad({ listing_type: 'satilik' }), /invalid_filter/, 'geçersiz ilan türü');
    assert.match(await bad({ listing_type: 'sale', category: 'yat' }), /invalid_filter/);
    assert.match(await bad({ listing_type: 'sale', currency: 'BTC' }), /invalid_filter/);
    assert.match(await bad({ listing_type: 'sale', scope: 'all' }), /invalid_filter/);
    assert.match(await bad({ listing_type: 'sale', city_id: 'abc' }), /invalid_filter/);
    assert.match(await bad({ listing_type: 'sale', city_id: -1 }), /invalid_filter/, 'olmayan il');
    const otherCity = Number(await psqlSql(`select min(id) from public.cities where id <> ${tax.city}`));
    assert.match(await bad({ listing_type: 'sale', city_id: otherCity, district_id: tax.d1 }), /invalid_filter/, 'ilçe ile ait değil');
    assert.match(await bad([1]), /invalid_filter/, 'nesne değil');
    const range = async (from, to, asOf = '2026-12-10T12:00:00+03:00') => errText(await trend(c, O.id, { from, to, asOf }));
    assert.match(await range('2025-12-09', '2026-12-10'), /invalid_range/, '367 gün');
    assert.equal(await range('2025-12-10', '2026-12-10'), '', '366 gün kabul');
    assert.match(await range('2026-12-10', '2026-11-01'), /invalid_range/, 'ters aralık');
    assert.match(await range('2026-11-01', '2026-11-30', new Date(Date.now() + 3_600_000).toISOString()), /invalid_range/, 'gelecek as_of');
    assert.match(errText(await trend(c, O.id, { filters: { district_id: 'x' } })), /invalid_filter/);
  });

  test('TR-11 üst kart k-anonim: dar süzgeç bastırılmış hücreyi açmaz', async (t) => {
    if (skip) return t.skip(skip);
    const c = O.u.owner.client;
    // Kiralık ilçe görünümünde D1 (K22, 1 müşteri) bastırılmış
    assert.deepEqual(stripC(region(ok(await radar(c, O.id, { listing_type: 'rent', city_id: tax.city })), tax.d1)), HID);
    // Aynı hücre ilçe süzgeciyle istenince üst kart da bastırılır (önceden 1 / 1 okunabiliyordu)
    for (const f of [{ listing_type: 'rent', district_id: tax.d1 }, { listing_type: 'rent', city_id: tax.city }, { listing_type: 'rent' }]) {
      const d = ok(await radar(c, O.id, f));
      assert.deepEqual({ ...d.totals, on_hold: undefined }, { ...HIDDEN, on_hold: undefined }, JSON.stringify(f));
    }
    // N1 hücresi (2 müşteri) mahalle görünümünde bastırılmış; üst kartı ise ilçe geneliyle birlikte 10 → görünür ama N1'i vermez
    const nb = ok(await radar(c, O.id, { district_id: tax.d1 }));
    assert.deepEqual(stripC(region(nb, tax.nb1)), HID);
    assert.deepEqual(strip(nb.totals), cell(10, 11));
  });

  test('TR-12 bütçe istatistiği tekil müşteriye göre; n yok', async (t) => {
    if (skip) return t.skip(skip);
    const x = await makeOrg('stats', { owner: 'owner' });
    await psqlSql(`begin; set local session_replication_role = replica;
      ${custSql(x.id, 'S1')}
      ${[1, 2, 3, 4, 5].map((i) => critSql(x.id, `S1c${i}`, CU.S1, { locs: [{ city: tax.city, d: tax.d1 }], bmax: 9000000 })).join('\n')}
      ${[2, 3, 4, 5].map((i) => custSql(x.id, `S${i}`)).join('\n')}
      ${[2, 3, 4, 5].map((i) => critSql(x.id, `S${i}c`, CU[`S${i}`], { locs: [{ city: tax.city, d: tax.d2 }], bmax: (i - 1) * 1000000 })).join('\n')}
      commit;`);
    // Tek müşterinin 5 kriteri: medyan ve %90 YOK; üst kart da bastırılır
    const d = ok(await radar(x.u.owner.client, x.id, { district_id: tax.d1 }));
    assert.deepEqual(d.profile.budget.stats, { median: null, p90: null });
    assert.deepEqual(strip(d.totals), HIDDEN);
    // Müşteri başına tek değer: S1 (5 kriter, 9M) tek değer; S2–S5 1–4M → [1, 2, 3, 4, 9] → medyan 3M
    // (kriter düzeyinde 1, 2, 3, 4, 9, 9, 9, 9, 9 → 9M olurdu: tek müşteri dağılımı domine ederdi)
    assert.deepEqual(ok(await radar(x.u.owner.client, x.id, { city_id: tax.city })).profile.budget.stats, { median: 3000000, p90: null });
    const st = async (vals, custs) => ok(await x.u.owner.client.rpc('_crm_radar_stats', { p_vals: vals, p_customers: custs }));
    const ids = Array.from({ length: 10 }, () => randomUUID());
    assert.deepEqual(await st([1, 2, 3, 4, 5], ids.slice(0, 5)), { median: 3, p90: null }, '5 müşteri: medyan var, %90 yok');
    assert.deepEqual(await st([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], ids), { median: 5.5, p90: 9.1 }, '10 müşteri: ikisi de');
    assert.deepEqual(await st([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], Array(10).fill(ids[0])), { median: null, p90: null }, 'tek müşteri');
    assert.deepEqual(await st(null, null), { median: null, p90: null });
  });

  test('TR-13 ikincil bastırma', async (t) => {
    if (skip) return t.skip(skip);
    const c = O.u.owner.client;
    const sec = async (cells) => ok(await c.rpc('_crm_radar_secondary', { p_cells: cells }));
    // Tek bastırılmış → en küçük sıfır olmayan görünür (6) de bastırılır; 0 ve büyük hücre kalır
    assert.deepEqual(await sec([cell(6), HIDDEN, cell(0), cell(7)]), [HIDDEN, HIDDEN, cell(0), cell(7)]);
    // Eşitlikte dizideki ilk hücre (deterministik); ek anahtarlar korunur
    assert.deepEqual(await sec([{ min: 0, ...cell(5) }, HIDDEN, { min: 9, ...cell(5) }]), [{ min: 0, ...HIDDEN }, HIDDEN, { min: 9, ...cell(5) }]);
    // İki bastırılmış hücre → değişiklik yok; hiç yoksa değişiklik yok
    assert.deepEqual(await sec([cell(6), HIDDEN, HIDDEN]), [cell(6), HIDDEN, HIDDEN]);
    assert.deepEqual(await sec([cell(6), cell(7)]), [cell(6), cell(7)]);
    // "insufficient" (diğer para birimleri) satırı bastırılmış sayılır
    assert.deepEqual(await sec([{ currency: null, insufficient: true }, cell(8)]), [{ currency: null, insufficient: true }, HIDDEN]);
    assert.deepEqual(await sec([]), []);
    // Yalnız müşteri sayılı hücreye kriter anahtarı eklenmez (konum kovası çifti)
    assert.deepEqual(await sec([HID, cnt(7)]), [HID, HID]);
    assert.deepEqual(await sec([HID, cnt(0)]), [HID, cnt(0)]);
    // Nesne bölüntüsü: hücre anahtarları + hücre dizileri tek bölüntü; currency / stats dokunulmaz
    const part = ok(
      await c.rpc('_crm_radar_partition', {
        p: { currency: 'TRY', any: cell(6), unspecified: cell(0), bands: [HIDDEN, cell(8)], stats: { median: 1, p90: null } },
      }),
    );
    assert.deepEqual(part, { currency: 'TRY', any: HIDDEN, unspecified: cell(0), bands: [HIDDEN, cell(8)], stats: { median: 1, p90: null } });
  });

  test('TR-15 konum kovaları çift: biri bastırılmışsa diğeri de (inceleme N1)', async (t) => {
    if (skip) return t.skip(skip);
    const x = await makeOrg('pair', { owner: 'owner' });
    const keys = ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'];
    await psqlSql(`begin; set local session_replication_role = replica;
      ${keys.map((k) => custSql(x.id, `Q${k}`)).join('\n')}
      ${keys.map((k, i) => critSql(x.id, `Q${k}c`, CU[`Q${k}`], i === 0 ? { locAny: true } : {})).join('\n')}
      commit;`);
    const d = ok(await radar(x.u.owner.client, x.id));
    // 1 fark etmez (bastırılır) + 6 belirtilmemiş (görünür olurdu) → çift olarak ikisi de bastırılır; üst kart 7 görünür
    assert.deepEqual(d.buckets, { location_any: HID, location_unknown: HID });
    assert.deepEqual(strip(d.totals), cell(7));
    assert.deepEqual(d.regions, []);
  });

  test('TR-14 eğilim indeksi', async (t) => {
    if (skip) return t.skip(skip);
    assert.equal(
      await psqlSql(`select pg_get_indexdef(to_regclass('public.search_criteria_events_org_action_idx'))`),
      'CREATE INDEX search_criteria_events_org_action_idx ON public.search_criteria_events USING btree (organization_id, action, created_at)',
    );
    // Pencere koşulu indeksle çözülebilir (planlayıcı küçük tabloda sıralı taramayı seçebilir: sıralı tarama kapatılarak denetlenir)
    const plan = await psqlSql(`begin; set local enable_seqscan = off;
      explain select e.id from public.search_criteria_events e where e.organization_id = '${O.id}' and e.action in ('created', 'status')
        and e.created_at >= '2026-09-01' and e.created_at < '2026-12-10'; commit;`);
    assert.match(plan, /search_criteria_events_org_action_idx/);
  });
});
