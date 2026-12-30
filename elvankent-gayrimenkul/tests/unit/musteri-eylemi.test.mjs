/**
 * ME-xx · Müşteri eylemleri (src/app/actions/admin-customers.ts): eylem ve yetki kapıları gerçekten çalıştırılır. Reddedilen yetki,
 * geçersiz veri ve veritabanı hatasında yazma olmaz ya da başarı iletisi dönmez. Ağ sahtedir (tests/support/eylem-ortami.mjs).
 * Çalıştırma: npm run test:unit
 */
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { deger, eylemOrtami, gunluk, hata, kopuk, KISI, ORG, uuid } from '../support/eylem-ortami.mjs';

const ortam = await eylemOrtami();
const e = await import('@/app/actions/admin-customers');

const M = uuid(10);
const M2 = uuid(11);
const DANISMAN = uuid(20);
const PROFIL = { lifecycle_stage: 'active', customer_type: 'buyer', preferred_contact: 'phone', area: 'Çankaya' };
const kayit = (ek = {}) => [{ id: M, organization_id: ORG, assigned_to: null, ...ek }];
const basarisiz = (r, kod, ileti) => {
  assert.equal(r.ok, false, JSON.stringify(r));
  if (kod) assert.equal(r.code, kod);
  if (ileti) assert.match(r.error, ileti);
  assert.deepEqual(ortam.tazelenen, [], 'başarısız işlemde sayfa tazelenmez');
};
const yazma = () => ortam.istekler().filter((i) => !i.startsWith('GET'));

const IZINLER = ['leads.update', 'leads.delete', 'users.manage', 'settings.manage'];
/** Her eylem: çağrısı, yazdığı yer ve istediği izin */
const EYLEMLER = [
  ['profil', () => e.updateCustomerProfile(M, PROFIL), 'PATCH customers', 'leads.update'],
  ['atama', () => e.assignCustomer(M, DANISMAN), 'POST rpc/crm_assign_customer', 'leads.update'],
  ['arşiv', () => e.setCustomerArchived(M, true), 'PATCH customers', 'leads.update'],
  ['iletişim ekleme', () => e.addCustomerContact(M, { kind: 'phone', value: '0532 000 00 00' }), 'POST customer_contacts', 'leads.update'],
  ['iletişim silme', () => e.removeCustomerContact(M, uuid(30)), 'DELETE customer_contacts', 'leads.update'],
  ['etiket ekleme', () => e.addCustomerTag(M, 'Yatırımcı'), 'POST customer_tag_links', 'leads.update'],
  ['etiket silme', () => e.removeCustomerTag(M, uuid(31)), 'DELETE customer_tag_links', 'leads.update'],
  ['birleştirme', () => e.mergeCustomers(M, M2), 'POST rpc/crm_merge_customers', 'leads.delete'],
  ['anonimleştirme', () => e.anonymizeCustomer(M), 'POST rpc/crm_anonymize_customer', 'leads.delete'],
  ['kalıcı silme', () => e.purgeCustomer(M, 'KALICI SIL'), 'POST rpc/crm_purge_customer', 'leads.delete'],
  ['üstlenme', () => e.claimLead(uuid(40)), 'POST rpc/crm_claim_lead', 'leads.update'],
  ['devir', () => e.transferOwnership({ from: KISI, to: DANISMAN }), 'POST rpc/crm_transfer_ownership', 'users.manage'],
  ['görünürlük ayarı', () => e.setAgentScope('own'), 'PATCH crm_settings', 'settings.manage'],
];
const olagan = () =>
  Object.assign(ortam.cevap, {
    'GET customers': kayit(),
    'PATCH customers': deger({ id: M }),
    'POST customer_contacts': { status: 201, body: null },
    'DELETE customer_contacts': [{ id: uuid(30) }],
    'GET customer_tags': [{ id: uuid(31), name: 'Yatırımcı' }],
    'POST customer_tag_links': { status: 201, body: null },
    'DELETE customer_tag_links': [],
    'PATCH crm_settings': [{ agent_scope: 'own' }],
    ...Object.fromEntries(['crm_assign_customer', 'crm_merge_customers', 'crm_anonymize_customer', 'crm_purge_customer', 'crm_claim_lead'].map((f) => [`rpc/${f}`, deger(null)])),
    'rpc/crm_transfer_ownership': deger({ customers: 2, leads: 3, appointments: 1 }),
  });
beforeEach(() => {
  ortam.sifirla();
  olagan();
});

describe('ME-01 olağan yol: her eylem bir kez yazar ve başarı döner', () => {
  for (const [ad, calistir, yer] of EYLEMLER) {
    test(ad, async () => {
      const r = await calistir();
      assert.equal(r.ok, true, JSON.stringify(r));
      assert.deepEqual(yazma(), [yer]);
      assert.ok(ortam.tazelenen.length > 0);
    });
  }
});

describe('ME-02 reddedilen yetki: hiçbir istek gitmez', () => {
  for (const [ad, calistir, , izin] of EYLEMLER) {
    test(`${ad}: kendi izni yok (ötekiler var)`, async () => {
      ortam.sifirla({ rol: 'owner', izinler: IZINLER.filter((i) => i !== izin) });
      basarisiz(await calistir(), 'forbidden');
      assert.deepEqual(ortam.istekler(), []);
      assert.deepEqual(ortam.denetim(), ['auth.forbidden'], 'deneme güvenlik kaydına yazılır');
    });
    test(`${ad}: oturum yok`, async () => {
      ortam.sifirla({ oturum: false });
      basarisiz(await calistir(), 'unauthenticated');
      assert.deepEqual(ortam.istekler(), []);
    });
  }
  for (const [ad, calistir] of EYLEMLER.filter(([a]) => ['profil', 'iletişim ekleme', 'etiket ekleme'].includes(a))) {
    test(`${ad}: özellik pakette yok`, async () => {
      ortam.sifirla({ ozellikler: [] });
      basarisiz(await calistir(), 'forbidden', /paketinizde bulunmuyor/);
      assert.deepEqual(ortam.istekler(), []);
    });
  }
  test('kalıcı silme: sahip olmayan yapamaz', async () => {
    ortam.sifirla({ rol: 'admin' });
    basarisiz(await e.purgeCustomer(M, 'KALICI SIL'), undefined, /yalnız ofis sahibi/);
    assert.deepEqual(ortam.istekler(), []);
  });
});

describe('ME-03 geçersiz veri: yazma olmaz', () => {
  for (const [ad, calistir, ileti] of [
    ['bilinmeyen aşama', () => e.updateCustomerProfile(M, { ...PROFIL, lifecycle_stage: 'x' }), /işaretli alanları/],
    ['uzun bölge', () => e.updateCustomerProfile(M, { ...PROFIL, area: 'a'.repeat(121) }), /işaretli alanları/],
    ['geçersiz danışman', () => e.assignCustomer(M, 'x'), /Geçersiz kullanıcı/],
    ['geçersiz telefon', () => e.addCustomerContact(M, { kind: 'phone', value: 'abc' }), /işaretli alanları/],
    ['geçersiz e-posta', () => e.addCustomerContact(M, { kind: 'email', value: 'abc@' }), /işaretli alanları/],
    ['boş etiket', () => e.addCustomerTag(M, ' <> '), /işaretli alanları/],
    ['kendisiyle birleştirme', () => e.mergeCustomers(M, M), /geçersiz/],
    ['onay metni', () => e.purgeCustomer(M, 'evet'), /KALICI SIL/],
    ['aynı kişiye devir', () => e.transferOwnership({ from: KISI, to: KISI }), /aynı kişi/],
    ['geçersiz görünürlük', () => e.setAgentScope('x'), /işaretli alanları/],
  ]) {
    test(ad, async () => {
      basarisiz(await calistir(), undefined, ileti);
      assert.deepEqual(yazma(), []);
    });
  }
  test('kimlik biçimi bozuksa okuma da yapılmaz', async () => {
    basarisiz(await e.updateCustomerProfile('x', PROFIL), 'not_found');
    assert.deepEqual(ortam.istekler(), []);
  });
  test('başka ofisin ya da bulunmayan müşterisi', async () => {
    for (const satirlar of [kayit({ organization_id: uuid(9) }), []]) {
      ortam.cevap['GET customers'] = satirlar;
      for (const f of [() => e.updateCustomerProfile(M, PROFIL), () => e.assignCustomer(M, null), () => e.anonymizeCustomer(M), () => e.mergeCustomers(M, M2)]) basarisiz(await f(), 'not_found');
    }
    assert.deepEqual(yazma(), []);
  });
});

describe('ME-04 veritabanı hatası başarı sayılmaz', () => {
  for (const [ad, calistir, yer] of EYLEMLER) {
    test(`${ad}: kısıtlı abonelik ve ağ kesintisi`, async () => {
      ortam.cevap[yer] = hata('P0001', 'subscription_restricted');
      basarisiz(await calistir(), 'subscription_restricted', /kısıtlı modda/);
      ortam.cevap[yer] = kopuk;
      basarisiz(await calistir());
    });
  }
  test('okuma hatası "bulunamadı" sayılmaz, yazma denenmez', async () => {
    ortam.cevap['GET customers'] = hata('57014', 'statement timeout', 500);
    const r = await e.updateCustomerProfile(M, PROFIL);
    basarisiz(r, 'statement timeout', /Değişiklik kaydedilmedi/);
    assert.deepEqual(yazma(), []);
  });
  test('kayıtlı iletişim bilgisi: anlaşılır ileti', async () => {
    ortam.cevap['POST customer_contacts'] = hata('23505', 'duplicate key', 409);
    basarisiz(await e.addCustomerContact(M, { kind: 'phone', value: '0532 000 00 00' }), undefined, /zaten kayıtlı/);
  });
  test('silinen satır yoksa "kaldırıldı" denmez', async () => {
    ortam.cevap['DELETE customer_contacts'] = [];
    basarisiz(await e.removeCustomerContact(M, uuid(30)), 'not_found');
  });
  test('görünürlük ayarı hiçbir satırı değiştirmediyse hata', async () => {
    ortam.cevap['PATCH crm_settings'] = [];
    basarisiz(await e.setAgentScope('own'), undefined, /kaydedilemedi/);
  });
});

describe('ME-05 atama', () => {
  test('araya giren değişiklik: çakışma iletisi, eski yola düşülmez', async () => {
    ortam.cevap['rpc/crm_assign_customer'] = hata('P0001', 'assignment_conflict');
    basarisiz(await e.assignCustomer(M, DANISMAN), 'conflict', /başka biri tarafından değiştirildi/);
    assert.deepEqual(yazma(), ['POST rpc/crm_assign_customer']);
  });
  test('işlev içindeki hata da eski yola düşürmez', async (t) => {
    gunluk(t);
    ortam.cevap['rpc/crm_assign_customer'] = hata('42883', 'function crm_x does not exist', 404);
    basarisiz(await e.assignCustomer(M, DANISMAN));
    assert.deepEqual(yazma(), ['POST rpc/crm_assign_customer']);
  });
  test('işlev hiç yoksa adımlı yol; ikinci adım düşerse başarı dönmez', async () => {
    ortam.cevap['rpc/crm_assign_customer'] = hata('PGRST202', 'Could not find the function public.crm_assign_customer', 404);
    ortam.cevap['GET customers'] = kayit({ assigned_to: KISI });
    ortam.cevap['PATCH customers'] = [{ id: M }];
    ortam.cevap['PATCH leads'] = hata('42501', 'permission denied', 403);
    ortam.cevap['PATCH appointments'] = [];
    basarisiz(await e.assignCustomer(M, DANISMAN), undefined, /yetkiniz yok/);
    ortam.cevap['PATCH customers'] = [];
    basarisiz(await e.assignCustomer(M, DANISMAN), 'conflict');
  });
});
