/**
 * Yayında olmayan sitenin ayarları ve ziyaretçi formunun ofis sınırı (supabase/pending/20270621000001_site_closed_guard.sql).
 * Gerçek (yerel) Supabase'e karşı; kendi geçici ofislerini kurar ve siler. Runbook: supabase/ops/site_closed_guard/README.md
 *
 *   KS-01  site yayında değilken ziyaretçi ve başka ofisin üyesi yalnız bilgi sayfasındaki alanları okur; yayındaki sitede hepsi okunur
 *   KS-02  ofisin üyeleri, süper yönetici ve sunucu her durumda bütün ayarları okur
 *   KS-03  durum değişince yanıt hemen değişir; site ayarı satırı olmayan ofis yayında sayılır
 *   KS-04  ofis başına saatte 60 form: 61. reddedilir, kayıt oluşmaz; başka ofis ve bir saatten eski kayıt etkilemez
 *   KS-05  sınır doluyken panelden talep ve sunum randevusu yazılır; ikisi de sayıma girmez
 *   KS-06  eşzamanlı istekler sınırı aşamaz
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { elevateToAal2 } from '../support/platform-admin.mjs';
import { anon, errText, makeWorld, missing, ok, psql, service } from '../support/security-org.mjs';

const W = makeWorld('ks');
const LIMIT = 60;
let skip = missing ? 'Supabase ortam değişkenleri tanımlı değil' : false;
const O = {};
const sha = (s) => createHash('sha256').update(s).digest('hex');
/** Bilgi sayfasının gösterdiği alanlar */
const ACIK = ['organization_id', 'display_name', 'logo_url', 'favicon_url', 'primary_color', 'accent_color', 'phone', 'email', 'updated_at'];
const AYAR = {
  legal_name: 'Sınama Unvanı', tagline: 'Slogan', description: 'Tanıtım', service_area: 'Bölge', phone: '0312 000 00 00', whatsapp: '0312 000 00 01', email: 'bilgi@example.test', address_line: 'Adres 1', address_city: 'Ankara',
  opening_hours: [{ days: 'Pzt', hours: '9-18' }], working_hours_note: 'Not', hero_title: 'Karşılama', instagram_url: 'https://instagram.com/ornek', google_site_verification: 'abcdefghij12',
};
const oku = async (c, o) => ok(await c.rpc('public_tenant_settings', { p_org: o.id }))[0];
const durum = async (o, s) => ok(await service.from('site_configs').upsert({ organization_id: o.id, site_status: s }, { onConflict: 'organization_id' }).select('site_status'));
const tam = (r, m) => {
  for (const [k, v] of Object.entries(AYAR)) assert.deepEqual(r[k], v, `${m}: ${k}`);
  assert.equal(r.updated_by, null, m);
};
const dar = (r, m) => {
  const dolu = Object.entries(r).filter(([, v]) => v !== null).map(([k]) => k);
  assert.deepEqual(dolu.filter((k) => !ACIK.includes(k)), ['opening_hours', 'default_location_precision'], m);
  assert.deepEqual([r.opening_hours, r.default_location_precision], [[], 'approximate'], `${m}: zorunlu sütunlar varsayılanıyla`);
  assert.deepEqual([r.phone, r.email, r.primary_color !== null], [AYAR.phone, AYAR.email, true], m);
};

/** Ziyaretçi formu (sunucunun yaptığı çağrı); her çağrıda başka bağlantı */
const form = (o, extra = {}) => service.rpc('submit_lead', {
  p_org: o.id, p_full_name: 'Form Sınaması', p_phone: `0555 ${randomBytes(4).readUInt32BE() % 9_000_000 + 1_000_000}`, p_email: '', p_message: 'Sentetik mesaj', p_property_id: null, p_source: 'contact_form', p_intent: null,
  p_details: {}, p_appointment_at: null, p_kvkk_consent: true, p_ip_hash: sha(randomUUID()).slice(0, 48), p_user_agent: 'sınama', ...extra,
});
const say = async (o) => {
  const [c, l] = await Promise.all(['customers', 'leads'].map((t) => service.from(t).select('id', { count: 'exact', head: true }).eq('organization_id', o.id)));
  return [c.count, l.count];
};
/** Ofiste `n` site formu varmış gibi: aynı müşteriye bağlı, `once` kadar önce yazılmış satırlar */
const doldur = (o, n, once = '5 minutes') => psql(`with c as (insert into public.customers (organization_id, full_name, phone) values ('${o.id}', 'Dolgu', '0555 000 00 00') returning id)
  insert into public.leads (organization_id, customer_id, status, source, details, ip_hash, created_at) select '${o.id}', c.id, 'new', 'contact_form', '{}', md5(g::text), now() - interval '${once}' from c, generate_series(1, ${n}) g`);

before(async () => {
  if (skip) return;
  if (psql("select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'submit_lead' and prosrc like '%karay.form.org:%'") === '0') {
    if (process.env.CI) throw new Error('CI: site_closed_guard geçişi uygulanmamış');
    skip = 'site_closed_guard (bekleyen) bu veritabanında uygulanmamış';
    return;
  }
  await W.start();
  for (const k of ['a', 'b', 'form', 'panel', 'yaris']) {
    O[k] = await W.org(k, { sahip: 'owner', ...(k === 'a' ? { danisman: 'agent', izleyen: 'viewer' } : {}) });
    ok(await service.from('organization_settings').update(AYAR).eq('organization_id', O[k].id).select('organization_id'));
  }
});
after(() => (Object.keys(O).length ? W.stop() : undefined));
const it = (name, fn) => test(name, async (t) => (skip ? t.skip(skip) : fn(t)));

describe('KS yayında olmayan site ve form sınırı', { concurrency: false }, () => {
  it('KS-01 ziyaretçi ve başka ofis kapalı sitede yalnız bilgi sayfasındaki alanları okur', async () => {
    for (const s of ['draft', 'maintenance']) {
      await durum(O.a, s);
      for (const [ad, c] of [['ziyaretçi', anon], ['başka ofis', O.b.u.sahip.client]]) dar(await oku(c, O.a), `${s} · ${ad}`);
    }
    await durum(O.a, 'active');
    for (const c of [anon, O.b.u.sahip.client]) tam(await oku(c, O.a), 'yayında');
    // Alan listesi tablonun bugünkü sütunlarıyla sınanır: yeni sütun kapalı sitede kendiliğinden açılmaz
    assert.equal(psql("select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'organization_settings'"), String(Object.keys(await oku(anon, O.a)).length));
  });

  it('KS-02 üyeler, süper yönetici ve sunucu', async () => {
    const sa = await W.user('super');
    ok(await service.from('profiles').update({ is_super_admin: true }).eq('id', sa.id));
    await elevateToAal2(sa.client, 'ks');
    for (const s of ['draft', 'maintenance', 'active']) {
      await durum(O.a, s);
      for (const [ad, u] of Object.entries(O.a.u)) tam(await oku(u.client, O.a), `${s} · ${ad}`);
      tam(await oku(service, O.a), `${s} · sunucu`);
      tam(await oku(sa.client, O.a), `${s} · süper yönetici`);
    }
  });

  it('KS-03 durum değişikliği; site ayarı satırı olmayan ofis; askıdaki ofis', async () => {
    await durum(O.a, 'draft');
    dar(await oku(anon, O.a), 'kapandı');
    ok(await service.from('site_configs').delete().eq('organization_id', O.a.id).select('organization_id'));
    tam(await oku(anon, O.a), 'satır yok');
    ok(await service.from('organizations').update({ status: 'suspended' }).eq('id', O.a.id).select('id'));
    assert.deepEqual(ok(await anon.rpc('public_tenant_settings', { p_org: O.a.id })), [], 'askıdaki ofis');
    ok(await service.from('organizations').update({ status: 'active' }).eq('id', O.a.id).select('id'));
  });

  it('KS-04 ofis başına saatlik sınır', async () => {
    doldur(O.form, 5, '61 minutes');
    doldur(O.form, LIMIT - 1);
    assert.ok(ok(await form(O.form)), '60. form');
    const once = await say(O.form);
    assert.match(errText(await form(O.form)), /^office_rate_limited /);
    const istek = await service.rpc('submit_search_request', {
      p_org: O.form.id, p_full_name: 'Arama', p_phone: '0555 123 45 67', p_email: '', p_message: '', p_criteria: { listing_type: 'sale', location_any: true, budget_any: true, m2_any: true, currency: 'TRY' },
      p_kvkk_consent: true, p_marketing_consent: false, p_request: randomUUID(), p_ip_hash: sha('arama').slice(0, 48), p_user_agent: 'sınama',
    });
    assert.match(errText(istek), /^office_rate_limited /);
    assert.deepEqual(await say(O.form), once, 'reddedilen formdan kayıt kalmaz');
    assert.ok(ok(await form(O.b)), 'başka ofis etkilenmez');
    // Bağlantı başına sınır aynen: aynı bağlantıdan dördüncü form kendi iletisini alır
    const ip = sha('tek').slice(0, 48);
    for (let i = 0; i < 3; i++) ok(await form(O.b, { p_ip_hash: ip }));
    assert.match(errText(await form(O.b, { p_ip_hash: ip })), /^rate_limited /);
  });

  it('KS-05 panel talebi ve sunum randevusu sınıra takılmaz, sayılmaz', async () => {
    const o = O.panel;
    doldur(o, LIMIT - 1);
    const m = ok(await o.u.sahip.client.from('customers').insert({ organization_id: o.id, full_name: 'Panel müşterisi', phone: '0555 222 22 22' }).select('id').single()).id;
    const talep = () => o.u.sahip.client.from('leads').insert({ organization_id: o.id, customer_id: m, source: 'phone', status: 'new' }).select('id');
    ok(await talep());
    const token = randomBytes(32).toString('base64url');
    ok(await service.from('collections').insert({ organization_id: o.id, title: 'Sunum', token }).select('id'));
    const randevu = (n) => service.rpc('present_request_appointment', {
      p_token: token, p_visitor: `\\x${sha(`z${n}`)}`, p_request: randomUUID(), p_property: null, p_full_name: 'Randevu isteyen', p_phone: `0555 333 33 3${n}`, p_email: '', p_message: '', p_appointment_at: null, p_kvkk_consent: true,
      p_contact: `\\x${sha(`k${n}`)}`, p_ip_hash: sha(`r${n}`).slice(0, 48), p_user_agent: 'sınama',
    });
    assert.deepEqual(ok(await randevu(1)), { status: 'ok', duplicate: false });
    assert.ok(ok(await form(o)), 'panel talebi ve sunum randevusu sayılmadığı için 60. form geçer');
    assert.match(errText(await form(o)), /^office_rate_limited /);
    assert.deepEqual(ok(await randevu(2)), { status: 'ok', duplicate: false }, 'sınır doluyken sunum randevusu');
    ok(await talep());
  });

  it('KS-06 eşzamanlı formlar', async () => {
    doldur(O.yaris, LIMIT - 3);
    const s = await Promise.all(Array.from({ length: 12 }, () => form(O.yaris)));
    assert.equal(s.filter((r) => !r.error).length, 3);
    for (const r of s.filter((x) => x.error)) assert.match(errText(r), /^office_rate_limited /);
    assert.deepEqual(await say(O.yaris), [4, LIMIT]);
  });
});
