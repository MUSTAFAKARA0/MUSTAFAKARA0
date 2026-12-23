/**
 * KV-EXP · Kişisel veri dosyasının kapsamı ve sınırları (src/modules/crm/personal-data.ts; gerçek oturum ve RLS ile).
 *
 *   PDX-01  kapsam: talebin kayıp nedeni / notu, aşama geçmişi, sunumdaki ilan tepkileri ve sunumdan gelen randevu isteği dosyada
 *   PDX-02  başka kişilerin verisi yok: aynı ofisteki diğer müşterinin talebi, notu, tepkisi, sunum başlığı ve isteği; işlemi yapan
 *           üyenin kimliği; iletişim ve IP özetleri; bu müşterinin sunumundan başka birinin yaptığı istek
 *   PDX-03  yetki ve kiracı: danışman ve izleyici (data.export yok), başka ofisin sahibi ve oturumsuz istemci dosya alamaz
 *   PDX-04  yönetici de alır; başka müşterinin dosyası kendi istek ve notunu taşır (kayıt kaybolmaz)
 *   PDX-05  iki ofise üye sahip: etkin ofis dışındaki müşterinin dosyası verilmez (denetim kaydı yanlış ofise düşmesin)
 *
 * Bekleyen dosyalar uygulanmamış veritabanında atlanır; CI'da (CI=true) atlanmaz, hata verir. Platform ayarlarını değiştirmez.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { collectPersonalData } from '../../src/modules/crm/personal-data.ts';
import { freePrefix } from '../support/org-prefix.mjs';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (url && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url)) {
  throw new Error(`${process.env.CI ? 'CI: ' : ''}NEXT_PUBLIC_SUPABASE_URL yerel değil; bu test yalnızca yerel Supabase ile çalışır`);
}
const missing = !url || !anonKey || !serviceKey;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = missing ? null : createClient(url, serviceKey, opts);
let skip = missing ? 'NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY ve SUPABASE_SERVICE_ROLE_KEY tanımlı değil' : false;

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Pdx-${randomBytes(8).toString('hex')}-7a`;
const users = [];
const orgs = [];
let n = 0;
let O;
let X;
const C = {};
const L = {};
const P = {};
const CONTACT_KEY = randomBytes(32).toString('hex');
const IP_HASH = randomBytes(24).toString('hex');

const ok = (r) => {
  assert.ifError(r.error);
  return r.data;
};
async function makeUser(label) {
  const email = `pdx-${RUN}-${label}-${++n}@example.test`;
  const { user } = ok(await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true }));
  users.push(user.id);
  const client = createClient(url, anonKey, opts);
  assert.ifError((await client.auth.signInWithPassword({ email, password: PASSWORD })).error);
  return { id: user.id, email, client };
}
async function makeOrg(label, roles) {
  const org = ok(await service.from('organizations').insert({ slug: `pdx-${RUN}-${label}`, name: `PDX ${label}`, reference_prefix: await freePrefix(service, 'D'), status: 'active' }).select('id').single());
  orgs.push(org.id);
  ok(await service.from('organization_settings').insert({ organization_id: org.id, display_name: `PDX ${label}` }));
  ok(await service.from('subscriptions').insert({ organization_id: org.id, plan_id: 'profesyonel', status: 'active' }));
  const u = {};
  for (const role of roles) {
    u[role] = await makeUser(`${label}-${role}`);
    ok(await service.from('organization_members').insert({ organization_id: org.id, user_id: u[role].id, role, status: 'active' }));
  }
  return { id: org.id, u };
}
const insert = async (table, row) => ok(await service.from(table).insert(row).select('id').single()).id;
/** Dosya; alınamadıysa hata */
async function fileOf(client, customer) {
  const r = await collectPersonalData(client, O.id, customer);
  assert.equal(r.status, 'ok', JSON.stringify(r));
  return r.payload;
}

before(async () => {
  if (skip) return;
  for (const [table, column] of [['lead_stage_events', 'id'], ['collection_feedback', 'reaction'], ['collection_appointment_requests', 'id']]) {
    if ((await service.from(table).select(column).limit(1)).error) {
      if (process.env.CI) throw new Error(`CI: bekleyen migration uygulanmamış (${table})`);
      skip = `${table} bu veritabanında yok (supabase/pending)`;
      return;
    }
  }
  O = await makeOrg('ana', ['owner', 'admin', 'agent', 'viewer']);
  X = await makeOrg('baska', ['owner']);
  const city = ok(await service.from('districts').select('id, city_id').order('id').limit(1).single());
  for (const k of ['P1', 'P2']) {
    P[k] = await insert('properties', {
      organization_id: O.id, slug: `pdx-${RUN}-${k.toLowerCase()}`, title: `Dosya test ilanı ${k}`, description: 'Sentetik ilan açıklaması; gerçek bir kayıt değildir.',
      reference_no: `PDX-2027-${k}${RUN}`, listing_type: 'sale', category: 'konut', property_type_id: 1, status: 'draft', price: 3000000, currency: 'TRY',
      city_id: city.city_id, district_id: city.id, gross_m2: 120, net_m2: 100, room_count: 3, living_room_count: 1,
    });
  }
  const stages = Object.fromEntries(ok(await service.from('pipeline_stages').select('id, system_key').eq('organization_id', O.id)).map((s) => [s.system_key, s.id]));
  for (const [k, i] of [['a', 1], ['b', 2]]) {
    C[k] = await insert('customers', { organization_id: O.id, full_name: `Sentetik ${k}-${RUN}`, phone: `0555 000 81 0${i}`, assigned_to: O.u.agent.id });
    L[k] = await insert('leads', { organization_id: O.id, customer_id: C[k], assigned_to: O.u.agent.id, message: `talep-${k}-${RUN}`, ip_hash: IP_HASH });
    const { version } = ok(await service.from('leads').select('version').eq('id', L[k]).single());
    ok(await O.u.owner.client.rpc('crm_move_lead', { p_lead: L[k], p_stage: stages.lost, p_version: version, p_lost_reason: 'price', p_lost_note: `kayıp-notu-${k}-${RUN}` }));
  }
  const col = {};
  for (const k of ['a', 'b']) {
    col[k] = await insert('collections', { organization_id: O.id, customer_id: C[k], title: `sunum-${k}-${RUN}`, token: randomBytes(32).toString('base64url') });
  }
  ok(await service.from('collection_feedback').insert([
    { organization_id: O.id, collection_id: col.a, property_id: P.P1, reaction: 'like' },
    { organization_id: O.id, collection_id: col.b, property_id: P.P2, reaction: 'not_interested' },
  ]));
  // A kendi sunumundan istek yaptı; B, A'NIN sunumundaki bağlantıyı kullandı (istek B'nin talebine bağlı); bağı kopmuş bir istek
  const req = (collection_id, property_id, lead_id, event_day) => ({ id: randomUUID(), organization_id: O.id, collection_id, property_id, lead_id, event_day, contact_key: `\\x${CONTACT_KEY}` });
  ok(await service.from('collection_appointment_requests').insert([req(col.a, P.P1, L.a, '2026-12-01'), req(col.a, P.P2, L.b, '2026-12-02'), req(col.a, P.P2, null, '2026-12-03')]));
});

after(async () => {
  if (missing) return;
  for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of users) await service.auth.admin.deleteUser(id);
});

describe('KV-EXP kişisel veri dosyası', () => {
  test('PDX-01 kapsam: kayıp notu, aşama geçmişi, sunum tepkisi ve randevu isteği', async (t) => {
    if (skip) return t.skip(skip);
    const f = await fileOf(O.u.owner.client, C.a);
    assert.equal(f.customer.id, C.a);
    assert.equal(f.leads.length, 1);
    const [l] = f.leads;
    assert.equal(l.message, `talep-a-${RUN}`, 'mevcut alanlar korunur');
    assert.equal(l.outcome, 'lost');
    assert.equal(l.lost_reason, 'price');
    assert.equal(l.lost_note, `kayıp-notu-a-${RUN}`);
    const last = l.stage_history.at(-1);
    assert.deepEqual([last.from, last.to, last.outcome, last.lost_reason], ['Yeni', 'Kaybedildi', 'lost', 'price']);
    assert.ok(last.created_at);
    assert.equal(f.presentation_link_feedback.length, 1);
    assert.equal(f.presentation_link_feedback[0].presentation, `sunum-a-${RUN}`);
    assert.equal(f.presentation_link_feedback[0].reaction, 'like');
    assert.equal(f.presentation_link_feedback[0].property.title, 'Dosya test ilanı P1');
    assert.deepEqual(f.presentation_appointment_requests.map((r) => [r.lead_id, r.event_day, r.property.title]), [[L.a, '2026-12-01', 'Dosya test ilanı P1']]);
    for (const k of ['search_criteria', 'tasks']) assert.ok(Array.isArray(f[k]), k);
    assert.ok('marketing_consent_at' in f);
  });

  test('PDX-02 başka kişilerin verisi dosyada yok', async (t) => {
    if (skip) return t.skip(skip);
    const text = JSON.stringify(await fileOf(O.u.owner.client, C.a));
    for (const [what, value] of Object.entries({
      'diğer müşteri': C.b, 'diğer müşterinin adı': `Sentetik b-${RUN}`, 'diğer talep': L.b, 'diğer talep metni': `talep-b-${RUN}`, 'diğer kayıp notu': `kayıp-notu-b-${RUN}`,
      'diğer sunum': `sunum-b-${RUN}`, 'diğer tepki': 'not_interested', 'başkasının / bağsız isteği': 'Dosya test ilanı P2',
      'üye kimliği (sahip)': O.u.owner.id, 'üye kimliği (danışman)': O.u.agent.id, 'üye e-postası': O.u.owner.email, 'iletişim özeti': CONTACT_KEY, 'IP özeti': IP_HASH,
    })) {
      assert.ok(!text.includes(value), what);
    }
  });

  test('PDX-03 yetki ve kiracı sınırı', async (t) => {
    if (skip) return t.skip(skip);
    const anon = createClient(url, anonKey, opts);
    for (const [who, client] of Object.entries({ danışman: O.u.agent.client, izleyici: O.u.viewer.client, 'başka ofisin sahibi': X.u.owner.client, oturumsuz: anon })) {
      assert.deepEqual(await collectPersonalData(client, O.id, C.a), { status: 'not_found' }, who);
    }
  });

  test('PDX-04 yönetici dosyası; diğer müşterinin isteği kendi dosyasında, sunum başlığı yazılmadan', async (t) => {
    if (skip) return t.skip(skip);
    const f = await fileOf(O.u.admin.client, C.b);
    assert.equal(f.leads[0].lost_note, `kayıp-notu-b-${RUN}`);
    assert.deepEqual(f.presentation_appointment_requests.map((r) => [r.lead_id, r.event_day]), [[L.b, '2026-12-02']]);
    assert.ok(!JSON.stringify(f).includes(`sunum-a-${RUN}`), 'istek başka müşterinin sunumundan yapıldı: başlık yazılmaz');
  });
  test('PDX-05 iki ofise üye sahip: yalnız etkin ofisin müşterisi', async (t) => {
    if (skip) return t.skip(skip);
    ok(await service.from('organization_members').insert({ organization_id: O.id, user_id: X.u.owner.id, role: 'admin', status: 'active' }));
    assert.equal((await collectPersonalData(X.u.owner.client, O.id, C.a)).status, 'ok', 'üye olduğu etkin ofis (ön koşul)');
    assert.deepEqual(await collectPersonalData(X.u.owner.client, X.id, C.a), { status: 'not_found' });
  });
});
