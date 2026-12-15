/**
 * P2-A · Müşteri yönetimi, danışman görünürlüğü ve kişisel veri işlemleri (supabase/pending/20261209000001_customer_management.sql).
 *
 *   CM-01  varsayılanlar: yeni ofis 'own', mevcut ofis 'all'; ayar yalnız settings.manage ile değişir ve denetime yazılır
 *   CM-02  'own': danışman yalnız kendine atanmış müşteri / talep / randevu / seçki / etkinlik / ek iletişim / etiket görür;
 *          sahip ve yönetici hepsini; izleyici hiçbirini; doğrudan kimlikle erişim reddedilir
 *   CM-03  bağlantı kuralı: bana atanmış randevu müşteriyi gösterir, başkasının talebini göstermez
 *   CM-04  yetki yükseltme denemeleri: başkasının müşterisine talep / randevu / seçki / iletişim açma, talebi başka müşteriye
 *          taşıma, kendine ya da başkasına atama, başka danışmana kayıt açma reddedilir; yeni kayıt kendine atanır
 *   CM-05  'own_pool': havuz görünür; üstlenme atomik (eşzamanlı iki istekten yalnız biri); başkasının talebi üstlenilemez
 *   CM-06  devir: eski danışman erişimini bir sonraki sorguda kaybeder; yalnız users.manage; üye olmayana devir yok; havuza devir;
 *          üyelik pasifleşince eski oturum hiçbir CRM kaydını göremez
 *   CM-07  kısıtlı ofis (P1-C + düzenleme kilidi): devir, arşiv, anonimleştirme, dışa aktarma açık; üstlenme, birleştirme, profil /
 *          iletişim / etiket düzenleme ve yeni iletişim kapalı (yeni kaynak oluşturma yasağı atlatılamaz)
 *   CM-08  anonimleştirme: kişisel veri hiçbir tabloda kalmaz (tam döküm araması 0); defter kişisel veri içermez; seçki bağlantısı
 *          iptal; yalnız leads.delete
 *   CM-09  kalıcı silme: yalnız sahip, onay metniyle; bağlı kayıtlar silinir; defter yazılır
 *   CM-10  kişisel veri dışa aktarma: yalnız data.export; görünürlük ve kiracı sınırı
 *   CM-11  kopya tespiti (telefon / e-posta / ek iletişim) ve güvenli birleştirme; danışman birleştiremez
 *   CM-12  kiracılar arası: başka ofisin kaydı görülemez, üstlenilemez, devredilemez, anonimleştirilemez; yabancı etiket bağlanamaz
 *   CM-13  'all': danışman sahibiyle aynı sayıyı görür (mevcut davranış birebir)
 *   CM-14  yedekten geri yükleme: privacy_reapply_erasures defteri yeniden uygular (anonimleştirme ve kalıcı silme)
 *   CM-16  ECC bulguları (regresyon): istemci anonymized_at / merged_into yazamaz; kapanmış talep müşteriyi göstermez; birleşen kopyada
 *          kişisel veri kalmaz; seçki kalemi notu anonimleştirilir; havuz talebi üstlenilince silinmiş müşteri atanmaz
 *   CM-15  paket koruması: crm.customers ofis hakkıyla kapatılınca yeni ek iletişim / etiket reddedilir (doğrudan API)
 *
 * CM uygulanmamış veritabanında atlanır; CI'da (CI=true) atlanmaz, hata verir.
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
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; müşteri yönetimi testleri yalnızca yerel Supabase ile çalışır`);
}
const missing = !url || !anonKey || !serviceKey;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
const anon = missing ? null : createClient(url, anonKey, opts);
let skip = missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Cm-${randomBytes(8).toString('hex')}-7a`;
const DAY = 86_400_000;
const at = (days) => new Date(Date.now() + days * DAY).toISOString();
const users = [];
const orgs = [];
let prev;
let taxonomy;
let n = 0;
let phoneSeq = 100;

async function makeUser(label) {
  const email = `cm-${RUN}-${label}-${++n}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id: data.user.id, client };
}

/** Kurum + abonelik + roller. roles: { ad: rol } */
async function makeOrg(label, roles, sub = { status: 'active' }, plan = 'profesyonel') {
  const org = await service.from('organizations').insert({ slug: `cmtest-${RUN}-${label}`, name: `Müşteri ${label}`, reference_prefix: await freePrefix(service, 'C'), status: 'active' }).select('id').single();
  assert.ifError(org.error);
  orgs.push(org.data.id);
  assert.ifError((await service.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Müşteri ${label}` })).error);
  assert.ifError((await service.from('subscriptions').insert({ organization_id: org.data.id, plan_id: plan, ...sub })).error);
  const u = {};
  for (const [name, role] of Object.entries(roles)) {
    u[name] = await makeUser(`${label}-${name}`);
    assert.ifError((await service.from('organization_members').insert({ organization_id: org.data.id, user_id: u[name].id, role, status: 'active' })).error);
  }
  return { id: org.data.id, u };
}

const phone = () => `0555 000 ${String(++phoneSeq).padStart(4, '0').slice(0, 2)} ${String(phoneSeq).slice(-2)}`;
const customer = async (org, name, extra = {}) => {
  const r = await service.from('customers').insert({ organization_id: org, full_name: name, phone: phone(), ...extra }).select('id, phone, email').single();
  assert.ifError(r.error);
  return r.data;
};
const lead = async (org, customerId, assigned, extra = {}) => {
  const r = await service.from('leads').insert({ organization_id: org, customer_id: customerId, assigned_to: assigned, ...extra }).select('id').single();
  assert.ifError(r.error);
  return r.data.id;
};
const appt = async (org, customerId, assigned, extra = {}) => {
  const r = await service.from('appointments').insert({ organization_id: org, customer_id: customerId, assigned_to: assigned, scheduled_at: at(3), ...extra }).select('id').single();
  assert.ifError(r.error);
  return r.data.id;
};
const token = () => randomBytes(24).toString('base64url');
const ids = async (client, table, org) => {
  const r = await client.from(table).select('id').eq('organization_id', org);
  assert.ifError(r.error);
  return r.data.map((x) => x.id).sort();
};
const sees = async (client, table, id) => {
  const r = await client.from(table).select('id').eq('id', id);
  assert.ifError(r.error);
  return r.data.length === 1;
};
const errText = (r) => (r.error ? `${r.error.message} ${r.error.hint ?? ''} ${r.error.code ?? ''}` : '');
const rejectedWith = (r, code) => Boolean(r.error) && new RegExp(code).test(errText(r));
/** RLS reddi: hata ya da etkilenen satır yok */
const denied = (r) => Boolean(r.error) || (Array.isArray(r.data) && r.data.length === 0);
const settings = async (patch) => assert.ifError((await service.from('platform_settings').update(patch).eq('id', true)).error);
const scope = async (org, value) => assert.ifError((await service.from('crm_settings').update({ agent_scope: value }).eq('organization_id', org)).error);
const sorted = (a) => [...a].sort();

before(async () => {
  if (skip) return;
  const probe = await service.from('crm_settings').select('organization_id').limit(1);
  if (probe.error) {
    if (process.env.CI) throw new Error('CI: P2-A bekleyen migration (CM) uygulanmamış');
    skip = 'P2-A bekleyen migration (CM) bu veritabanında uygulanmamış (supabase/pending)';
    return;
  }
  prev = (await service.from('platform_settings').select('enforce_feature_matrix, restricted_edit_lock, enforce_subscription_policy').eq('id', true).single()).data;
  await settings({ enforce_feature_matrix: false, restricted_edit_lock: false, enforce_subscription_policy: false });
  const type = await anon.from('property_types').select('id').eq('slug', 'daire').single();
  assert.ifError(type.error);
  const district = await anon.from('districts').select('id, city_id').limit(1).single();
  assert.ifError(district.error);
  taxonomy = { typeId: type.data.id, districtId: district.data.id, cityId: district.data.city_id };
});

after(async () => {
  if (missing || skip) return;
  if (prev) await settings(prev);
  for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

/** 'own' ofisi: A ve B danışmanlarının ayrı kayıtları + atanmamış havuz kaydı */
async function ownFixture(label) {
  const o = await makeOrg(label, { owner: 'owner', admin: 'admin', a: 'agent', b: 'agent', viewer: 'viewer' });
  const cA = await customer(o.id, 'Deneme Müşteri A', { assigned_to: o.u.a.id });
  const cB = await customer(o.id, 'Deneme Müşteri B', { assigned_to: o.u.b.id });
  const cP = await customer(o.id, 'Deneme Havuz');
  const lA = await lead(o.id, cA.id, o.u.a.id);
  const lB = await lead(o.id, cB.id, o.u.b.id);
  const lP = await lead(o.id, cP.id, null);
  const apA = await appt(o.id, cA.id, o.u.a.id);
  const apB = await appt(o.id, cB.id, o.u.b.id);
  const actB = await service.from('lead_activities').insert({ lead_id: lB, organization_id: o.id, kind: 'note', body: 'B notu' }).select('id').single();
  assert.ifError(actB.error);
  const colB = await service.from('collections').insert({ organization_id: o.id, customer_id: cB.id, title: 'B seçkisi', token: token() }).select('id').single();
  assert.ifError(colB.error);
  const ctB = await service.from('customer_contacts').insert({ customer_id: cB.id, kind: 'email', value: `b-${RUN}@example.test` }).select('id').single();
  assert.ifError(ctB.error);
  const tag = await service.from('customer_tags').insert({ organization_id: o.id, name: `Yatırımcı ${RUN}` }).select('id').single();
  assert.ifError(tag.error);
  assert.ifError((await service.from('customer_tag_links').insert({ customer_id: cB.id, tag_id: tag.data.id })).error);
  return { o, cA, cB, cP, lA, lB, lP, apA, apB, actB: actB.data.id, colB: colB.data.id, ctB: ctB.data.id, tag: tag.data.id };
}

describe('CM müşteri yönetimi ve danışman görünürlüğü', () => {
  test('CM-01 varsayılanlar ve ayarın yetkisi', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('defaults', { owner: 'owner', agent: 'agent' });
    const s = await service.from('crm_settings').select('agent_scope').eq('organization_id', o.id).single();
    assert.ifError(s.error);
    assert.equal(s.data.agent_scope, 'own', 'yeni ofis: own');
    const seeded = await service.from('organizations').select('id').eq('slug', 'elvankent').maybeSingle();
    if (seeded.data) {
      const es = await service.from('crm_settings').select('agent_scope').eq('organization_id', seeded.data.id).single();
      assert.equal(es.data?.agent_scope, 'all', 'mevcut ofis (migration öncesi): all — davranış değişmez');
    }
    assert.ok(denied(await o.u.agent.client.from('crm_settings').update({ agent_scope: 'all' }).eq('organization_id', o.id).select('organization_id')), 'danışman ayarı değiştiremez');
    const up = await o.u.owner.client.from('crm_settings').update({ agent_scope: 'own_pool' }).eq('organization_id', o.id).select('agent_scope, updated_by');
    assert.ifError(up.error);
    assert.equal(up.data[0].agent_scope, 'own_pool');
    assert.equal(up.data[0].updated_by, o.u.owner.id);
    assert.ok(rejectedWith(await o.u.owner.client.from('crm_settings').update({ agent_scope: 'everyone' }).eq('organization_id', o.id).select('agent_scope'), '23514|check'));
    const audit = await service.from('audit_logs').select('action, metadata').eq('organization_id', o.id).eq('action', 'crm.scope_changed');
    assert.equal(audit.data?.length, 1);
    assert.deepEqual(audit.data[0].metadata, { from: 'own', to: 'own_pool' });
    // İstemci başka kurumun ayar satırını göremez
    const other = await makeOrg('defaults-other', { owner: 'owner' });
    assert.equal((await o.u.owner.client.from('crm_settings').select('organization_id').eq('organization_id', other.id)).data.length, 0);
  });

  test('CM-02 own: görünürlük matrisi', async (t) => {
    if (skip) return t.skip(skip);
    const f = await ownFixture('own');
    const { o } = f;
    const A = o.u.a.client;
    assert.deepEqual(await ids(A, 'customers', o.id), [f.cA.id], 'danışman A: yalnız kendi müşterisi');
    assert.deepEqual(await ids(A, 'leads', o.id), [f.lA], 'danışman A: yalnız kendi talebi');
    assert.deepEqual(await ids(A, 'appointments', o.id), [f.apA]);
    assert.deepEqual(await ids(A, 'collections', o.id), []);
    // P2-E: A yalnız kendi talebinin devir kaydını ("atandı", sistem) görür; B'nin notu ve talepleri görünmez
    const actsA = (await A.from('lead_activities').select('lead_id, kind').eq('organization_id', o.id)).data;
    assert.ok(actsA.length >= 1 && actsA.every((x) => x.lead_id === f.lA && x.kind === 'system'), JSON.stringify(actsA));
    assert.equal((await A.from('customer_contacts').select('id').eq('organization_id', o.id)).data.length, 0);
    assert.equal((await A.from('customer_tag_links').select('customer_id').eq('organization_id', o.id)).data.length, 0);
    assert.ok((await A.from('customer_tags').select('id').eq('organization_id', o.id)).data.length >= 1, 'etiket adları ofis düzeyinde (kişisel veri yok)');
    for (const [table, id] of [['customers', f.cB.id], ['leads', f.lB], ['appointments', f.apB], ['collections', f.colB], ['customer_contacts', f.ctB], ['customers', f.cP.id], ['leads', f.lP]]) {
      assert.equal(await sees(A, table, id), false, `A ${table} ${id} doğrudan kimlikle görmemeli`);
    }
    for (const who of ['owner', 'admin']) {
      const c = o.u[who].client;
      assert.deepEqual(await ids(c, 'customers', o.id), sorted([f.cA.id, f.cB.id, f.cP.id]), `${who}: hepsi`);
      assert.deepEqual(await ids(c, 'leads', o.id), sorted([f.lA, f.lB, f.lP]), `${who}: hepsi`);
      assert.equal(await sees(c, 'customer_contacts', f.ctB), true);
    }
    assert.deepEqual(await ids(o.u.viewer.client, 'customers', o.id), [], 'izleyici own ayarına uyar');
    assert.deepEqual(await ids(o.u.b.client, 'customers', o.id), [f.cB.id]);
    assert.equal(await sees(o.u.b.client, 'lead_activities', f.actB), true, 'B kendi talebinin etkinliğini görür');
    // Görünmeyen kayıt güncellenemez / silinemez
    assert.ok(denied(await A.from('customers').update({ notes: 'x' }).eq('id', f.cB.id).select('id')));
    assert.ok(denied(await A.from('leads').update({ status: 'contacted' }).eq('id', f.lB).select('id')));
    assert.ok(denied(await A.from('customer_contacts').delete().eq('id', f.ctB).select('id')));
  });

  test('CM-03 bağlantı kuralı: randevu müşteriyi gösterir, başkasının talebini göstermez', async (t) => {
    if (skip) return t.skip(skip);
    const f = await ownFixture('linked');
    const { o } = f;
    const ap = await appt(o.id, f.cB.id, o.u.a.id);
    assert.equal(await sees(o.u.a.client, 'customers', f.cB.id), true, 'bana atanmış randevu → müşteri görünür');
    assert.equal(await sees(o.u.a.client, 'leads', f.lB), false, 'müşterinin başkasına atanmış talebi görünmez');
    assert.equal(await sees(o.u.a.client, 'collections', f.colB), true, 'görünen müşterinin seçkisi görünür');
    // Randevu iptal edilince bağlantı kalkar
    assert.ifError((await service.from('appointments').update({ status: 'cancelled' }).eq('id', ap)).error);
    assert.equal(await sees(o.u.a.client, 'customers', f.cB.id), false, 'iptal randevu görünürlük vermez');
    // Atanmamış randevu, talebi bana atanmışsa görünür
    const ap2 = await appt(o.id, f.cA.id, null, { lead_id: f.lA });
    assert.equal(await sees(o.u.a.client, 'appointments', ap2), true);
    assert.equal(await sees(o.u.b.client, 'appointments', ap2), false);
  });

  test('CM-04 yetki yükseltme denemeleri reddedilir', async (t) => {
    if (skip) return t.skip(skip);
    const f = await ownFixture('escalate');
    const { o } = f;
    const A = o.u.a.client;
    assert.ok(denied(await A.from('leads').insert({ organization_id: o.id, customer_id: f.cB.id }).select('id')), 'başkasının müşterisine talep');
    assert.ok(denied(await A.from('leads').update({ customer_id: f.cB.id }).eq('id', f.lA).select('id')), 'talebi başkasının müşterisine taşıma');
    assert.equal(await sees(A, 'customers', f.cB.id), false);
    assert.ok(denied(await A.from('appointments').insert({ organization_id: o.id, customer_id: f.cB.id, scheduled_at: at(2) }).select('id')), 'başkasının müşterisine randevu');
    assert.ok(denied(await A.from('appointments').insert({ organization_id: o.id, customer_id: f.cA.id, lead_id: f.lB, scheduled_at: at(2) }).select('id')), 'başkasının talebine randevu');
    assert.ok(denied(await A.from('collections').insert({ organization_id: o.id, customer_id: f.cB.id, title: 'Sızma', token: token() }).select('id')), 'başkasının müşterisine seçki');
    assert.ok(denied(await A.from('customer_contacts').insert({ customer_id: f.cB.id, kind: 'phone', value: '0555 000 99 99' }).select('id')), 'başkasının müşterisine iletişim');
    assert.ok(denied(await A.from('customer_tag_links').insert({ customer_id: f.cB.id, tag_id: f.tag }).select('customer_id')), 'başkasının müşterisine etiket');
    assert.ok(rejectedWith(await A.from('customers').insert({ organization_id: o.id, full_name: 'Başkasına', phone: phone(), assigned_to: o.u.b.id }).select('id'), 'assignment_forbidden'));
    assert.ok(rejectedWith(await A.from('leads').update({ assigned_to: o.u.b.id }).eq('id', f.lA).select('id'), 'assignment_forbidden'), 'kendi talebini başkasına');
    assert.ok(rejectedWith(await A.from('customers').update({ assigned_to: null }).eq('id', f.cA.id).select('id'), 'assignment_forbidden'), 'kendi müşterisini havuza');
    assert.ok(denied(await A.from('leads').update({ assigned_to: o.u.a.id }).eq('id', f.lP).select('id')), 'havuz talebini doğrudan alma');
    // Yeni kayıt kendine atanır ve görünür kalır
    const mine = await A.from('customers').insert({ organization_id: o.id, full_name: 'Yeni Deneme', phone: phone() }).select('id, assigned_to').single();
    assert.ifError(mine.error);
    assert.equal(mine.data.assigned_to, o.u.a.id);
    const ml = await A.from('leads').insert({ organization_id: o.id, customer_id: mine.data.id }).select('id, assigned_to').single();
    assert.ifError(ml.error);
    assert.equal(ml.data.assigned_to, o.u.a.id);
    // Sahip atamayı değiştirebilir; atanan kurum üyesi olmalı
    assert.ifError((await o.u.owner.client.from('leads').update({ assigned_to: o.u.b.id }).eq('id', ml.data.id).select('id')).error);
    const stranger = await makeUser('escalate-stranger');
    assert.ok(rejectedWith(await o.u.owner.client.from('customers').update({ assigned_to: stranger.id }).eq('id', f.cA.id).select('id'), 'assignee_not_member'));
    // İstemci kurumu değiştiremez; ek iletişimin kurumu müşteriden gelir
    const ct = await A.from('customer_contacts').insert({ customer_id: f.cA.id, kind: 'phone', value: '0555 000 77 77' }).select('organization_id').single();
    assert.ifError(ct.error);
    assert.equal(ct.data.organization_id, o.id);
  });

  test('CM-05 own_pool: havuz ve atomik üstlenme', async (t) => {
    if (skip) return t.skip(skip);
    const f = await ownFixture('pool');
    const { o } = f;
    await scope(o.id, 'own_pool');
    assert.equal(await sees(o.u.a.client, 'leads', f.lP), true, 'havuz talebi görünür');
    assert.equal(await sees(o.u.a.client, 'customers', f.cP.id), true, 'havuz müşterisi görünür');
    assert.equal(await sees(o.u.a.client, 'leads', f.lB), false, 'başkasının talebi görünmez');
    assert.ok(rejectedWith(await o.u.a.client.rpc('crm_claim_lead', { p_lead: f.lB }), 'already_claimed'), 'atanmış talep üstlenilemez');
    const claim = await o.u.a.client.rpc('crm_claim_lead', { p_lead: f.lP });
    assert.ifError(claim.error);
    const after1 = await service.from('leads').select('assigned_to').eq('id', f.lP).single();
    assert.equal(after1.data.assigned_to, o.u.a.id);
    assert.equal((await service.from('customers').select('assigned_to').eq('id', f.cP.id).single()).data.assigned_to, o.u.a.id, 'atanmamış müşteri de üstlenene geçer');
    assert.equal(await sees(o.u.b.client, 'leads', f.lP), false, 'üstlenilen talep havuzdan çıkar');
    // Eşzamanlı üstlenme: yalnız biri
    const c2 = await customer(o.id, 'Deneme Yarış');
    const race = await lead(o.id, c2.id, null);
    const results = await Promise.all([o.u.a.client.rpc('crm_claim_lead', { p_lead: race }), o.u.b.client.rpc('crm_claim_lead', { p_lead: race })]);
    assert.equal(results.filter((r) => !r.error).length, 1, 'tam olarak bir üstlenme');
    assert.ok(results.some((r) => rejectedWith(r, 'already_claimed')));
    // 'own' ofisinde havuz yoktur
    await scope(o.id, 'own');
    const c3 = await customer(o.id, 'Deneme Havuzsuz');
    const l3 = await lead(o.id, c3.id, null);
    assert.ok(rejectedWith(await o.u.a.client.rpc('crm_claim_lead', { p_lead: l3 }), 'not_found'));
    assert.ok(rejectedWith(await anon.rpc('crm_claim_lead', { p_lead: l3 }), 'not_found|42501|permission'));
  });

  test('CM-06 devir ve üyelik değişikliği anında etkili', async (t) => {
    if (skip) return t.skip(skip);
    const f = await ownFixture('transfer');
    const { o } = f;
    assert.ok(rejectedWith(await o.u.a.client.rpc('crm_transfer_ownership', { p_org: o.id, p_from: o.u.a.id, p_to: o.u.b.id }), 'forbidden'), 'danışman devredemez');
    const stranger = await makeUser('transfer-stranger');
    assert.ok(rejectedWith(await o.u.owner.client.rpc('crm_transfer_ownership', { p_org: o.id, p_from: o.u.a.id, p_to: stranger.id }), 'assignee_not_member'));
    assert.equal(await sees(o.u.a.client, 'customers', f.cA.id), true);
    const r = await o.u.admin.client.rpc('crm_transfer_ownership', { p_org: o.id, p_from: o.u.a.id, p_to: o.u.b.id });
    assert.ifError(r.error);
    assert.deepEqual(r.data, { customers: 1, leads: 1, appointments: 1 });
    // Aynı oturum, bir sonraki sorgu: eski danışman erişemez
    assert.equal(await sees(o.u.a.client, 'customers', f.cA.id), false, 'eski danışman müşteriyi göremez');
    assert.equal(await sees(o.u.a.client, 'leads', f.lA), false);
    assert.equal(await sees(o.u.a.client, 'appointments', f.apA), false);
    assert.equal(await sees(o.u.b.client, 'customers', f.cA.id), true, 'yeni danışman görür');
    // Havuza devir
    const back = await o.u.owner.client.rpc('crm_transfer_ownership', { p_org: o.id, p_from: o.u.b.id, p_to: null });
    assert.ifError(back.error);
    assert.equal((await service.from('leads').select('assigned_to').eq('id', f.lA).single()).data.assigned_to, null);
    const audit = await service.from('audit_logs').select('action').eq('organization_id', o.id).eq('action', 'crm.transferred');
    assert.equal(audit.data.length, 2);
    // Üyelik pasifleşince (oturum ve JWT hâlâ geçerli) hiçbir kayıt görünmez
    const c = await customer(o.id, 'Deneme Pasif', { assigned_to: o.u.b.id });
    assert.equal(await sees(o.u.b.client, 'customers', c.id), true);
    assert.ifError((await service.from('organization_members').update({ status: 'disabled' }).eq('organization_id', o.id).eq('user_id', o.u.b.id)).error);
    assert.equal(await sees(o.u.b.client, 'customers', c.id), false, 'pasif üye eski oturumla göremez');
    assert.ok(rejectedWith(await o.u.b.client.rpc('crm_claim_lead', { p_lead: f.lP }), 'not_found'));
    // Rol düşürme anında etkili (yönetici → danışman)
    assert.equal((await ids(o.u.admin.client, 'customers', o.id)).length >= 3, true);
    assert.ifError((await service.from('organization_members').update({ role: 'agent' }).eq('organization_id', o.id).eq('user_id', o.u.admin.id)).error);
    assert.deepEqual(await ids(o.u.admin.client, 'customers', o.id), [], 'rolü düşen yönetici atanmamış kayıtları artık görmez');
  });

  test('CM-07 kısıtlı ofis: izinli işlemler açık, yeni kaynak kapalı', async (t) => {
    if (skip) return t.skip(skip);
    // Veri, bayraklar açılmadan kurulur (kısıtlı ofiste servis anahtarıyla da yeni kayıt açılamaz)
    const o = await makeOrg('restricted', { owner: 'owner', a: 'agent', b: 'agent' }, { status: 'active', renewal_at: at(-12) });
    await scope(o.id, 'own_pool');
    const cA = await customer(o.id, 'Kısıtlı A', { assigned_to: o.u.a.id, email: `kisitli-${RUN}@example.test` });
    const cDup = await customer(o.id, 'Kısıtlı Kopya', { email: `kisitli-${RUN}@example.test` });
    const lA = await lead(o.id, cA.id, o.u.a.id);
    const cP = await customer(o.id, 'Kısıtlı Havuz');
    const lP = await lead(o.id, cP.id, null);
    await settings({ enforce_subscription_policy: true, restricted_edit_lock: true });
    try {
      const ent = await service.rpc('org_entitlement_core', { p_org: o.id });
      assert.equal(ent.data[0].can_write, false, 'ön koşul: kısıtlı aşama');
      const O = o.u.owner.client;
      // Açık: devir, arşiv, dışa aktarma, anonimleştirme
      const tr = await O.rpc('crm_transfer_ownership', { p_org: o.id, p_from: o.u.a.id, p_to: o.u.b.id });
      assert.ifError(tr.error);
      assert.equal(tr.data.leads, 1);
      assert.ifError((await O.from('customers').update({ archived_at: new Date().toISOString() }).eq('id', cA.id).select('id')).error);
      assert.ifError((await O.from('customers').update({ archived_at: null }).eq('id', cA.id).select('id')).error);
      assert.ifError((await O.rpc('crm_customer_export', { p_customer: cA.id })).error);
      // Kapalı: üstlenme, birleştirme, profil / iletişim / etiket
      assert.ok(rejectedWith(await o.u.a.client.rpc('crm_claim_lead', { p_lead: lP }), 'subscription_restricted'));
      assert.ok(rejectedWith(await O.rpc('crm_merge_customers', { p_keep: cA.id, p_merge: cDup.id }), 'subscription_restricted'));
      assert.ok(rejectedWith(await O.from('customers').update({ lifecycle_stage: 'client' }).eq('id', cA.id).select('id'), 'subscription_restricted'));
      assert.ok(rejectedWith(await O.from('customers').update({ full_name: 'Yeni ad' }).eq('id', cA.id).select('id'), 'subscription_restricted'));
      assert.ok(rejectedWith(await O.from('customer_contacts').insert({ customer_id: cA.id, kind: 'phone', value: '0555 000 12 12' }).select('id'), 'subscription_restricted'));
      assert.ok(rejectedWith(await O.from('customer_tags').insert({ organization_id: o.id, name: 'Kısıtlı' }).select('id'), 'subscription_restricted'));
      assert.ok(rejectedWith(await O.from('customers').insert({ organization_id: o.id, full_name: 'Kısıtlı yeni', phone: phone() }).select('id'), 'subscription_restricted'));
      // Devir yeni kaynak açmaz: talep sayısı değişmez
      assert.equal((await service.from('leads').select('id', { count: 'exact', head: true }).eq('organization_id', o.id)).count, 2);
      // KVKK her aşamada: anonimleştirme kilide takılmaz
      const an = await O.rpc('crm_anonymize_customer', { p_customer: cA.id });
      assert.ifError(an.error);
      const row = await service.from('customers').select('full_name, email, anonymized_at').eq('id', cA.id).single();
      assert.equal(row.data.full_name, 'Anonim müşteri');
      assert.equal(row.data.email, null);
      assert.ok(row.data.anonymized_at);
      // Silme defteri aynı işlemde yazılmamışsa istemci kilidi aşamaz (sonraki düzenleme yine reddedilir)
      assert.ok(rejectedWith(await O.from('leads').update({ message: 'aşma denemesi' }).eq('id', lA).select('id'), 'subscription_restricted'));
      assert.ok(denied(await O.from('privacy_erasure_ledger').insert({ organization_id: o.id, subject_type: 'customer', subject_id: cA.id, action: 'anonymize' }).select('id')), 'istemci deftere yazamaz');
    } finally {
      await settings({ enforce_subscription_policy: false, restricted_edit_lock: false });
    }
  });

  test('CM-08 anonimleştirme: kişisel veri hiçbir tabloda kalmaz', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('anon', { owner: 'owner', admin: 'admin', a: 'agent' });
    const mark = `Zx${RUN}Q`;
    const email = `pii-${RUN}@example.test`;
    const c = await customer(o.id, `Kişi ${mark}`, { email, notes: `Not ${mark}`, area: `Bölge ${mark}`, assigned_to: o.u.a.id });
    assert.ifError((await service.from('customer_contacts').insert({ customer_id: c.id, kind: 'email', value: `ek-${RUN}@example.test`, label: `Etiket ${mark}` })).error);
    const tag = await service.from('customer_tags').insert({ organization_id: o.id, name: `Etiket ${RUN}` }).select('id').single();
    assert.ifError((await service.from('customer_tag_links').insert({ customer_id: c.id, tag_id: tag.data.id })).error);
    const l = await lead(o.id, c.id, o.u.a.id, { message: `Mesaj ${mark}`, desired_location: `Konum ${mark}`, details: { not: mark }, ip_hash: `h${mark}`, user_agent: `ua ${mark}` });
    assert.ifError((await service.from('lead_activities').insert({ lead_id: l, organization_id: o.id, kind: 'call', body: `Arama ${mark}`, metadata: { m: mark } })).error);
    await appt(o.id, c.id, o.u.a.id, { note: `Randevu ${mark}` });
    // P4-1: düz anahtar veritabanında tutulmaz; anahtar yalnız oluşturulurken bilinir
    const colToken = token();
    const col = await o.u.owner.client.from('collections').insert({ organization_id: o.id, customer_id: c.id, title: `Seçki ${mark}`, message: `Seçki mesajı ${mark}`, token: colToken }).select('id').single();
    assert.ifError(col.error);
    assert.ok(rejectedWith(await o.u.a.client.rpc('crm_anonymize_customer', { p_customer: c.id }), 'not_found'), 'danışman anonimleştiremez');
    const r = await o.u.admin.client.rpc('crm_anonymize_customer', { p_customer: c.id });
    assert.ifError(r.error);
    assert.equal(r.data.status, 'anonymized');
    assert.equal((await o.u.admin.client.rpc('crm_anonymize_customer', { p_customer: c.id })).data.status, 'already_anonymized');
    // Tam döküm araması: kurumun bütün CRM tablolarında ve denetim kaydında iz yok
    const tables = ['customers', 'customer_contacts', 'customer_tag_links', 'leads', 'lead_activities', 'appointments', 'collections', 'audit_logs', 'privacy_erasure_ledger'];
    for (const table of tables) {
      const dump = await service.from(table).select('*').eq('organization_id', o.id);
      assert.ifError(dump.error);
      const text = JSON.stringify(dump.data);
      for (const needle of [mark, email, c.phone, `ek-${RUN}`, c.phone.replace(/\D/g, '').slice(-10)]) {
        assert.equal(text.includes(needle), false, `${table} içinde "${needle}" kaldı`);
      }
    }
    const colRow = await service.from('collections').select('revoked_at, title').eq('id', col.data.id).single();
    assert.ok(colRow.data.revoked_at, 'seçki bağlantısı iptal');
    const pub = await anon.rpc('get_public_collection', { p_token: colToken });
    assert.notEqual(pub.data?.status, 'ok', 'paylaşım bağlantısı artık açılmaz');
    const ledger = await service.from('privacy_erasure_ledger').select('organization_id, subject_type, subject_id, action, actor_id').eq('subject_id', c.id);
    assert.deepEqual(ledger.data, [{ organization_id: o.id, subject_type: 'customer', subject_id: c.id, action: 'anonymize', actor_id: o.u.admin.id }]);
    assert.equal((await o.u.admin.client.from('privacy_erasure_ledger').select('id').eq('subject_id', c.id)).data.length, 1, 'yönetici defteri okur');
    assert.equal((await o.u.a.client.from('privacy_erasure_ledger').select('id').eq('subject_id', c.id)).data.length, 0, 'danışman okuyamaz');
    // Talep iskeleti (durum, tarih, kaynak) analitik için kalır
    const skeleton = await service.from('leads').select('status, source, created_at, customer_id').eq('id', l).single();
    assert.equal(skeleton.data.customer_id, c.id);
  });

  test('CM-09 kalıcı silme: yalnız sahip, onaylı', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('purge', { owner: 'owner', admin: 'admin' });
    const c = await customer(o.id, 'Deneme Silinecek');
    const l = await lead(o.id, c.id, null, { message: 'silinecek' });
    await appt(o.id, c.id, null);
    const col = await service.from('collections').insert({ organization_id: o.id, customer_id: c.id, title: 'Silinecek seçki', token: token() }).select('id').single();
    assert.ok(rejectedWith(await o.u.admin.client.rpc('crm_purge_customer', { p_customer: c.id, p_confirm: 'KALICI SIL' }), 'not_found'), 'yönetici kalıcı silemez');
    assert.ok(rejectedWith(await o.u.owner.client.rpc('crm_purge_customer', { p_customer: c.id, p_confirm: 'evet' }), 'confirmation_required'));
    const r = await o.u.owner.client.rpc('crm_purge_customer', { p_customer: c.id, p_confirm: 'KALICI SIL' });
    assert.ifError(r.error);
    for (const [table, id] of [['customers', c.id], ['leads', l], ['collections', col.data.id]]) {
      assert.equal((await service.from(table).select('id').eq('id', id)).data.length, 0, `${table} silindi`);
    }
    assert.equal((await service.from('appointments').select('id').eq('customer_id', c.id)).data.length, 0);
    const ledger = await service.from('privacy_erasure_ledger').select('action').eq('subject_id', c.id);
    assert.deepEqual(ledger.data.map((x) => x.action), ['purge']);
    assert.equal((await service.from('audit_logs').select('id').eq('organization_id', o.id).eq('action', 'customer.purged')).data.length, 1);
  });

  test('CM-10 kişisel veri dışa aktarma', async (t) => {
    if (skip) return t.skip(skip);
    const f = await ownFixture('export');
    const { o } = f;
    const ex = await o.u.admin.client.rpc('crm_customer_export', { p_customer: f.cB.id });
    assert.ifError(ex.error);
    assert.equal(ex.data.format, 'karays.customer.v1');
    assert.equal(ex.data.customer.id, f.cB.id);
    assert.equal(ex.data.contacts.length, 1);
    assert.equal(ex.data.leads.length, 1);
    // P2-E: talebin devir kaydı (sistem, kişisel veri yok) etkinliklerle birlikte dışa aktarılır
    assert.equal(ex.data.leads[0].activities.filter((x) => x.kind !== 'system').length, 1);
    assert.equal(ex.data.leads[0].activities.filter((x) => x.kind === 'system').length, 1, 'yalnız bu talebin ilk atama kaydı');
    assert.deepEqual(ex.data.tags, [`Yatırımcı ${RUN}`]);
    assert.ok(rejectedWith(await o.u.b.client.rpc('crm_customer_export', { p_customer: f.cB.id }), 'not_found'), 'danışman (data.export yok)');
    const other = await makeOrg('export-other', { owner: 'owner' });
    assert.ok(rejectedWith(await other.u.owner.client.rpc('crm_customer_export', { p_customer: f.cB.id }), 'not_found'), 'başka ofis');
    assert.ok(rejectedWith(await anon.rpc('crm_customer_export', { p_customer: f.cB.id }), 'not_found|42501|permission'));
  });

  test('CM-11 kopya tespiti ve güvenli birleştirme', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('merge', { owner: 'owner', a: 'agent' });
    const shared = `kopya-${RUN}@example.test`;
    const keep = await customer(o.id, 'Deneme Asıl', { email: shared, notes: 'asıl not', assigned_to: o.u.a.id });
    const dupEmail = await customer(o.id, 'Deneme Kopya E', { email: shared, notes: 'kopya not', kvkk_consent_at: at(-10) });
    const dupPhone = await customer(o.id, 'Deneme Kopya T', { phone: keep.phone.replace(/ /g, '') });
    const viaContact = await customer(o.id, 'Deneme Kopya İ');
    assert.ifError((await service.from('customer_contacts').insert({ customer_id: viaContact.id, kind: 'phone', value: keep.phone })).error);
    const unrelated = await customer(o.id, 'Deneme Başka');
    const d = await o.u.owner.client.rpc('crm_customer_duplicates', { p_customer: keep.id });
    assert.ifError(d.error);
    const found = Object.fromEntries(d.data.map((x) => [x.id, x.reason]));
    assert.equal(found[dupEmail.id], 'email');
    assert.equal(found[dupPhone.id], 'phone');
    assert.equal(found[viaContact.id], 'phone', 'ek iletişimden');
    assert.equal(found[unrelated.id], undefined);
    // Danışman yalnız görebildiği kopyaları görür (RLS)
    const dA = await o.u.a.client.rpc('crm_customer_duplicates', { p_customer: keep.id });
    assert.deepEqual(dA.data, [], 'danışman atanmamış kopyaları göremez');
    const l = await lead(o.id, dupEmail.id, null);
    const ap = await appt(o.id, dupEmail.id, null);
    assert.ok(rejectedWith(await o.u.a.client.rpc('crm_merge_customers', { p_keep: keep.id, p_merge: dupEmail.id }), 'forbidden'), 'danışman birleştiremez');
    const m = await o.u.owner.client.rpc('crm_merge_customers', { p_keep: keep.id, p_merge: dupEmail.id });
    assert.ifError(m.error);
    assert.equal(m.data.leads, 1);
    assert.equal((await service.from('leads').select('customer_id').eq('id', l).single()).data.customer_id, keep.id);
    assert.equal((await service.from('appointments').select('customer_id').eq('id', ap).single()).data.customer_id, keep.id);
    const gone = await service.from('customers').select('deleted_at, merged_into').eq('id', dupEmail.id).single();
    assert.ok(gone.data.deleted_at);
    assert.equal(gone.data.merged_into, keep.id);
    const kept = await service.from('customers').select('notes, kvkk_consent_at').eq('id', keep.id).single();
    assert.match(kept.data.notes, /asıl not[\s\S]*kopya not/);
    assert.ok(kept.data.kvkk_consent_at, 'KVKK onayı korunur');
    const m2 = await o.u.owner.client.rpc('crm_merge_customers', { p_keep: keep.id, p_merge: dupPhone.id });
    assert.ifError(m2.error);
    assert.ok(rejectedWith(await o.u.owner.client.rpc('crm_merge_customers', { p_keep: keep.id, p_merge: dupEmail.id }), 'invalid_merge'), 'silinmiş kayıt yeniden birleştirilemez');
    assert.ok(rejectedWith(await o.u.owner.client.rpc('crm_merge_customers', { p_keep: keep.id, p_merge: keep.id }), 'invalid_merge'));
  });

  test('CM-12 kiracılar arası erişim yok', async (t) => {
    if (skip) return t.skip(skip);
    const f = await ownFixture('tenant1');
    const x = await makeOrg('tenant2', { owner: 'owner', admin: 'admin' });
    const X = x.u.owner.client;
    assert.equal(await sees(X, 'customers', f.cA.id), false);
    assert.equal(await sees(X, 'customer_contacts', f.ctB), false);
    assert.ok(rejectedWith(await X.rpc('crm_claim_lead', { p_lead: f.lP }), 'not_found'));
    assert.ok(rejectedWith(await X.rpc('crm_transfer_ownership', { p_org: f.o.id, p_from: f.o.u.a.id, p_to: null }), 'forbidden'));
    assert.ok(rejectedWith(await X.rpc('crm_anonymize_customer', { p_customer: f.cA.id }), 'not_found'));
    assert.ok(rejectedWith(await X.rpc('crm_purge_customer', { p_customer: f.cA.id, p_confirm: 'KALICI SIL' }), 'not_found'));
    assert.ok(rejectedWith(await X.rpc('crm_merge_customers', { p_keep: f.cA.id, p_merge: f.cB.id }), 'forbidden'));
    assert.ok(denied(await X.from('customer_contacts').insert({ customer_id: f.cA.id, kind: 'phone', value: '0555 000 55 55' }).select('id')), 'başka ofisin müşterisine iletişim');
    const xc = await customer(x.id, 'Deneme X');
    assert.ok(rejectedWith(await X.from('customer_tag_links').insert({ customer_id: xc.id, tag_id: f.tag }).select('customer_id'), 'cross_tenant_reference'), 'başka ofisin etiketi');
    assert.ok(denied(await X.from('customer_tags').insert({ organization_id: f.o.id, name: 'Sızma' }).select('id')));
    // Karşı ofisin müşterisi ile birleştirme
    assert.ok(rejectedWith(await f.o.u.owner.client.rpc('crm_merge_customers', { p_keep: f.cA.id, p_merge: xc.id }), 'not_found'));
    assert.deepEqual((await X.rpc('crm_customer_duplicates', { p_customer: f.cA.id })).data, []);
  });

  test('CM-13 all: danışman sahibiyle aynı kayıtları görür', async (t) => {
    if (skip) return t.skip(skip);
    const f = await ownFixture('all');
    await scope(f.o.id, 'all');
    for (const table of ['customers', 'leads', 'appointments', 'collections', 'customer_contacts']) {
      const owner = (await f.o.u.owner.client.from(table).select('id').eq('organization_id', f.o.id)).data.length;
      for (const who of ['a', 'b', 'viewer']) {
        if (who === 'viewer' && table === 'collections') continue; // izleyicinin seçki izni yok (değişmedi)
        if (who === 'viewer' && table === 'appointments') continue;
        const c = (await f.o.u[who].client.from(table).select('id').eq('organization_id', f.o.id)).data.length;
        assert.equal(c, owner, `${who} ${table}`);
      }
    }
    // Görme ≠ devretme (AS, sahip kararı 13.12.2026): "Tümü" danışmanı havuzdaki talebi başkasına veremez, kendine alabilir
    assert.ok(rejectedWith(await f.o.u.a.client.from('leads').update({ assigned_to: f.o.u.b.id }).eq('id', f.lP).select('id'), 'assignment_forbidden'));
    assert.ifError((await f.o.u.a.client.from('leads').update({ assigned_to: f.o.u.a.id }).eq('id', f.lP).select('id')).error);
  });

  test('CM-14 geri yükleme sonrası silme defteri yeniden uygulanır', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('reapply', { owner: 'owner' });
    const c = await customer(o.id, 'Deneme Geri', { email: `geri-${RUN}@example.test` });
    assert.ifError((await o.u.owner.client.rpc('crm_anonymize_customer', { p_customer: c.id })).error);
    // Yedekten geri yükleme benzetimi: satır eski haline döner
    assert.ifError((await service.from('customers').update({ full_name: 'Deneme Geri', email: `geri-${RUN}@example.test`, anonymized_at: null }).eq('id', c.id)).error);
    const p = await customer(o.id, 'Deneme Kalıcı');
    assert.ifError((await o.u.owner.client.rpc('crm_purge_customer', { p_customer: p.id, p_confirm: 'KALICI SIL' })).error);
    assert.ifError((await service.from('customers').insert({ id: p.id, organization_id: o.id, full_name: 'Deneme Kalıcı', phone: p.phone })).error);
    assert.ok(rejectedWith(await o.u.owner.client.rpc('privacy_reapply_erasures'), 'permission|42501|PGRST202'), 'istemci çağıramaz');
    const r = await service.rpc('privacy_reapply_erasures');
    assert.ifError(r.error);
    assert.ok(r.data.anonymized >= 1 && r.data.purged >= 1);
    assert.equal((await service.from('customers').select('full_name').eq('id', c.id).single()).data.full_name, 'Anonim müşteri');
    assert.equal((await service.from('customers').select('id').eq('id', p.id)).data.length, 0);
  });

  test('CM-15 paket koruması: crm.customers kapalı ofiste yeni iletişim / etiket yok', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('feature', { owner: 'owner' });
    const c = await customer(o.id, 'Deneme Paket');
    await settings({ enforce_feature_matrix: true });
    try {
      assert.ifError((await service.from('org_feature_grants').insert({ organization_id: o.id, feature_key: 'crm.customers', enabled: false, reason: 'CM testi' })).error);
      assert.ok(rejectedWith(await o.u.owner.client.from('customer_contacts').insert({ customer_id: c.id, kind: 'phone', value: '0555 000 66 66' }).select('id'), 'plan_feature_missing'));
      assert.ok(rejectedWith(await o.u.owner.client.from('customer_tags').insert({ organization_id: o.id, name: 'Paket' }).select('id'), 'plan_feature_missing'));
      // Kişisel veri işlemleri paketten bağımsız
      assert.ifError((await o.u.owner.client.rpc('crm_customer_export', { p_customer: c.id })).error);
    } finally {
      await settings({ enforce_feature_matrix: false });
    }
  });
});

describe('CM-16 ECC bulguları (regresyon)', () => {
  test('CM-16 sistem sütunları, kapanmış talep, birleşen kopya, seçki kalemi notu', async (t) => {
    if (skip) return t.skip(skip);
    const f = await ownFixture('ecc');
    const { o } = f;
    const A = o.u.a.client;
    // H1: istemci (danışman ve sahip) anonymized_at / merged_into yazamaz — silme "zaten anonim" sanılıp atlanamaz
    for (const c of [A, o.u.owner.client]) {
      assert.ok(rejectedWith(await c.from('customers').update({ anonymized_at: new Date().toISOString() }).eq('id', f.cA.id).select('id'), 'forbidden'));
      assert.ok(rejectedWith(await c.from('customers').update({ merged_into: f.cB.id }).eq('id', f.cA.id).select('id'), 'forbidden'));
    }
    assert.ok(rejectedWith(await A.from('customers').insert({ organization_id: o.id, full_name: 'Sahte anonim', phone: phone(), anonymized_at: new Date().toISOString() }).select('id'), 'forbidden'));
    const an = await o.u.owner.client.rpc('crm_anonymize_customer', { p_customer: f.cA.id });
    assert.equal(an.data.status, 'anonymized', 'anonimleştirme gerçekten çalıştı');
    // M2: kapanmış talep ve tamamlanmış randevu müşteriyi göstermez (devirden sonra eski danışman erişemez)
    const cX = await customer(o.id, 'Deneme Geçmiş', { assigned_to: o.u.b.id });
    const lX = await lead(o.id, cX.id, o.u.a.id);
    assert.equal(await sees(A, 'customers', cX.id), true, 'açık talep: görünür');
    assert.ifError((await service.from('leads').update({ status: 'closed' }).eq('id', lX)).error);
    assert.equal(await sees(A, 'customers', cX.id), false, 'kapanmış talep: müşteri görünmez');
    assert.equal(await sees(A, 'leads', lX), true, 'kendi geçmiş talebini görür');
    const tr = await o.u.owner.client.rpc('crm_transfer_ownership', { p_org: o.id, p_from: o.u.a.id, p_to: o.u.b.id });
    assert.ifError(tr.error);
    assert.equal(await sees(A, 'leads', lX), false, 'varsayılan devir kapanmış talebi de taşır');
    // H (birleştirme): kopyada kişisel veri kalmaz
    const keep = await customer(o.id, 'Deneme Tutulan', { email: `tut-${RUN}@example.test` });
    const dup = await customer(o.id, `Deneme Kopya ${RUN}`, { email: `tut-${RUN}@example.test`, notes: `Kopya notu ${RUN}` });
    assert.ifError((await o.u.owner.client.rpc('crm_merge_customers', { p_keep: keep.id, p_merge: dup.id })).error);
    const gone = await service.from('customers').select('full_name, phone, email, notes, anonymized_at, merged_into').eq('id', dup.id).single();
    assert.equal(gone.data.full_name, 'Birleştirilen kayıt');
    assert.equal(gone.data.phone, null);
    assert.equal(gone.data.email, null);
    assert.equal(gone.data.notes, null);
    assert.equal(gone.data.merged_into, keep.id);
    assert.match((await service.from('customers').select('notes').eq('id', keep.id).single()).data.notes, new RegExp(`Kopya notu ${RUN}`), 'not tutulan kayda taşındı');
    // Kalıcı silme birleşen kopyayı da siler
    assert.ifError((await o.u.owner.client.rpc('crm_purge_customer', { p_customer: keep.id, p_confirm: 'KALICI SIL' })).error);
    assert.equal((await service.from('customers').select('id').eq('id', dup.id)).data.length, 0, 'birleşen kopya da silindi');
    // H3: seçki kalemi notu anonimleştirilir
    const prop = await service.from('properties').insert({ organization_id: o.id, title: 'Deneme ilan', listing_type: 'sale', property_type_id: taxonomy.typeId, category: 'konut', city_id: taxonomy.cityId, district_id: taxonomy.districtId, slug: '', reference_no: '', status: 'draft' }).select('id').single();
    assert.ifError(prop.error);
    const col = await service.from('collections').insert({ organization_id: o.id, customer_id: f.cB.id, title: 'Not seçkisi', token: token() }).select('id').single();
    assert.ifError((await service.from('collection_items').insert({ collection_id: col.data.id, organization_id: o.id, property_id: prop.data.id, note: `Kalem notu ${RUN}` })).error);
    assert.ifError((await o.u.owner.client.rpc('crm_anonymize_customer', { p_customer: f.cB.id })).error);
    const item = await service.from('collection_items').select('note').eq('collection_id', col.data.id).single();
    assert.equal(item.data.note, null);
    // L9: görünürlük ayar fonksiyonu istemciye kapalı (ayar yalnız kendi ofisinin satırından okunur)
    assert.ok(rejectedWith(await A.rpc('crm_agent_scope', { p_org: o.id }), 'permission|42501|PGRST202'));
  });
});
