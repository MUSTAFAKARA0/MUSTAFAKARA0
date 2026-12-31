/**
 * Talep Radar sayısından müşteri listesine (supabase/pending/20270626000001_demand_radar_list.sql) — sayı = liste ve yetki.
 *
 * Veri seti sabit tohumlu üreteçle (her koşuda aynı dağılım) psql ile kurulur; fonksiyonlar gerçek kullanıcı oturumuyla (RLS)
 * çağrılır. Beklenen sayılar Radar'ın kendi çıktısıdır (crm_radar, crm_radar_gap, crm_radar_trend): liste onu birebir tutmalıdır.
 *
 *   DL-01  sahip: ekrandaki HER görünür hücre (üst kart, bölge, üst bölge, konumsuz kovalar, profil) = liste; 8 ayrı süzgeç
 *   DL-02  yönetici: karşılanmamış talep (üst kart ve bölge) = liste; il, ilçe ve mahalle düzeyi
 *   DL-02b sahip ve danışman: büyük ofiste ön süzgeçli yol (meta.path = prefilter) da aynı sayıyı ve listeyi verir
 *   DL-03  sahip: eğilim (dönem toplamı ve her kova; haftalık ve aylık) = liste
 *   DL-04  danışman own / own_pool / all: kendi Radar'ı = kendi listesi; listedeki her müşteri müşteri tablosunda da görünür,
 *          yetkisi dışındaki müşterinin kimliği hiçbir hücrede dönmez
 *   DL-05  arşivli, silinmiş, süresi dolmuş ve kiralık / satılık ayrımı elle hesapla
 *   DL-06  sayfalama: sayfalar birleşince toplam kadar tekil kimlik; sıra yeni kayıt önce; geçersiz sayfa reddedilir
 *   DL-07  başka ofis, editör ve ziyaretçi reddedilir; Başlangıç feature_unavailable; başka ofisin bölgesi kendi kayıtlarını verir
 *   DL-08  geçersiz hücre invalid_filter; boş hücre (varlık yoklaması) null; çıktıda yalnız total ve ids
 *   DL-09  katalog: invoker, stable, boş search_path, özel plan ayarı; anon / PUBLIC çalıştıramaz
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
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) throw new Error('NEXT_PUBLIC_SUPABASE_URL yerel değil');
if (dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) throw new Error('DB_URL yerel değil');
if (process.env.CI && !dbUrl) throw new Error('CI: DB_URL tanımlı değil');
const missing = !url || !anonKey || !serviceKey;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
const anon = missing ? null : createClient(url, anonKey, opts);
let skip = missing ? 'Supabase anahtarları tanımlı değil' : !dbUrl ? 'DB_URL tanımlı değil' : false;

const execFileP = promisify(execFile);
const psql = async (sql) => {
  const child = execFileP('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { maxBuffer: 1 << 22 });
  child.child.stdin.end(`${sql}\n`);
  return (await child).stdout.trim();
};
const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Dl-${randomBytes(8).toString('hex')}-7a`;
const users = [];
const orgs = [];
let prev;
let n = 0;
let tax;
let O;
let X;
let B;
const day = (ago) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);

async function makeOrg(label, roles, plan = 'profesyonel') {
  const org = await service
    .from('organizations')
    .insert({ slug: `dltest-${RUN}-${label}`, name: `Liste ${label}`, reference_prefix: await freePrefix(service, 'L'), status: 'active' })
    .select('id')
    .single();
  assert.ifError(org.error);
  orgs.push(org.data.id);
  assert.ifError((await service.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Liste ${label}` })).error);
  assert.ifError((await service.from('subscriptions').insert({ organization_id: org.data.id, plan_id: plan, status: 'active' })).error);
  const u = {};
  for (const [name, role] of Object.entries(roles)) {
    const email = `dl-${RUN}-${label}-${name}@example.test`;
    const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
    assert.ifError(error);
    users.push(data.user.id);
    const client = createClient(url, anonKey, opts);
    assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
    assert.ifError((await service.from('organization_members').insert({ organization_id: org.data.id, user_id: data.user.id, role, status: 'active' })).error);
    u[name] = { id: data.user.id, client };
  }
  return { id: org.data.id, u };
}
const setScope = async (scope) => assert.ifError((await service.from('crm_settings').update({ agent_scope: scope }).eq('organization_id', O.id)).error);

const q = (v) => (v === null || v === undefined ? 'null' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const arr = (v) => (v === null ? 'null' : `'{${v.join(',')}}'`);

function customerSql(org, { who = null, archived = false, deleted = false } = {}) {
  const id = randomUUID();
  n += 1;
  return {
    id,
    sql: `insert into public.customers (id, organization_id, full_name, phone, assigned_to, archived_at, deleted_at, created_at)
      values ('${id}', '${org}', 'Liste Kişi ${n}', '0555 66${String(n).padStart(5, '0')}', ${q(who)}, ${archived ? 'now()' : 'null'}, ${deleted ? 'now()' : 'null'},
              now() - interval '${100 + (n % 7)} days');`,
  };
}
function criterionSql(org, customer, c = {}) {
  const id = randomUUID();
  const locs = c.locs ?? [];
  const snap = (status) =>
    q(JSON.stringify({ listing_type: c.lt ?? 'sale', category: c.cat ?? null, status, locations: locs.map((l) => ({ city_id: l.city, district_id: l.d ?? null, neighborhood_id: l.nb ?? null })) }));
  const ago = c.ago ?? 40;
  return `insert into public.search_criteria (id, organization_id, customer_id, title, listing_type, category, property_type_ids, location_any,
      budget_min, budget_max, currency, budget_any, m2_min, m2_max, m2_any, room_counts, required_feature_ids, preferred_feature_ids, valid_until, status, notes,
      source, created_at, updated_at)
    values ('${id}', '${org}', '${customer}', 'Liste başlığı', '${c.lt ?? 'sale'}', ${q(c.cat ?? null)}, ${arr(c.types ?? null)}, ${Boolean(c.any)},
      ${q(c.bmin)}, ${q(c.bmax)}, '${c.cur ?? 'TRY'}', ${Boolean(c.bAny)}, ${q(c.mmin)}, ${q(c.mmax)}, ${Boolean(c.mAny)}, ${arr(c.rooms ?? null)}, ${arr(c.req ?? [])},
      ${arr(c.pref ?? [])}, ${q(c.until)}, '${c.status ?? 'active'}', 'not', '${c.src ?? 'panel'}', now() - interval '${ago} days', now() - interval '${ago} days');
    ${locs.map((l) => `insert into public.search_criteria_locations (criteria_id, organization_id, city_id, district_id, neighborhood_id) values ('${id}', '${org}', ${l.city}, ${q(l.d)}, ${q(l.nb)});`).join('\n')}
    insert into public.search_criteria_events (organization_id, criteria_id, version, action, snapshot, created_at) values ('${org}', '${id}', 1, 'created', ${snap('active')}::jsonb, now() - interval '${ago} days');
    ${['fulfilled', 'cancelled'].includes(c.status) ? `insert into public.search_criteria_events (organization_id, criteria_id, version, action, snapshot, created_at) values ('${org}', '${id}', 2, 'status', ${snap(c.status)}::jsonb, now() - interval '${Math.max(1, ago - 6)} days');` : ''}`;
}
function listingSql(org, { d, nb = null, price }) {
  n += 1;
  return `insert into public.properties (id, organization_id, slug, title, reference_no, listing_type, category, property_type_id, status, price, currency,
      city_id, district_id, neighborhood_id, gross_m2, room_count, living_room_count, published_at)
    values ('${randomUUID()}', '${org}', 'dl-${RUN}-${n}', 'Liste ilanı', 'DLX-2026-${String(n).padStart(4, '0')}${parseInt(RUN, 16) % 100000}', 'sale', 'konut', 1, 'published', ${price}, 'TRY',
      ${tax.city}, ${d}, ${q(nb)}, 120, 3, 1, now());`;
}

/** Sabit tohumlu üreteç (mulberry32): dağılım her koşuda aynı */
function rng(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const list = (client, org, filters, cell, extra = {}) =>
  client.rpc('crm_radar_customers', { p_org: org, p_filters: { listing_type: 'sale', ...filters }, p_cell: cell, p_limit: 100, ...extra });
const ok = (r) => {
  assert.ifError(r.error);
  return r.data;
};
const errText = (r) => (r.error ? `${r.error.message} ${r.error.code ?? ''}` : 'hata yok');

/** crm_radar çıktısındaki her hücre → [hücre adı, hücre] (ekrandaki bağlantılarla aynı adlar) */
function snapshotCells(s) {
  const p = s.profile;
  const kova = (ad, o) => [[`${ad}:farketmez`, o.any], [`${ad}:yok`, o.unspecified]];
  return [
    ['etkin', s.totals],
    ['beklemede', s.totals.on_hold],
    ['konum_farketmez', s.buckets.location_any],
    ['konumsuz', s.buckets.location_unknown],
    ...s.regions.map((r) => [`bolge:${r.id}`, r]),
    ...(s.upper ? [['ust', s.upper]] : []),
    ...p.budget.bands.map((b) => [`butce:${b.min}`, b]),
    ['butce:en_az', p.budget.min_only],
    ...kova('butce', p.budget),
    ...p.budget.other_currencies.filter((o) => !o.insufficient).map((o) => [`butce:${o.currency}`, o]),
    ...p.property_types.items.map((i) => [`tur:${i.id}`, i]),
    ...kova('tur', p.property_types),
    ...(p.rooms ? [...p.rooms.items.map((i) => [`oda:${i.rooms}`, i]), ...kova('oda', p.rooms)] : []),
    ...p.features.required.map((i) => [`zorunlu:${i.id}`, i]),
    ...p.features.preferred.map((i) => [`tercih:${i.id}`, i]),
    ...p.m2.bands.map((b) => [`m2:${b.min}`, b]),
    ['m2:en_az', p.m2.min_only],
    ...kova('m2', p.m2),
    ...Object.entries(p.sources).map(([k, c]) => [`kaynak:${k}`, c]),
  ];
}
/** Görünür hücrede sayı = liste; gizli (<5) hücrede liste boş değildir. Dönen: karşılaştırılan görünür ve sıfırdan büyük hücre sayısı */
async function compare(client, org, filters, cells, extra = {}, seen = undefined) {
  let shown = 0;
  await Promise.all(
    cells.map(async ([cell, c]) => {
      const d = ok(await list(client, org, filters, cell, extra));
      const where = `${JSON.stringify(filters)} ${cell}`;
      if (c.suppressed) assert.ok(d.total > 0, `${where}: gizli hücre`);
      else assert.equal(d.total, c.customers, where);
      assert.equal(d.ids.length, Math.min(100, d.total), `${where}: kimlik sayısı`);
      assert.equal(new Set(d.ids).size, d.ids.length, `${where}: tekil`);
      if (!c.suppressed && c.customers > 0) shown += 1;
      for (const id of d.ids) seen?.add(id);
    }),
  );
  return shown;
}
const filterSets = () => [
  {},
  { category: 'konut' },
  { category: 'arsa' },
  { city_id: tax.city },
  { city_id: tax.city, district_id: tax.d1 },
  { city_id: tax.city, currency: 'USD' },
  { listing_type: 'rent' },
  { scope: 'mine' },
];
const visibleIds = async (client) => new Set(ok(await client.from('customers').select('id').eq('organization_id', O.id).limit(1000)).map((r) => r.id));

before(async () => {
  if (skip) return;
  const probe = await service.rpc('crm_radar_customers', { p_org: randomUUID(), p_filters: {} });
  if (probe.error && /PGRST202|42883|Could not find/.test(errText(probe))) {
    if (process.env.CI) throw new Error('CI: bekleyen migration (demand_radar_list) uygulanmamış');
    skip = 'crm_radar_customers bu veritabanında yok (supabase/pending)';
    return;
  }
  prev = ok(await service.from('platform_settings').select('enforce_feature_matrix, restricted_edit_lock, enforce_subscription_policy').eq('id', true).single());
  assert.ifError((await service.from('platform_settings').update({ enforce_feature_matrix: true, restricted_edit_lock: false, enforce_subscription_policy: false }).eq('id', true)).error);
  const t = (
    await psql(`select d1.city_id, d1.id, d2.id, d3.id, nb.id, nb2.id, (select c.id from public.cities c where c.id <> d1.city_id order by c.id limit 1),
        (select string_agg(x.id::text, ',') from (select id from public.features order by id limit 3) x)
      from public.districts d1 join public.districts d2 on d2.city_id = d1.city_id and d2.id <> d1.id
      join public.districts d3 on d3.city_id = d1.city_id and d3.id not in (d1.id, d2.id)
      join public.neighborhoods nb on nb.district_id = d1.id join public.neighborhoods nb2 on nb2.district_id = d1.id and nb2.id <> nb.id
     order by d1.id, d2.id, d3.id, nb.id, nb2.id limit 1`)
  ).split('|');
  tax = { city: +t[0], d1: +t[1], d2: +t[2], d3: +t[3], nb1: +t[4], nb2: +t[5], city2: +t[6], feats: t[7].split(',').map(Number) };
  O = await makeOrg('ana', { owner: 'owner', admin: 'admin', agent: 'agent', other: 'agent', editor: 'editor' });
  X = await makeOrg('baska', { owner: 'owner' });
  B = await makeOrg('baslangic', { owner: 'owner' }, 'baslangic');
  const r = rng(20270626);
  const pick = (xs) => xs[Math.floor(r() * xs.length)];
  const C = tax.city;
  const loc = () =>
    pick([
      { city: C, d: tax.d1 }, { city: C, d: tax.d1, nb: tax.nb1 }, { city: C, d: tax.d1, nb: tax.nb1 }, { city: C, d: tax.d1, nb: tax.nb2 },
      { city: C, d: tax.d2 }, { city: C, d: tax.d3 }, { city: C }, { city: tax.city2 },
    ]);
  const sql = [];
  for (let i = 0; i < 150; i += 1) {
    const cu = customerSql(O.id, { who: pick([O.u.agent.id, O.u.agent.id, O.u.other.id, null]), archived: r() < 0.06, deleted: r() < 0.04 });
    sql.push(cu.sql);
    for (let k = 0; k < pick([1, 1, 2, 3]); k += 1) {
      const where = r();
      const b = r();
      const m = r();
      const max = pick([1_500_000, 2_000_000, 3_200_000, 4_000_000, 5_900_000, 8_000_000, 25_000_000]);
      const locs = where < 0.12 ? [] : [loc(), ...(r() < 0.3 ? [loc()] : [])].filter((l, j, xs) => xs.findIndex((x) => JSON.stringify(x) === JSON.stringify(l)) === j);
      const rent = r() < 0.2;
      sql.push(
        criterionSql(O.id, cu.id, {
          lt: rent ? 'rent' : 'sale',
          cat: pick(['konut', 'konut', 'konut', 'arsa', null]),
          any: where < 0.06,
          locs,
          bAny: b < 0.1,
          bmin: b > 0.2 && b < 0.4 ? (rent ? 10_000 : 1_000_000) : null,
          bmax: b > 0.3 ? (rent ? max / 100 : max) : null,
          cur: r() < 0.2 ? 'USD' : 'TRY',
          mAny: m < 0.1,
          mmin: m > 0.2 && m < 0.5 ? 60 : null,
          mmax: m > 0.4 ? pick([74, 75, 99, 120, 200, 450]) : null,
          types: pick([null, [], [1], [1, 2]]),
          rooms: pick([null, [], [2], [2, 3], [3]]),
          // Zorunlu ve tercih kümeleri ayrık olmalı
          req: r() < 0.3 ? [tax.feats[0]] : [],
          pref: r() < 0.4 ? pick([[tax.feats[1]], tax.feats.slice(1)]) : [],
          until: r() < 0.05 ? day(3) : null,
          status: pick(['active', 'active', 'active', 'active', 'active', 'on_hold', 'fulfilled', 'cancelled']),
          src: pick(['panel', 'web', 'lead']),
          ago: 8 + Math.floor(r() * 80),
        }),
      );
    }
  }
  for (const [d, nb, price] of [[tax.d1, tax.nb1, 3_000_000], [tax.d1, tax.nb2, 5_000_000], [tax.d2, null, 1_900_000]]) sql.push(listingSql(O.id, { d, nb, price }));
  // Başka ofis: aynı bölgede 7 müşteri
  for (let i = 0; i < 7; i += 1) {
    const cu = customerSql(X.id);
    sql.push(cu.sql, criterionSql(X.id, cu.id, { cat: 'konut', locs: [{ city: C, d: tax.d1 }], bmax: 3_000_000 }));
  }
  await psql(`begin; set local session_replication_role = replica; ${sql.join('\n')} commit; analyze public.search_criteria; analyze public.search_criteria_locations;`);
});

after(async () => {
  if (missing) return;
  if (prev) await service.from('platform_settings').update(prev).eq('id', true);
  for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

describe('DL Talep Radar sayısı = müşteri listesi', () => {
  test('DL-01 sahip: her görünür hücre, her süzgeçte', async (t) => {
    if (skip) return t.skip(skip);
    let shown = 0;
    for (const f of filterSets()) {
      const s = ok(await O.u.owner.client.rpc('crm_radar', { p_org: O.id, p_filters: { listing_type: 'sale', ...f } }));
      shown += await compare(O.u.owner.client, O.id, f, snapshotCells(s));
    }
    assert.ok(shown > 120, `karşılaştırılan görünür hücre: ${shown}`);
  });

  test('DL-02 yönetici: karşılanmamış talep', async (t) => {
    if (skip) return t.skip(skip);
    let shown = 0;
    for (const f of [{}, { category: 'konut' }, { city_id: tax.city }, { city_id: tax.city, district_id: tax.d1 }]) {
      const g = ok(await O.u.admin.client.rpc('crm_radar_gap', { p_org: O.id, p_filters: { listing_type: 'sale', ...f } }));
      const cells = [['etkin', g.totals.active], ['karsilanmamis', g.totals.unmet], ...g.regions.flatMap((r) => [[`bolge:${r.id}`, r.demand], [`bolge_karsilanmamis:${r.id}`, r.unmet]])];
      // Karşılanan 1–4 iken karşılanmamış da gizlenir; 0 karşılanmamış hücre gizlenmişse liste boş olabilir
      const visible = cells.filter(([, c]) => !c.suppressed);
      shown += await compare(O.u.admin.client, O.id, f, visible);
      const unmet = ok(await list(O.u.admin.client, O.id, f, 'karsilanmamis'));
      const active = ok(await list(O.u.admin.client, O.id, f, 'etkin'));
      assert.ok(unmet.total > 0 && unmet.total < active.total, 'karşılanan ve karşılanmayan var');
      assert.ok(unmet.ids.every((id) => active.ids.includes(id)), 'karşılanmamış ⊂ etkin');
    }
    assert.ok(shown >= 12, `karşılaştırılan görünür hücre: ${shown}`);
  });

  test('DL-02b karşılanmamış talep: büyük ofisin ön süzgeçli yolu', async (t) => {
    if (skip) return t.skip(skip);
    const org = await makeOrg('buyuk', { owner: 'owner', agent: 'agent' });
    assert.ifError((await service.from('crm_settings').update({ agent_scope: 'own' }).eq('organization_id', org.id)).error);
    // Tek işlemde kurulur, gerçek kullanıcı yetkisiyle okunur, geri alınır. 1600 uzak müşteri × 1202 ilan tam yol sınırını aşar;
    // D1'de 60 (3'te 1'inin bütçesi 3 M ilana yeter), D2'de 24 müşteri (ilan 9 M, kimsenin bütçesi yetmez). Yarısı danışmanın.
    const stats = 'analyze public.customers, public.search_criteria, public.search_criteria_locations, public.properties;';
    const seed = `
      create temp table dl_buyuk on commit drop as
        select g, gen_random_uuid() as cu, gen_random_uuid() as cr, case when g % 2 = 0 then '${org.u.agent.id}'::uuid end as who,
               case when g <= 60 then ${tax.d1} when g <= 84 then ${tax.d2} end as d, case when g % 3 = 0 then 3500000 else 2200000 end as bmax
          from generate_series(1, 1684) g;
      insert into public.customers (id, organization_id, full_name, phone, assigned_to, created_at)
        select cu, '${org.id}', 'Büyük Kişi ' || g, '0555 77' || lpad(g::text, 5, '0'), who, now() - interval '90 days' from dl_buyuk;
      insert into public.search_criteria (id, organization_id, customer_id, title, listing_type, category, location_any, budget_max, currency, status, source)
        select cr, '${org.id}', cu, 'Büyük liste', 'sale', 'konut', false, bmax, 'TRY', 'active', 'panel' from dl_buyuk;
      insert into public.search_criteria_locations (criteria_id, organization_id, city_id, district_id)
        select cr, '${org.id}', case when d is null then ${tax.city2} else ${tax.city} end, d from dl_buyuk;
      insert into public.properties (id, organization_id, slug, title, reference_no, listing_type, category, property_type_id, status, price, currency,
          city_id, district_id, gross_m2, room_count, living_room_count, published_at)
        select gen_random_uuid(), '${org.id}', 'dlb-${RUN}-' || g, 'Büyük ofis ilanı', 'DLB-2026-' || lpad(g::text, 5, '0'), 'sale', 'konut', 1, 'published', case when g = 2 then 9000000 else 3000000 end, 'TRY',
               case when g <= 2 then ${tax.city} else ${tax.city2} end,
               case g when 1 then ${tax.d1} when 2 then ${tax.d2} else (select id from public.districts where city_id = ${tax.city2} order by id limit 1) end,
               120, 3, 1, now()
          from generate_series(1, 1202) g;
      ${stats}`;
    const filters = [{ city_id: tax.city }, { city_id: tax.city, district_id: tax.d1 }, { city_id: tax.city, district_id: tax.d2 }];
    // Genel plan zorlanır: kriter başına eşleme genel planla her kriterde bütün ofisi tarar ve API süre sınırını (8 sn) aşar; liste
    // fonksiyonu kendi ayarıyla (plan_cache_mode) bundan etkilenmemelidir. Sayılar ayrı okunur, bu kıyas onların planını sınamaz.
    const read = (user) => `
      select set_config('request.jwt.claims', '{"sub":"${user.id}","role":"authenticated","aal":"aal1"}', true) \\g /dev/null
      set local role authenticated;
      ${filters
        .map((f) => {
          const pf = `'${JSON.stringify({ listing_type: 'sale', ...f })}'`;
          const cells = ['karsilanmamis', 'etkin', ...(f.district_id ? [] : [tax.d1, tax.d2].flatMap((d) => [`bolge_karsilanmamis:${d}`, `bolge:${d}`]))];
          return `set local plan_cache_mode = 'force_custom_plan';
            select jsonb_build_object('gap', public.crm_radar_gap('${org.id}', ${pf}))::text;
            set local plan_cache_mode = 'force_generic_plan';
            ${cells.map((c) => `select jsonb_build_object('${c}', public.crm_radar_customers(p_org => '${org.id}', p_filters => ${pf}, p_cell => '${c}', p_limit => 100))::text;`).join('\n')}`;
        })
        .join('\n')}
      reset role;`;
    const lines = (await psql(`begin; set local session_replication_role = replica; ${seed} set local statement_timeout = '8s'; ${read(org.u.owner)} ${read(org.u.agent)} rollback; ${stats}`))
      .split('\n')
      .filter((l) => l.startsWith('{'))
      .map((l) => JSON.parse(l));
    // Her sayı satırını kendi listeleri izler
    const out = [];
    for (const l of lines) {
      if (l.gap) out.push({ gap: l.gap, list: {} });
      else Object.assign(out.at(-1).list, l);
    }
    assert.equal(out.length, filters.length * 2);
    // [il geneli, D1, D2] karşılanmamış / etkin; elle hesap: D1'de 60 kişiden 20'si (danışmanda 30'dan 10'u) eşleşir, D2'de kimse
    for (const [who, base, want] of [['sahip', 0, [[64, 84], [40, 60], [24, 24]]], ['danışman', filters.length, [[32, 42], [20, 30], [12, 12]]]]) {
      filters.forEach((f, i) => {
        const { gap, list: got } = out[base + i];
        const where = `${who} ${JSON.stringify(f)}`;
        assert.equal(gap.meta.path, 'prefilter', where);
        assert.deepEqual([gap.totals.unmet.customers, gap.totals.active.customers], want[i], where);
        const pairs = [['karsilanmamis', gap.totals.unmet], ['etkin', gap.totals.active]];
        if (!f.district_id)
          for (const [d, w] of [[tax.d1, want[1]], [tax.d2, want[2]]]) {
            const r = gap.regions.find((x) => x.id === d);
            assert.deepEqual([r.unmet.customers, r.demand.customers], w, `${where} bölge`);
            pairs.push([`bolge_karsilanmamis:${d}`, r.unmet], [`bolge:${d}`, r.demand]);
          }
        for (const [cell, c] of pairs) {
          assert.equal(got[cell].total, c.customers, `${where} ${cell}`);
          assert.equal(new Set(got[cell].ids).size, c.customers, `${where} ${cell}: tekil kimlik`);
        }
        assert.ok(got.karsilanmamis.ids.every((id) => got.etkin.ids.includes(id)), `${where}: karşılanmamış ⊂ etkin`);
      });
    }
  });

  test('DL-03 sahip: eğilim', async (t) => {
    if (skip) return t.skip(skip);
    let shown = 0;
    for (const [from, to] of [[day(56), day(0)], [day(200), day(0)]]) {
      for (const f of [{}, { city_id: tax.city }, { listing_type: 'rent' }]) {
        const filters = { listing_type: 'sale', ...f };
        const d = ok(await O.u.owner.client.rpc('crm_radar_trend', { p_org: O.id, p_from: from, p_to: to, p_as_of: new Date().toISOString(), p_filters: filters }));
        const cells = [['yeni', 'new'], ['karsilanan', 'fulfilled'], ['iptal', 'cancelled']].flatMap(([ad, k]) => [[ad, d.totals[k]], ...d.series.map((s) => [`${ad}:${s.start}`, s[k]])]);
        shown += await compare(O.u.owner.client, O.id, f, cells, { p_from: from, p_to: to });
      }
    }
    assert.ok(shown > 15, `karşılaştırılan görünür hücre: ${shown}`);
    assert.match(errText(await list(O.u.owner.client, O.id, {}, 'yeni', { p_from: day(3), p_to: day(0) })), /invalid_range/);
    assert.match(errText(await list(O.u.owner.client, O.id, {}, 'yeni')), /invalid_range/);
  });

  test('DL-04 danışman: kendi Radar sayısı = kendi listesi, görmediği müşteri hiç dönmez', async (t) => {
    if (skip) return t.skip(skip);
    const me = O.u.agent.client;
    const owner = ok(await list(O.u.owner.client, O.id, {}, 'etkin')).total;
    const totals = {};
    for (const scope of ['own', 'own_pool', 'all']) {
      await setScope(scope);
      const seen = new Set();
      for (const f of filterSets()) {
        const s = ok(await me.rpc('crm_radar', { p_org: O.id, p_filters: { listing_type: 'sale', ...f } }));
        await compare(me, O.id, f, snapshotCells(s), {}, seen);
      }
      for (const cell of ['karsilanmamis', `bolge_karsilanmamis:${tax.city}`]) for (const id of ok(await list(me, O.id, {}, cell)).ids) seen.add(id);
      for (const id of ok(await list(me, O.id, {}, 'yeni', { p_from: day(80), p_to: day(0) })).ids) seen.add(id);
      const visible = await visibleIds(me);
      for (const id of seen) assert.ok(visible.has(id), `${scope}: görünmeyen müşteri listede`);
      totals[scope] = ok(await list(me, O.id, {}, 'etkin')).total;
      if (scope === 'own') {
        const who = ok(await service.from('customers').select('assigned_to').in('id', [...seen]));
        assert.ok(who.every((r) => r.assigned_to === O.u.agent.id), 'own: yalnız kendi müşterileri');
      }
    }
    await setScope('own');
    assert.ok(totals.own < totals.own_pool && totals.own_pool < totals.all, JSON.stringify(totals));
    assert.equal(totals.all, owner);
  });

  test('DL-05 sayılmayan kayıtlar listede yok', async (t) => {
    if (skip) return t.skip(skip);
    const org = await makeOrg('elle', { owner: 'owner' });
    const ks = { a: {}, b: {}, arsivli: { archived: true }, silinmis: { deleted: true }, suresi: {}, kiralik: {}, bekleyen: {} };
    const id = {};
    const sql = [];
    for (const [k, v] of Object.entries(ks)) {
      const c = customerSql(org.id, v);
      id[k] = c.id;
      sql.push(c.sql, criterionSql(org.id, c.id, { cat: 'konut', locs: [{ city: tax.city, d: tax.d1 }], bmax: k === 'b' ? 4_000_000 : 3_999_999,
        ...(k === 'suresi' ? { until: day(5) } : {}), ...(k === 'kiralik' ? { lt: 'rent' } : {}), ...(k === 'bekleyen' ? { status: 'on_hold' } : {}) }));
    }
    await psql(`begin; set local session_replication_role = replica; ${sql.join('\n')} commit;`);
    const get = async (cell, f = {}) => ok(await list(org.u.owner.client, org.id, f, cell)).ids.sort();
    assert.deepEqual(await get('etkin'), [id.a, id.b].sort());
    assert.deepEqual(await get(`bolge:${tax.d1}`, { city_id: tax.city }), [id.a, id.b].sort());
    assert.deepEqual(await get(`bolge:${tax.d2}`, { city_id: tax.city }), []);
    // Sınır değer üst banda düşer
    assert.deepEqual(await get('butce:2000000'), [id.a]);
    assert.deepEqual(await get('butce:4000000'), [id.b]);
    assert.deepEqual(await get('etkin', { listing_type: 'rent' }), [id.kiralik]);
    assert.deepEqual(await get('beklemede'), [id.bekleyen]);
  });

  test('DL-06 sayfalama', async (t) => {
    if (skip) return t.skip(skip);
    const me = O.u.owner.client;
    const all = [];
    let total = 1;
    for (let off = 0; off < total; off += 25) {
      const d = ok(await list(me, O.id, {}, 'etkin', { p_limit: 25, p_offset: off }));
      total = d.total;
      all.push(...d.ids);
    }
    assert.ok(total > 50);
    assert.equal(all.length, total);
    assert.equal(new Set(all).size, total);
    const created = new Map(ok(await me.from('customers').select('id, created_at').in('id', all.slice(0, 60))).map((r) => [r.id, r.created_at]));
    const at = all.slice(0, 60).map((id) => created.get(id));
    assert.deepEqual(at, [...at].sort().reverse());
    assert.deepEqual(ok(await list(me, O.id, {}, 'etkin', { p_offset: 100_000 })), { total, ids: [] });
    for (const bad of [{ p_limit: 0 }, { p_limit: 101 }, { p_offset: -1 }]) assert.match(errText(await list(me, O.id, {}, 'etkin', bad)), /invalid_filter/);
  });
});

describe('DL yetki', () => {
  test('DL-07 başka ofis, editör, ziyaretçi, paket', async (t) => {
    if (skip) return t.skip(skip);
    for (const cell of ['etkin', 'karsilanmamis', 'beklemede', null]) {
      assert.match(errText(await list(X.u.owner.client, O.id, {}, cell)), /forbidden/);
      assert.match(errText(await list(O.u.owner.client, X.id, {}, cell)), /forbidden/);
      assert.match(errText(await list(O.u.editor.client, O.id, {}, cell)), /forbidden/);
      assert.match(errText(await list(B.u.owner.client, B.id, {}, cell)), /feature_unavailable/);
      assert.match(errText(await list(anon, O.id, {}, cell)), /permission denied|42501/);
    }
    // Aynı bölge: her ofis yalnız kendi müşterilerini alır
    const x = ok(await list(X.u.owner.client, X.id, { city_id: tax.city }, `bolge:${tax.d1}`));
    assert.equal(x.total, 7);
    const o = ok(await list(O.u.owner.client, O.id, { city_id: tax.city }, `bolge:${tax.d1}`));
    assert.equal(o.ids.filter((id) => x.ids.includes(id)).length, 0);
  });

  test('DL-08 geçersiz hücre ve çıktı anahtarları', async (t) => {
    if (skip) return t.skip(skip);
    const me = O.u.owner.client;
    for (const cell of ['', 'bilinmeyen', 'etkin:1', 'bolge', 'bolge:x', 'bolge:-1', 'bolge:99999999999', 'butce:123', 'butce:TRY', 'butce:JPY', 'm2:80', 'tur:abc', 'kaynak:portal', 'yeni:2026-13-40', "etkin' or 1=1"])
      assert.match(errText(await list(me, O.id, {}, cell, { p_from: day(56), p_to: day(0) })), /invalid_filter/, cell);
    assert.match(errText(await list(me, O.id, {}, 'yeni:2026-02-30', { p_from: day(56), p_to: day(0) })), /invalid_filter/);
    assert.match(errText(await list(me, O.id, { bilinmeyen: 1 }, 'etkin')), /invalid_filter/);
    assert.equal(ok(await list(me, O.id, {}, null)), null);
    const d = ok(await list(me, O.id, {}, 'etkin'));
    assert.deepEqual(Object.keys(d).sort(), ['ids', 'total']);
    assert.ok(d.ids.every((x) => /^[0-9a-f-]{36}$/.test(x)));
  });

  test('DL-09 katalog', async (t) => {
    if (skip) return t.skip(skip);
    assert.equal(
      await psql(`select p.prosecdef, p.provolatile, array_to_string(p.proconfig, ','), has_function_privilege('anon', p.oid, 'execute'), has_function_privilege('authenticated', p.oid, 'execute'),
        exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'crm_radar_customers'`),
      'f|s|search_path="",plan_cache_mode=force_custom_plan|f|t|f',
    );
  });
});
