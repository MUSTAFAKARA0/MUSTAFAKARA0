/**
 * Talep Radar · ARŞİVLENMİŞ müşteri kuralı (customers.archived_at is not null) — DR (20270510000001_demand_radar.sql) ve
 * DRG (20270517000001_demand_radar_gap.sql).
 *
 * Kural: müşteri listesi varsayılanı arşivlileri gizler; Radar'daki sayı listeyle uyuşmalıdır. Arşivli müşterinin kriterleri
 * HİÇBİR Radar çıktısında sayılmaz (üst kartlar, bölge tablosu, profil, eğilim, karşılanmayan talep, en çok aranan ilanlar) ve
 * k = 5 gizleme sınırı arşivli HARİÇ sayıyla hesaplanır. Mevcut dışlamalar (silinmiş / anonimleştirilmiş / birleştirilmiş)
 * ve ikincil bastırma kuralları değişmez (demand-radar.test.mjs ve demand-radar-gap.test.mjs bunları ayrıca sınar).
 *
 * Veri (Ankara benzeri test ili; D1, D2 ilçe; satılık konut TRY; elle hesaplanmıştır, üretim mantığı tekrar edilmez)
 *   D1  : 5 etkin müşteri + 3 ARŞİVLİ müşteri; hepsinin kriteri üst 3.200.000; P1 (D1, 3.000.000) hepsine TAM uyar
 *   D2  : 3 etkin müşteri + 2 ARŞİVLİ müşteri; hepsinin kriteri üst 1.500.000; P3 (D2, 2.000.000) uymaz (karşılanmamış)
 *   Beklemede: 1 etkin müşteri + 4 ARŞİVLİ müşteri (D1, on_hold)
 *   Arşivli sayılsaydı: D1 8, D2 5 (görünür olurdu), beklemede 5 (görünür olurdu); arşivli hariç: D1 5, D2 3 (<5), beklemede 1 (<5)
 *
 *   TA-01  _crm_radar_active arşivli müşterinin kriterini döndürmez (kimlik düzeyinde)
 *   TA-02  crm_radar: üst kartlar 8 müşteri (13 değil), beklemede bastırılır (5 değil); il 8; ilçe D1 5, D2 bastırılır; kaynak 8
 *   TA-03  crm_radar_trend: D1 süzgecinde Ekim 6 (13 değil); D2 süzgecinde Kasım bastırılır (5 değil); toplam yeni 6 / bastırılmış
 *   TA-04  crm_radar_gap: etkin 8; D1 talebi 5, D2 talebi ve karşılanmamışı bastırılır; P1 5 müşteri (8 değil)
 *   TA-05  arşivden çıkarılınca (archived_at = null) aynı kriterler yeniden sayılır (kural dinamiktir, kalıcı bayrak değil)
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
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; Talep Radar arşiv testleri yalnızca yerel Supabase ile çalışır`);
}
if (dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) throw new Error('DB_URL yerel değil');
if (process.env.CI && !dbUrl) throw new Error('CI: DB_URL tanımlı değil (Talep Radar arşiv veri seti psql ile kurulur)');
const missing = !url || !anonKey || !serviceKey;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
let skip = missing ? 'Supabase anahtarları tanımlı değil' : !dbUrl ? 'DB_URL tanımlı değil' : false;

const execFileP = promisify(execFile);
const psqlSql = async (sql) => {
  const child = execFileP('psql', [dbUrl, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { maxBuffer: 1 << 22 });
  child.child.stdin.end(`${sql}\n`);
  return (await child).stdout.trim();
};

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Da-${randomBytes(8).toString('hex')}-7a`;
const users = [];
const orgs = [];
let prev;
let n = 0;
let tax;
const CU = {};
const CR = {};
const PR = {};
let X; // ofis (Profesyonel; sahip her müşteriyi görür)

async function makeUser(label) {
  const email = `da-${RUN}-${label}-${++n}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id: data.user.id, client };
}

async function makeOrg(label) {
  const org = await service
    .from('organizations')
    .insert({ slug: `datest-${RUN}-${label}`, name: `Arşiv ${label}`, reference_prefix: await freePrefix(service, 'A'), status: 'active' })
    .select('id')
    .single();
  assert.ifError(org.error);
  orgs.push(org.data.id);
  assert.ifError((await service.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Arşiv ${label}` })).error);
  assert.ifError((await service.from('subscriptions').insert({ organization_id: org.data.id, plan_id: 'profesyonel', status: 'active' })).error);
  assert.ifError((await service.from('crm_settings').update({ agent_scope: 'all' }).eq('organization_id', org.data.id)).error);
  const owner = await makeUser(`${label}-owner`);
  assert.ifError((await service.from('organization_members').insert({ organization_id: org.data.id, user_id: owner.id, role: 'owner', status: 'active' })).error);
  return { id: org.data.id, owner };
}

const q = (v) => (v === null || v === undefined ? 'null' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const settings = async (patch) => assert.ifError((await service.from('platform_settings').update(patch).eq('id', true)).error);

function custSql(org, key, c = {}) {
  const id = randomUUID();
  CU[key] = id;
  return `insert into public.customers (id, organization_id, full_name, phone, archived_at, created_at)
    values ('${id}', '${org}', 'Arşiv Gizli ${key}', '0555 77${String(++n).padStart(5, '0')}', ${c.archived ? "'2026-11-01T10:00:00+03'" : 'null'},
            '2026-09-01T10:00:00+03');`;
}

function critSql(org, key, customer, c = {}) {
  const id = randomUUID();
  CR[key] = id;
  return `insert into public.search_criteria (id, organization_id, customer_id, title, listing_type, category, property_type_ids, location_any,
      budget_min, budget_max, currency, budget_any, m2_any, room_counts, required_feature_ids, preferred_feature_ids, valid_until, status, notes,
      source, created_at, updated_at)
    values ('${id}', '${org}', '${customer}', 'Gizli başlık ${key}', 'sale', 'konut', null, false,
      null, ${q(c.bmax)}, 'TRY', false, false, null, '{}', '{}', null, '${c.status ?? 'active'}', 'gizli not', 'panel',
      ${q(c.at ?? '2026-10-01T10:00:00+03')}, ${q(c.at ?? '2026-10-01T10:00:00+03')});
    insert into public.search_criteria_locations (criteria_id, organization_id, city_id, district_id, neighborhood_id) values ('${id}', '${org}', ${tax.city}, ${c.d}, null);
    insert into public.search_criteria_events (organization_id, criteria_id, version, action, snapshot, created_at)
      values ('${org}', '${id}', 1, 'created', ${q(
        JSON.stringify({ listing_type: 'sale', category: 'konut', status: c.status ?? 'active', locations: [{ city_id: tax.city, district_id: c.d, neighborhood_id: null }] }),
      )}::jsonb, ${q(c.at ?? '2026-10-01T10:00:00+03')});`;
}

let refSeq = 0;
function propSql(org, key, d, price) {
  const id = randomUUID();
  PR[key] = id;
  return `insert into public.properties (id, organization_id, slug, title, reference_no, listing_type, category, property_type_id, status, price, currency,
      city_id, district_id, neighborhood_id, gross_m2, room_count, living_room_count, published_at)
    values ('${id}', '${org}', 'da-${RUN}-${key.toLowerCase()}-${++refSeq}', 'Arşiv İlan ${key}', 'DAX-2026-${String(refSeq).padStart(4, '0')}${parseInt(RUN, 16) % 100000}',
      'sale', 'konut', 1, 'published', ${price}, 'TRY', ${tax.city}, ${d}, null, 120, 3, 1, '2026-12-01T10:00:00+03');`;
}

const errText = (r) => (r.error ? `${r.error.message} ${r.error.hint ?? ''} ${r.error.code ?? ''}` : '');
const ok = (r) => {
  assert.ifError(r.error);
  return r.data;
};
const cell = (customers, criteria = customers) => ({ customers, criteria, suppressed: false });
const cnt = (customers) => ({ customers, suppressed: false });
const HIDDEN = { customers: null, criteria: null, suppressed: true };
const HID = { customers: null, suppressed: true };
const region = (d, id) => d.regions.find((r) => r.id === id);
const owner = () => X.owner.client;
const radar = (filters = {}) => owner().rpc('crm_radar', { p_org: X.id, p_filters: { listing_type: 'sale', ...filters } });
const gap = (filters = {}) => owner().rpc('crm_radar_gap', { p_org: X.id, p_filters: { listing_type: 'sale', ...filters } });
const trend = (filters = {}) =>
  owner().rpc('crm_radar_trend', {
    p_org: X.id,
    p_from: '2026-09-01',
    p_to: '2026-11-30',
    p_as_of: '2026-12-10T12:00:00+03:00',
    p_filters: { listing_type: 'sale', ...filters },
  });

before(async () => {
  if (skip) return;
  const probe = await service.rpc('crm_radar_gap', { p_org: '00000000-0000-0000-0000-000000000000', p_filters: { listing_type: 'sale' } });
  if (probe.error && /PGRST202|42883|Could not find/.test(errText(probe))) {
    if (process.env.CI) throw new Error('CI: P5 bekleyen migration (demand_radar / demand_radar_gap) uygulanmamış');
    skip = 'crm_radar_gap bu veritabanında yok (supabase/pending)';
    return;
  }
  prev = (await service.from('platform_settings').select('enforce_feature_matrix, restricted_edit_lock, enforce_subscription_policy').eq('id', true).single())
    .data;
  await settings({ enforce_feature_matrix: true, restricted_edit_lock: false, enforce_subscription_policy: false });
  const t = (
    await psqlSql(`select d1.city_id, d1.id, d2.id from public.districts d1 join public.districts d2 on d2.city_id = d1.city_id and d2.id <> d1.id
     order by d1.id, d2.id limit 1`)
  ).split('|');
  tax = { city: Number(t[0]), d1: Number(t[1]), d2: Number(t[2]) };
  X = await makeOrg('main');
  const parts = [];
  // D1: 5 etkin (E1x) + 3 arşivli (R1x); kriterler 10.10'da oluşturuldu (Ekim)
  const add = (prefix, count, archived, d, bmax, status = 'active', at = '2026-10-10T10:00:00+03') => {
    for (let i = 1; i <= count; i++) {
      const k = `${prefix}${i}`;
      parts.push(custSql(X.id, k, { archived }));
      parts.push(critSql(X.id, k, CU[k], { d, bmax, status, at }));
    }
  };
  add('E1', 5, false, tax.d1, 3200000);
  add('R1', 3, true, tax.d1, 3200000);
  // D2: 3 etkin + 2 arşivli; kriterler 10.11'de oluşturuldu (Kasım)
  add('E2', 3, false, tax.d2, 1500000, 'active', '2026-11-10T10:00:00+03');
  add('R2', 2, true, tax.d2, 1500000, 'active', '2026-11-10T10:00:00+03');
  // Beklemede (D1): 1 etkin müşteri + 4 arşivli
  add('H', 1, false, tax.d1, 3200000, 'on_hold');
  add('HR', 4, true, tax.d1, 3200000, 'on_hold');
  parts.push(propSql(X.id, 'P1', tax.d1, 3000000), propSql(X.id, 'P3', tax.d2, 2000000));
  await psqlSql(`begin; set local session_replication_role = replica;\n${parts.join('\n')}\ncommit;`);
});

after(async () => {
  if (missing) return;
  if (prev) await settings(prev);
  for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

describe('TA Talep Radar arşivli müşteri kuralı', () => {
  test('TA-01 etkin küme arşivli müşterinin kriterini içermez', async (t) => {
    if (skip) return t.skip(skip);
    const rows = ok(await owner().rpc('_crm_radar_active', { p_org: X.id, p_listing_type: 'sale', p_category: null, p_mine: false }));
    const archivedIds = new Set(Object.entries(CU).filter(([k]) => /^(R|HR)\d/.test(k)).map(([, v]) => v));
    assert.equal(archivedIds.size, 9);
    assert.deepEqual(
      rows.filter((r) => archivedIds.has(r.customer_id)).map((r) => r.criteria_id),
      [],
      'arşivli müşterinin etkin kriteri küme dışı',
    );
    assert.equal(rows.length, 8, '5 + 3 etkin müşteri (beklemede olan etkin kümede değildir)');
  });

  test('TA-02 crm_radar: üst kartlar, bölge tablosu, profil, beklemede', async (t) => {
    if (skip) return t.skip(skip);
    const d = ok(await radar());
    // Etkin 5 + 3 = 8 müşteri / 8 kriter (arşivli sayılsaydı 13); beklemede 1 etkin müşteri → bastırılır (arşivli sayılsaydı 5, görünür)
    assert.deepEqual(d.totals, { ...cell(8), on_hold: HIDDEN });
    assert.equal(d.regions.length, 1);
    assert.equal(d.regions[0].id, tax.city);
    assert.equal(d.regions[0].customers, 8, 'il: 8 müşteri (13 değil)');
    assert.deepEqual(d.profile.sources, { panel: cell(8), web: cell(0), lead: cell(0) });
    const dist = ok(await radar({ city_id: tax.city }));
    assert.equal(dist.meta.level, 'district');
    // D1: 5 (arşivli sayılsaydı 8) · D2: 3 → <5 bastırılır (arşivli sayılsaydı 5, görünür)
    assert.deepEqual({ c: region(dist, tax.d1).customers, s: region(dist, tax.d1).suppressed }, { c: 5, s: false });
    assert.deepEqual({ c: region(dist, tax.d2).customers, s: region(dist, tax.d2).suppressed }, { c: null, s: true });
    // Dar süzgeçte de aynı: D2 üst kartı 3 → bastırılır
    const d2 = ok(await radar({ city_id: tax.city, district_id: tax.d2 }));
    assert.deepEqual(d2.totals.customers, null);
    assert.equal(d2.totals.suppressed, true);
  });

  test('TA-03 crm_radar_trend: yeni kriter serisi arşivliyi saymaz', async (t) => {
    if (skip) return t.skip(skip);
    const d1 = ok(await trend({ city_id: tax.city, district_id: tax.d1 }));
    assert.equal(d1.meta.granularity, 'month');
    // Eylül 0 · Ekim 6 = 5 etkin + beklemede 1 (eğilim kriterin oluşturulmasını sayar; arşivli 3 + 4 sayılsaydı 13) · Kasım 0
    assert.deepEqual(
      d1.series.map((s) => [s.start, s.new.suppressed ? 'gizli' : s.new.customers]),
      [
        ['2026-09-01', 0],
        ['2026-10-01', 6],
        ['2026-11-01', 0],
      ],
    );
    assert.deepEqual(d1.totals.new, cnt(6));
    const d2 = ok(await trend({ city_id: tax.city, district_id: tax.d2 }));
    // Kasım: 3 etkin müşteri → bastırılır (arşivli sayılsaydı 5, görünür)
    assert.deepEqual(
      d2.series.map((s) => [s.start, s.new.suppressed ? 'gizli' : s.new.customers]),
      [
        ['2026-09-01', 0],
        ['2026-10-01', 0],
        ['2026-11-01', 'gizli'],
      ],
    );
    assert.deepEqual(d2.totals.new, HID);
  });

  test('TA-04 crm_radar_gap: etkin, bölge talebi, karşılanmayan, en çok aranan ilan', async (t) => {
    if (skip) return t.skip(skip);
    const d = ok(await gap());
    // Etkin 8 (13 değil). Karşılanmamış: D2'nin 3 etkin müşterisi (P3 üst sınırın üstünde) → <5 bastırılır (arşivli sayılsaydı 5, görünür)
    assert.deepEqual(d.totals, { active: cnt(8), unmet: HID });
    const dist = ok(await gap({ city_id: tax.city }));
    assert.deepEqual(region(dist, tax.d1).demand, cnt(5), 'D1 talebi 5 (8 değil)');
    assert.deepEqual(region(dist, tax.d1).unmet, cnt(0));
    assert.deepEqual(region(dist, tax.d2).demand, HID, 'D2 talebi 3 → bastırılır (5 değil)');
    assert.deepEqual(region(dist, tax.d2).unmet, HID);
    // P1'e tam uyan tekil müşteri: 5 (8 değil); P3'e uyan yok → listede yok
    assert.deepEqual(
      d.listings.map((l) => [l.id, l.customers]),
      [[PR.P1, cnt(5)]],
    );
  });

  test('TA-05 arşivden çıkarılan müşteri yeniden sayılır', async (t) => {
    if (skip) return t.skip(skip);
    await psqlSql(`update public.customers set archived_at = null where id in (${['R11', 'R12', 'R13'].map((k) => `'${CU[k]}'`).join(',')})`);
    const dist = ok(await radar({ city_id: tax.city }));
    assert.equal(region(dist, tax.d1).customers, 8);
    const g = ok(await gap());
    assert.deepEqual(g.totals.active, cnt(11));
    assert.deepEqual(g.listings.map((l) => [l.id, l.customers]), [[PR.P1, cnt(8)]]);
    await psqlSql(`update public.customers set archived_at = '2026-11-01T10:00:00+03' where id in (${['R11', 'R12', 'R13'].map((k) => `'${CU[k]}'`).join(',')})`);
  });
});
