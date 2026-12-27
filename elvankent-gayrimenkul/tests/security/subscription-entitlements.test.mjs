/**
 * P1-C · L: sunucu tarafında abonelik ve paket hakları (supabase/pending/20261207000001_subscription_entitlements.sql).
 * Gerçek (yerel) Supabase'e karşı; kendi geçici kurumlarını (setest-*) ve kullanıcılarını oluşturur, sonunda SİLER.
 * Politika bayrağını (platform_settings.enforce_subscription_policy) kendi süresince açar, bitişte eski değerine döndürür.
 *
 *   SE-01  aşama tablosu: deneme / ücretli / ödeme gecikmesi / iptal / süresi bitmiş / bilinmeyen; 7–8 ve 30–31 gün sınırları
 *   SE-02  bayrak kapalıyken davranış aynı: kısıtlı aşamadaki kurum yazabilir, site açık
 *   SE-03  kısıtlı kurum (bayrak açık): yeni ilan, üye, müşteri, talep, randevu, seçki reddedilir; düzenleme, yayından kaldırma,
 *          silme ve okuma (dışa aktarma) açık; ilan yayına alınamaz; pasif üye yeniden etkinleştirilemez; veri silinmez
 *   SE-04  ek süredeki (1–7. gün) ücretli kurum tam yazar; süresiz aktif (Elvankent benzeri) tam haktır
 *   SE-05  ziyaretçi: kısıtlıda form (submit_lead) kapalı, site açık; askıda ilanlar herkese açık okumadan düşer
 *   SE-06  paket özelliği: CRM'siz planda seçki ve randevu reddedilir; herkese açık talep (müşteri + talep) kabul edilir
 *   SE-07  ödeme olayları: başarılı ödeme hakları geri getirir; aynı olay iki kez gelirse bir kez uzar; eşzamanlı aynı olay tek
 *          uygulanır; başarısız ödeme ödenmiş dönem bitmeden hakları kesmez; bekleyen/iptal yalnız kaydedilir
 *   SE-09  inceleme bulguları: çöp kutusundan geri yükleme engellenir; askıdaki ofisin seçki bağlantısı açılmaz; ödeme dönem
 *          sonu en çok 400 gün; süresiz aktifte başarısız olay gecikme başlatmaz; süresi bitmiş satır ileri tarihle tam hak almaz;
 *          ek süre ≥ askı günü ayarı reddedilir
 *   SE-08  yetki: aşama yalnız üyeye ve süper admine; iç fonksiyon istemciye kapalı; ödeme kaydı yalnız service_role/süper admin;
 *          ödeme olayları yalnız sahibe (ST sonrası billing.manage; yönetici görmez — subscription-term ST-07) görünür
 *   SE-10  panel şeridinin gün hesabı veritabanındaki aşamayla aynı: dönem sonu ve ek süre sınırlarının iki dakika öncesi ve sonrası
 *
 * L uygulanmamış veritabanında atlanır; CI'da (CI=true) atlanmaz, hata verir.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { freePrefix } from '../support/org-prefix.mjs';
import '../unit/register-alias.mjs';
import { freshTotp } from './totp.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; abonelik testleri yalnızca yerel Supabase ile çalışır`);
}
const missing = !url || !anonKey || !serviceKey;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
const anon = missing ? null : createClient(url, anonKey, opts);
let skip = missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Se-${randomBytes(8).toString('hex')}-7a`;
const DAY = 86_400_000;
const at = (days) => new Date(Date.now() + days * DAY).toISOString();
const users = [];
const orgs = [];
let taxonomy;
let prevFlag = false;
let n = 0;

async function makeUser(label) {
  const email = `se-${RUN}-${label}-${++n}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id: data.user.id, client };
}

/** Kurum + (varsa) abonelik satırı + sahip. sub: null = aboneliksiz */
async function makeOrg(label, sub, plan = 'kurumsal') {
  const org = await service.from('organizations').insert({ slug: `setest-${RUN}-${label}`, name: `Abonelik ${label}`, reference_prefix: await freePrefix(service, 'S'), status: 'active' }).select('id').single();
  assert.ifError(org.error);
  orgs.push(org.data.id);
  assert.ifError((await service.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Abonelik ${label}` })).error);
  if (sub) assert.ifError((await service.from('subscriptions').insert({ organization_id: org.data.id, plan_id: plan, ...sub })).error);
  const owner = await makeUser(`${label}-owner`);
  assert.ifError((await service.from('organization_members').insert({ organization_id: org.data.id, user_id: owner.id, role: 'owner', status: 'active' })).error);
  return { id: org.data.id, owner };
}

/** Süper admin oturumunu TOTP ile aal2'ye yükseltir (P1-A uygulanmış veritabanında da çalışır) */
async function aal2(client) {
  const enroll = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: `se-${RUN}-${Date.now()}` });
  assert.ifError(enroll.error);
  const { code } = await freshTotp(enroll.data.totp.secret);
  assert.ifError((await client.auth.mfa.challengeAndVerify({ factorId: enroll.data.id, code })).error);
}
const core = async (org) => {
  const r = await service.rpc('org_entitlement_core', { p_org: org });
  assert.ifError(r.error);
  return r.data[0];
};
const setFlag = async (v) => assert.ifError((await service.from('platform_settings').update({ enforce_subscription_policy: v }).eq('id', true)).error);
const restricted = (r) => Boolean(r.error) && /subscription_restricted/.test(`${r.error.message} ${r.error.hint ?? ''}`);
const draft = (org, title) => ({ organization_id: org, title, listing_type: 'sale', property_type_id: taxonomy.typeId, category: 'konut', city_id: taxonomy.cityId, district_id: taxonomy.districtId, slug: '', reference_no: '', status: 'draft' });
// submit_lead yalnız sunucu anahtarıyla çağrılır (uygulama: src/app/actions/public.ts)
const lead = (org, ip) => service.rpc('submit_lead', { p_org: org, p_full_name: 'Abonelik Testi', p_phone: '05320000000', p_email: null, p_message: 'Abonelik testi talebi', p_property_id: null, p_source: 'contact_form', p_intent: null, p_details: {}, p_appointment_at: null, p_kvkk_consent: true, p_ip_hash: `se-${RUN}-${ip}`, p_user_agent: 'test' });

before(async () => {
  if (skip) return;
  const probe = await service.rpc('org_entitlement_core', { p_org: '00000000-0000-0000-0000-000000000000' });
  if (probe.error && /schema cache|PGRST202|does not exist/i.test(`${probe.error.code} ${probe.error.message}`)) {
    if (process.env.CI) throw new Error('CI: P1-C bekleyen migration (L) uygulanmamış');
    skip = 'P1-C bekleyen migration (L) bu veritabanında uygulanmamış (supabase/pending)';
    return;
  }
  prevFlag = (await service.from('platform_settings').select('enforce_subscription_policy').eq('id', true).single()).data.enforce_subscription_policy;
  const type = await anon.from('property_types').select('id').eq('slug', 'daire').single();
  assert.ifError(type.error);
  const district = await anon.from('districts').select('id, city_id').limit(1).single();
  assert.ifError(district.error);
  taxonomy = { typeId: type.data.id, districtId: district.data.id, cityId: district.data.city_id };
});

after(async () => {
  if (missing || skip) return;
  await setFlag(prevFlag);
  for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

describe('SE abonelik ve paket hakları', () => {
  test('SE-01 aşama tablosu ve gün sınırları', async (t) => {
    if (skip) return t.skip(skip);
    await setFlag(false); // kısıtlı kurumlara sahip eklenebilsin diye kurulum bayrak kapalıyken
    const cases = [
      ['trial-ok', { status: 'trialing', trial_ends_at: at(5) }, 'full'],
      ['trial-d1', { status: 'trialing', trial_ends_at: at(-0.5) }, 'restricted'], // ek süre YOK
      ['trial-d30', { status: 'trialing', trial_ends_at: at(-29.5) }, 'restricted'],
      ['trial-d31', { status: 'trialing', trial_ends_at: at(-30.5) }, 'suspended'],
      ['trial-null', { status: 'trialing', trial_ends_at: null }, 'restricted'],
      ['paid-ok', { status: 'active', renewal_at: at(10) }, 'full'],
      ['paid-d7', { status: 'active', renewal_at: at(-6.5) }, 'grace'],
      ['paid-d8', { status: 'active', renewal_at: at(-7.5) }, 'restricted'],
      ['paid-d30', { status: 'active', renewal_at: at(-29.5) }, 'restricted'],
      ['paid-d31', { status: 'active', renewal_at: at(-30.5) }, 'suspended'],
      ['open-ended', { status: 'active' }, 'full'],
      ['pastdue-inperiod', { status: 'past_due', renewal_at: at(3) }, 'full'],
      ['pastdue-d3', { status: 'past_due', renewal_at: at(-2.5) }, 'grace'],
      ['cancel-scheduled', { status: 'active', renewal_at: at(4), cancelled_at: at(-1) }, 'full'],
      ['cancelled-d10', { status: 'cancelled', renewal_at: at(-9.5), cancelled_at: at(-20) }, 'restricted'],
      ['expired-paid', { status: 'expired', renewal_at: at(-40) }, 'suspended'],
      ['expired-trial', { status: 'expired', trial_ends_at: at(-2) }, 'restricted'],
    ];
    const made = [];
    for (const [label, sub] of cases) made.push(await makeOrg(label, sub));
    const none = await makeOrg('nosub', null);
    await setFlag(true);
    for (const [i, [label, , phase]] of cases.entries()) {
      const e = await core(made[i].id);
      assert.equal(e.phase, phase, `${label}: ${JSON.stringify(e)}`);
      assert.equal(e.can_write, phase === 'full' || phase === 'grace', `${label} can_write`);
      assert.equal(e.site_open, phase !== 'suspended', `${label} site_open`);
    }
    assert.deepEqual([(await core(none.id)).phase, (await core(none.id)).reason], ['restricted', 'no_subscription'], 'aboneliksiz sınırsız hak almaz');
  });

  test('SE-02 bayrak kapalıyken davranış aynı: kısıtlı aşamadaki kurum yazar, site açık', async (t) => {
    if (skip) return t.skip(skip);
    await setFlag(false);
    const org = await makeOrg('off', { status: 'trialing', trial_ends_at: at(-40) });
    const e = await core(org.id);
    assert.equal(e.phase, 'suspended');
    assert.deepEqual([e.enforced, e.can_write, e.site_open], [false, true, true]);
    assert.ifError((await org.owner.client.from('properties').insert(draft(org.id, 'Bayrak kapalı ilan')).select('id').single()).error);
    assert.equal((await anon.rpc('public_site_state', { p_org: org.id })).data, 'open');
  });

  test('SE-03 kısıtlı kurum: yeni kayıt yok; düzenleme, yayından kaldırma, silme ve okuma açık; veri silinmez', async (t) => {
    if (skip) return t.skip(skip);
    await setFlag(false);
    const org = await makeOrg('restricted', { status: 'active', renewal_at: at(-12) });
    const p = await org.owner.client.from('properties').insert(draft(org.id, 'Kısıtlama öncesi ilan')).select('id').single();
    assert.ifError(p.error);
    const c = await service.from('customers').insert({ organization_id: org.id, full_name: 'Kısıtlı Müşteri', phone: '05320000001' }).select('id').single();
    assert.ifError(c.error);
    const invited = await makeUser('disabled');
    assert.ifError((await service.from('organization_members').insert({ organization_id: org.id, user_id: invited.id, role: 'agent', status: 'disabled' })).error);
    await setFlag(true);
    const o = org.owner.client;
    assert.ok(restricted(await o.from('properties').insert(draft(org.id, 'Kısıtlı yeni ilan')).select('id')), 'yeni ilan');
    assert.ok(restricted(await o.from('customers').insert({ organization_id: org.id, full_name: 'Yeni', phone: '05320000002' }).select('id')), 'yeni müşteri');
    assert.ok(restricted(await o.from('appointments').insert({ organization_id: org.id, customer_id: c.data.id, scheduled_at: at(2) }).select('id')), 'yeni randevu');
    assert.ok(restricted(await o.from('collections').insert({ organization_id: org.id, title: 'Seçki', token: randomBytes(16).toString('hex') }).select('id')), 'yeni seçki');
    assert.ok(restricted(await service.from('organization_members').insert({ organization_id: org.id, user_id: (await makeUser('member')).id, role: 'agent', status: 'active' })), 'yeni üye (service_role dahil)');
    assert.ok(restricted(await service.from('organization_members').update({ status: 'active' }).eq('organization_id', org.id).eq('user_id', invited.id)), 'pasif üyeyi yeniden etkinleştirme');
    assert.ok(restricted(await o.from('properties').update({ status: 'published' }).eq('id', p.data.id)), 'yayına alma');
    // İzinli: düzenleme, arşivleme (yayından kaldırma), okuma, silme
    assert.ifError((await o.from('properties').update({ title: 'Kısıtlıyken düzenlenen ilan' }).eq('id', p.data.id)).error);
    assert.ifError((await o.from('properties').update({ status: 'archived' }).eq('id', p.data.id)).error);
    assert.equal(((await o.from('properties').select('id').eq('organization_id', org.id)).data ?? []).length, 1, 'okuma (dışa aktarma) açık');
    assert.ifError((await o.from('customers').update({ deleted_at: new Date().toISOString() }).eq('id', c.data.id)).error);
    const e = (await o.rpc('org_entitlement', { p_org: org.id })).data[0];
    assert.deepEqual([e.phase, e.can_write, e.site_open], ['restricted', false, true]);
    // Veri silinmedi
    assert.equal(((await service.from('properties').select('id').eq('organization_id', org.id)).data ?? []).length, 1);
    assert.equal(((await service.from('customers').select('id').eq('organization_id', org.id)).data ?? []).length, 1);
  });

  test('SE-04 ek süredeki ücretli kurum ve süresiz aktif kurum tam yazar', async (t) => {
    if (skip) return t.skip(skip);
    await setFlag(true);
    for (const [label, sub] of [['grace', { status: 'active', renewal_at: at(-3) }], ['legacy', { status: 'active' }]]) {
      const org = await makeOrg(label, sub);
      assert.ifError((await org.owner.client.from('properties').insert(draft(org.id, `${label} ilan`)).select('id').single()).error, label);
      assert.ifError((await org.owner.client.from('customers').insert({ organization_id: org.id, full_name: `${label} müşteri`, phone: '05320000003' }).select('id').single()).error, label);
    }
  });

  test('SE-05 ziyaretçi: kısıtlıda form kapalı, askıda ilanlar herkese açık okumadan düşer', async (t) => {
    if (skip) return t.skip(skip);
    await setFlag(false);
    const full = await makeOrg('visfull', { status: 'active', renewal_at: at(20) });
    const lim = await makeOrg('vislim', { status: 'trialing', trial_ends_at: at(-3) });
    const sus = await makeOrg('vissus', { status: 'trialing', trial_ends_at: at(-45) });
    await setFlag(true);
    assert.equal((await anon.rpc('public_site_state', { p_org: full.id })).data, 'open');
    assert.equal((await anon.rpc('public_site_state', { p_org: lim.id })).data, 'restricted');
    assert.equal((await anon.rpc('public_site_state', { p_org: sus.id })).data, 'suspended');
    assert.ifError((await lead(full.id, 'f')).error);
    assert.ok(restricted(await lead(lim.id, 'l')), 'kısıtlı ofiste talep formu açık kaldı');
    // Herkese açık okuma politikalarının hepsi (ilan, medya, sayfa, yazı, bölge sayfası, yönlendirme) active_org_ids() kullanır:
    // askıdaki kurum düşer, açık ve kısıtlı kurum kalır
    const ids = await anon.rpc('active_org_ids');
    assert.ifError(ids.error);
    const list = (ids.data ?? []).map((x) => (typeof x === 'string' ? x : Object.values(x)[0]));
    assert.ok(list.includes(full.id) && list.includes(lim.id), 'açık/kısıtlı kurum herkese açık listeden düştü');
    assert.ok(!list.includes(sus.id), 'askıdaki kurum herkese açık okunuyor');
  });

  test('SE-06 CRM\'siz planda seçki ve randevu reddedilir, herkese açık talep kabul edilir', async (t) => {
    if (skip) return t.skip(skip);
    await setFlag(true);
    const org = await makeOrg('start', { status: 'active', renewal_at: at(30) }, 'baslangic');
    const e = await core(org.id);
    assert.deepEqual([e.phase, e.can_crm], ['full', false]);
    const r = await org.owner.client.from('collections').insert({ organization_id: org.id, title: 'CRM yok', token: randomBytes(16).toString('hex') }).select('id');
    assert.ok(r.error && /plan_feature_crm/.test(r.error.message), JSON.stringify(r.error));
    // Herkese açık talep (müşteri + talep kaydı) her planda çalışır
    assert.ifError((await lead(org.id, 's')).error);
    const c = await service.from('customers').select('id').eq('organization_id', org.id).single();
    assert.ifError(c.error);
    const ap = await service.from('appointments').insert({ organization_id: org.id, customer_id: c.data.id, scheduled_at: at(2) }).select('id');
    assert.ok(ap.error && /plan_feature_crm/.test(ap.error.message), 'CRM\'siz planda randevu açıldı (service_role dahil)');
  });

  test('SE-07 ödeme olayları: yenileme, tekrar, eşzamanlılık, başarısız, bekleyen/iptal', async (t) => {
    if (skip) return t.skip(skip);
    await setFlag(false);
    const org = await makeOrg('renew', { status: 'active', renewal_at: at(-12) });
    const exp = await makeOrg('expired', { status: 'expired', renewal_at: at(-50) });
    await setFlag(true);
    const pay = (org, id, status, end) => service.rpc('platform_record_payment_event', { p_org: org, p_provider: 'test', p_event_id: `${RUN}-${id}`, p_status: status, p_period_end: end ?? null });
    // Kısıtlı kurum ödemeyle hakları geri alır
    assert.equal((await core(org.id)).phase, 'restricted');
    const end = at(30);
    const first = await pay(org.id, 'e1', 'succeeded', end);
    assert.ifError(first.error);
    assert.equal(first.data, 'applied');
    assert.equal((await core(org.id)).phase, 'full');
    assert.ifError((await org.owner.client.from('properties').insert(draft(org.id, 'Yenileme sonrası ilan')).select('id').single()).error);
    // Aynı olay tekrar: değişiklik yok
    assert.equal((await pay(org.id, 'e1', 'succeeded', at(60))).data, 'duplicate');
    const sub = (await service.from('subscriptions').select('renewal_at').eq('organization_id', org.id).eq('status', 'active').single()).data;
    assert.equal(new Date(sub.renewal_at).getTime(), new Date(end).getTime(), 'tekrarlanan olay aboneliği ikinci kez uzattı');
    // Farklı olay, aynı dönem: uzatma yok
    assert.equal((await pay(org.id, 'e2', 'succeeded', end)).data, 'no_extension');
    // Eşzamanlı aynı olay: tam bir kez uygulanır
    const conc = await Promise.all([1, 2, 3].map(() => pay(org.id, 'e3', 'succeeded', at(90))));
    assert.deepEqual(conc.map((r) => r.data).sort(), ['applied', 'duplicate', 'duplicate']);
    // Başarısız ödeme: past_due, ödenmiş dönem bitmeden haklar sürer
    assert.equal((await pay(org.id, 'e4', 'failed')).data, 'past_due');
    const e = await core(org.id);
    assert.deepEqual([e.phase, e.reason, e.can_write], ['full', 'past_due', true]);
    // Bekleyen / iptal: yalnız kayıt
    assert.equal((await pay(org.id, 'e5', 'pending')).data, 'recorded');
    assert.equal((await pay(org.id, 'e6', 'cancelled')).data, 'recorded');
    const events = (await service.from('subscription_payment_events').select('status, applied').eq('organization_id', org.id)).data;
    assert.equal(events.length, 6);
    assert.equal(events.filter((x) => x.applied).length, 2);
    // Başarılı ödemede geçmiş/boş dönem sonu reddedilir
    assert.ok((await pay(org.id, 'e7', 'succeeded', at(-1))).error);
    // Süresi bitmiş abonelik: yeni dönem açılır
    assert.equal((await core(exp.id)).phase, 'suspended');
    assert.equal((await pay(exp.id, 'x1', 'succeeded', at(30))).data, 'renewed');
    assert.equal((await core(exp.id)).phase, 'full');
  });

  test('SE-08 yetki: aşama, iç fonksiyon, ödeme kaydı ve ödeme olayları', async (t) => {
    if (skip) return t.skip(skip);
    const a = await makeOrg('autha', { status: 'active', renewal_at: at(30) });
    const b = await makeOrg('authb', { status: 'active', renewal_at: at(30) });
    assert.ifError((await a.owner.client.rpc('org_entitlement', { p_org: a.id })).error);
    assert.ok((await a.owner.client.rpc('org_entitlement', { p_org: b.id })).error, 'başka kurumun aşaması okundu');
    assert.ok((await anon.rpc('org_entitlement', { p_org: a.id })).error, 'anon aşama okudu');
    assert.ok((await a.owner.client.rpc('org_entitlement_core', { p_org: a.id })).error, 'iç fonksiyon istemciye açık');
    assert.ok((await anon.rpc('org_entitlement_core', { p_org: a.id })).error);
    const fake = await a.owner.client.rpc('platform_record_payment_event', { p_org: a.id, p_provider: 'test', p_event_id: `${RUN}-fake`, p_status: 'succeeded', p_period_end: at(365) });
    assert.ok(fake.error && /permission denied/.test(fake.error.message), 'ofis sahibi kendi aboneliğini uzattı');
    const sa = await makeUser('platform');
    assert.ifError((await service.from('profiles').update({ is_super_admin: true }).eq('id', sa.id)).error);
    await aal2(sa.client);
    // 20270615000004: eski ödeme kaydı fonksiyonu yalnız sunucudan; süper yönetici oturumu da çağıramaz (iki adımlı doğrulamalı olsa bile)
    const pending = { p_org: b.id, p_provider: 'test', p_event_id: `${RUN}-sa`, p_status: 'pending' };
    assert.match((await sa.client.rpc('platform_record_payment_event', pending)).error?.message ?? '', /permission denied/);
    assert.equal((await service.rpc('platform_record_payment_event', pending)).data, 'recorded');
    // Ödeme olayları: B sahibi görür, A sahibi görmez, anon görmez, istemci yazamaz
    assert.equal(((await b.owner.client.from('subscription_payment_events').select('id').eq('organization_id', b.id)).data ?? []).length, 1);
    assert.equal(((await a.owner.client.from('subscription_payment_events').select('id').eq('organization_id', b.id)).data ?? []).length, 0);
    assert.equal(((await anon.from('subscription_payment_events').select('id')).data ?? []).length, 0);
    assert.ok((await b.owner.client.from('subscription_payment_events').insert({ organization_id: b.id, provider: 'test', provider_event_id: `${RUN}-ins`, status: 'succeeded' })).error);
  });

  test('SE-09 geri yükleme, seçki bağlantısı, dönem sonu sınırı, süresiz aktif, ileri tarihli süresi bitmiş, gün ayarı', async (t) => {
    if (skip) return t.skip(skip);
    await setFlag(false);
    const org = await makeOrg('restore', { status: 'active', renewal_at: at(-12) });
    const p = await org.owner.client.from('properties').insert(draft(org.id, 'Geri yükleme ilanı')).select('id').single();
    assert.ifError(p.error);
    const c = await service.from('customers').insert({ organization_id: org.id, full_name: 'Geri yükleme', phone: '05320000005' }).select('id').single();
    assert.ifError(c.error);
    // P4-1: düz anahtar veritabanında tutulmaz; anahtar yalnız oluşturulurken bilinir
    const colToken = randomBytes(24).toString('hex');
    const susToken = randomBytes(24).toString('hex');
    const col = await service.from('collections').insert({ organization_id: org.id, title: 'Seçki', token: colToken }).select('id').single();
    assert.ifError(col.error);
    const sus = await makeOrg('colsus', { status: 'trialing', trial_ends_at: at(-45) });
    const susCol = await service.from('collections').insert({ organization_id: sus.id, title: 'Askı seçkisi', token: susToken }).select('id').single();
    assert.ifError(susCol.error);
    const now = new Date().toISOString();
    assert.ifError((await service.from('properties').update({ deleted_at: now }).eq('id', p.data.id)).error);
    assert.ifError((await service.from('customers').update({ deleted_at: now }).eq('id', c.data.id)).error);
    const legacy = await makeOrg('legacyfail', { status: 'active' });
    const expFut = await makeOrg('expfuture', { status: 'expired', renewal_at: at(20) });
    await setFlag(true);
    // Çöp kutusundan geri yükleme = yeni kayıt
    assert.ok(restricted(await org.owner.client.from('properties').update({ deleted_at: null }).eq('id', p.data.id)), 'ilan geri yüklendi');
    assert.ok(restricted(await service.from('customers').update({ deleted_at: null }).eq('id', c.data.id)), 'müşteri geri yüklendi');
    // Seçki bağlantısı: kısıtlıda açık, askıda kapalı
    assert.equal((await anon.rpc('get_public_collection', { p_token: colToken })).data?.status, 'ok');
    assert.equal((await anon.rpc('get_public_collection', { p_token: susToken })).data?.status, 'not_found');
    // Ödeme dönem sonu üst sınırı
    const far = await service.rpc('platform_record_payment_event', { p_org: org.id, p_provider: 'test', p_event_id: `${RUN}-far`, p_status: 'succeeded', p_period_end: at(500) });
    assert.ok(far.error && /invalid_period_end/.test(far.error.message), 'dönem sonu sınırsız uzatıldı');
    // Süresiz aktif (Elvankent benzeri) başarısız olayla gecikmeye düşmez
    assert.equal((await service.rpc('platform_record_payment_event', { p_org: legacy.id, p_provider: 'test', p_event_id: `${RUN}-lf`, p_status: 'failed' })).data, 'recorded');
    assert.deepEqual([(await core(legacy.id)).phase, (await core(legacy.id)).reason], ['full', 'active_open_ended']);
    // Süresi bitmiş satır ileri tarihle tam hak almaz
    assert.equal((await core(expFut.id)).phase, 'restricted');
    // Ek süre askı gününden kısa olmalı
    const bad = await service.from('platform_settings').update({ paid_grace_days: 40 }).eq('id', true);
    assert.ok(bad.error, 'ek süre (40) askı gününü (30) aştı');
  });

  test('SE-10 panel şeridi ve veritabanı aynı sınırda aynı şeyi söyler; ayarı ofis üyesi okuyabilir', async (t) => {
    if (skip) return t.skip(skip);
    await setFlag(false);
    const { subscriptionStrip } = await import('@/modules/billing/subscription-strip');
    const org = await makeOrg('strip', { status: 'past_due', renewal_at: at(1) });
    const states = { full: /tarihine kadar sürüyor/, grace: /Ödeme için .*ek süreniz/, restricted: /ek süre doldu/, suspended: /ek süre doldu/ };
    const seen = [];
    const settings = (await org.owner.client.rpc('org_entitlement', { p_org: org.id })).data[0];
    assert.equal(settings.enforced, false);
    for (const days of [0, 1, settings.paid_grace_days, settings.site_suspend_after_days]) {
      for (const minutes of [2, -2]) {
        const renewal_at = new Date(Date.now() - days * DAY + minutes * 60_000).toISOString();
        assert.ifError((await service.from('subscriptions').update({ renewal_at }).eq('organization_id', org.id)).error);
        const { data, error } = await org.owner.client.rpc('org_entitlement', { p_org: org.id });
        assert.ifError(error);
        seen.push(data[0].phase);
        const { message } = subscriptionStrip({ status: 'past_due', trial_ends_at: null, renewal_at }, { canExport: true, policy: data[0] });
        assert.match(message, states[data[0].phase], `${days} gün, ${minutes} dk: ${data[0].phase}`);
      }
    }
    assert.deepEqual(seen, ['full', 'grace', 'grace', 'grace', 'grace', 'restricted', 'restricted', 'suspended']);
  });
});
