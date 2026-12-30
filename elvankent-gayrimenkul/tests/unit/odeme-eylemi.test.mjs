/**
 * OE-xx · Ödeme ve abonelik eylemleri (src/app/actions/billing.ts): eylem ve yetki kapıları gerçekten çalıştırılır. Reddedilen
 * yetki, geçersiz veri ve veritabanı hatasında "kaydedildi / uzatıldı" denmez. Ağ sahtedir (tests/support/eylem-ortami.mjs).
 * Çalıştırma: npm run test:unit
 */
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { deger, eylemOrtami, hata, kopuk, ORG, uuid } from '../support/eylem-ortami.mjs';

const ortam = await eylemOrtami();
const e = await import('@/app/actions/billing');

const HEDEF = uuid(70);
const OLAY = uuid(71);
const IADE = uuid(72);
const FATURA = { legal_name: 'Deneme Emlak Ltd.', tax_kind: 'vkn', tax_number: '1234567890', tax_office: 'Çankaya', city: 'Ankara', district: 'Çankaya', address_line: 'Deneme Sokak 1', billing_email: 'fatura@example.test' };
const HAVALE = { type: 'bank_transfer', amount: '1.250,50', paidOn: '2026-01-15', documentNo: 'D-1' };
const IADE_GIRDI = { amount: '100,00', refundedOn: '2026-02-01', documentNo: '' };
const gun = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

const basarisiz = (r, kod, ileti) => {
  assert.equal(r.ok, false, JSON.stringify(r));
  if (kod) assert.equal(r.code, kod);
  if (ileti) assert.match(r.error, ileti);
  assert.deepEqual(ortam.tazelenen, [], 'başarısız işlemde tazeleme yok');
};
const yazma = () => ortam.istekler().filter((i) => !i.startsWith('GET'));

const KONSOL = [
  ['uzatma', () => e.extendSubscription(HEDEF, gun(30), HAVALE), 'rpc/platform_extend_subscription_typed', deger({ result: 'applied', period_end: '2027-01-01T20:59:59Z', status: 'active' })],
  ['ödeme düzeltmesi', () => e.correctExtension(OLAY, 0, HAVALE, 'Tutar yanlış yazılmış'), 'rpc/platform_correct_extension', deger(null)],
  ['iade', () => e.addRefund(OLAY, IADE, IADE_GIRDI), 'rpc/platform_add_refund', deger(null)],
  ['iade düzeltmesi', () => e.correctRefund(IADE, 0, null, 'Yanlış kayda girilmiş'), 'rpc/platform_correct_refund', deger(null)],
];
const konsol = (ek = {}) => {
  ortam.sifirla({ superAdmin: true, ...ek });
  for (const [, , yer, yanit] of KONSOL) ortam.cevap[yer] = yanit;
};

describe('OE-01 fatura bilgisi (ofis sahibi)', () => {
  beforeEach(() => {
    ortam.sifirla();
    Object.assign(ortam.cevap, { 'GET org_billing_profiles': [], 'POST org_billing_profiles': { status: 201, body: null }, 'PATCH org_billing_profiles': [], 'DELETE org_billing_profiles': [] });
  });
  test('kaydedilir; ofis kimliği girdiden değil oturumdan gelir', async () => {
    const r = await e.saveBillingProfile({ ...FATURA, organization_id: HEDEF });
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(JSON.parse(ortam.ag.calls.find((c) => c.method === 'POST' && c.table === 'org_billing_profiles').body).organization_id, ORG);
  });
  test('izin yok: okuma ve yazma yok', async () => {
    ortam.sifirla({ rol: 'admin', izinler: ['leads.update'] });
    basarisiz(await e.saveBillingProfile(FATURA), 'forbidden');
    basarisiz(await e.deleteBillingProfile(), 'forbidden');
    assert.deepEqual(ortam.istekler(), []);
  });
  test('geçersiz veri: alan hatası, yazma yok', async () => {
    for (const [alan, v] of [['tax_number', '123'], ['billing_email', 'x'], ['legal_name', ''], ['tax_kind', 'x']]) {
      const r = await e.saveBillingProfile({ ...FATURA, [alan]: v });
      basarisiz(r, 'validation');
      assert.ok(r.fieldErrors[alan], alan);
    }
    const bos = await e.saveBillingProfile({ ...FATURA, tax_number: '' });
    basarisiz(bos, 'validation');
    assert.ok(bos.fieldErrors.tax_number, 'kayıtlı numara yoksa zorunlu');
    assert.deepEqual(yazma(), []);
  });
  test('okuma hatası: yazma denenmez; tablo yoksa açık ileti', async () => {
    ortam.cevap['GET org_billing_profiles'] = hata('57014', 'statement timeout', 500);
    basarisiz(await e.saveBillingProfile(FATURA), 'statement timeout');
    ortam.cevap['GET org_billing_profiles'] = hata('PGRST205', 'Could not find the table', 404);
    basarisiz(await e.saveBillingProfile(FATURA), 'billing_unavailable');
    assert.deepEqual(yazma(), []);
  });
  test('eşzamanlı ilk kayıt bir kez güncellemeyle sürer; başka hata başarı sayılmaz', async () => {
    ortam.cevap['POST org_billing_profiles'] = hata('23505', 'duplicate key', 409);
    assert.equal((await e.saveBillingProfile(FATURA)).ok, true);
    assert.deepEqual(yazma(), ['POST org_billing_profiles', 'PATCH org_billing_profiles']);
    ortam.tazelenen.length = 0;
    ortam.cevap['PATCH org_billing_profiles'] = hata('42501', 'permission denied', 403);
    basarisiz(await e.saveBillingProfile(FATURA), undefined, /yetkiniz yok/);
  });
  test('silme hatası "silindi" demez', async () => {
    ortam.cevap['DELETE org_billing_profiles'] = hata('XX000', 'iç hata', 500);
    basarisiz(await e.deleteBillingProfile(), undefined, /Değişiklik kaydedilmedi/);
  });
});

describe('OE-02 konsol: reddedilen yetki', () => {
  for (const [ad, calistir, yer] of KONSOL) {
    test(`${ad}: olağan yol yalnız bir istek`, async () => {
      konsol();
      const r = await calistir();
      assert.equal(r.ok, true, JSON.stringify(r));
      assert.deepEqual(ortam.istekler(), [`POST ${yer}`]);
    });
    test(`${ad}: oturum yok, ofis kullanıcısı, iki adımlı doğrulama yok`, async () => {
      konsol({ oturum: false });
      basarisiz(await calistir(), 'unauthenticated');
      assert.deepEqual(ortam.istekler(), []);
      ortam.sifirla();
      basarisiz(await calistir(), 'forbidden');
      assert.deepEqual([ortam.istekler(), ortam.denetim()], [[], ['auth.forbidden']]);
      konsol({ aal: 'aal1' });
      basarisiz(await calistir(), 'forbidden', /iki adımlı/);
      assert.deepEqual(ortam.istekler(), []);
    });
    test(`${ad}: ofis girişiyle açılmış oturum platform işlemi yapamaz`, async () => {
      konsol();
      ortam.cerez = {};
      basarisiz(await calistir(), 'forbidden', /platform girişinden/);
      assert.deepEqual(ortam.istekler(), []);
    });
    test(`${ad}: işlev yoksa ve ağ kesilirse başarı dönmez`, async () => {
      konsol();
      ortam.cevap[yer] = hata('PGRST202', 'Could not find the function', 404);
      basarisiz(await calistir(), undefined, /güncellemesi/);
      ortam.cevap[yer] = hata('XX000', 'iç hata', 500);
      basarisiz(await calistir(), undefined, /Değişiklik kaydedilmedi/);
      ortam.cevap[yer] = kopuk;
      basarisiz(await calistir());
    });
  }
});

describe('OE-03 konsol: geçersiz veri veritabanına gitmez', () => {
  beforeEach(() => konsol());
  for (const [ad, calistir, kod, alan] of [
    ['geçersiz ofis kimliği', () => e.extendSubscription('x', gun(30), HAVALE), 'not_found'],
    ['tür seçilmedi', () => e.extendSubscription(HEDEF, gun(30), { ...HAVALE, type: null }), 'extension_type_required', 'type'],
    ['belirsiz tutar', () => e.extendSubscription(HEDEF, gun(30), { ...HAVALE, amount: '1250.50' }), 'invalid_amount', 'amount'],
    ['ileri ödeme tarihi', () => e.extendSubscription(HEDEF, gun(30), { ...HAVALE, paidOn: gun(5) }), 'invalid_paid_on', 'paidOn'],
    ['geçmiş dönem sonu', () => e.extendSubscription(HEDEF, gun(-5), HAVALE), 'invalid_period_end', 'period_end'],
    ['çok ileri dönem sonu', () => e.extendSubscription(HEDEF, gun(500), HAVALE), 'invalid_period_end', 'period_end'],
    ['uzun not', () => e.extendSubscription(HEDEF, gun(30), HAVALE, 'a'.repeat(501)), 'invalid_note', 'note'],
    ['düzeltmede neden yok', () => e.correctExtension(OLAY, 0, HAVALE, ''), 'invalid_reason', 'reason'],
    ['düzeltmede bozuk sıra', () => e.correctExtension(OLAY, -1, HAVALE, 'Yanlış tutar'), 'not_correctable'],
    ['iade tutarı yok', () => e.addRefund(OLAY, IADE, { ...IADE_GIRDI, amount: '' }), 'amount_required', 'amount'],
    ['iade kimliği bozuk', () => e.addRefund(OLAY, 'x', IADE_GIRDI), 'refund_not_transfer'],
    ['iade düzeltmesinde neden yok', () => e.correctRefund(IADE, 0, null, ''), 'invalid_reason', 'reason'],
  ]) {
    test(ad, async () => {
      const r = await calistir();
      basarisiz(r, kod);
      if (alan) assert.ok(r.fieldErrors?.[alan], JSON.stringify(r));
      assert.deepEqual(ortam.istekler(), []);
    });
  }
});

describe('OE-04 konsol: veritabanı reddi anlaşılır iletiyle döner', () => {
  beforeEach(() => konsol());
  for (const [sira, kod, ileti, alan] of [
    [0, 'no_active_subscription', /Etkin abonelik yok/],
    [0, 'not_forward', /mevcut dönem sonundan sonra/],
    [1, 'correction_conflict', /siz bakarken düzeltildi/],
    [1, 'amount_below_refunds', /iadelerin toplamından küçük/, 'amount'],
    [2, 'refund_exceeds_payment', /ödenen tutarı aşamaz/, 'amount'],
    [2, 'refund_duplicate', /zaten kaydedildi/],
    [3, 'correction_unchanged', /geçerli kayıtla aynı/],
  ]) {
    test(`${KONSOL[sira][0]}: ${kod}`, async () => {
      ortam.cevap[KONSOL[sira][2]] = hata('P0001', kod);
      const r = await KONSOL[sira][1]();
      basarisiz(r, kod, ileti);
      if (alan) assert.ok(r.fieldErrors?.[alan], JSON.stringify(r));
    });
  }
  test('uzatma: hatasız ama "uygulandı" demeyen yanıt başarı değildir', async () => {
    for (const [yanit, kod] of [[null, 'extension_not_applied'], [{ result: 'duplicate' }, 'extension_not_applied'], [{ result: 'org_not_active' }, 'org_not_active']]) {
      ortam.cevap[KONSOL[0][2]] = deger(yanit);
      basarisiz(await KONSOL[0][1](), kod);
    }
  });
});
