/**
 * Herkese açık formlar ve hız sınırları (supabase/pending/20270615000002_form_safety.sql). Runbook: supabase/ops/form_safety/README.md
 *
 *   FS-01  telefonla eşleşen var olan kart formla değişmez (e-posta, onay tarihi); farklı bilgi ve onay zamanı talepte durur
 *   FS-02  e-postayla eşleşen kart da değişmez; formdaki telefon yalnız talepte durur
 *   FS-03  yeni müşteri eskisi gibi açılır (iletişim + onay tarihi); var olan ayrıntı alanları korunur; aynı bilgi "farklı" yazılmaz
 *   FS-04  arama talebi ve randevu isteği aynı kurala uyar
 *   FS-05  anonimleştirme, formda yazılan bilgiyi de siler; kişisel veri dökümünde görünür
 *   FS-06  eşzamanlı istekler sınırı aşamaz: ofis formu, arama formu, KARAYS formu, şifre sıfırlama (adres ve istemci)
 *   FS-07  fonksiyonlar istemciye kapalı
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { anon, makeWorld, missing, ok, psql, service } from '../support/security-org.mjs';

const W = makeWorld('fs');
const hash = (s) => createHash('sha256').update(`${W.run}-${s}`).digest('hex');
const resetKeys = new Set();
let A;
let seq = 100;
const phone = () => `0555 200 ${String(++seq).padStart(4, '0').slice(0, 2)} ${String(seq).slice(-2)}`;
const submit = (extra = {}) =>
  service.rpc('submit_lead', {
    p_org: A.id, p_full_name: 'Form Yazan', p_phone: null, p_email: null, p_message: 'Bilgi almak istiyorum', p_property_id: null, p_source: 'website', p_intent: 'buy',
    p_details: {}, p_appointment_at: null, p_kvkk_consent: true, p_ip_hash: hash(randomUUID()), p_user_agent: 'sınama', ...extra,
  });
const card = async (id) => ok(await service.from('customers').select('full_name, phone, email, kvkk_consent_at').eq('id', id).single());
const customer = async (row) => ok(await service.from('customers').insert({ organization_id: A.id, full_name: 'Kayıtlı Müşteri', ...row }).select('id').single()).id;
const lead = async (id) => ok(await service.from('leads').select('customer_id, details').eq('id', id).single());

before(async () => {
  if (missing) return;
  await W.start();
  A = await W.org('a', { sahip: 'owner' });
});
after(async () => {
  if (missing) return;
  ok(await service.from('platform_leads').delete().like('email', `fs-${W.run}-%`));
  if (resetKeys.size) psql(`delete from public.audit_logs where action = 'auth.password_reset_requested' and target_id in (${[...resetKeys].map((k) => `'${k}'`).join(',')})`);
  await W.stop();
});
const it = (name, fn) => test(name, async (t) => (missing ? t.skip('Supabase anahtarları ya da DB_URL tanımlı değil') : fn(t)));

describe('Formlar ve hız sınırları (20270615000002)', { concurrency: false }, () => {
  it('FS-01 telefonla eşleşen kart değişmez', async () => {
    const p = phone();
    const id = await customer({ phone: p });
    const l = await lead(ok(await submit({ p_phone: p, p_email: 'Baska@ornek.test' })));
    assert.equal(l.customer_id, id, 'talep var olan müşteriye bağlanır');
    assert.deepEqual(await card(id), { full_name: 'Kayıtlı Müşteri', phone: p, email: null, kvkk_consent_at: null });
    assert.equal(l.details.submitted_name, 'Form Yazan');
    assert.equal(l.details.submitted_email, 'baska@ornek.test');
    assert.ok(!('submitted_phone' in l.details), 'eşleşen telefon farklı yazılmaz');
    assert.ok(Math.abs(Date.now() - Date.parse(l.details.submitted_consent_at)) < 60_000);
  });

  it('FS-02 e-postayla eşleşen kart değişmez; formdaki telefon yalnız talepte durur', async () => {
    const id = await customer({ email: `kart-${W.run}@ornek.test` });
    const p = phone();
    const l = await lead(ok(await submit({ p_phone: p, p_email: `kart-${W.run}@ornek.test` })));
    assert.equal(l.customer_id, id);
    assert.equal((await card(id)).phone, null);
    assert.equal(l.details.submitted_phone, p);
    const next = await lead(ok(await submit({ p_phone: p })));
    assert.notEqual(next.customer_id, id, 'telefon karta eklenmedi');
  });

  it('FS-03 yeni müşteri ve ayrıntı alanları', async () => {
    const p = phone();
    const first = await lead(ok(await submit({ p_phone: p, p_email: `yeni-${W.run}@ornek.test`, p_details: { kind: 'valuation' } })));
    const c = await card(first.customer_id);
    assert.deepEqual([c.full_name, c.phone, c.email, Boolean(c.kvkk_consent_at)], ['Form Yazan', p, `yeni-${W.run}@ornek.test`, true]);
    assert.deepEqual(first.details, { kind: 'valuation' }, 'yeni kartta ek alan yok');
    const again = await lead(ok(await submit({ p_phone: p.replace(/ /g, ''), p_email: `YENI-${W.run}@ornek.test`, p_full_name: 'form yazan', p_details: { kind: 'valuation' } })));
    assert.equal(again.customer_id, first.customer_id);
    assert.deepEqual(Object.keys(again.details).sort(), ['kind', 'submitted_consent_at'], 'aynı bilgi farklı sayılmaz');
    assert.equal((await card(first.customer_id)).kvkk_consent_at, c.kvkk_consent_at, 'ilk onay tarihi yenilenmez');
  });

  it('FS-04 arama talebi ve randevu isteği', async () => {
    const p = phone();
    const id = await customer({ phone: p });
    const r = ok(await service.rpc('submit_search_request', {
      p_org: A.id, p_full_name: 'Arayan', p_phone: p, p_email: `ara-${W.run}@ornek.test`, p_message: 'Arıyorum', p_criteria: { listing_type: 'sale', currency: 'TRY' }, p_kvkk_consent: true,
      p_marketing_consent: true, p_request: randomUUID(), p_ip_hash: hash('ara'), p_user_agent: 'sınama',
    }));
    const l = await lead(r.lead_id);
    assert.equal(l.customer_id, id);
    assert.deepEqual([l.details.search_request, l.details.marketing_consent_requested, l.details.submitted_email], [true, true, `ara-${W.run}@ornek.test`]);
    const when = new Date(Date.now() + 3 * 86_400_000).toISOString();
    ok(await submit({ p_phone: p, p_email: `rnd-${W.run}@ornek.test`, p_source: 'appointment', p_appointment_at: when }));
    assert.equal(ok(await service.from('appointments').select('id').eq('customer_id', id)).length, 1);
    assert.deepEqual(await card(id), { full_name: 'Kayıtlı Müşteri', phone: p, email: null, kvkk_consent_at: null });
  });

  it('FS-05 anonimleştirme ve kişisel veri dökümü', async () => {
    const p = phone();
    const id = await customer({ phone: p });
    const leadId = ok(await submit({ p_phone: p, p_email: `sil-${W.run}@ornek.test` }));
    assert.match(JSON.stringify(ok(await A.u.sahip.client.rpc('crm_customer_export', { p_customer: id }))), new RegExp(`sil-${W.run}@ornek.test`));
    ok(await A.u.sahip.client.rpc('crm_anonymize_customer', { p_customer: id }));
    assert.deepEqual((await lead(leadId)).details, {});
  });

  it('FS-06 eşzamanlı istekler sınırı aşamaz', async () => {
    const burst = (n, call) => Promise.all(Array.from({ length: n }, (_, i) => call(i)));
    for (let round = 0; round < 3; round++) {
      const ip = hash(`ip${round}`);
      const forms = await burst(12, () => submit({ p_phone: phone(), p_ip_hash: ip }));
      assert.equal(forms.filter((r) => !r.error).length, 3, 'ofis formu: 10 dakikada 3');
      assert.ok(forms.filter((r) => r.error).every((r) => /rate_limited/.test(r.error.message)), 'kalanlar hız sınırıyla reddedilir');
      const sip = hash(`sip${round}`);
      const searches = await burst(12, () => service.rpc('submit_search_request', {
        p_org: A.id, p_full_name: 'Arayan', p_phone: phone(), p_email: null, p_message: 'Arıyorum', p_criteria: { listing_type: 'sale', currency: 'TRY' }, p_kvkk_consent: true,
        p_marketing_consent: false, p_request: randomUUID(), p_ip_hash: sip, p_user_agent: 'sınama',
      }));
      assert.equal(searches.filter((r) => !r.error).length, 3, 'arama formu');
      const pip = hash(`pip${round}`);
      const plat = await burst(12, (i) => service.rpc('submit_platform_lead', {
        p_kind: 'demo', p_full_name: 'Sınama', p_email: `fs-${W.run}-${round}-${i}@example.test`, p_phone: null, p_company: null, p_city: null, p_message: null, p_kvkk_consent: true, p_ip_hash: pip, p_user_agent: null,
      }));
      assert.equal(plat.filter((r) => !r.error).length, 3, 'KARAYS formu');
    }
    const reset = (e, i) => {
      resetKeys.add(hash(e));
      return service.rpc('auth_password_reset_allowed', { p_email_hash: hash(e), p_ip_hash: hash(i) });
    };
    assert.equal((await burst(12, (i) => reset('e1', `r${i}`))).filter((r) => r.data === true).length, 3, 'adres başına saatte 3');
    assert.equal((await burst(24, (i) => reset(`ec${i}`, 'rip'))).filter((r) => r.data === true).length, 10, 'istemci başına saatte 10');
    // Çapraz adres / istemci çiftleri birbirini kilitlemez, hata vermez
    assert.ok((await burst(20, (i) => reset(i % 2 ? 'e1' : 'e2', i % 3 ? 'rip' : 'r1'))).every((r) => !r.error));
  });

  it('FS-07 fonksiyonlar istemciye kapalı', async () => {
    for (const c of [anon, A.u.sahip.client]) {
      assert.match((await c.rpc('submit_platform_lead', { p_kind: 'demo', p_full_name: 'x', p_email: 'x@x.test', p_phone: null, p_company: null, p_city: null, p_message: null, p_kvkk_consent: true, p_ip_hash: randomBytes(8).toString('hex'), p_user_agent: null })).error?.message ?? '', /permission denied/);
      assert.match((await c.rpc('auth_password_reset_allowed', { p_email_hash: hash('x') })).error?.message ?? '', /permission denied/);
    }
  });
});
