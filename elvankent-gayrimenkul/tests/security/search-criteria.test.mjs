/**
 * P2-D · Yapılandırılmış müşteri talep (arama) kriterleri (supabase/pending/20261222000001_search_criteria.sql).
 *
 *   SC-01  bir müşteriye birden çok kriter; "bilinmiyor", "fark etmez" ve sıfır ayrı saklanır; geçmiş ve sürüm
 *   SC-02  doğrulama: ters bütçe / m², geçersiz para birimi, arsada oda sayısı, kategoriyle uyuşmayan tür, geçersiz / çakışan
 *          özellik, bilinmeyen alan, il-ilçe-mahalle tutarsızlığı, 20'den çok konum, geçmiş geçerlilik tarihi
 *   SC-03  kiracı izolasyonu: başka ofisin müşterisi, başka müşterinin talebi; tablolara doğrudan yazım yok; geçmiş değiştirilemez
 *   SC-04  P2-A görünürlüğü ('own'): danışman başkasının müşterisinin kriterini göremez / oluşturamaz / değiştiremez
 *   SC-05  eşzamanlılık ve tekrar: aynı istek kimliği ikinci kayıt üretmez; eski sürümle güncelleme reddedilir
 *   SC-06  paket ve abonelik: üç pakette de açık (matris); kısıtlıda oluşturma ve düzenleme kapalı, iptal açık, yeniden
 *          etkinleştirme kapalı
 *   SC-07  müşteri birleştirme kriterleri taşır; anonimleştirme serbest metni siler ve kriteri iptal eder; kalıcı silme
 *   SC-08  ziyaretçi formu: yalnız sunucu (service_role); KVKK zorunlu; aynı istek ve 24 saat içinde aynı kriter tek kayıt;
 *          pazarlama izni ayrı; kısıtlı ofis reddedilir; eski talep alanları ve eski form akışı değişmez
 *   SC-10  veri bütünlüğü: aralık / "fark etmez" çelişkisi, NaN, konum listesi + "fark etmez", sürümsüz yazım, istek kimliği
 *          müşteriye bağlı, kısıtlıda konum silme, anonim müşteride düzenleme / yeniden açma kapalı, geçmiş ve pazarlama izni
 *   SC-09  Match hazırlığı (sentetik): kriterler mevcut ilanlarla SQL'de karşılaştırılabilir; farklı para birimi kur
 *          dönüşümü olmadan eşleşmez
 *
 * SC uygulanmamış veritabanında atlanır; CI'da (CI=true) atlanmaz, hata verir.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { freePrefix } from '../support/org-prefix.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; kriter testleri yalnızca yerel Supabase ile çalışır`);
}
const missing = !url || !anonKey || !serviceKey;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
const anon = missing ? null : createClient(url, anonKey, opts);
let skip = missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Sc-${randomBytes(8).toString('hex')}-7a`;
const DAY = 86_400_000;
const at = (days) => new Date(Date.now() + days * DAY).toISOString();
const today = (days = 0) => new Date(Date.now() + days * DAY).toISOString().slice(0, 10);
const users = [];
const orgs = [];
const T = {}; // taksonomi
let prev;
let n = 0;
let phoneSeq = 400;

async function makeUser(label) {
  const email = `sc-${RUN}-${label}-${++n}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id: data.user.id, client };
}

async function makeOrg(label, roles, plan = 'profesyonel', sub = { status: 'active' }, scope = 'all') {
  const org = await service
    .from('organizations')
    .insert({ slug: `sctest-${RUN}-${label}`, name: `Kriter ${label}`, reference_prefix: await freePrefix(service, 'K'), status: 'active' })
    .select('id')
    .single();
  assert.ifError(org.error);
  orgs.push(org.data.id);
  assert.ifError((await service.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Kriter ${label}` })).error);
  assert.ifError((await service.from('subscriptions').insert({ organization_id: org.data.id, plan_id: plan, ...sub })).error);
  assert.ifError((await service.from('crm_settings').update({ agent_scope: scope }).eq('organization_id', org.data.id)).error);
  const u = {};
  for (const [name, role] of Object.entries(roles)) {
    u[name] = await makeUser(`${label}-${name}`);
    assert.ifError((await service.from('organization_members').insert({ organization_id: org.data.id, user_id: u[name].id, role, status: 'active' })).error);
  }
  return { id: org.data.id, u };
}

const phone = () => `0555 100 ${String(++phoneSeq).slice(0, 2)} ${String(phoneSeq).slice(-2)}`;
async function customerFor(org, assigned = null) {
  const c = await service
    .from('customers')
    .insert({ organization_id: org, full_name: `Deneme ${++n}`, phone: phone(), assigned_to: assigned })
    .select('id')
    .single();
  assert.ifError(c.error);
  const l = await service
    .from('leads')
    .insert({ organization_id: org, customer_id: c.data.id, assigned_to: assigned, budget_min: 1000, desired_location: 'Eryaman civarı' })
    .select('id')
    .single();
  assert.ifError(l.error);
  return { id: c.data.id, leadId: l.data.id };
}

const save = (client, { id = null, customer = null, lead = null, version = null, request = null, data }) =>
  client.rpc('crm_save_criteria', { p_id: id, p_customer: customer, p_lead: lead, p_version: version, p_request: request, p_data: data });
const setStatus = (client, id, version, status) => client.rpc('crm_set_criteria_status', { p_id: id, p_version: version, p_status: status });
const row = async (id) => (await service.from('search_criteria').select('*').eq('id', id).single()).data;
const errText = (r) => (r.error ? `${r.error.message} ${r.error.hint ?? ''} ${r.error.code ?? ''}` : '');
const rejectedWith = (r, code) => Boolean(r.error) && new RegExp(code).test(errText(r));
const denied = (r) => Boolean(r.error) || (Array.isArray(r.data) && r.data.length === 0);
const settings = async (patch) => assert.ifError((await service.from('platform_settings').update(patch).eq('id', true)).error);
const base = () => ({ listing_type: 'sale', category: 'konut', property_type_ids: [T.daire], locations: [{ city_id: T.city, district_id: T.district }] });

before(async () => {
  if (skip) return;
  const probe = await service.from('search_criteria').select('id').limit(1);
  if (probe.error) {
    if (process.env.CI) throw new Error('CI: P2-D bekleyen migration (SC) uygulanmamış');
    skip = 'P2-D bekleyen migration (SC) bu veritabanında uygulanmamış (supabase/pending)';
    return;
  }
  prev = (await service.from('platform_settings').select('enforce_feature_matrix, restricted_edit_lock, enforce_subscription_policy').eq('id', true).single())
    .data;
  await settings({ enforce_feature_matrix: false, restricted_edit_lock: false, enforce_subscription_policy: false });
  const types = (await service.from('property_types').select('id, slug')).data;
  for (const t of types) T[t.slug.replace(/-/g, '_')] = t.id;
  const nb = (await service.from('neighborhoods').select('id, district_id, districts!inner(id, city_id)').limit(1).single()).data;
  T.neighborhood = nb.id;
  T.district = nb.district_id;
  T.city = nb.districts.city_id;
  const other = (await service.from('districts').select('id').eq('city_id', T.city).neq('id', T.district).limit(1).single()).data;
  T.otherDistrict = other.id;
  const city2 = await service
    .from('cities')
    .insert({ name: `Deneme İl ${RUN}`, slug: `deneme-il-${RUN}` })
    .select('id')
    .single();
  assert.ifError(city2.error);
  T.city2 = city2.data.id;
  const f = (await service.from('features').select('id, key').in('key', ['kapici', 'yuzme_havuzu', 'metro'])).data;
  for (const x of f) T[x.key] = x.id;
});

after(async () => {
  if (missing || skip) return;
  if (prev) await settings(prev);
  for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of users) await service.auth.admin.deleteUser(id);
  if (T.city2) await service.from('cities').delete().eq('id', T.city2);
});

describe('SC arama kriterleri', () => {
  test('SC-01 birden çok kriter; bilinmiyor / fark etmez / sıfır; geçmiş', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('multi', { owner: 'owner' });
    const c = await customerFor(o.id);
    const O = o.u.owner.client;
    const a = await save(O, {
      customer: c.id,
      lead: c.leadId,
      data: {
        ...base(),
        budget_min: 0,
        budget_max: 5_000_000,
        currency: 'USD',
        room_counts: [2, 3],
        m2_any: true,
        required_feature_ids: [T.kapici],
        preferred_feature_ids: [T.yuzme_havuzu],
        title: 'Yatırımlık',
      },
    });
    assert.ifError(a.error);
    const b = await save(O, { customer: c.id, data: { listing_type: 'rent', category: 'arsa', property_type_ids: [], location_any: true, budget_any: true } });
    assert.ifError(b.error);
    const ra = await row(a.data.id);
    assert.equal(Number(ra.budget_min), 0, 'sıfır korunur');
    assert.equal(ra.currency, 'USD', 'orijinal para birimi');
    assert.equal(ra.m2_any, true);
    assert.equal(ra.m2_min, null);
    assert.deepEqual(ra.room_counts, [2, 3]);
    assert.equal(ra.source, 'lead');
    assert.equal(ra.version, 1);
    const rb = await row(b.data.id);
    assert.deepEqual(rb.property_type_ids, [], 'fark etmez = boş dizi');
    assert.equal(rb.room_counts, null, 'bilinmiyor = null');
    assert.equal(rb.location_any, true);
    assert.equal(rb.budget_any, true);
    const list = await O.from('search_criteria').select('id').eq('customer_id', c.id);
    assert.equal(list.data.length, 2, 'bir müşteriye birden çok kriter');
    // Güncelleme: sürüm artar, geçmişe yazılır; konumlar yenilenir
    const u = await save(O, {
      id: a.data.id,
      version: 1,
      data: { budget_max: 6_000_000, locations: [{ city_id: T.city, district_id: T.district, neighborhood_id: T.neighborhood }] },
    });
    assert.ifError(u.error);
    assert.equal(u.data.version, 2);
    const ev = await O.from('search_criteria_events').select('version, action, snapshot').eq('criteria_id', a.data.id).order('version');
    assert.deepEqual(
      ev.data.map((e) => [e.version, e.action]),
      [
        [1, 'created'],
        [2, 'updated'],
      ],
    );
    assert.equal(ev.data[1].snapshot.locations.length, 1);
    assert.equal(ev.data[1].snapshot.locations[0].neighborhood_id, T.neighborhood);
    // Eski serbest metin talep alanları korunur
    const lead = (await service.from('leads').select('budget_min, desired_location').eq('id', c.leadId).single()).data;
    assert.equal(Number(lead.budget_min), 1000);
    assert.equal(lead.desired_location, 'Eryaman civarı');
  });

  test('SC-02 doğrulama', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('valid', { owner: 'owner' });
    const c = await customerFor(o.id);
    const O = o.u.owner.client;
    const bad = async (data, re = 'invalid_criteria|invalid_location', label = JSON.stringify(data)) =>
      assert.ok(rejectedWith(await save(O, { customer: c.id, data: { ...base(), ...data } }), re), label);
    await bad({ budget_min: 10, budget_max: 5 });
    await bad({ m2_min: 200, m2_max: 100 });
    await bad({ budget_min: -1 });
    await bad({ currency: 'JPY' });
    await bad({ currency: 'try' });
    await bad({ category: 'arsa', property_type_ids: [T.tarla], room_counts: [3] }, 'invalid_criteria', 'arsada oda sayısı');
    await bad({ category: 'konut', property_type_ids: [T.tarla] }, 'invalid_criteria', 'kategoriyle uyuşmayan tür');
    await bad({ property_type_ids: [999999] });
    await bad({ required_feature_ids: [T.kapici], preferred_feature_ids: [T.kapici] }, 'invalid_criteria', 'aynı özellik iki listede');
    await bad({ required_feature_ids: [999999] });
    await bad({ room_counts: [11] });
    await bad({ listing_type: 'swap' });
    await bad({ budget_max: 'çok' });
    await bad({ bilinmeyen_alan: 1 }, 'invalid_criteria', 'bilinmeyen alan');
    await bad({ valid_until: today(-1) }, 'invalid_criteria', 'geçmiş tarih');
    await bad({ locations: [{ city_id: T.city2, district_id: T.district }] }, 'invalid_location', 'ilçe başka ilin');
    await bad({ locations: [{ city_id: T.city, district_id: T.otherDistrict, neighborhood_id: T.neighborhood }] }, 'invalid_location', 'mahalle başka ilçenin');
    await bad({ locations: [{ city_id: T.city, neighborhood_id: T.neighborhood }] }, 'invalid_location|invalid_criteria', 'mahalle ilçesiz');
    await bad({ locations: [{ city_id: 999999 }] }, 'invalid_location', 'olmayan il');
    await bad({ locations: Array.from({ length: 21 }, () => ({ city_id: T.city })) }, 'invalid_criteria', '20 konum sınırı');
    // Ticari türde oda sayısı da anlamsız; konut türünden kategori türetilir
    await bad({ category: null, property_type_ids: [T.dukkan], room_counts: [1] }, 'invalid_criteria', 'ticaride oda');
    const ok = await save(O, { customer: c.id, data: { listing_type: 'sale', category: null, property_type_ids: [T.daire, T.villa], room_counts: [4] } });
    assert.ifError(ok.error);
    assert.equal((await row(ok.data.id)).category, 'konut', 'tür listesinden kategori');
    assert.ok(rejectedWith(await save(O, { customer: c.id, data: { category: 'konut' } }), 'invalid_criteria'), 'satılık / kiralık zorunlu');
    // Aynı konum iki kez yazılırsa tek satır
    const dup = await save(O, { customer: c.id, data: { ...base(), locations: [{ city_id: T.city }, { city_id: T.city }] } });
    assert.ifError(dup.error);
    assert.equal((await service.from('search_criteria_locations').select('id').eq('criteria_id', dup.data.id)).data.length, 1);
  });

  test('SC-03 kiracı izolasyonu ve doğrudan yazım', async (t) => {
    if (skip) return t.skip(skip);
    const a = await makeOrg('iso-a', { owner: 'owner' });
    const b = await makeOrg('iso-b', { owner: 'owner' });
    const ca = await customerFor(a.id);
    const ca2 = await customerFor(a.id);
    const cb = await customerFor(b.id);
    const A = a.u.owner.client;
    assert.ok(rejectedWith(await save(A, { customer: cb.id, data: base() }), 'not_found'), 'başka ofisin müşterisi');
    assert.ok(rejectedWith(await save(A, { customer: ca.id, lead: cb.leadId, data: base() }), 'not_found|cross_tenant'), 'başka ofisin talebi');
    assert.ok(rejectedWith(await save(A, { customer: ca.id, lead: ca2.leadId, data: base() }), 'cross_tenant'), 'başka müşterinin talebi');
    const own = await save(A, { customer: ca.id, data: base() });
    assert.ifError(own.error);
    const B = b.u.owner.client;
    assert.ok(rejectedWith(await save(B, { id: own.data.id, version: 1, data: { budget_max: 1 } }), 'not_found'), 'başka ofis güncelleyemez');
    assert.ok(rejectedWith(await setStatus(B, own.data.id, 1, 'cancelled'), 'not_found'));
    assert.equal((await B.from('search_criteria').select('id').eq('id', own.data.id)).data.length, 0, 'başka ofis okuyamaz');
    // Doğrudan tablo yazımı yok (yalnız RPC)
    assert.ok(denied(await A.from('search_criteria').insert({ customer_id: ca.id, listing_type: 'sale' }).select('id')));
    assert.ok(denied(await A.from('search_criteria').update({ budget_max: 1 }).eq('id', own.data.id).select('id')));
    assert.ok(denied(await A.from('search_criteria').delete().eq('id', own.data.id).select('id')));
    assert.ok(denied(await A.from('search_criteria_locations').insert({ criteria_id: own.data.id, city_id: T.city }).select('id')));
    assert.ok(denied(await A.from('search_criteria_events').insert({ criteria_id: own.data.id, version: 9, action: 'created', snapshot: {} }).select('id')));
    assert.ok(denied(await A.from('search_criteria_events').update({ snapshot: {} }).eq('criteria_id', own.data.id).select('id')));
    // Ziyaretçi anahtarı hiçbir şey okuyamaz
    assert.equal((await anon.from('search_criteria').select('id').eq('id', own.data.id)).data?.length ?? 0, 0);
  });

  test("SC-04 P2-A görünürlüğü ('own')", async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('scope', { owner: 'owner', a: 'agent', b: 'agent' }, 'profesyonel', { status: 'active' }, 'own');
    const ca = await customerFor(o.id, o.u.a.id);
    const cb = await customerFor(o.id, o.u.b.id);
    const sb = await save(o.u.b.client, { customer: cb.id, data: base() });
    assert.ifError(sb.error);
    const A = o.u.a.client;
    assert.equal((await A.from('search_criteria').select('id').eq('id', sb.data.id)).data.length, 0, 'başkasının kriteri görünmez');
    assert.equal((await A.from('search_criteria_events').select('id').eq('criteria_id', sb.data.id)).data.length, 0);
    assert.equal((await A.from('search_criteria_locations').select('id').eq('criteria_id', sb.data.id)).data.length, 0);
    assert.ok(rejectedWith(await save(A, { customer: cb.id, data: base() }), 'not_found'), 'başkasının müşterisine kriter eklenemez');
    assert.ok(rejectedWith(await save(A, { id: sb.data.id, version: 1, data: { budget_max: 1 } }), 'not_found'));
    assert.ifError((await save(A, { customer: ca.id, data: base() })).error, 'kendi müşterisi');
    assert.equal((await o.u.owner.client.from('search_criteria').select('id').eq('organization_id', o.id)).data.length, 2, 'sahip hepsini görür');
    // İzleyici rolü yazamaz
    const v = await makeUser('scope-viewer');
    assert.ifError((await service.from('organization_members').insert({ organization_id: o.id, user_id: v.id, role: 'viewer', status: 'active' })).error);
    await service.from('crm_settings').update({ agent_scope: 'all' }).eq('organization_id', o.id);
    assert.ok(rejectedWith(await save(v.client, { customer: ca.id, data: base() }), 'not_found'), 'izleyici oluşturamaz');
  });

  test('SC-05 tekrar eden istek ve eşzamanlılık', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('race', { owner: 'owner', a: 'agent' });
    const c = await customerFor(o.id);
    const req = randomUUID();
    const [x, y] = await Promise.all([
      save(o.u.owner.client, { customer: c.id, request: req, data: base() }),
      save(o.u.owner.client, { customer: c.id, request: req, data: base() }),
    ]);
    assert.ok([x, y].some((r) => !r.error));
    assert.equal((await service.from('search_criteria').select('id').eq('customer_id', c.id)).data.length, 1, 'aynı istek tek kayıt');
    const again = await save(o.u.owner.client, { customer: c.id, request: req, data: base() });
    assert.ifError(again.error);
    assert.equal(again.data.status, 'duplicate');
    const id = again.data.id;
    const both = await Promise.all([
      save(o.u.owner.client, { id, version: 1, data: { budget_max: 100 } }),
      save(o.u.a.client, { id, version: 1, data: { budget_max: 200 } }),
    ]);
    assert.equal(both.filter((r) => !r.error).length, 1, 'aynı sürümle yalnız bir güncelleme');
    assert.ok(both.some((r) => rejectedWith(r, 'version_conflict')));
    assert.ok(rejectedWith(await setStatus(o.u.owner.client, id, 1, 'cancelled'), 'version_conflict'), 'eski sürümle durum');
  });

  test('SC-06 paket ve abonelik', async (t) => {
    if (skip) return t.skip(skip);
    await settings({ enforce_feature_matrix: true });
    try {
      for (const plan of ['baslangic', 'profesyonel', 'kurumsal']) {
        const o = await makeOrg(`plan-${plan}`, { owner: 'owner' }, plan);
        const c = await customerFor(o.id);
        assert.ifError((await save(o.u.owner.client, { customer: c.id, data: base() })).error, `${plan}: kriter açık`);
      }
    } finally {
      await settings({ enforce_feature_matrix: false });
    }
    const o = await makeOrg('restricted', { owner: 'owner' }, 'profesyonel', { status: 'active', renewal_at: at(-12) });
    const c = await customerFor(o.id);
    const s = await save(o.u.owner.client, { customer: c.id, data: base() });
    assert.ifError(s.error);
    await settings({ enforce_subscription_policy: true, restricted_edit_lock: true, enforce_feature_matrix: true });
    try {
      const O = o.u.owner.client;
      assert.ok(rejectedWith(await save(O, { customer: c.id, data: base() }), 'subscription_restricted'), 'kısıtlıda yeni kriter yok');
      assert.ok(
        rejectedWith(await save(O, { id: s.data.id, version: 1, data: { ...base(), budget_max: 10 } }), 'subscription_restricted'),
        'kısıtlıda düzenleme yok',
      );
      const cancel = await setStatus(O, s.data.id, 1, 'cancelled');
      assert.ifError(cancel.error, 'iptal açık (veri yönetimi)');
      assert.ok(rejectedWith(await setStatus(O, s.data.id, cancel.data.version, 'active'), 'subscription_restricted'), 'yeniden etkinleştirme kapalı');
      assert.equal((await O.from('search_criteria').select('id').eq('id', s.data.id)).data.length, 1, 'görüntüleme açık');
    } finally {
      await settings({ enforce_subscription_policy: false, restricted_edit_lock: false, enforce_feature_matrix: false });
    }
  });

  test('SC-07 birleştirme, anonimleştirme, kalıcı silme', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('privacy', { owner: 'owner' });
    const O = o.u.owner.client;
    const keep = await customerFor(o.id);
    const merge = await customerFor(o.id);
    const k1 = await save(O, { customer: keep.id, data: base() });
    const m1 = await save(O, { customer: merge.id, lead: merge.leadId, data: { ...base(), title: 'Birleşenin kriteri', notes: 'not' } });
    assert.ifError(k1.error);
    assert.ifError(m1.error);
    assert.ifError((await O.rpc('crm_merge_customers', { p_keep: keep.id, p_merge: merge.id })).error);
    const moved = await row(m1.data.id);
    assert.equal(moved.customer_id, keep.id, 'kriter tutulan kayda taşındı');
    assert.equal(moved.lead_id, merge.leadId, 'talep bağlantısı korunur');
    const mev = await service.from('search_criteria_events').select('action').eq('criteria_id', m1.data.id);
    assert.ok(mev.data.some((e) => e.action === 'merged'));
    // Anonimleştirme
    assert.ifError((await O.rpc('crm_anonymize_customer', { p_customer: keep.id })).error);
    const an = await row(m1.data.id);
    assert.equal(an.title, null);
    assert.equal(an.notes, null);
    assert.equal(an.status, 'cancelled');
    assert.equal(an.listing_type, 'sale', 'yapılandırılmış tercih kalır');
    const evs = await service.from('search_criteria_events').select('snapshot').eq('criteria_id', m1.data.id);
    assert.ok(
      evs.data.every((e) => !('notes' in e.snapshot) && !('title' in e.snapshot)),
      'geçmişte serbest metin kalmaz',
    );
    assert.ok(rejectedWith(await save(O, { customer: keep.id, data: base() }), 'invalid_criteria'), 'anonim müşteriye yeni kriter yok');
    // Kalıcı silme: kriterler de gider
    const other = await customerFor(o.id);
    const oc = await save(O, { customer: other.id, data: base() });
    assert.ifError((await O.rpc('crm_purge_customer', { p_customer: other.id, p_confirm: 'KALICI SIL' })).error);
    assert.equal(await row(oc.data.id), null);
  });

  test('SC-08 ziyaretçi formu', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('web', { owner: 'owner' });
    const args = (over = {}) => ({
      p_org: o.id,
      p_full_name: 'Deneme Ziyaretçi',
      p_phone: '0555 999 88 77',
      p_email: '',
      p_message: 'Eryaman çevresinde daire',
      p_criteria: {
        listing_type: 'sale',
        category: 'konut',
        property_type_ids: [T.daire],
        room_counts: [3],
        budget_max: 4_000_000,
        currency: 'TRY',
        locations: [{ city_id: T.city, district_id: T.district }],
      },
      p_kvkk_consent: true,
      p_marketing_consent: false,
      p_request: randomUUID(),
      p_ip_hash: `sc-${RUN}`,
      p_user_agent: 'test',
      ...over,
    });
    // Yalnız sunucu: ziyaretçi ve oturum açmış kullanıcı çağıramaz
    assert.ok(denied(await anon.rpc('submit_search_request', args())));
    assert.ok(denied(await o.u.owner.client.rpc('submit_search_request', args())));
    assert.ok(rejectedWith(await service.rpc('submit_search_request', args({ p_kvkk_consent: false })), 'consent_required'));
    const a1 = args();
    const r1 = await service.rpc('submit_search_request', a1);
    assert.ifError(r1.error);
    assert.equal(r1.data.created, true);
    const r2 = await service.rpc('submit_search_request', a1);
    assert.equal(r2.data.lead_id, r1.data.lead_id, 'aynı istek aynı talep');
    assert.equal(r2.data.created, false, 'tekrar: yeni kayıt ve bildirim yok');
    const r3 = await service.rpc('submit_search_request', args());
    assert.equal(r3.data.lead_id, r1.data.lead_id, '24 saat içinde aynı kişi + aynı kriter tek kayıt');
    assert.equal(r3.data.created, false);
    const cr = (await service.from('search_criteria').select('customer_id, source, lead_id').eq('lead_id', r1.data.lead_id)).data;
    assert.equal(cr.length, 1);
    assert.equal(cr[0].source, 'web');
    const cust = (await service.from('customers').select('marketing_consent_at, kvkk_consent_at').eq('id', cr[0].customer_id).single()).data;
    assert.equal(cust.marketing_consent_at, null, 'pazarlama izni hizmet talebinden ayrı');
    assert.ok(cust.kvkk_consent_at);
    const r4 = await service.rpc('submit_search_request', args({ p_marketing_consent: true, p_criteria: { listing_type: 'rent', location_any: true } }));
    assert.ifError(r4.error);
    assert.notEqual(r4.data.lead_id, r1.data.lead_id, 'farklı kriter yeni talep');
    assert.equal(r4.data.created, true);
    // Mevcut müşteride telefon eşleşmesi kimliği kanıtlamaz: izin müşteriye yazılmaz, talepte "istendi" notu kalır
    assert.equal((await service.from('customers').select('marketing_consent_at').eq('id', cr[0].customer_id).single()).data.marketing_consent_at, null);
    const lead = (await service.from('leads').select('intent, source, status, details').eq('id', r4.data.lead_id).single()).data;
    assert.equal(lead.intent, 'rent');
    assert.equal(lead.source, 'website');
    assert.equal(lead.details.marketing_consent_requested, true);
    // Yeni kişi açık onay verirse izin müşteriye yazılır
    const r5 = await service.rpc('submit_search_request', args({ p_phone: '0555 999 11 22', p_marketing_consent: true, p_ip_hash: `sc-new-${RUN}` }));
    assert.ifError(r5.error);
    const c5 = (await service.from('leads').select('customer_id').eq('id', r5.data.lead_id).single()).data.customer_id;
    assert.ok((await service.from('customers').select('marketing_consent_at').eq('id', c5).single()).data.marketing_consent_at);
    // Hız sınırı tekrar yolunda da geçerli (aynı isteği sınırsız yeniden göndermek bildirim / yük üretmez)
    const ip = `sc-rl-${RUN}`;
    const first = args({ p_phone: '0555 999 33 01', p_ip_hash: ip });
    assert.ifError((await service.rpc('submit_search_request', first)).error);
    assert.ifError((await service.rpc('submit_search_request', args({ p_phone: '0555 999 33 02', p_ip_hash: ip }))).error);
    assert.ifError((await service.rpc('submit_search_request', args({ p_phone: '0555 999 33 03', p_ip_hash: ip }))).error);
    assert.ok(rejectedWith(await service.rpc('submit_search_request', first), 'rate_limited'), 'sınır aşıldıktan sonra tekrar da reddedilir');
    assert.ok(
      rejectedWith(
        await service.rpc('submit_search_request', args({ p_criteria: { listing_type: 'sale', budget_min: 9, budget_max: 1 } })),
        'invalid_criteria',
      ),
    );
    // Kısıtlı ofis yeni talep almaz
    const rs = await makeOrg('web-restricted', { owner: 'owner' }, 'profesyonel', { status: 'active', renewal_at: at(-12) });
    await settings({ enforce_subscription_policy: true });
    try {
      assert.ok(rejectedWith(await service.rpc('submit_search_request', args({ p_org: rs.id })), 'subscription_restricted'));
    } finally {
      await settings({ enforce_subscription_policy: false });
    }
    // Eski form akışı (submit_lead) aynen çalışır
    const legacy = await service.rpc('submit_lead', {
      p_org: o.id,
      p_full_name: 'Deneme Eski Form',
      p_phone: '0555 999 77 66',
      p_email: '',
      p_message: 'Merhaba',
      p_property_id: null,
      p_source: 'contact_form',
      p_intent: null,
      p_details: {},
      p_appointment_at: null,
      p_kvkk_consent: true,
      p_ip_hash: `sc-legacy-${RUN}`,
      p_user_agent: 'test',
    });
    assert.ifError(legacy.error);
  });

  test('SC-10 veri bütünlüğü: fark etmez / değer, NaN, konum çelişkisi, sürüm, anonim müşteri', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('integrity', { owner: 'owner' });
    const O = o.u.owner.client;
    const c = await customerFor(o.id);
    // Aralık girilince "fark etmez" kalkar; değer sessizce kaybolmaz
    const s = await save(O, { customer: c.id, data: { listing_type: 'sale', budget_any: true, m2_any: true } });
    assert.ifError(s.error);
    const u = await save(O, { id: s.data.id, version: s.data.version, data: { budget_min: 500, m2_max: 120 } });
    assert.ifError(u.error);
    const r = await row(s.data.id);
    assert.equal(r.budget_any, false);
    assert.equal(Number(r.budget_min), 500);
    assert.equal(r.m2_any, false);
    assert.equal(r.m2_max, 120);
    assert.ok(
      rejectedWith(await save(O, { customer: c.id, data: { listing_type: 'sale', budget_any: true, budget_min: 0 } }), 'invalid_criteria'),
      'aralık + fark etmez çelişkisi',
    );
    assert.ok(rejectedWith(await save(O, { customer: c.id, data: { listing_type: 'sale', budget_min: 'NaN' } }), 'invalid_criteria'), 'NaN');
    assert.ok(rejectedWith(await save(O, { customer: c.id, data: { listing_type: 'sale', m2_min: 'NaN' } }), 'invalid_criteria'), 'NaN alan');
    // Konum: "fark etmez" ile liste birlikte olamaz
    assert.ok(rejectedWith(await save(O, { customer: c.id, data: { ...base(), location_any: true } }), 'invalid_criteria'), 'liste + fark etmez');
    const l = await save(O, { customer: c.id, data: base() });
    const l2 = await save(O, { id: l.data.id, version: l.data.version, data: { location_any: true } });
    assert.ifError(l2.error);
    assert.equal((await row(l.data.id)).location_any, true);
    assert.equal((await service.from('search_criteria_locations').select('id').eq('criteria_id', l.data.id)).data.length, 0, 'fark etmez: konum satırı kalmaz');
    // Sürümsüz durum değişikliği / güncelleme reddedilir
    assert.ok(rejectedWith(await setStatus(O, l.data.id, null, 'cancelled'), 'version_conflict'), 'sürümsüz durum');
    assert.ok(rejectedWith(await save(O, { id: l.data.id, version: null, data: { budget_max: 1 } }), 'version_conflict'), 'sürümsüz güncelleme');
    // İstek kimliği başka müşterinin kriterini döndürmez
    const other = await customerFor(o.id);
    const req = randomUUID();
    const first = await save(O, { customer: c.id, request: req, data: base() });
    const cross = await save(O, { customer: other.id, request: req, data: base() });
    assert.ok(cross.error || cross.data.id !== first.data.id, 'başka müşteride aynı istek kimliği ilk kaydı sızdırmaz');
    // Kısıtlı ofiste yalnız konum silen düzenleme de kapalı
    const ro = await makeOrg('integrity-r', { owner: 'owner' }, 'profesyonel', { status: 'active', renewal_at: at(-12) });
    const rc = await customerFor(ro.id);
    const rs = await save(ro.u.owner.client, { customer: rc.id, data: base() });
    await settings({ enforce_subscription_policy: true, restricted_edit_lock: true });
    try {
      assert.ok(rejectedWith(await save(ro.u.owner.client, { id: rs.data.id, version: rs.data.version, data: { locations: [] } }), 'subscription_restricted'));
      assert.equal((await service.from('search_criteria_locations').select('id').eq('criteria_id', rs.data.id)).data.length, 1);
    } finally {
      await settings({ enforce_subscription_policy: false, restricted_edit_lock: false });
    }
    // Anonimleştirilen müşteri: düzenleme ve yeniden açma kapalı; geçmişe "anonymized" yazılır; pazarlama izni silinir
    const a = await customerFor(o.id);
    const ak = await save(O, { customer: a.id, data: { ...base(), notes: 'kişisel not' } });
    assert.ifError((await service.from('customers').update({ marketing_consent_at: new Date().toISOString() }).eq('id', a.id)).error);
    assert.ifError((await O.rpc('crm_anonymize_customer', { p_customer: a.id })).error);
    const ar = await row(ak.data.id);
    assert.ok(
      rejectedWith(await save(O, { id: ar.id, version: ar.version, data: { notes: 'geri yazma' } }), 'invalid_criteria'),
      'anonim müşterinin kriteri düzenlenemez',
    );
    assert.ok(rejectedWith(await setStatus(O, ar.id, ar.version, 'active'), 'invalid_criteria'), 'anonim müşterinin kriteri yeniden açılamaz');
    const aev = (await service.from('search_criteria_events').select('action').eq('criteria_id', ar.id)).data;
    assert.ok(
      aev.some((e) => e.action === 'anonymized'),
      'anonimleştirme geçmişte',
    );
    assert.equal(
      (await service.from('customers').select('marketing_consent_at').eq('id', a.id).single()).data.marketing_consent_at,
      null,
      'pazarlama izni silinir',
    );
  });

  test('SC-09 Match hazırlığı: kriter ilanlarla karşılaştırılabilir (sentetik)', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('match', { owner: 'owner' });
    const c = await customerFor(o.id);
    const mk = async (over) => {
      const r = await service
        .from('properties')
        .insert({
          organization_id: o.id,
          title: `Deneme ilan ${++n} başlığı`,
          description: 'Deneme ilan açıklaması — sentetik test verisidir, gerçek değildir.',
          slug: `sc-${RUN}-${n}`,
          listing_type: 'sale',
          property_type_id: T.daire,
          price: 3_000_000,
          currency: 'TRY',
          city_id: T.city,
          district_id: T.district,
          gross_m2: 120,
          room_count: 3,
          status: 'published',
          ...over,
        })
        .select('id')
        .single();
      assert.ifError(r.error);
      return r.data.id;
    };
    const fit = await mk({});
    const pricey = await mk({ price: 9_000_000 });
    const usd = await mk({ price: 100_000, currency: 'USD' });
    const otherArea = await mk({ district_id: T.otherDistrict });
    const rooms2 = await mk({ room_count: 2 });
    const rent = await mk({ listing_type: 'rent' });
    const s = await save(o.u.owner.client, { customer: c.id, data: { ...base(), budget_max: 5_000_000, currency: 'TRY', room_counts: [3, 4], m2_min: 100 } });
    assert.ifError(s.error);
    // Teknik karşılaştırma: aynı para birimi (kur dönüşümü yok), tür, konum, oda, m², bütçe
    const { execFileSync } = await import('node:child_process');
    const db = process.env.DB_URL;
    if (!db) return t.skip('DB_URL tanımlı değil (sentetik SQL karşılaştırması psql ile)');
    const ids = execFileSync(
      'psql',
      [
        db,
        '-X',
        '-A',
        '-t',
        '-c',
        `
      select p.id from public.properties p join public.search_criteria s on s.id = '${s.data.id}'
       where p.organization_id = s.organization_id and p.status = 'published' and p.listing_type = s.listing_type
         and (s.property_type_ids is null or cardinality(s.property_type_ids) = 0 or p.property_type_id = any (s.property_type_ids))
         and (s.budget_any or ((s.budget_min is null or p.price >= s.budget_min) and (s.budget_max is null or p.price <= s.budget_max)
              and (s.budget_min is null and s.budget_max is null or p.currency::text = s.currency)))
         and (s.m2_any or ((s.m2_min is null or p.gross_m2 >= s.m2_min) and (s.m2_max is null or p.gross_m2 <= s.m2_max)))
         and (s.room_counts is null or cardinality(s.room_counts) = 0 or p.room_count = any (s.room_counts))
         and (s.location_any or not exists (select 1 from public.search_criteria_locations l where l.criteria_id = s.id)
              or exists (select 1 from public.search_criteria_locations l where l.criteria_id = s.id and l.city_id = p.city_id
                           and (l.district_id is null or l.district_id = p.district_id)
                           and (l.neighborhood_id is null or l.neighborhood_id = p.neighborhood_id)))
       order by p.id`,
      ],
      { encoding: 'utf8' },
    )
      .trim()
      .split('\n')
      .filter(Boolean);
    assert.deepEqual(ids, [fit], 'yalnız uygun ilan');
    for (const x of [pricey, usd, otherArea, rooms2, rent]) assert.ok(!ids.includes(x));
  });
});
