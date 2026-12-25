/**
 * "Yalnız site ve ilan" kipi (supabase/pending/20270617000001_site_only.sql). Gerçek (yerel) Supabase'e karşı; kendi geçici ofislerini
 * (sotest-*) ve kullanıcılarını kurar, sonunda siler.
 *
 *   SO-01  işaretsiz ofiste her şey eskisi gibi: üye ve sunucu müşteri verisi yazar, adres notu kaydedilir
 *   SO-02  kipi yalnız süper yönetici açar / kapatır; sahip, ziyaretçi ve sunucu anahtarı açamaz; işlem kaydı düşer
 *   SO-03  kipli ofiste üye (doğrudan API + fonksiyon), sunucu anahtarı (form fonksiyonları) ve ziyaretçi yazamaz; başka ofis etkilenmez
 *   SO-04  gizli adres notu yazılamaz (sahte organization_id ile de); harita noktası ve ilan işleri açık
 *   SO-05  ofiste kayıt varsa (çöp kutusu dâhil) açılmaz: sayılar döner, hiçbir kayıt silinmez
 *   SO-06  kapatınca yazma yeniden açılır
 *   SO-07  açma ile eşzamanlı kayıt: "kip açık ve kayıt var" sonucu oluşmaz
 *   SO-08  görüntülenme sayacı: kipli ofiste olay ve ziyaretçi özeti hiçbir yoldan yazılmaz; özet silme ve komşu ofis etkilenmez
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { freePrefix } from '../support/org-prefix.mjs';
import { platformActor } from '../support/platform-actor.mjs';
import { elevateToAal2 } from '../support/platform-admin.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; site-only testleri yalnızca yerel Supabase ile çalışır`);
}
const missing = !url || !anonKey || !serviceKey;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
const anon = missing ? null : createClient(url, anonKey, opts);
let skip = missing ? 'Supabase ortam değişkenleri tanımlı değil' : false;

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `So-${randomBytes(8).toString('hex')}-7a`;
const users = [];
const orgs = [];
let admin;
let prev;
let T;
let n = 0;

async function makeUser(label) {
  const email = `so-${RUN}-${label}-${++n}@example.test`;
  const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  assert.ifError(error);
  users.push(data.user.id);
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id: data.user.id, client };
}
async function makeOrg(label) {
  const org = await service.from('organizations').insert({ slug: `sotest-${RUN}-${label}`, name: `Kip ${label}`, reference_prefix: await freePrefix(service, 'S'), status: 'active' }).select('id').single();
  assert.ifError(org.error);
  const id = org.data.id;
  orgs.push(id);
  assert.ifError((await service.from('organization_settings').insert({ organization_id: id, display_name: `Kip ${label}` })).error);
  assert.ifError((await service.from('subscriptions').insert({ organization_id: id, plan_id: 'kurumsal', status: 'active' })).error);
  const owner = await makeUser(label);
  assert.ifError((await service.from('organization_members').insert({ organization_id: id, user_id: owner.id, role: 'owner', status: 'active' })).error);
  return { id, owner };
}
const setMode = (client, org, on) => client.rpc('platform_set_site_only', { p_org: org, p_enabled: on });
const enable = async (org) => { const r = await setMode(admin.client, org, true); assert.ifError(r.error); assert.equal(r.data, 'changed'); };
const marked = async (org) => { const r = await anon.rpc('public_site_only', { p_org: org }); assert.ifError(r.error); return r.data; };
const blocked = (r, label) => assert.equal(r.error?.message, 'site_only_mode', `${label}: ${r.error?.message ?? 'yazıldı'}`);
const listing = (org) => ({ organization_id: org, title: 'Kip testi satılık daire', listing_type: 'sale', property_type_id: T.type, category: 'konut', city_id: T.city, district_id: T.district, slug: '', reference_no: '', status: 'draft' });
const lead = (org, extra = {}) => ({ p_org: org, p_full_name: 'Test Kişi', p_phone: '0555 111 22 33', p_email: '', p_message: 'Merhaba', p_property_id: null, p_source: 'contact_form', p_intent: null, p_details: {}, p_appointment_at: null, p_kvkk_consent: true, p_ip_hash: null, p_user_agent: null, ...extra });
const TABLES = ['customers', 'leads', 'appointments', 'collections', 'search_criteria', 'tasks', 'customer_tags', 'customer_contacts', 'lead_activities'];
const counts = async (org) => Object.fromEntries(await Promise.all(TABLES.map(async (t) => {
  const r = await service.from(t).select('*', { count: 'exact', head: true }).eq('organization_id', org);
  assert.ifError(r.error);
  return [t, r.count];
})));
const EMPTY = Object.fromEntries(TABLES.map((t) => [t, 0]));

before(async () => {
  if (skip) return;
  const probe = await service.rpc('public_site_only', { p_org: randomUUID() });
  if (probe.error?.code === 'PGRST202') {
    if (process.env.CI) throw new Error('CI: bekleyen migration (site_only) uygulanmamış');
    skip = 'bekleyen migration (site_only) bu veritabanında uygulanmamış';
    return;
  }
  const type = await anon.from('property_types').select('id').eq('slug', 'daire').single();
  const district = await anon.from('districts').select('id, city_id').limit(1).single();
  assert.ifError(type.error ?? district.error);
  T = { type: type.data.id, district: district.data.id, city: district.data.city_id };
  // Paket matrisi açık: kip, paket hakkı tam olan ofiste de kapatmalı
  prev = (await service.from('platform_settings').select('enforce_feature_matrix').eq('id', true).single()).data;
  assert.ifError((await service.from('platform_settings').update({ enforce_feature_matrix: true }).eq('id', true)).error);
  admin = await makeUser('platform');
  assert.ifError((await service.from('profiles').update({ is_super_admin: true }).eq('id', admin.id)).error);
  // Süper yönetici yetkisi iki adımlı doğrulanmış oturumda geçerlidir
  await elevateToAal2(admin.client, `so-${RUN}`);
});

after(async () => {
  if (missing) return;
  if (prev) assert.ifError((await service.from('platform_settings').update(prev).eq('id', true)).error);
  if (orgs.length) assert.ifError((await service.from('organizations').delete().in('id', orgs)).error);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

describe('SO yalnız site ve ilan kipi', () => {
  test('SO-01 işaretsiz ofiste davranış aynı', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('acik');
    assert.equal(await marked(o.id), false);
    const set = await o.owner.client.rpc('org_feature_set', { p_org: o.id });
    assert.ifError(set.error);
    assert.ok(!set.data.some((x) => x.feature_key === 'org.site_only'));
    const c = await o.owner.client.from('customers').insert({ organization_id: o.id, full_name: 'Test Kişi', phone: '0555 000 00 01' }).select('id').single();
    assert.ifError(c.error);
    assert.ifError((await service.rpc('submit_lead', lead(o.id))).error);
    const p = await o.owner.client.from('properties').insert(listing(o.id)).select('id').single();
    assert.ifError(p.error);
    assert.ifError((await o.owner.client.from('property_locations').insert({ property_id: p.data.id, organization_id: o.id, address: 'Kurgu Sk. 1', precision: 'approximate' })).error);
    const after = await counts(o.id);
    assert.equal(after.customers, 2);
    assert.equal(after.leads, 1);
  });

  test('SO-02 yalnız süper yönetici açar; işlem kaydı düşer', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('yetki');
    for (const [label, client] of [['sahip', o.owner.client], ['ziyaretçi', anon], ['sunucu', service]]) {
      assert.equal((await setMode(client, o.id, true)).error?.code, '42501', label);
    }
    assert.ok((await o.owner.client.from('org_feature_grants').insert({ organization_id: o.id, feature_key: 'org.site_only', enabled: true, reason: 'kendime' })).error, 'sahip işareti doğrudan yazamaz');
    assert.equal((await setMode(admin.client, randomUUID(), true)).error?.message, 'invalid_organization');
    assert.equal((await setMode(admin.client, o.id, null)).error?.message, 'invalid_organization');
    assert.equal(await marked(o.id), false);
    await enable(o.id);
    assert.equal(await marked(o.id), true);
    assert.equal((await setMode(admin.client, o.id, true)).data, 'unchanged');
    // Sahip kapatamaz, işareti silemez
    assert.equal((await setMode(o.owner.client, o.id, false)).error?.code, '42501');
    await o.owner.client.from('org_feature_grants').delete().eq('organization_id', o.id);
    assert.equal(await marked(o.id), true);
    const log = await service.from('audit_logs').select('id, action, actor_id').eq('organization_id', o.id).like('action', 'organization.site_only%');
    assert.deepEqual(log.data.map((x) => x.action), ['organization.site_only_enabled']);
    assert.equal(await platformActor(service, log.data[0].id, log.data[0]), admin.id);
  });

  test('SO-03 kipli ofiste müşteri verisi hiçbir yoldan yazılamaz; başka ofis etkilenmez', async (t) => {
    if (skip) return t.skip(skip);
    const [o, other] = [await makeOrg('kipli'), await makeOrg('komsu')];
    await enable(o.id);
    const me = o.owner.client;
    const at = new Date(Date.now() + 86_400_000).toISOString();
    const direct = {
      customers: { full_name: 'Test Kişi', phone: '0555 000 00 02' },
      leads: { customer_id: randomUUID() },
      appointments: { customer_id: randomUUID(), scheduled_at: at },
      collections: { title: 'Seçki', expires_at: at },
      customer_tags: { name: 'Etiket' },
    };
    for (const [table, row] of Object.entries(direct)) {
      const r = await me.from(table).insert({ organization_id: o.id, ...row });
      assert.ok(r.error, `${table}: üye yazdı`);
      if (['customers', 'customer_tags'].includes(table)) blocked(r, `üye › ${table}`);
      assert.ok((await anon.from(table).insert({ organization_id: o.id, ...row })).error, `${table}: ziyaretçi yazdı`);
    }
    for (const [table, row] of Object.entries({ customers: direct.customers, leads: direct.leads, tasks: { title: 'Ara' }, search_criteria: { customer_id: randomUUID(), title: 'Kriter', listing_type: 'sale', currency: 'TRY' }, customer_tags: direct.customer_tags })) {
      assert.ok((await service.from(table).insert({ organization_id: o.id, ...row })).error, `sunucu › ${table}`);
    }
    blocked(await service.from('customers').insert({ organization_id: o.id, ...direct.customers }), 'sunucu › customers');
    blocked(await service.from('collections').insert({ organization_id: o.id, ...direct.collections }), 'sunucu › collections');
    blocked(await me.rpc('crm_save_task', { p_id: null, p_version: null, p_request: randomUUID(), p_data: { organization_id: o.id, title: 'Ara' } }), 'crm_save_task');
    blocked(await service.rpc('submit_lead', lead(o.id)), 'submit_lead');
    blocked(await service.rpc('submit_lead', lead(o.id, { p_source: 'appointment', p_appointment_at: at })), 'submit_lead (randevu)');
    blocked(await service.rpc('submit_search_request', { p_org: o.id, p_full_name: 'Test Kişi', p_phone: '0555 111 22 44', p_email: '', p_message: '', p_criteria: { listing_type: 'sale', category: 'konut', location_any: true }, p_kvkk_consent: true, p_marketing_consent: false, p_request: randomUUID(), p_ip_hash: null, p_user_agent: null }), 'submit_search_request');
    // Komşu ofisin kaydı kipli ofise taşınamaz
    const foreign = await service.from('customers').insert({ organization_id: other.id, full_name: 'Komşu', phone: '0555 000 00 03' }).select('id').single();
    assert.ifError(foreign.error);
    blocked(await service.from('customers').update({ organization_id: o.id }).eq('id', foreign.data.id), 'ofis değiştirme');
    assert.deepEqual(await counts(o.id), EMPTY);
    assert.ifError((await service.rpc('submit_lead', lead(other.id))).error);
    assert.equal((await counts(other.id)).leads, 1);
    // Panel işareti üyeye görünür (menü ve sunucu kapısı bunu okur)
    const set = await me.rpc('org_feature_set', { p_org: o.id });
    assert.ok(set.data.some((x) => x.feature_key === 'org.site_only'));
  });

  test('SO-04 gizli adres notu yazılamaz; ilan ve harita noktası açık', async (t) => {
    if (skip) return t.skip(skip);
    const [o, other] = [await makeOrg('ilan'), await makeOrg('ilan-komsu')];
    await enable(o.id);
    const me = o.owner.client;
    const p = await me.from('properties').insert(listing(o.id)).select('id').single();
    assert.ifError(p.error);
    const loc = { property_id: p.data.id, organization_id: o.id, precision: 'approximate' };
    blocked(await me.from('property_locations').insert({ ...loc, address: 'Mal sahibi: Test Kişi' }), 'ekleme');
    blocked(await service.from('property_locations').insert({ ...loc, organization_id: other.id, address: 'Kurgu Sk. 2' }), 'sahte ofis kimliği');
    assert.ifError((await me.from('property_locations').insert({ ...loc, latitude: 39.95, longitude: 32.65 })).error);
    blocked(await me.from('property_locations').update({ address: 'Kurgu Sk. 3' }).eq('property_id', p.data.id), 'güncelleme');
    assert.ifError((await me.from('property_locations').update({ address: '  ', latitude: 39.96 }).eq('property_id', p.data.id)).error);
    assert.ifError((await me.from('properties').update({ title: 'Kip testi yeni başlık' }).eq('id', p.data.id)).error);
  });

  test('SO-05 kayıt varsa açılmaz; sayılar döner, hiçbir kayıt silinmez', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('dolu');
    const c = await service.from('customers').insert({ organization_id: o.id, full_name: 'Silinen', phone: '0555 000 00 04', deleted_at: new Date().toISOString() }).select('id').single();
    assert.ifError(c.error);
    assert.ifError((await service.rpc('submit_lead', lead(o.id))).error);
    const before = await counts(o.id);
    const r = await setMode(admin.client, o.id, true);
    assert.equal(r.error?.message, 'site_only_has_records');
    const detail = JSON.parse(r.error.details);
    assert.equal(detail.customers, 2, 'çöp kutusundaki de sayılır');
    assert.equal(detail.leads, 1);
    assert.deepEqual(Object.keys(detail).sort(), ['addresses', 'appointments', 'collections', 'criteria', 'customers', 'leads', 'tags', 'tasks']);
    assert.equal(await marked(o.id), false);
    assert.deepEqual(await counts(o.id), before);
    // Yalnız adres notu da engeldir
    const a = await makeOrg('adresli');
    const p = await service.from('properties').insert(listing(a.id)).select('id').single();
    assert.ifError((await service.from('property_locations').insert({ property_id: p.data.id, organization_id: a.id, address: 'Kurgu Sk. 4', precision: 'approximate' })).error);
    assert.equal(JSON.parse((await setMode(admin.client, a.id, true)).error.details).addresses, 1);
  });

  test('SO-06 kapatınca yazma yeniden açılır', async (t) => {
    if (skip) return t.skip(skip);
    const o = await makeOrg('kapat');
    await enable(o.id);
    blocked(await service.rpc('submit_lead', lead(o.id)), 'kip açık');
    assert.equal((await setMode(admin.client, o.id, false)).data, 'changed');
    assert.equal((await setMode(admin.client, o.id, false)).data, 'unchanged');
    assert.ifError((await service.rpc('submit_lead', lead(o.id))).error);
    const log = await service.from('audit_logs').select('action').eq('organization_id', o.id).like('action', 'organization.site_only%').order('id');
    assert.deepEqual(log.data.map((x) => x.action), ['organization.site_only_enabled', 'organization.site_only_disabled']);
  });

  test('SO-07 açma ile eşzamanlı kayıt: kip açık ve kayıt var olamaz', async (t) => {
    if (skip) return t.skip(skip);
    let first = 0;
    for (let i = 0; i < 8; i++) {
      const o = await makeOrg(`yaris-${i}`);
      const add = (k) => service.from('customers').insert({ organization_id: o.id, full_name: `Yarış ${k}`, phone: `0555 100 00 ${10 + k}` });
      const open = () => setMode(admin.client, o.id, true);
      // Çift turda önce kayıt, tek turda önce kip isteği yola çıkar
      const [opened, ...rows] = i % 2 ? await Promise.all([open(), add(1), add(2)]) : await Promise.all([add(1), open(), add(2)]).then(([a, o2, b]) => [o2, a, b]);
      if (opened.error) assert.equal(opened.error.message, 'site_only_has_records', `tur ${i}: başka hata`);
      for (const r of rows) if (r.error) blocked(r, `tur ${i}`);
      const { customers } = await counts(o.id);
      if (await marked(o.id)) assert.equal(customers, 0, `tur ${i}`);
      else { assert.ok(customers > 0, `tur ${i}: kip reddedildiyse kayıt vardır`); first++; }
    }
    t.diagnostic(`8 turun ${first} tanesinde kayıt önce yazıldı`);
  });

  test('SO-08 kipli ofiste görüntülenme olayı ve ziyaretçi özeti yazılmaz', async (t) => {
    if (skip) return t.skip(skip);
    const [o, other] = [await makeOrg('sayac'), await makeOrg('sayac-komsu')];
    const publish = async (org) => {
      const p = await service.from('properties').insert({ ...listing(org), price: 1000, currency: 'TRY', description: 'Sayaç denemesi için sentetik ilan açıklaması. '.repeat(4) }).select('id').single();
      assert.ifError(p.error);
      assert.ifError((await service.from('media_assets').insert({ organization_id: org, property_id: p.data.id, kind: 'property_photo', status: 'ready', public_base: '/demo/living-room', variant_widths: [320], width: 1920, height: 1280, sort_order: 0, is_cover: true })).error);
      assert.ifError((await service.from('properties').update({ status: 'published' }).eq('id', p.data.id)).error);
      return p.data.id;
    };
    const [mine, theirs] = [await publish(o.id), await publish(other.id)];
    // Her çağrı yeni ziyaretçi: aynı ziyaretçinin tekrar süzgeci yazmayı zaten keserdi, burada kipin reddi ölçülür
    let visitor = 0;
    const track = (client, id, event = 'view') => client.rpc('track_event', { p_property_id: id, p_event: event, p_session_hash: `so-${RUN}-ziyaretci-${++visitor}` });
    const state = async (org) => {
      const [e, s] = await Promise.all([
        service.from('property_events').select('event_type, session_hash').eq('organization_id', org).order('id'),
        service.from('property_stats').select('view_count, phone_click_count, whatsapp_click_count, favorite_count, share_count').eq('organization_id', org),
      ]);
      assert.ifError(e.error ?? s.error);
      return { events: e.data, stats: s.data };
    };
    // Kipten önce sayaç çalışır
    assert.equal((await track(service, mine)).data, true);
    const before = await state(o.id);
    assert.equal(before.events.length, 1);
    await enable(o.id);
    for (const event of ['view', 'phone_click', 'whatsapp_click', 'favorite_add', 'share', 'qr_visit', 'compare_add']) blocked(await track(service, mine, event), `track_event ${event}`);
    const row = { property_id: mine, organization_id: o.id, event_type: 'view', session_hash: 'dogrudan-yazma' };
    blocked(await service.from('property_events').insert(row), 'sunucu › doğrudan');
    blocked(await service.from('property_events').insert({ ...row, organization_id: other.id }), 'sahte ofis kimliği');
    blocked(await service.from('property_events').insert({ ...row, session_hash: null }), 'özetsiz olay');
    for (const [label, client] of [['ziyaretçi', anon], ['üye', o.owner.client]]) {
      assert.ok((await track(client, mine)).error, `${label}: track_event`);
      assert.ok((await client.from('property_events').insert(row)).error, `${label}: tablo`);
    }
    blocked(await service.from('property_events').update({ session_hash: 'yeni-ozet' }).eq('organization_id', o.id), 'özet güncelleme');
    assert.deepEqual(await state(o.id), before, 'olay, özet ve sayaç değişmedi');
    // Özeti silmek serbest; komşu ofisin sayacı çalışır, olayı kipli ofise taşınamaz
    assert.ifError((await service.from('property_events').update({ session_hash: null }).eq('organization_id', o.id)).error);
    assert.equal((await state(o.id)).events[0].session_hash, null);
    assert.equal((await track(service, theirs)).data, true);
    assert.equal((await state(other.id)).stats[0].view_count, 1);
    blocked(await service.from('property_events').update({ property_id: mine }).eq('property_id', theirs), 'olay taşıma');
    assert.equal((await setMode(admin.client, o.id, false)).data, 'changed');
    assert.equal((await track(service, mine, 'share')).data, true);
  });
});
