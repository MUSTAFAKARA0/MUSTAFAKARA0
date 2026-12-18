/**
 * Müşteri listesi · bölge süzgeci (il / ilçe / mahalle) — veritabanı migration'ı YOK; sorgu çağıranın oturumuyla çalışır.
 * Süzgeç kuralı uygulamadaki modülden (src/modules/crm/region-filter.ts) alınır; test aynı sorguyu kurar.
 *
 *   RG-01  sahip: il / ilçe / mahalle düzeyinde birebir eşleşme; aynı müşterinin birden çok kriteri tek satır ve doğru sayı
 *   RG-02  etkin olmayan kriter (beklemede, karşılandı, iptal) ve süresi dolmuş kriter dahil değil; bugün biten dahil
 *   RG-03  "konum fark etmez" kriteri ve yalnız il seçili kriter ilçe süzgecinde yok; yalnız il kriteri il süzgecinde var
 *   RG-04  P2-A 'own': danışman süzgeçle yalnız kendi müşterilerini görür (başka danışmanınki ve havuz yok)
 *   RG-05  ofisler arası: başka ofisin kimliğiyle sorgu boş; aynı bölgede başka ofisin müşterisi görünmez
 *   RG-06  ziyaretçi (anon) hiçbir şey göremez
 *   RG-07  müşteri okuma izni (leads.read) olmayan rol (editör) süzgeçli sorguyu doğrudan gönderse de hiçbir satır göremez
 *   RG-08  arşivlenmiş müşteri: liste varsayılanında (archived_at is null) bölge süzgecinde yok; Arşiv görünümünde var
 *
 * Kriter veri seti psql ile (tetikleyiciler kapalı: geçmiş geçerlilik tarihi kurulabilsin) kurulur. SC uygulanmamışsa atlanır;
 * CI'da (CI=true) atlanmaz.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomBytes, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { freePrefix } from '../support/org-prefix.mjs';
import { REGION_EMBED, applyRegionFilter, istanbulToday } from '../../src/modules/crm/region-filter.ts';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; bölge süzgeci testleri yalnızca yerel Supabase ile çalışır`);
}
if (dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) throw new Error('DB_URL yerel değil');
if (process.env.CI && !dbUrl) throw new Error('CI: DB_URL tanımlı değil (kriter veri seti psql ile kurulur)');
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
const PASSWORD = `Rg-${randomBytes(8).toString('hex')}-7a`;
const users = [];
const orgs = [];
const CU = {};
let A;
let B;
let tax;
let n = 0;

async function makeUser(label) {
  const email = `rg-${RUN}-${label}-${++n}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id: data.user.id, client };
}

async function makeOrg(label, roles, scope) {
  const org = await service
    .from('organizations')
    .insert({ slug: `rgtest-${RUN}-${label}`, name: `Bölge ${label}`, reference_prefix: await freePrefix(service, 'B'), status: 'active' })
    .select('id')
    .single();
  assert.ifError(org.error);
  orgs.push(org.data.id);
  assert.ifError((await service.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Bölge ${label}` })).error);
  assert.ifError((await service.from('subscriptions').insert({ organization_id: org.data.id, plan_id: 'profesyonel', status: 'active' })).error);
  assert.ifError((await service.from('crm_settings').update({ agent_scope: scope }).eq('organization_id', org.data.id)).error);
  const u = {};
  for (const [name, role] of Object.entries(roles)) {
    u[name] = await makeUser(`${label}-${name}`);
    assert.ifError((await service.from('organization_members').insert({ organization_id: org.data.id, user_id: u[name].id, role, status: 'active' })).error);
  }
  return { id: org.data.id, u };
}

async function customer(key, org, assigned, extra = {}) {
  const r = await service
    .from('customers')
    .insert({ organization_id: org, full_name: `Bölge Müşteri ${key}`, email: `rg-${RUN}-${key}@example.test`, assigned_to: assigned ?? null, ...extra })
    .select('id')
    .single();
  assert.ifError(r.error);
  CU[key] = r.data.id;
}

const q = (v) => (v === null || v === undefined ? 'null' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
/** Kriter + konum satırları (locs: [[il, ilçe, mahalle]]) */
function critSql(org, customerKey, { status = 'active', until = null, locAny = false, locs = [] } = {}) {
  const id = randomUUID();
  const rows = locs.map(([c, d, nb]) => `('${id}', '${org}', ${c}, ${q(d)}, ${q(nb)})`).join(', ');
  return `insert into public.search_criteria (id, organization_id, customer_id, listing_type, location_any, valid_until, status)
      values ('${id}', '${org}', '${CU[customerKey]}', 'sale', ${locAny}, ${q(until)}, '${status}');
    ${rows ? `insert into public.search_criteria_locations (criteria_id, organization_id, city_id, district_id, neighborhood_id) values ${rows};` : ''}`;
}

/** Uygulamadaki liste sorgusunun bölge kısmı (listCustomersV2 ile aynı kurulum; varsayılan görünüm arşivlileri dışlar) */
async function listIn(client, orgId, region, { archived = false } = {}) {
  let query = client.from('customers').select(`id, ${REGION_EMBED}`, { count: 'exact' }).eq('organization_id', orgId).is('deleted_at', null);
  query = archived ? query.not('archived_at', 'is', null) : query.is('archived_at', null);
  query = applyRegionFilter(query, region, istanbulToday());
  const r = await query.order('created_at', { ascending: false }).order('id');
  assert.ifError(r.error);
  const keys = r.data.map((row) => Object.keys(CU).find((k) => CU[k] === row.id) ?? row.id).sort();
  assert.equal(r.count, r.data.length, 'sayı satır sayısıyla aynı (çoğalma yok)');
  return keys;
}

before(async () => {
  if (skip) return;
  const probe = await service.from('search_criteria_locations').select('id').limit(1);
  if (probe.error) {
    if (process.env.CI) throw new Error('CI: P2-D bekleyen migration (SC) uygulanmamış');
    skip = 'P2-D bekleyen migration (SC) bu veritabanında uygulanmamış';
    return;
  }
  const nb = (await service.from('neighborhoods').select('id, district_id, districts!inner(id, city_id)').limit(1).single()).data;
  const d2 = (await service.from('districts').select('id').eq('city_id', nb.districts.city_id).neq('id', nb.district_id).limit(1).single()).data;
  const nb2 = (await service.from('neighborhoods').select('id').eq('district_id', nb.district_id).neq('id', nb.id).limit(1).maybeSingle()).data;
  tax = { city: nb.districts.city_id, d1: nb.district_id, d2: d2.id, nb1: nb.id, nb2: nb2?.id ?? null };

  A = await makeOrg('a', { owner: 'owner', a1: 'agent', a2: 'agent', ed: 'editor' }, 'own');
  B = await makeOrg('b', { owner: 'owner' }, 'all');
  const a1 = A.u.a1.id;
  await customer('c1', A.id, a1);
  await customer('c2', A.id, A.u.a2.id);
  await customer('c3', A.id, a1);
  await customer('c4', A.id, a1);
  await customer('c5', A.id, a1);
  await customer('c6', A.id, a1);
  await customer('c7', A.id, a1);
  await customer('c8', A.id, a1);
  await customer('c9', A.id, a1);
  await customer('pool', A.id, null);
  await customer('arch', A.id, null, { archived_at: new Date().toISOString() });
  await customer('b1', B.id, null);
  const { city, d1, d2: dd2, nb1, nb2: nbb2 } = tax;
  const today = istanbulToday();
  await psqlSql(`begin; set local session_replication_role = replica;
    ${critSql(A.id, 'c1', { locs: [[city, d1, nb1]] })}
    ${critSql(A.id, 'c1', {
      locs: [
        [city, d1, null],
        [city, dd2, null],
      ],
    })}
    ${critSql(A.id, 'c2', { locs: [[city, d1, null]] })}
    ${critSql(A.id, 'c3', { status: 'on_hold', locs: [[city, d1, nb1]] })}
    ${critSql(A.id, 'c4', { until: '2020-01-01', locs: [[city, d1, nb1]] })}
    ${critSql(A.id, 'c5', { status: 'fulfilled', locs: [[city, d1, null]] })}
    ${critSql(A.id, 'c5', { status: 'cancelled', locs: [[city, d1, null]] })}
    ${critSql(A.id, 'c6', { locAny: true })}
    ${critSql(A.id, 'c7', { locs: [[city, dd2, null]] })}
    ${critSql(A.id, 'c7', { status: 'cancelled', locs: [[city, d1, nb1]] })}
    ${critSql(A.id, 'c8', { until: today, locs: [[city, d1, nbb2]] })}
    ${critSql(A.id, 'c9', { locs: [[city, null, null]] })}
    ${critSql(A.id, 'pool', { locs: [[city, d1, null]] })}
    ${critSql(A.id, 'arch', { locs: [[city, d1, nb1]] })}
    ${critSql(B.id, 'b1', { locs: [[city, d1, nb1]] })}
    commit;`);
});

after(async () => {
  if (missing) return;
  for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

describe('RG bölge süzgeci', () => {
  test('RG-01 sahip: il / ilçe / mahalle birebir; çoklu kriter tek satır', async (t) => {
    if (skip) return t.skip(skip);
    const owner = A.u.owner.client;
    assert.deepEqual(await listIn(owner, A.id, { cityId: tax.city }), ['c1', 'c2', 'c7', 'c8', 'c9', 'pool']);
    assert.deepEqual(await listIn(owner, A.id, { cityId: tax.city, districtId: tax.d1 }), ['c1', 'c2', 'c8', 'pool']);
    assert.deepEqual(await listIn(owner, A.id, { cityId: tax.city, districtId: tax.d1, neighborhoodId: tax.nb1 }), ['c1']);
    assert.deepEqual(await listIn(owner, A.id, { cityId: tax.city, districtId: tax.d2 }), ['c1', 'c7']);
  });

  test('RG-02 etkin olmayan ve süresi dolmuş kriter dahil değil; bugün biten dahil', async (t) => {
    if (skip) return t.skip(skip);
    const all = await listIn(A.u.owner.client, A.id, { cityId: tax.city });
    for (const k of ['c3', 'c4', 'c5']) assert.ok(!all.includes(k), `${k} dahil olmamalı`);
    assert.ok(all.includes('c8'), 'geçerlilik bugün biten kriter etkindir');
    // c7'nin iptal kriteri d1/nb1'de: ilçe ve mahalle süzgecinde görünmez
    assert.ok(!(await listIn(A.u.owner.client, A.id, { cityId: tax.city, districtId: tax.d1 })).includes('c7'));
  });

  test('RG-03 "konum fark etmez" hiçbir bölgede yok; yalnız il kriteri ilçe süzgecinde yok', async (t) => {
    if (skip) return t.skip(skip);
    const city = await listIn(A.u.owner.client, A.id, { cityId: tax.city });
    const d1 = await listIn(A.u.owner.client, A.id, { cityId: tax.city, districtId: tax.d1 });
    assert.ok(!city.includes('c6') && !d1.includes('c6'));
    assert.ok(city.includes('c9') && !d1.includes('c9'));
  });

  test("RG-04 'own': danışman yalnız kendi müşterilerini görür", async (t) => {
    if (skip) return t.skip(skip);
    assert.deepEqual(await listIn(A.u.a1.client, A.id, { cityId: tax.city, districtId: tax.d1 }), ['c1', 'c8']);
    assert.deepEqual(await listIn(A.u.a1.client, A.id, { cityId: tax.city }), ['c1', 'c7', 'c8', 'c9']);
    assert.deepEqual(await listIn(A.u.a2.client, A.id, { cityId: tax.city, districtId: tax.d1 }), ['c2']);
    assert.deepEqual(await listIn(A.u.a2.client, A.id, { cityId: tax.city, districtId: tax.d1, neighborhoodId: tax.nb1 }), []);
    // Danışman kriter tablosunu doğrudan okusa da başkasının kriteri görünmez (gömülü kaynak RLS'i)
    const direct = await A.u.a2.client.from('search_criteria').select('customer_id').eq('organization_id', A.id);
    assert.ifError(direct.error);
    assert.deepEqual([...new Set(direct.data.map((r) => r.customer_id))], [CU.c2]);
  });

  test('RG-05 ofisler arası: başka ofisin kimliği boş; aynı bölgede başka ofis görünmez', async (t) => {
    if (skip) return t.skip(skip);
    const region = { cityId: tax.city, districtId: tax.d1, neighborhoodId: tax.nb1 };
    assert.deepEqual(await listIn(B.u.owner.client, B.id, region), ['b1']);
    assert.deepEqual(await listIn(B.u.owner.client, A.id, region), [], 'B sahibi A ofisinin kimliğiyle hiçbir şey görmez');
    assert.deepEqual(await listIn(A.u.owner.client, B.id, region), [], 'A sahibi B ofisinin kimliğiyle hiçbir şey görmez');
    assert.deepEqual(await listIn(B.u.owner.client, B.id, { cityId: tax.city, districtId: tax.d2 }), [], "A'nın d2 müşterileri B'de görünmez");
  });

  test('RG-06 ziyaretçi hiçbir şey göremez', async (t) => {
    if (skip) return t.skip(skip);
    let query = anon.from('customers').select(`id, ${REGION_EMBED}`).eq('organization_id', A.id);
    query = applyRegionFilter(query, { cityId: tax.city }, istanbulToday());
    const r = await query;
    assert.ok(r.error || r.data.length === 0);
  });

  test('RG-07 leads.read olmayan rol (editör) süzgeçli sorguyla hiçbir şey göremez', async (t) => {
    if (skip) return t.skip(skip);
    const ed = A.u.ed.client;
    assert.deepEqual(await listIn(ed, A.id, { cityId: tax.city }), []);
    assert.deepEqual(await listIn(ed, A.id, { cityId: tax.city }, { archived: true }), []);
    const crit = await ed.from('search_criteria').select('id').eq('organization_id', A.id);
    assert.ok(crit.error || crit.data.length === 0, 'kriter satırı görünmemeli');
    const locs = await ed.from('search_criteria_locations').select('id').eq('organization_id', A.id);
    assert.ok(locs.error || locs.data.length === 0, 'konum satırı görünmemeli');
  });

  test('RG-08 arşivli müşteri varsayılan listede yok, Arşiv görünümünde var', async (t) => {
    if (skip) return t.skip(skip);
    const owner = A.u.owner.client;
    const region = { cityId: tax.city, districtId: tax.d1, neighborhoodId: tax.nb1 };
    assert.deepEqual(await listIn(owner, A.id, region), ['c1']);
    assert.deepEqual(await listIn(owner, A.id, region, { archived: true }), ['arch']);
    assert.ok(!(await listIn(owner, A.id, { cityId: tax.city })).includes('arch'));
  });
});
