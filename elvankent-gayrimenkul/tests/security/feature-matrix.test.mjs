/**
 * P2-0 · FM: merkezi özellik ve paket yetki matrisi (supabase/pending/20261208000001_feature_matrix.sql).
 * Gerçek (yerel) Supabase'e karşı; kendi geçici kurumlarını (fmtest-*), kullanıcılarını ve test planını oluşturur, sonunda SİLER.
 * Bayrakları (enforce_feature_matrix, restricted_edit_lock, enforce_subscription_policy) kendi süresince değiştirir ve bitişte
 * eski değerlerine döndürür. Gerçek planların (baslangic/profesyonel/kurumsal) sütunlarını DEĞİŞTİRMEZ.
 *
 *   FM-01  eski kip (bayrak kapalı): özellik kümesi bugünkü org_plan() sütunlarıyla aynı (davranış değişmez)
 *   FM-02  matris kipi: her paket onaylı matrisi alır; aboneliksiz / süresi bitmiş kurum YAZAMAZ (fail-closed) ama verisini OKUR
 *   FM-03  ofis hakları: açma, kapatma, süresi geçen hak yok sayılır; eski site_configs bayrağı korunur (kazanılmış hak);
 *          süresiz aktif kurumsal (Elvankent benzeri) tam matris
 *   FM-04  org_can: paket × aşama (deneme, ek süre, kısıtlı, askı) × işlem (read/allowed/create/edit); bilinmeyen işlem/anahtar ret
 *   FM-05  veritabanı paket koruması: matris açıkken Başlangıç randevu açar, seçki açamaz (doğrudan API); kapalıyken eski davranış
 *   FM-06  kısıtlıda düzenleme kilidi: içerik düzenleme ret; yayından kaldırma, silme, talebi kapatma, randevu iptali, seçki iptali açık;
 *          kilit kapalıyken P1-C davranışı (düzenleme açık)
 *   FM-07  kota: çöp kutusundan geri yükleme kotayı aşamaz; eşzamanlı yeni ilan + geri yükleme kotayı aşamaz
 *   FM-08  paket değişikliği bir sonraki çağrıda geçerli (önbellek yok); paket düşürmede veri silinmez, okunur; yeni kayıt reddedilir
 *   FM-09  yetki: küme yalnız üyeye/süper admine; çapraz kiracı ret; ziyaretçi ret; iç fonksiyon istemciye kapalı; matris ve
 *          ofis hakları istemciden yazılamaz; üyelik pasifleşince eski oturum kümeyi okuyamaz; yayın bayrağı bilinmeyen = kapalı
 *
 * FM uygulanmamış veritabanında atlanır; CI'da (CI=true) atlanmaz, hata verir.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { freePrefix } from '../support/org-prefix.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; özellik matrisi testleri yalnızca yerel Supabase ile çalışır`);
}
const missing = !url || !anonKey || !serviceKey;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
const anon = missing ? null : createClient(url, anonKey, opts);
let skip = missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Fm-${randomBytes(8).toString('hex')}-7a`;
const DAY = 86_400_000;
const at = (days) => new Date(Date.now() + days * DAY).toISOString();
const TEST_PLAN = `fmtest_${RUN}`;
const users = [];
const orgs = [];
let taxonomy;
let prev;
let n = 0;

// Onaylı matris (src/platform/features/catalog.ts ile aynı; birim testi iki kaynağı ayrıca karşılaştırır)
const BASIC = ['crm.leads', 'crm.customers', 'crm.appointments', 'crm.stages_standard', 'crm.requests', 'crm.stats_basic', 'analytics.engagement', 'domain.custom'];
const PRO = [...BASIC, 'crm.collections', 'crm.kanban', 'crm.stages_custom', 'crm.timeline', 'crm.tasks', 'crm.calendar_advanced', 'analytics.conversion', 'export.advanced', 'pdf.brochure', 'match.core'];
const MATRIX = { baslangic: [...BASIC], profesyonel: [...PRO], kurumsal: [...PRO, 'analytics.agent_performance', 'reports.team'] };
const sorted = (a) => [...a].sort();

async function makeUser(label) {
  const email = `fm-${RUN}-${label}-${++n}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id: data.user.id, client };
}

/** Kurum + (varsa) abonelik + sahip. sub: null = aboneliksiz */
async function makeOrg(label, sub, plan = 'kurumsal', role = 'owner') {
  const org = await service.from('organizations').insert({ slug: `fmtest-${RUN}-${label}`, name: `Matris ${label}`, reference_prefix: await freePrefix(service, 'F'), status: 'active' }).select('id').single();
  assert.ifError(org.error);
  orgs.push(org.data.id);
  assert.ifError((await service.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Matris ${label}` })).error);
  if (sub) assert.ifError((await service.from('subscriptions').insert({ organization_id: org.data.id, plan_id: plan, ...sub })).error);
  const owner = await makeUser(`${label}-${role}`);
  assert.ifError((await service.from('organization_members').insert({ organization_id: org.data.id, user_id: owner.id, role, status: 'active' })).error);
  return { id: org.data.id, owner };
}

const settings = async (patch) => assert.ifError((await service.from('platform_settings').update(patch).eq('id', true)).error);
const rowsOf = async (client, org) => {
  const r = await client.rpc('org_feature_set', { p_org: org });
  assert.ifError(r.error);
  return r.data;
};
/** Okunur küme (sayfa/veri) */
const setOf = async (client, org) => sorted((await rowsOf(client, org)).map((x) => x.feature_key));
/** Yazılır küme (yeni kayıt/düzenleme) */
const writOf = async (client, org) => sorted((await rowsOf(client, org)).filter((x) => x.writable).map((x) => x.feature_key));
const core = async (org) => {
  const r = await service.rpc('org_feature_set_core', { p_org: org });
  assert.ifError(r.error);
  return r.data;
};
const can = async (client, org, key, op) => {
  const r = await client.rpc('org_can', { p_org: org, p_key: key, p_op: op });
  assert.ifError(r.error);
  return r.data;
};
const errText = (r) => (r.error ? `${r.error.message} ${r.error.hint ?? ''} ${r.error.code ?? ''}` : '');
const rejectedWith = (r, code) => Boolean(r.error) && new RegExp(code).test(errText(r));
const draft = (org, title) => ({ organization_id: org, title, listing_type: 'sale', property_type_id: taxonomy.typeId, category: 'konut', city_id: taxonomy.cityId, district_id: taxonomy.districtId, slug: '', reference_no: '', status: 'draft' });
const ACTIVE = { status: 'active' };

before(async () => {
  if (skip) return;
  const probe = await service.rpc('org_feature_set_core', { p_org: '00000000-0000-0000-0000-000000000000' });
  if (probe.error && /schema cache|PGRST202|does not exist/i.test(`${probe.error.code} ${probe.error.message}`)) {
    if (process.env.CI) throw new Error('CI: P2-0 bekleyen migration (FM) uygulanmamış');
    skip = 'P2-0 bekleyen migration (FM) bu veritabanında uygulanmamış (supabase/pending)';
    return;
  }
  // P2-C2 (CD) uygulanmışsa sabah özeti Profesyonel + Kurumsal matrisine eklenir (sahip kararı); uygulanmamışsa yok
  const cd = await service.from('feature_catalog').select('key').eq('key', 'notify.morning_digest');
  if (!cd.error && cd.data.length === 1) for (const plan of ['profesyonel', 'kurumsal']) MATRIX[plan].push('notify.morning_digest');
  // P5-1 (DR) uygulanmışsa Talep Radar Profesyonel + Kurumsal matrisine eklenir (OD-1); uygulanmamışsa yok
  const dr = await service.from('feature_catalog').select('key').eq('key', 'analytics.demand');
  if (!dr.error && dr.data.length === 1) for (const plan of ['profesyonel', 'kurumsal']) MATRIX[plan].push('analytics.demand');
  prev = (await service.from('platform_settings').select('enforce_feature_matrix, restricted_edit_lock, enforce_subscription_policy').eq('id', true).single()).data;
  await settings({ enforce_feature_matrix: false, restricted_edit_lock: false, enforce_subscription_policy: false });
  const type = await anon.from('property_types').select('id').eq('slug', 'daire').single();
  assert.ifError(type.error);
  const district = await anon.from('districts').select('id, city_id').limit(1).single();
  assert.ifError(district.error);
  taxonomy = { typeId: type.data.id, districtId: district.data.id, cityId: district.data.city_id };
  // Kota testi için küçük limitli test planı (gerçek planlara dokunulmaz)
  assert.ifError((await service.from('plans').insert({ id: TEST_PLAN, name: 'FM test planı', max_users: 5, max_properties: 2, max_storage_mb: 100, is_public: false })).error);
});

after(async () => {
  if (missing || skip) return;
  if (prev) await settings(prev);
  for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of users) await service.auth.admin.deleteUser(id);
  await service.from('plans').delete().eq('id', TEST_PLAN);
});

describe('FM merkezi özellik ve paket yetki matrisi', () => {
  test('FM-01 eski kip: küme bugünkü plan sütunlarıyla aynı', async (t) => {
    if (skip) return t.skip(skip);
    await settings({ enforce_feature_matrix: false });
    const legacy = (op) => {
      const k = ['crm.leads'];
      if (op.crm_enabled) k.push('crm.customers', 'crm.appointments', 'crm.collections');
      if (op.analytics_enabled) k.push('analytics.engagement');
      if (op.pdf_enabled) k.push('pdf.brochure');
      if (op.custom_domain_enabled) k.push('domain.custom');
      return sorted(k);
    };
    for (const plan of ['baslangic', 'profesyonel', 'kurumsal']) {
      const o = await makeOrg(`legacy-${plan}`, ACTIVE, plan);
      const op = (await service.rpc('org_plan', { p_org: o.id })).data[0];
      assert.deepEqual(await setOf(o.owner.client, o.id), legacy(op), plan);
      assert.deepEqual(await writOf(o.owner.client, o.id), legacy(op), `${plan}: eski kipte okunur = yazılır`);
      assert.ok((await core(o.id)).every((r) => r.source === 'legacy'), `${plan}: kaynak eski kip`);
    }
    const none = await makeOrg('legacy-none', null);
    assert.deepEqual(await setOf(none.owner.client, none.id), ['crm.leads'], 'aboneliksiz: yalnız talepler (bugünkü menü)');
  });

  test('FM-02 matris kipi: paket hakları; aboneliksiz ve süresi bitmiş kurum boş küme', async (t) => {
    if (skip) return t.skip(skip);
    await settings({ enforce_feature_matrix: true });
    for (const plan of Object.keys(MATRIX)) {
      const o = await makeOrg(`matrix-${plan}`, ACTIVE, plan);
      assert.deepEqual(await setOf(o.owner.client, o.id), sorted(MATRIX[plan]), plan);
      assert.deepEqual(await writOf(o.owner.client, o.id), sorted(MATRIX[plan]), `${plan} yazılır`);
      assert.ok((await core(o.id)).every((r) => r.source === 'plan'), `${plan}: kaynak matris`);
    }
    const trial = await makeOrg('matrix-trial', { status: 'trialing', trial_ends_at: at(5) }, 'profesyonel');
    assert.deepEqual(await setOf(trial.owner.client, trial.id), sorted(MATRIX.profesyonel), 'deneme: paket hakları');
    const none = await makeOrg('matrix-none', null);
    assert.deepEqual(await writOf(none.owner.client, none.id), [], 'aboneliksiz: yazma hakkı yok (sınırsız hak yok)');
    assert.deepEqual(await setOf(none.owner.client, none.id), ['crm.leads'], 'aboneliksiz: yalnız talepler okunur');
    const expired = await makeOrg('matrix-expired', { status: 'expired', renewal_at: at(-50) }, 'kurumsal');
    assert.deepEqual(await writOf(expired.owner.client, expired.id), [], 'süresi bitmiş: yazma hakkı yok');
    assert.deepEqual(await setOf(expired.owner.client, expired.id), sorted(MATRIX.kurumsal), 'süresi bitmiş: son paketin verisi okunur (veri kaybı yok)');
    const ghost = await service.rpc('org_feature_set_core', { p_org: '00000000-0000-0000-0000-0000000000f1' });
    assert.ifError(ghost.error);
    assert.equal(ghost.data.length, 0, 'olmayan kurum: boş');
    await settings({ enforce_feature_matrix: false });
  });

  test('FM-03 ofis hakları ve kazanılmış haklar', async (t) => {
    if (skip) return t.skip(skip);
    await settings({ enforce_feature_matrix: true });
    const o = await makeOrg('grants', ACTIVE, 'baslangic');
    const grant = (key, enabled, extra = {}) => service.from('org_feature_grants').upsert({ organization_id: o.id, feature_key: key, enabled, reason: 'FM testi', ...extra }, { onConflict: 'organization_id,feature_key' });
    assert.ifError((await grant('crm.collections', true)).error);
    assert.ifError((await grant('domain.custom', false)).error);
    assert.ifError((await grant('crm.kanban', true, { expires_at: at(-1) })).error);
    const keys = await setOf(o.owner.client, o.id);
    assert.ok(keys.includes('crm.collections'), 'açılan hak eklenir');
    assert.ok(!keys.includes('domain.custom'), 'kapatılan hak düşer');
    assert.ok(!keys.includes('crm.kanban'), 'süresi geçen hak yok sayılır');
    assert.equal((await core(o.id)).find((r) => r.feature_key === 'crm.collections').source, 'grant');
    // Eski ofis bayrağı (site_configs.feature_overrides) matris kipinde de geçerli
    const legacyOrg = await makeOrg('grants-legacy', ACTIVE, 'baslangic');
    const sc = await service.from('site_configs').upsert({ organization_id: legacyOrg.id, feature_overrides: { pdf: true, analytics: false } }, { onConflict: 'organization_id' });
    assert.ifError(sc.error);
    const lk = await setOf(legacyOrg.owner.client, legacyOrg.id);
    assert.ok(lk.includes('pdf.brochure') && !lk.includes('analytics.engagement'), 'eski bayrak: aç/kapat');
    // Ofis hakkı aboneliği OLMAYAN kuruma yazma hakkı vermez; işaret (org.demo) her zaman geçerli
    const lapsed = await makeOrg('grants-lapsed', { status: 'expired', renewal_at: at(-50) }, 'baslangic');
    assert.ifError((await service.from('org_feature_grants').insert({ organization_id: lapsed.id, feature_key: 'reports.team', enabled: true, reason: 'FM testi' })).error);
    assert.ifError((await service.from('org_feature_grants').insert({ organization_id: lapsed.id, feature_key: 'org.demo', enabled: true, reason: 'FM testi' })).error);
    const lw = await writOf(lapsed.owner.client, lapsed.id);
    assert.ok(!lw.includes('reports.team'), 'aboneliksiz: ofis hakkı yazma vermez');
    assert.ok(lw.includes('org.demo'), 'işaret her zaman');
    assert.ok((await setOf(lapsed.owner.client, lapsed.id)).includes('reports.team'), 'okunur');
    // Süresiz aktif kurumsal (Elvankent benzeri): tam matris
    const elv = await makeOrg('grants-open-ended', { status: 'active', renewal_at: null }, 'kurumsal');
    assert.deepEqual(await setOf(elv.owner.client, elv.id), sorted(MATRIX.kurumsal));
    await settings({ enforce_feature_matrix: false });
  });

  test('FM-04 org_can: paket × aşama × işlem', async (t) => {
    if (skip) return t.skip(skip);
    await settings({ enforce_feature_matrix: true, enforce_subscription_policy: true, restricted_edit_lock: false });
    const phases = {
      full: { status: 'trialing', trial_ends_at: at(5) },
      grace: { status: 'active', renewal_at: at(-3) },
      restricted: { status: 'active', renewal_at: at(-12) },
      suspended: { status: 'expired', renewal_at: at(-45) },
    };
    for (const plan of Object.keys(MATRIX)) {
      for (const [phase, sub] of Object.entries(phases)) {
        await settings({ enforce_subscription_policy: false }); // sahip üyeliği kısıtlı kuruma eklenebilsin
        const o = await makeOrg(`can-${plan}-${phase}`, sub, plan);
        await settings({ enforce_subscription_policy: true });
        const c = (key, op) => can(o.owner.client, o.id, key, op);
        const writable = phase === 'full' || phase === 'grace';
        // suspended: süresi bitmiş satır etkin abonelik değildir → paket hakkı yok
        const inPlan = phase === 'suspended' ? false : true;
        assert.equal(await c('crm.customers', 'read'), 'ok', `${plan}/${phase} read`);
        assert.equal(await c('crm.customers', 'allowed'), 'ok', `${plan}/${phase} allowed`);
        assert.equal(await c('crm.customers', 'create'), !inPlan ? 'plan_feature_missing' : writable ? 'ok' : 'subscription_restricted', `${plan}/${phase} create`);
        assert.equal(await c('crm.customers', 'edit'), !inPlan ? 'plan_feature_missing' : 'ok', `${plan}/${phase} edit (kilit kapalı)`);
        const proOnly = await c('crm.collections', 'create');
        assert.equal(proOnly, !inPlan || plan === 'baslangic' ? 'plan_feature_missing' : writable ? 'ok' : 'subscription_restricted', `${plan}/${phase} seçki`);
        const entOnly = await c('reports.team', 'create');
        assert.equal(entOnly, !inPlan || plan !== 'kurumsal' ? 'plan_feature_missing' : writable ? 'ok' : 'subscription_restricted', `${plan}/${phase} ekip raporu`);
        if (!writable && inPlan) {
          await settings({ restricted_edit_lock: true });
          assert.equal(await c('crm.customers', 'edit'), 'subscription_restricted', `${plan}/${phase} edit (kilit açık)`);
          assert.equal(await c('crm.customers', 'allowed'), 'ok', `${plan}/${phase} allowed (kilit açık)`);
          await settings({ restricted_edit_lock: false });
        }
      }
    }
    const any = await makeOrg('can-misc', ACTIVE, 'kurumsal');
    assert.equal(await can(any.owner.client, any.id, 'crm.customers', 'delete_everything'), 'invalid_operation');
    assert.equal(await can(any.owner.client, any.id, 'crm.unknown', 'create'), 'unknown_feature');
    assert.equal(await can(any.owner.client, any.id, null, 'read'), 'unknown_feature');
    await settings({ enforce_feature_matrix: false, enforce_subscription_policy: false });
  });

  test('FM-05 veritabanı paket koruması (doğrudan API)', async (t) => {
    if (skip) return t.skip(skip);
    await settings({ enforce_feature_matrix: false, enforce_subscription_policy: false, restricted_edit_lock: false });
    const o = await makeOrg('guard-basic', ACTIVE, 'baslangic');
    const cust = await o.owner.client.from('customers').insert({ organization_id: o.id, full_name: 'Deneme Müşteri', phone: '05550009901' }).select('id').single();
    assert.ifError(cust.error);
    const appt = () => o.owner.client.from('appointments').insert({ organization_id: o.id, customer_id: cust.data.id, scheduled_at: at(3), status: 'requested' });
    const coll = () => o.owner.client.from('collections').insert({ organization_id: o.id, title: 'FM seçki', token: randomBytes(24).toString('base64url') });
    await settings({ enforce_feature_matrix: true });
    assert.ifError((await appt()).error, 'Başlangıç: temel randevu açık');
    assert.ok(rejectedWith(await coll(), 'plan_feature_missing'), 'Başlangıç: seçki paket dışında (API ile de)');
    await settings({ enforce_feature_matrix: false });
    assert.ifError((await coll()).error, 'bayrak kapalı: eski davranış (veritabanı paket koruması yok)');
  });

  test('FM-06 kısıtlıda düzenleme kilidi ve izinli işlemler', async (t) => {
    if (skip) return t.skip(skip);
    await settings({ enforce_feature_matrix: false, enforce_subscription_policy: false, restricted_edit_lock: false });
    const o = await makeOrg('lock', ACTIVE, 'kurumsal');
    const db = o.owner.client;
    const p1 = await db.from('properties').insert(draft(o.id, 'FM kilit ilanı 1')).select('id').single();
    const p2 = await db.from('properties').insert(draft(o.id, 'FM kilit ilanı 2')).select('id').single();
    assert.ifError(p1.error); assert.ifError(p2.error);
    const cust = await db.from('customers').insert({ organization_id: o.id, full_name: 'Kilit Müşteri', phone: '05550009902' }).select('id').single();
    assert.ifError(cust.error);
    const cust2 = await db.from('customers').insert({ organization_id: o.id, full_name: 'Kilit Müşteri İki', phone: '05550009903' }).select('id').single();
    const lead = await db.from('leads').insert({ organization_id: o.id, customer_id: cust.data.id, source: 'manual', status: 'new', message: 'ilk' }).select('id').single();
    const lead2 = await db.from('leads').insert({ organization_id: o.id, customer_id: cust.data.id, source: 'manual', status: 'new' }).select('id').single();
    const appt = await db.from('appointments').insert({ organization_id: o.id, customer_id: cust.data.id, scheduled_at: at(4), status: 'requested' }).select('id').single();
    const appt2 = await db.from('appointments').insert({ organization_id: o.id, customer_id: cust.data.id, scheduled_at: at(5), status: 'requested' }).select('id').single();
    const coll = await db.from('collections').insert({ organization_id: o.id, title: 'Kilit seçki', token: randomBytes(24).toString('base64url') }).select('id').single();
    for (const r of [lead, lead2, appt, appt2, coll, cust2]) assert.ifError(r.error);
    assert.ifError((await db.from('collection_items').insert({ collection_id: coll.data.id, property_id: p1.data.id, sort_order: 0 })).error);
    // Kurumu kısıtlı aşamaya al (ücretli dönem 12 gün önce bitti)
    assert.ifError((await service.from('subscriptions').update({ renewal_at: at(-12) }).eq('organization_id', o.id)).error);
    await settings({ enforce_subscription_policy: true, restricted_edit_lock: true });

    assert.ok(rejectedWith(await db.from('properties').update({ title: 'Başka bir ilana dönüştürme' }).eq('id', p1.data.id), 'subscription_restricted'), 'ilan içeriği');
    assert.ok(rejectedWith(await db.from('customers').update({ full_name: 'Başka Kişi' }).eq('id', cust.data.id), 'subscription_restricted'), 'müşteri yeniden kullanımı');
    assert.ok(rejectedWith(await db.from('leads').update({ message: 'değişti' }).eq('id', lead.data.id), 'subscription_restricted'), 'talep içeriği');
    assert.ok(rejectedWith(await db.from('leads').update({ status: 'contacted' }).eq('id', lead.data.id), 'subscription_restricted'), 'talep ilerletme');
    assert.ok(rejectedWith(await db.from('appointments').update({ scheduled_at: at(9) }).eq('id', appt.data.id), 'subscription_restricted'), 'randevu erteleme');
    assert.ok(rejectedWith(await db.from('collections').update({ title: 'yeni ad' }).eq('id', coll.data.id), 'subscription_restricted'), 'seçki içeriği');
    assert.ok(rejectedWith(await db.from('collection_items').update({ note: 'yeni not' }).eq('collection_id', coll.data.id).eq('property_id', p1.data.id), 'subscription_restricted'), 'seçki kalemi notu');
    assert.ok(rejectedWith(await db.from('lead_activities').insert({ organization_id: o.id, lead_id: lead2.data.id, kind: 'note', body: 'kısıtlıda not' }), 'subscription_restricted'), 'talebe elle not');

    assert.ifError((await db.from('properties').update({ status: 'archived' }).eq('id', p1.data.id)).error, 'ilan arşivleme açık');
    assert.ifError((await db.from('properties').update({ deleted_at: new Date().toISOString() }).eq('id', p2.data.id)).error, 'ilan silme açık');
    assert.ifError((await db.from('leads').update({ status: 'closed' }).eq('id', lead.data.id)).error, 'talebi kapatma açık');
    assert.ifError((await db.from('leads').update({ deleted_at: new Date().toISOString() }).eq('id', lead2.data.id)).error, 'talep silme açık');
    assert.ifError((await db.from('appointments').update({ status: 'cancelled' }).eq('id', appt.data.id)).error, 'randevu iptali açık');
    assert.ifError((await db.from('collections').update({ revoked_at: new Date().toISOString() }).eq('id', coll.data.id)).error, 'seçki bağlantısı iptali açık');
    assert.ok(rejectedWith(await db.from('collections').update({ revoked_at: null }).eq('id', coll.data.id), 'subscription_restricted'), 'iptal edilen bağlantı yeniden açılamaz');
    assert.ifError((await db.from('customers').update({ deleted_at: new Date().toISOString() }).eq('id', cust2.data.id)).error, 'müşteri silme açık');
    // Veri silinmedi: okuma açık
    const read = await db.from('properties').select('id').eq('organization_id', o.id);
    assert.ifError(read.error);
    assert.equal(read.data.length, 2, 'okuma (dışa aktarma) açık; kayıtlar duruyor');

    // Kilit kapalıyken P1-C davranışı: düzenleme açık
    await settings({ restricted_edit_lock: false });
    assert.ifError((await db.from('appointments').update({ scheduled_at: at(9) }).eq('id', appt2.data.id)).error, 'kilit kapalı: düzenleme açık');
    // Tam haklı kurumda kilit açıkken de düzenleme serbest
    await settings({ restricted_edit_lock: true });
    const full = await makeOrg('lock-full', ACTIVE, 'kurumsal');
    const fp = await full.owner.client.from('properties').insert(draft(full.id, 'Tam haklı ilan')).select('id').single();
    assert.ifError(fp.error);
    assert.ifError((await full.owner.client.from('properties').update({ title: 'Tam haklı ilan (düzenlendi)' }).eq('id', fp.data.id)).error);
    await settings({ enforce_subscription_policy: false, restricted_edit_lock: false });
  });

  test('FM-07 kota: geri yükleme ve eşzamanlı işlem kotayı aşamaz', async (t) => {
    if (skip) return t.skip(skip);
    await settings({ enforce_feature_matrix: false, enforce_subscription_policy: false, restricted_edit_lock: false });
    const o = await makeOrg('quota', ACTIVE, TEST_PLAN);
    const db = o.owner.client;
    const a = await db.from('properties').insert(draft(o.id, 'Kota 1')).select('id').single();
    const b = await db.from('properties').insert(draft(o.id, 'Kota 2')).select('id').single();
    assert.ifError(a.error); assert.ifError(b.error);
    assert.ok(rejectedWith(await db.from('properties').insert(draft(o.id, 'Kota 3')), 'plan_limit_properties'), 'yeni ilan limitte');
    assert.ifError((await db.from('properties').update({ deleted_at: new Date().toISOString() }).eq('id', a.data.id)).error);
    const c = await db.from('properties').insert(draft(o.id, 'Kota 3')).select('id').single();
    assert.ifError(c.error, 'silinen yerine yeni ilan');
    assert.ok(rejectedWith(await db.from('properties').update({ deleted_at: null }).eq('id', a.data.id), 'plan_limit_properties'), 'geri yükleme kotayı aşamaz');
    // Eşzamanlı: bir yer boşalt, ardından aynı anda geri yükleme + yeni ilan → yalnız biri
    assert.ifError((await db.from('properties').update({ deleted_at: new Date().toISOString() }).eq('id', c.data.id)).error);
    const other = await makeUser('quota-second');
    assert.ifError((await service.from('organization_members').insert({ organization_id: o.id, user_id: other.id, role: 'admin', status: 'active' })).error);
    const results = await Promise.all([
      db.from('properties').update({ deleted_at: null }).eq('id', a.data.id),
      other.client.from('properties').insert(draft(o.id, 'Kota yarış')),
      db.from('properties').update({ deleted_at: null }).eq('id', c.data.id),
    ]);
    const ok = results.filter((r) => !r.error).length;
    assert.equal(ok, 1, `eşzamanlı üç işlemden yalnız biri (${results.map(errText).join(' | ')})`);
    for (const r of results.filter((x) => x.error)) assert.ok(rejectedWith(r, 'plan_limit_properties'), `ret nedeni kota: ${errText(r)}`);
    const live = await service.from('properties').select('id', { count: 'exact', head: true }).eq('organization_id', o.id).is('deleted_at', null);
    assert.equal(live.count, 2, 'kota aşılmadı');
  });

  test('FM-08 paket değişikliği anında geçerli; düşürmede veri kalır', async (t) => {
    if (skip) return t.skip(skip);
    await settings({ enforce_feature_matrix: true, enforce_subscription_policy: false, restricted_edit_lock: false });
    const o = await makeOrg('change', ACTIVE, 'profesyonel');
    const db = o.owner.client;
    const col = await db.from('collections').insert({ organization_id: o.id, title: 'Düşürme öncesi seçki', token: randomBytes(24).toString('base64url') }).select('id').single();
    assert.ifError(col.error);
    assert.ok((await setOf(db, o.id)).includes('crm.collections'));
    // Paket düşürme (aynı oturum, önbellek yok)
    assert.ifError((await service.from('subscriptions').update({ plan_id: 'baslangic' }).eq('organization_id', o.id)).error);
    assert.ok(!(await setOf(db, o.id)).includes('crm.collections'), 'düşürme bir sonraki çağrıda geçerli');
    const kept = await db.from('collections').select('id, title').eq('id', col.data.id).single();
    assert.ifError(kept.error);
    assert.equal(kept.data.title, 'Düşürme öncesi seçki', 'veri silinmedi, okunur');
    assert.equal(await can(db, o.id, 'crm.collections', 'read'), 'ok');
    assert.equal(await can(db, o.id, 'crm.collections', 'create'), 'plan_feature_missing');
    assert.ok(rejectedWith(await db.from('collections').insert({ organization_id: o.id, title: 'yeni', token: randomBytes(24).toString('base64url') }), 'plan_feature_missing'));
    // Yükseltme geri getirir
    assert.ifError((await service.from('subscriptions').update({ plan_id: 'kurumsal' }).eq('organization_id', o.id)).error);
    assert.deepEqual(await setOf(db, o.id), sorted(MATRIX.kurumsal));
    await settings({ enforce_feature_matrix: false });
  });

  test('FM-09 yetki, çapraz kiracı, ziyaretçi, eski oturum, yayın bayrağı', async (t) => {
    if (skip) return t.skip(skip);
    const a = await makeOrg('auth-a', ACTIVE, 'kurumsal');
    const b = await makeOrg('auth-b', ACTIVE, 'baslangic');
    assert.ok(rejectedWith(await a.owner.client.rpc('org_feature_set', { p_org: b.id }), 'forbidden'), 'başka kurumun kümesi okunamaz');
    assert.ok(rejectedWith(await a.owner.client.rpc('org_can', { p_org: b.id, p_key: 'crm.customers', p_op: 'create' }), 'forbidden'), 'başka kurum için karar alınamaz');
    assert.ok(rejectedWith(await a.owner.client.rpc('org_has_feature', { p_org: b.id, p_key: 'crm.customers' }), 'forbidden'));
    assert.ok((await anon.rpc('org_feature_set', { p_org: a.id })).error, 'ziyaretçi ret');
    assert.ok((await anon.rpc('org_can', { p_org: a.id, p_key: 'crm.customers', p_op: 'read' })).error, 'ziyaretçi ret');
    assert.ok((await a.owner.client.rpc('org_feature_set_core', { p_org: b.id })).error, 'iç fonksiyon istemciye kapalı');
    assert.ok((await a.owner.client.rpc('org_has_feature_core', { p_org: b.id, p_key: 'crm.customers' })).error, 'iç fonksiyon istemciye kapalı');
    // Matris ve ofis hakları istemciden yazılamaz (yetki yükseltme yok)
    assert.ok((await a.owner.client.from('plan_features').insert({ plan_id: 'baslangic', feature_key: 'reports.team' })).error, 'matris yazılamaz');
    assert.ok((await a.owner.client.from('org_feature_grants').insert({ organization_id: a.id, feature_key: 'reports.team', enabled: true, reason: 'kendime hak' })).error, 'ofis hakkı yazılamaz');
    assert.ok((await a.owner.client.from('feature_catalog').insert({ key: 'evil.key', label: 'kötü' })).error, 'katalog yazılamaz');
    assert.ok((await a.owner.client.from('release_flags').insert({ key: 'evil.flag', enabled: true })).error, 'yayın bayrağı yazılamaz');
    const grantsB = await a.owner.client.from('org_feature_grants').select('organization_id').eq('organization_id', b.id);
    assert.equal(grantsB.data?.length ?? 0, 0, 'başka kurumun hakları görünmez');
    assert.ok((await a.owner.client.from('org_feature_grants').select('reason, granted_by').eq('organization_id', a.id)).error, 'hak gerekçesi ve veren kişi üyeye kapalı');
    assert.ifError((await a.owner.client.from('org_feature_grants').select('feature_key, enabled, expires_at').eq('organization_id', a.id)).error);
    assert.ok(rejectedWith(await a.owner.client.rpc('org_can', { p_org: null, p_key: 'crm.customers', p_op: 'read' }), 'forbidden'), 'boş kurum kimliği ret');
    assert.ok(rejectedWith(await a.owner.client.rpc('org_feature_set', { p_org: null }), 'forbidden'));
    // Rol: danışman ve izleyici de kümeyi okur (üye), karar aynı kaynaktan
    for (const role of ['agent', 'viewer']) {
      const u = await makeUser(`auth-${role}`);
      assert.ifError((await service.from('organization_members').insert({ organization_id: a.id, user_id: u.id, role, status: 'active' })).error);
      assert.ok((await setOf(u.client, a.id)).includes('crm.customers'), `${role} okur`);
      // Üyelik pasifleşince aynı (eski) oturum artık okuyamaz
      assert.ifError((await service.from('organization_members').update({ status: 'disabled' }).eq('organization_id', a.id).eq('user_id', u.id)).error);
      assert.ok(rejectedWith(await u.client.rpc('org_feature_set', { p_org: a.id }), 'forbidden'), `${role}: pasif üye eski oturumla okuyamaz`);
    }
    // Yayın bayrağı: bilinmeyen anahtar kapalı
    const flag = await a.owner.client.rpc('release_flag', { p_key: 'bilinmeyen.bayrak' });
    assert.ifError(flag.error);
    assert.equal(flag.data, false);
  });
});
