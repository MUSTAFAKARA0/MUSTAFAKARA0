/**
 * TE-xx · Site talep formları (src/app/actions/public.ts): eylem gerçekten çalıştırılır; hata yollarında kayıt, bildirim ve
 * "alındı" iletisi oluşmaz. Ağ sahtedir (tests/support/eylem-ortami.mjs). Çalıştırma: npm run test:unit
 */
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { deger, eylemOrtami, gunluk, hata, kopuk, ORG, uuid } from '../support/eylem-ortami.mjs';

const ortam = await eylemOrtami();
const { submitLead, submitSearchRequest } = await import('@/app/actions/public');

const LEAD = uuid(50);
const form = (ek = {}) => {
  const f = new FormData();
  const alanlar = { kind: 'contact', fullName: 'Deneme Kişi', phone: '0532 000 00 00', message: 'Bilgi almak istiyorum.', kvkk: 'on', elapsed: '5000', website: '', ...ek };
  for (const [k, v] of Object.entries(alanlar)) if (v !== null) f.set(k, v);
  return f;
};
const gonder = (ek) => submitLead({ status: 'idle' }, form(ek));
const hataBekle = (r, ileti) => {
  assert.equal(r.status, 'error');
  assert.match(r.message, ileti);
  assert.deepEqual([ortam.sonra.length, ortam.tazelenen.length], [0, 0], 'bildirim ve tazeleme yok');
};
beforeEach(() => {
  ortam.sifirla({ oturum: false });
  ortam.cevap['rpc/submit_lead'] = deger(LEAD);
});

describe('TE-01 talep formu: geçerli gönderim', () => {
  test('ofis alan adından gelir, IP özetlenir, bildirim yanıttan sonra gider', async () => {
    const r = await gonder({ org: uuid(99) });
    assert.equal(r.status, 'success');
    const g = ortam.govde('rpc/submit_lead');
    assert.equal(g.p_org, ORG);
    assert.equal(g.p_full_name, 'Deneme Kişi');
    assert.match(g.p_ip_hash, /^[0-9a-f]{48}$/);
    assert.deepEqual(ortam.bildirim, []);
    for (const f of ortam.sonra) await f();
    assert.deepEqual(ortam.bildirim, [[ORG, LEAD]]);
  });
});

describe('TE-02 geçersiz veri veritabanına gitmez', () => {
  for (const [ad, ek, alan] of [
    ['onay yok', { kvkk: null }, 'kvkk'],
    ['telefon ve e-posta yok', { phone: '' }, 'phone'],
    ['telefon biçimi', { phone: 'abc' }, 'phone'],
    ['e-posta biçimi', { email: 'yanlis@' }, 'email'],
    ['kısa ileti', { message: 'a' }, 'message'],
    ['randevuda tarih yok', { kind: 'appointment' }, 'appointmentDate'],
    ['değerlemede konum yok', { kind: 'valuation' }, 'valuationLocation'],
  ]) {
    test(ad, async () => {
      const r = await gonder(ek);
      hataBekle(r, /işaretli alanları/);
      assert.ok(r.errors[alan], JSON.stringify(r.errors));
      assert.equal(r.values.fullName, 'Deneme Kişi', 'yazılanlar kaybolmaz');
      assert.deepEqual(ortam.istekler(), []);
    });
  }
  test('çok hızlı gönderim', async () => {
    hataBekle(await gonder({ elapsed: '100' }), /çok hızlı/);
    assert.deepEqual(ortam.istekler(), []);
  });
  test('gizli alan doluysa başarı gibi görünür ama kayıt oluşmaz', async () => {
    assert.equal((await gonder({ website: 'http://x' })).status, 'success');
    assert.deepEqual([ortam.istekler(), ortam.sonra], [[], []]);
  });
});

describe('TE-03 kapalı form: kayıt denenmez', () => {
  for (const [ad, kur, ileti] of [
    ['kiracı yok', () => (ortam.kiraci = null), /kullanılamıyor/],
    ['servis istemcisi yok', () => (ortam.servisIstemcisi = () => null), /kullanılamıyor/],
    ['yalnız site ve ilan', () => (ortam.kiraci.siteOnly = true), /./],
    ['askıdaki site', () => (ortam.kiraci.siteState = 'suspended'), /çevrimiçi talep kabul etmiyor/],
    ['yayında olmayan site', () => (ortam.yazmaAcik = false), /çevrimiçi talep kabul etmiyor/],
  ]) {
    test(ad, async () => {
      kur();
      hataBekle(await gonder(), ileti);
      assert.deepEqual(ortam.istekler(), []);
    });
  }
});

describe('TE-04 veritabanı reddi ve hatası', () => {
  for (const [kod, ileti] of [
    ['rate_limited', /çok sayıda talep gönderdiniz/],
    ['office_rate_limited', /form geçici olarak kapalı/],
    ['subscription_restricted', /çevrimiçi talep kabul etmiyor/],
    ['invalid_appointment_time', /en az 1 saat sonrası/],
  ]) {
    test(kod, async () => {
      ortam.cevap['rpc/submit_lead'] = hata('P0001', kod);
      hataBekle(await gonder(), ileti);
    });
  }
  test('bilinmeyen hata: genel ileti; günlükte kişinin bilgisi yok', async (t) => {
    const satirlar = gunluk(t);
    ortam.cevap['rpc/submit_lead'] = hata('XX000', 'iç hata: Deneme Kişi', 500);
    const r = await gonder();
    hataBekle(r, /gönderilemedi/);
    assert.equal(r.values.message, 'Bilgi almak istiyorum.');
    assert.doesNotMatch(r.message + satirlar.join('\n'), /iç hata|Deneme Kişi|0532/);
  });
  test('ağ kesintisi: "alındı" denmez', async (t) => {
    gunluk(t);
    ortam.cevap['rpc/submit_lead'] = kopuk;
    hataBekle(await gonder(), /gönderilemedi/);
  });
});

describe('TE-05 arama talebi', () => {
  const kisi = { fullName: 'Deneme Kişi', phone: '0532 000 00 00', kvkk: true, marketing: false, requestId: uuid(60), elapsed: 5000 };
  const kriter = {
    listing_type: 'sale', category: 'konut', property_type_ids: null, location_any: true, locations: [], budget_min: null, budget_max: 5_000_000, currency: 'TRY',
    budget_any: false, m2_min: null, m2_max: null, m2_any: true, room_counts: null, required_feature_ids: [], preferred_feature_ids: [], priority: 'normal', valid_until: null,
  };
  test('yeni kayıtta bir bildirim, yinelenen gönderimde bildirim yok', async () => {
    ortam.cevap['rpc/submit_search_request'] = deger({ lead_id: LEAD, created: true });
    assert.equal((await submitSearchRequest(kisi, kriter)).status, 'success');
    assert.equal(ortam.sonra.length, 1);
    ortam.sonra.length = 0;
    ortam.cevap['rpc/submit_search_request'] = deger({ lead_id: LEAD, created: false });
    assert.equal((await submitSearchRequest(kisi, kriter)).status, 'success');
    assert.equal(ortam.sonra.length, 0);
  });
  test('geçersiz veri: kişi ve kriter hataları birlikte döner, istek gitmez', async () => {
    const r = await submitSearchRequest({ ...kisi, kvkk: false }, { ...kriter, listing_type: 'x' });
    hataBekle(r, /işaretli alanları/);
    assert.ok(r.errors.kvkk && r.errors.listing_type, JSON.stringify(r.errors));
    assert.deepEqual(ortam.istekler(), []);
  });
  test('veritabanı reddi: hız sınırı, kapalı form, geçersiz konum, bilinmeyen hata', async (t) => {
    gunluk(t);
    for (const [kod, ileti] of [['rate_limited', /çok sayıda talep/], ['plan_feature_missing', /kabul etmiyor/], ['invalid_location', /geçersiz/], ['beklenmeyen', /gönderilemedi/]]) {
      ortam.cevap['rpc/submit_search_request'] = hata('P0001', kod);
      hataBekle(await submitSearchRequest(kisi, kriter), ileti);
    }
  });
});
