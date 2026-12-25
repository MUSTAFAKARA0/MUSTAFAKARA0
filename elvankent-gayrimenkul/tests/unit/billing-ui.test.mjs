/**
 * P6-2 · Ödeme arayüzü (konsol + ofis /admin/abonelik) saf yardımcıları ve yüzey kuralları. Veritabanı davranışı
 * tests/security/payment-extension.test.mjs (PX-xx) ile, ekranlar tests/e2e/billing-pages.spec.ts ile sınanır.
 *
 *   BU-01  fatura bilgisi şeması (zod): VKN 10 hane, TCKN 11 hane + sağlama (yalnız biçim), KVKK en az alan, temizleme
 *   BU-02  TCKN maskeli gösterilir; boş vergi numarası yalnız aynı türdeki kayıtlı numarayı korur
 *   BU-03  elle uzatma günü → İstanbul gün sonu; yalnız ileri tarih, en çok 400 gün; hazır süreler; not sınırı;
 *          (B-3) notta yön denetim karakteri (U+202A–202E, U+2066–2069) reddedilir
 *   BU-09  PX düzeltmesi: notta görünmez karakterler (U+0080–009F, U+200B–200F, U+061C, U+2028, U+2029, U+FEFF) istemci ve
 *          veritabanında reddedilir; geçmiş tarihli iptal kaydı ödeme olaylarından çıkarılır ve formda açık uyarı olur;
 *          uzatma sonrası durum hâlâ gecikmedeyse kullanıcıya söylenir; askıdaki ofis hatası (org_not_active) belgelenir;
 *          denetim kaydı cancelled_at_from/_to ve status_to taşır; 03 başka imzayı ve gövde özetini denetler
 *   BU-04  ödeme modu kartı: yalnız ad (değer asla), sürücü / yapılandırma / kilit; açma düğmesi yok
 *   BU-05  /platform/odemeler süzgeçleri: yalnız izinli değerler; bilinmeyen değer yok sayılır
 *   BU-06  paket karşılaştırma: fiyat yoksa "Teklif alın"; özellik adları katalogdan; bilinmeyen anahtar gösterilmez
 *   BU-07  yüzey kuralları: sayfa ve eylemler doğru yetkiyle korunur; kurum kimliği oturumdan; kilit arayüzden açılamaz;
 *          panel düzeni ve tasarım dosyalarına dokunulmaz
 *   BU-10  elle uzatma ödeme olayı olarak saklanır ama "Ödeme alındı" görünmez (kimlik öneki manual-ext-)
 *   BU-08  (B-4) fatura bilgisi ilk kaydı: eşzamanlı ilk kayıtta 23505 gelirse bir kez güncellemeyle yeniden denenir
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { billingProfileSchema, isValidTckn, isValidVkn, maskTaxNumber, resolveTaxNumber } from '@/modules/billing/billing-profile';
import { writeBillingProfile } from '@/modules/billing/billing-profile-write';
import { extensionEndFromDay, extensionError, MAX_EXTENSION_DAYS, normalizeExtensionNote, presetExtensionDay } from '@/modules/billing/manual-extension';
import * as manualExt from '@/modules/billing/manual-extension';
import { createHash } from 'node:crypto';
import { eventLabel, parsePaymentFilters, paymentModeSummary, PAYMENT_KIND_LABELS } from '@/modules/billing/payment-admin';
import { comparePlans } from '@/modules/billing/plan-compare';
import { PAYMENT_EVENT_KINDS } from '@/modules/billing/provider/types';
import { selectPaymentProvider } from '@/modules/billing/provider/registry';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const valid = {
  legal_name: '  Örnek Emlak Ltd. Şti. ',
  tax_kind: 'vkn',
  tax_number: '123 456 7890',
  tax_office: 'Kadıköy',
  city: 'İstanbul',
  district: 'Kadıköy',
  address_line: 'Örnek Mah. Test Sk. No 1',
  billing_email: ' Fatura@Example.test ',
};

describe('BU-01 fatura bilgisi şeması', () => {
  test('geçerli VKN kaydı temizlenir (boşluk, e-posta küçük harf)', () => {
    const r = billingProfileSchema.parse(valid);
    assert.equal(r.legal_name, 'Örnek Emlak Ltd. Şti.');
    assert.equal(r.tax_number, '1234567890');
    assert.equal(r.billing_email, 'fatura@example.test');
    assert.deepEqual(Object.keys(r).sort(), ['address_line', 'billing_email', 'city', 'district', 'legal_name', 'tax_kind', 'tax_number', 'tax_office']);
  });
  test('VKN tam 10 hane; TCKN 11 hane, 0 ile başlamaz ve sağlama haneleri tutar', () => {
    assert.equal(isValidVkn('1234567890'), true);
    for (const v of ['123456789', '12345678901', '12345abcde', '']) assert.equal(isValidVkn(v), false, v);
    assert.equal(isValidTckn('10000000146'), true);
    for (const v of ['10000000145', '01234567890', '1000000014', '1000000014a', '']) assert.equal(isValidTckn(v), false, v);
    assert.equal(billingProfileSchema.safeParse({ ...valid, tax_number: '12345' }).success, false);
    assert.equal(billingProfileSchema.safeParse({ ...valid, tax_kind: 'tckn', tax_number: '1234567890' }).success, false);
    assert.equal(billingProfileSchema.safeParse({ ...valid, tax_kind: 'tckn', tax_number: '10000000145' }).success, false);
    assert.equal(billingProfileSchema.safeParse({ ...valid, tax_kind: 'tckn', tax_number: '10000000146' }).success, true);
  });
  test('zorunlu alanlar, uzunluk ve e-posta biçimi (veritabanı kısıtlarıyla aynı)', () => {
    for (const [k, v] of [['legal_name', 'A'], ['address_line', 'kısa'], ['billing_email', 'gecersiz'], ['tax_kind', 'ssn'], ['tax_office', 'K'], ['city', 'x'.repeat(81)]]) {
      assert.equal(billingProfileSchema.safeParse({ ...valid, [k]: v }).success, false, k);
    }
    const r = billingProfileSchema.parse({ ...valid, tax_office: '', city: ' ', district: '' });
    assert.equal(r.tax_office, null);
    assert.equal(r.city, null);
    assert.equal(r.district, null);
  });
  test('KVKK: kart, doğum tarihi, telefon gibi fazladan alan kabul edilmez (atılır)', () => {
    const r = billingProfileSchema.parse({ ...valid, card_number: '4111111111111111', birth_date: '1990-01-01', phone: '5550000000', organization_id: '00000000-0000-4000-8000-000000000000' });
    for (const k of ['card_number', 'birth_date', 'phone', 'organization_id']) assert.equal(k in r, false, k);
  });
  test('denetim / bidi kontrol karakteri reddedilir', () => {
    assert.equal(billingProfileSchema.safeParse({ ...valid, legal_name: 'Örnek\u202eEmlak' }).success, false);
  });
});

describe('BU-02 maskeleme ve kayıtlı numaranın korunması', () => {
  test('TCKN maskelenir, VKN açık gösterilir', () => {
    assert.equal(maskTaxNumber('tckn', '10000000146'), '10•••••••46');
    assert.equal(maskTaxNumber('vkn', '1234567890'), '1234567890');
    assert.equal(maskTaxNumber('tckn', null), '');
  });
  test('boş numara yalnız aynı türdeki kayıtlı numarayı korur; aksi hâlde hata', () => {
    assert.equal(resolveTaxNumber({ tax_kind: 'tckn', tax_number: '' }, { tax_kind: 'tckn', tax_number: '10000000146' }), '10000000146');
    assert.equal(resolveTaxNumber({ tax_kind: 'vkn', tax_number: '' }, { tax_kind: 'tckn', tax_number: '10000000146' }), null);
    assert.equal(resolveTaxNumber({ tax_kind: 'vkn', tax_number: '' }, null), null);
    assert.equal(resolveTaxNumber({ tax_kind: 'vkn', tax_number: '1234567890' }, { tax_kind: 'tckn', tax_number: '10000000146' }), '1234567890');
    assert.equal(billingProfileSchema.parse({ ...valid, tax_number: '' }).tax_number, '');
  });
});

describe('BU-03 elle dönem uzatma', () => {
  const NOW = new Date('2027-03-01T09:00:00Z');
  test('gün İstanbul gün sonu olur; takvimde olmayan gün ve biçim dışı değer reddedilir', () => {
    assert.equal(extensionEndFromDay('2027-04-01')?.toISOString(), '2027-04-01T20:59:59.000Z');
    for (const v of ['2027-02-30', '01.04.2027', '2027-4-1', '', null, undefined, '2027-04-01T00:00']) assert.equal(extensionEndFromDay(v), null, String(v));
  });
  test('yalnız ileri tarih: şimdiden ve mevcut dönem sonundan sonra, en çok 400 gün', () => {
    assert.equal(MAX_EXTENSION_DAYS, 400);
    const end = (day) => extensionEndFromDay(day);
    assert.equal(extensionError(end('2027-04-01'), null, NOW), null);
    assert.match(extensionError(end('2027-02-28'), null, NOW), /bugünden sonra/);
    assert.match(extensionError(end('2027-04-01'), new Date('2027-05-01T00:00:00Z'), NOW), /mevcut dönem sonundan/);
    assert.match(extensionError(end('2027-04-01'), new Date('2027-04-01T20:59:59Z'), NOW), /mevcut dönem sonundan/);
    assert.match(extensionError(end('2028-04-10'), null, NOW), /400 gün/);
    assert.equal(extensionError(end('2028-04-03'), null, NOW), null);
  });
  test('hazır süreler mevcut dönem sonundan (yoksa bugünden) sayılır; ay sonu taşmaz', () => {
    assert.equal(presetExtensionDay(null, 1, NOW), '2027-04-01');
    assert.equal(presetExtensionDay(new Date('2027-03-31T20:59:59Z'), 1, NOW), '2027-04-30');
    assert.equal(presetExtensionDay(new Date('2027-02-10T00:00:00Z'), 12, NOW), '2028-03-01'); // geçmiş dönem sonu → bugünden
  });
  test('not: boş → null, en çok 500 karakter, denetim karakteri yok', () => {
    assert.deepEqual(normalizeExtensionNote('  '), { ok: true, value: null });
    assert.deepEqual(normalizeExtensionNote(' Havale 12.03 '), { ok: true, value: 'Havale 12.03' });
    assert.equal(normalizeExtensionNote('x'.repeat(501)).ok, false);
    assert.equal(normalizeExtensionNote('a\u0007b').ok, false);
    assert.deepEqual(normalizeExtensionNote('satır 1\nsatır 2'), { ok: true, value: 'satır 1\nsatır 2' });
  });
  test('(B-3) not: yön denetim karakteri (U+202A–202E, U+2066–2069) reddedilir; olağan metin korunur', () => {
    const bidi = [0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069];
    for (const c of bidi) {
      const r = normalizeExtensionNote(`Havale ${String.fromCodePoint(c)}dekont`);
      assert.equal(r.ok, false, `U+${c.toString(16)}`);
      assert.match(r.error, /yön denetim/);
    }
    // LRM/RLM/ZWJ artık reddedilir (BU-09: U+200B–200F sahibin kararıyla engellendi)
    for (const ok of ['Kadıköy şubesi', 'Havale — 12.03 ₺ 1.500']) {
      assert.equal(normalizeExtensionNote(ok).ok, true, JSON.stringify(ok));
    }
  });
  test('(B-3) veritabanı da aynı aralığı reddeder (PX gövdesi)', () => {
    const px = read('supabase/pending/20270607000001_payment_manual_extension.sql');
    assert.match(px, /v_note ~ '\[\\u202a-\\u202e\\u2066-\\u2069\]'/);
  });
});

describe('BU-04 ödeme modu kartı', () => {
  test('varsayılan: manual, çevrimiçi kapalı; kilit açık olsa bile manual sürücüyle kapalı', async () => {
    const sel = await selectPaymentProvider({ NODE_ENV: 'production' });
    const s = paymentModeSummary(sel, false, undefined);
    assert.equal(s.driver, 'manual');
    assert.equal(s.online, false);
    assert.equal(s.flag, false);
    assert.equal(paymentModeSummary(sel, true, undefined).online, false);
    assert.equal(paymentModeSummary(sel, null, undefined).flag, null);
  });
  test('gerçek sürücü adı istense de sürücü yok: manual + gerekçe; ortam yalnız sandbox / live olarak gösterilir', async () => {
    const sel = await selectPaymentProvider({ NODE_ENV: 'production', PAYMENT_PROVIDER: 'iyzico', IYZICO_SECRET_KEY: 'x'.repeat(18) });
    const s = paymentModeSummary(sel, true, 'sandbox');
    assert.equal(s.driver, 'manual');
    assert.equal(s.requested, 'iyzico');
    assert.match(s.reason, /henüz yok/);
    assert.equal(s.env, 'sandbox');
    assert.equal(paymentModeSummary(sel, true, 'https://gizli').env, null);
    assert.doesNotMatch(JSON.stringify(s), /gizli-deger/);
  });
  test('sahte sürücü sır eksikse: eksik anahtarın yalnız ADI; değer hiçbir alanda yok', async () => {
    const sel = await selectPaymentProvider({ NODE_ENV: 'test', PAYMENT_PROVIDER: 'fake', PAYMENT_FAKE_SECRET: 'kisa' });
    const s = paymentModeSummary(sel, false, undefined);
    assert.equal(s.configured, false);
    assert.deepEqual(s.missing, ['PAYMENT_FAKE_SECRET']);
    assert.doesNotMatch(JSON.stringify(s), /kisa/);
    const ok = await selectPaymentProvider({ NODE_ENV: 'test', PAYMENT_PROVIDER: 'fake', PAYMENT_FAKE_SECRET: 's'.repeat(40) });
    const so = paymentModeSummary(ok, true, undefined);
    assert.equal(so.driver, 'fake');
    assert.equal(so.configured, true);
    assert.equal(so.online, true);
    assert.doesNotMatch(JSON.stringify(so), /s{40}/);
  });
});

describe('BU-05 ödeme olayı süzgeçleri', () => {
  test('izinli değerler alınır', () => {
    const f = parsePaymentFilters({ saglayici: 'manual', tur: 'refund', baslangic: '2027-01-01', bitis: '2027-01-31' });
    assert.equal(f.provider, 'manual');
    assert.equal(f.kind, 'refund');
    assert.equal(f.from, '2027-01-01T00:00:00+03:00');
    assert.equal(f.to, '2027-01-31T23:59:59.999+03:00');
  });
  test('bilinmeyen / zararlı değer yok sayılır; dizi parametrede ilki', () => {
    const f = parsePaymentFilters({ saglayici: 'x;drop', tur: 'hepsi', baslangic: '2027-13-40', bitis: ['2027-02-01', '2027-03-01'] });
    assert.deepEqual([f.provider, f.kind, f.from], [null, null, null]);
    assert.equal(f.to, '2027-02-01T23:59:59.999+03:00');
    assert.deepEqual(parsePaymentFilters({}), { provider: null, kind: null, from: null, to: null });
  });
  test('her olay türünün Türkçe etiketi var; eski (türsüz) satır durumdan etiketlenir', () => {
    for (const k of PAYMENT_EVENT_KINDS) assert.ok(PAYMENT_KIND_LABELS[k]?.label, k);
    assert.equal(eventLabel({ kind: null, status: 'succeeded' }).label, 'Ödeme alındı');
    assert.equal(eventLabel({ kind: 'subscription_cancelled', status: 'cancelled' }).label, 'Abonelik iptali');
  });
  test('BU-10 elle uzatma "Ödeme alındı" görünmez; gerçek ödeme (elle girilen dahil) aynı kalır', () => {
    // platform_extend_subscription kaydı: sağlayıcı manual, kimlik manual-ext-…, tür payment_succeeded (geçmiş kayıtlar da böyle)
    const ext = { kind: 'payment_succeeded', status: 'succeeded', provider: 'manual', provider_event_id: 'manual-ext-0b9f3c1e' };
    assert.deepEqual(eventLabel(ext), { label: 'Dönem uzatıldı', tone: 'info' });
    assert.equal(eventLabel({ ...ext, provider_event_id: 'havale-2027-001' }).label, 'Ödeme alındı');
    assert.equal(eventLabel({ ...ext, provider: 'iyzico', provider_event_id: 'evt_1' }).label, 'Ödeme alındı');
    assert.equal(eventLabel({ ...ext, provider: 'iyzico' }).label, 'Ödeme alındı', 'başka sağlayıcının aynı önekli kimliği uzatma sayılmaz');
    // Üç ödeme listesi de geçerli türü ve tutarı okur (sütun yokken düşmeyen sorgu + düzeltmeler); konsolun "Ödeme alındı" süzgeci yalnız
    // geçerli türü havale olan uzatmayı getirir
    for (const f of ['src/app/admin/(panel)/abonelik/page.tsx', 'src/components/platform/org-payments.tsx', 'src/app/platform/(konsol)/odemeler/page.tsx']) {
      assert.match(read(f), /\.from\('subscription_payment_events'\)\s+\.select\('\*'\)/, f);
      assert.match(read(f), f.includes('abonelik') ? /officePayments\(/ : /withExtensionPayments\(/, f);
    }
    const list = read('src/app/platform/(konsol)/odemeler/page.tsx');
    assert.match(list, /if \(paidOnly\) q = q\.or\(NOT_MANUAL_EXTENSION\)/);
    assert.match(list, /rpc\('extension_payments'\)\.eq\('extension_type', 'bank_transfer'\)/);
    // Ofis sayfası düzeltmenin ayrıntısını istemez
    assert.doesNotMatch(read('src/app/admin/(panel)/abonelik/page.tsx'), /platform_extension_history|subscription_extension_corrections|document_no|corrections/);
  });
});

describe('BU-06 paket karşılaştırma', () => {
  const plans = [
    { id: 'baslangic', name: 'Başlangıç', price_monthly: null, currency: 'TRY', max_users: 2, max_properties: 50, max_storage_mb: 1024, sort_order: 1 },
    { id: 'kurumsal', name: 'Kurumsal', price_monthly: 1499.9, currency: 'TRY', max_users: null, max_properties: null, max_storage_mb: null, sort_order: 2 },
  ];
  test('fiyat boşsa "Teklif alın"; doluysa biçimli fiyat; sınırsız kota', () => {
    const rows = comparePlans(plans, [], 'kurumsal');
    assert.equal(rows[0].price, 'Teklif alın');
    assert.match(rows[1].price, /1\.499,90/);
    assert.equal(rows[1].current, true);
    assert.equal(rows[1].quotas.users, 'Sınırsız');
    assert.equal(rows[0].quotas.users, '2');
  });
  test('özellik adları katalogdan; bilinmeyen anahtar ve iç işaret (org.demo) gösterilmez', () => {
    const rows = comparePlans(plans, [
      { plan_id: 'kurumsal', feature_key: 'crm.tasks' },
      { plan_id: 'kurumsal', feature_key: 'gizli.anahtar' },
      { plan_id: 'kurumsal', feature_key: 'org.demo' },
      { plan_id: 'kurumsal', feature_key: 'org.site_only' },
    ], null);
    assert.deepEqual(rows[1].features, ['Görev ve hatırlatma yönetimi']);
    assert.deepEqual(rows[0].features, []);
  });
});

describe('BU-07 yüzey kuralları', () => {
  const page = read('src/app/admin/(panel)/abonelik/page.tsx');
  const actions = read('src/app/actions/billing.ts');
  test('/admin/abonelik yalnız billing.manage; çevrimiçi ödeme kapalı metni', () => {
    assert.match(page, /requirePagePermission\('billing\.manage'\)/);
    assert.match(page, /Çevrimiçi ödeme alınmıyor — iletişime geçin/);
    assert.match(page, /Teklif alın|comparePlans/);
  });
  test('fatura eylemleri billing.manage ister; kurum kimliği oturumdan (girdiden değil)', () => {
    for (const fn of ['saveBillingProfile', 'deleteBillingProfile']) {
      const body = actions.slice(actions.indexOf(`export async function ${fn}`));
      assert.match(body.slice(0, body.indexOf('\n}\n')), /requirePermission\('billing\.manage'\)/, fn);
    }
    assert.doesNotMatch(actions, /organization_id:\s*(raw|input)\./);
    assert.match(actions, /organization_id: ctx\.org\.id/);
  });
  test('dönem uzatma yalnız süper yönetici ve aal2; olay kimliği istemciden gelmez', () => {
    const body = actions.slice(actions.indexOf('export async function extendSubscription'));
    const fn = body.slice(0, body.indexOf('\n}\n'));
    assert.match(fn, /requireSuperAdmin\(\)/);
    assert.match(fn, /mfa\.aal !== 'aal2'/);
    assert.match(fn, /session\.supabase\.rpc\('platform_extend_subscription_typed'/, 'uzatma kişinin kendi oturumuyla');
    assert.doesNotMatch(fn, /p_event_id|platform_apply_payment_event/);
  });
  test('çevrimiçi ödeme kilidi arayüzden değiştirilemez (salt gösterim)', () => {
    for (const f of ['src/app/actions/billing.ts', 'src/app/actions/platform.ts', 'src/app/platform/(konsol)/odemeler/page.tsx', 'src/components/platform/payment-panels.tsx']) {
      assert.doesNotMatch(read(f), /accept_online_payments['"]?\s*:\s*(true|!)|update\(\{[^}]*accept_online_payments/, f);
    }
  });
  test('ödeme modu kartı ortam değişkeni DEĞERİ basmaz', () => {
    const src = read('src/components/platform/payment-panels.tsx') + read('src/app/platform/(konsol)/odemeler/page.tsx');
    assert.doesNotMatch(src, /process\.env\.(IYZICO|PAYMENT_FAKE_SECRET|SUPABASE_SERVICE)/);
  });
  test('panel düzeni ve tasarım dosyaları bu sayfalara bağlanmadı (layout / nav / panel.css değişmedi)', () => {
    assert.doesNotMatch(read('src/app/admin/(panel)/layout.tsx'), /\/admin\/abonelik/);
    assert.doesNotMatch(read('src/components/admin/nav-config.ts'), /\/admin\/abonelik/);
    assert.match(read('src/app/admin/(panel)/ayarlar/page.tsx'), /href="\/admin\/abonelik"/);
  });
});

describe('BU-08 (B-4) fatura bilgisi ilk kaydı yarışı', () => {
  const calls = [];
  const fake = (insertResults, updateResults) => {
    calls.length = 0;
    return {
      insert: async () => { calls.push('insert'); return insertResults.shift() ?? { error: null }; },
      update: async () => { calls.push('update'); return updateResults.shift() ?? { error: null }; },
    };
  };
  test('kayıt varsa yalnız güncelleme', async () => {
    assert.deepEqual(await writeBillingProfile(true, fake([], [])), { error: null });
    assert.deepEqual(calls, ['update']);
  });
  test('kayıt yoksa ekleme; başarılıysa güncelleme yok', async () => {
    assert.deepEqual(await writeBillingProfile(false, fake([{ error: null }], [])), { error: null });
    assert.deepEqual(calls, ['insert']);
  });
  test('eşzamanlı ilk kayıt (23505) → bir kez güncellemeyle yeniden dener', async () => {
    assert.deepEqual(await writeBillingProfile(false, fake([{ error: { code: '23505', message: 'duplicate key' } }], [{ error: null }])), { error: null });
    assert.deepEqual(calls, ['insert', 'update']);
  });
  test('yeniden deneme yalnız bir kez; güncelleme hatası ve 23505 dışı hata aynen döner', async () => {
    const upd = { error: { code: '42501', message: 'forbidden' } };
    assert.deepEqual(await writeBillingProfile(false, fake([{ error: { code: '23505' } }], [upd])), upd);
    assert.deepEqual(calls, ['insert', 'update']);
    const other = { error: { code: '23514', message: 'check' } };
    assert.deepEqual(await writeBillingProfile(false, fake([other], [])), other);
    assert.deepEqual(calls, ['insert']);
  });
  test('saveBillingProfile ortak yazıcıyı kullanır (yarışta 23505 kullanıcıya hata olarak dönmez)', () => {
    const actions = read('src/app/actions/billing.ts');
    const body = actions.slice(actions.indexOf('export async function saveBillingProfile'));
    const fn = body.slice(0, body.indexOf('\n}\n'));
    assert.match(fn, /writeBillingProfile\(/);
    assert.match(fn, /organization_id: ctx\.org\.id/);
  });
});

describe('BU-09 PX düzeltmesi', () => {
  const NOW = new Date('2027-03-01T09:00:00Z');
  test('not: yeni görünmez karakterler reddedilir (içte ve uçta); LF ve sekme kabul', () => {
    const bad = [0x80, 0x85, 0x9f, 0x200b, 0x200c, 0x200d, 0x200e, 0x200f, 0x061c, 0x2028, 0x2029, 0xfeff];
    for (const c of bad) {
      const ch = String.fromCodePoint(c);
      for (const v of [`Havale${ch}dekont`, `${ch}Havale`, `Havale${ch}`]) {
        const r = normalizeExtensionNote(v);
        assert.equal(r.ok, false, `U+${c.toString(16)} ${JSON.stringify(v)}`);
        assert.match(r.error, /görünmez/);
      }
    }
    assert.deepEqual(normalizeExtensionNote('Havale\tdekont\nikinci'), { ok: true, value: 'Havale\tdekont\nikinci' });
  });
  test('veritabanı gövdesi aynı aralığı reddeder', () => {
    const px = read('supabase/pending/20270607000001_payment_manual_extension.sql');
    assert.match(px, /v_note ~ '\[\\u0080-\\u009f\\u00ad\\u061c\\u115f\\u1160\\u180e\\u200b-\\u200f\\u2028\\u2029\\u2060-\\u2064\\u206a-\\u206f\\u3164\\ufe00-\\ufe0f\\ufeff\\ufff9-\\ufffb\\U000e0000-\\U000e007f\]'/);
  });
  test('geçmiş tarihli iptal kaydı ödeme olaylarından çıkarılır (PP kuralı)', () => {
    const f = manualExt.pastCancellation;
    assert.equal(typeof f, 'function');
    const ev = (kind, occurred, created, sub = 's1', applied = true) => ({ subscription_id: sub, kind, occurred_at: occurred, created_at: created, applied });
    assert.equal(f([], NOW), null);
    // Uygulanmış iptal, geçmişte → uyarı
    assert.equal(f([ev('subscription_cancelled', '2027-02-20T00:00:00Z', '2027-02-20T00:00:01Z')], NOW)?.toISOString(), '2027-02-20T00:00:00.000Z');
    // Gelecek tarihli iptal: uzatma kaldırmaz → uyarı yok
    assert.equal(f([ev('subscription_cancelled', '2027-03-20T00:00:00Z', '2027-02-20T00:00:01Z')], NOW), null);
    // Uygulanmamış iptal yok sayılır
    assert.equal(f([ev('subscription_cancelled', '2027-02-20T00:00:00Z', '2027-02-20T00:00:01Z', 's1', false)], NOW), null);
    // Sonraki başarılı ödeme iptali kaldırdı (iptal <= ödeme zamanı)
    assert.equal(f([ev('subscription_cancelled', '2027-02-10T00:00:00Z', '2027-02-10T00:00:01Z'), ev('payment_succeeded', '2027-02-15T00:00:00Z', '2027-02-15T00:00:01Z')], NOW), null);
    // Ödeme iptalden önce olmuş (sırasız): iptal korunur
    assert.equal(f([ev('subscription_cancelled', '2027-02-10T00:00:00Z', '2027-02-10T00:00:01Z'), ev('payment_succeeded', '2027-02-05T00:00:00Z', '2027-02-15T00:00:01Z')], NOW)?.toISOString(), '2027-02-10T00:00:00.000Z');
    // Eski aboneliğin iptali, yeni aboneliğin olaylarından sonra sayılmaz
    assert.equal(f([ev('subscription_cancelled', '2027-02-10T00:00:00Z', '2027-02-10T00:00:01Z', 'eski'), ev('payment_succeeded', '2027-02-12T00:00:00Z', '2027-02-12T00:00:01Z', 'yeni')], NOW), null);
  });
  test('uzatma sonrası durum: gecikme sürüyorsa açıkça söylenir', () => {
    assert.equal(manualExt.extensionSuccessMessage('active'), 'Dönem uzatıldı.');
    assert.equal(manualExt.extensionSuccessMessage(undefined), 'Dönem uzatıldı.');
    assert.match(manualExt.extensionSuccessMessage('past_due'), /^Dönem uzatıldı; abonelik hâlâ gecikmede görünüyor/);
  });
  test('eylem: org_not_active hata metni, dönüşte durum, gecikme bildirimi', () => {
    const actions = read('src/app/actions/billing.ts');
    // Hata fırlatmadan dönen ret sonucu izin listesiyle (extensionOutcome) Türkçe hataya çevrilir (D-2)
    assert.match(actions, /EXTEND_ERRORS\[outcome\.code\]/);
    assert.match(actions, /org_not_active: 'Askıdaki/);
    assert.match(actions, /extensionSuccessMessage\(/);
    assert.match(actions, /status/);
  });
  test('form: geçmiş tarihli iptal kaydı için açık uyarı; panel veriyi mevcut olay okumasından verir', () => {
    const form = read('src/components/platform/extension-form.tsx');
    assert.match(form, /tarihli iptal kaydı var; uzatma bu kaydı kaldırır/);
    assert.match(form, /role="alert"/);
    assert.match(form, /past_due/);
    const panel = read('src/components/platform/org-payments.tsx');
    assert.match(panel, /pastCancellation\(/);
    assert.doesNotMatch(panel, /from\('subscriptions'\)|createServiceClient|SERVICE_ROLE/);
  });
  test('veritabanı: askıdaki ofis reddi, denetimde iptal ve durum alanları, dönüşte durum', () => {
    const px = read('supabase/pending/20270607000001_payment_manual_extension.sql');
    // Ret KALICI denetime yazılır: hata fırlatılmaz (raise aynı işlemdeki denetim satırını geri alırdı), sonuç döner
    assert.doesNotMatch(px, /raise exception 'org_not_active'/);
    assert.match(px, /'subscription\.extension_rejected'/);
    assert.match(px, /return jsonb_build_object\('result', 'org_not_active'/);
    // Sıra (gövdede): yetki → … → kilit → org_not_active (D-1: durum kilitten sonra for share ile; ayrıntı aşağıdaki sıra testinde)
    const fn = px.slice(px.indexOf('create or replace function public.platform_extend_subscription'));
    assert.ok(fn.indexOf("'forbidden'") > 0 && fn.indexOf("'forbidden'") < fn.indexOf('pg_advisory_xact_lock') && fn.indexOf('pg_advisory_xact_lock') < fn.indexOf("'org_not_active'"));
    // Ret denetimi not METNİNİ yazmaz (yalnız varlığı)
    const rej = fn.slice(fn.indexOf("'subscription.extension_rejected'"), fn.indexOf("return jsonb_build_object('result', 'org_not_active'"));
    assert.doesNotMatch(rej, /v_note[^ ]* *[,)]\s*$|'note',/m);
    assert.match(rej, /'has_note', v_note is not null/);
    for (const k of ["'cancelled_at_from'", "'cancelled_at_to'", "'status_to'", "'status_from'", "'period_end_from'", "'period_end_to'"]) assert.ok(px.includes(k), k);
    assert.match(px, /'status', v_after\.status/);
    assert.match(read('supabase/ops/payment_extension/README.md'), /org_not_active/);
  });
  test('PP (canlıdaki platform_apply_payment_event) gövde özeti değişmedi', () => {
    const pp = read('supabase/pending/20270531000001_payment_provider.sql');
    const src = pp.slice(pp.indexOf('create or replace function public.platform_apply_payment_event')).match(/as \$\$([\s\S]*?)\$\$;/)[1];
    assert.equal(createHash('md5').update(src.replace(/\s+/g, ' ').trim()).digest('hex'), '12150da0406bdfc43cae7cd1455cc10f');
  });
  test('runbook 03: başka imzalı fonksiyonda DUR; son kontrol gövde özetini doğrular (01/04 ile aynı)', () => {
    const pending = read('supabase/pending/20270607000001_payment_manual_extension.sql');
    const from = pending.indexOf('create or replace function public.platform_extend_subscription');
    const hash = createHash('md5').update(pending.slice(from).match(/as \$\$([\s\S]*?)\$\$;/)[1].replace(/\s+/g, ' ').trim()).digest('hex');
    const apply = read('supabase/ops/payment_extension/03_apply.sql');
    const koruma = apply.slice(apply.indexOf('$koruma$'), apply.lastIndexOf('$koruma$'));
    assert.match(koruma, /proname = 'platform_extend_subscription'/);
    assert.match(koruma, /raise exception 'DUR: farklı imzalı/);
    const kontrol = apply.slice(apply.indexOf('$kontrol$'), apply.lastIndexOf('$kontrol$'));
    assert.ok(kontrol.includes(`'${hash}'`), '03 son kontrol özeti');
    assert.ok(read('supabase/ops/payment_extension/04_postflight.sql').includes(`'${hash}'`), '04 özeti');
  });
  test('(D-3) ek görünmez karakterler istemcide reddedilir (DB ile aynı küme)', () => {
    const bad = [0xad, 0x180e, 0x2060, 0x2061, 0x2062, 0x2063, 0x2064, 0x206a, 0x206b, 0x206f, 0x3164, 0x115f, 0x1160, 0xfff9, 0xfffa, 0xfffb, 0xfe00, 0xfe0f, 0xe0000, 0xe0041, 0xe007f];
    for (const c of bad) {
      const r = normalizeExtensionNote(`Havale${String.fromCodePoint(c)}dekont`);
      assert.equal(r.ok, false, `U+${c.toString(16)}`);
    }
    // Sınır dışı komşular kabul: U+00AC, U+2065 değil (atanmamış) — yalnız görünür komşular denenir
    for (const ok of ['Havale ¬ dekont', 'Havale ← dekont', 'Ödeme 😀']) assert.equal(normalizeExtensionNote(ok).ok, true, ok);
  });
  test('(D-2) eylem sonucu izin listesi: yalnız applied başarıdır; org_not_active özel metin; bilinmeyen/null hata', () => {
    const f = manualExt.extensionOutcome;
    assert.equal(typeof f, 'function');
    assert.deepEqual(f({ result: 'applied', period_end: '2027-04-01T20:59:59Z', status: 'active' }), { ok: true, periodEnd: '2027-04-01T20:59:59Z', status: 'active' });
    assert.deepEqual(f({ result: 'org_not_active', org_status: 'suspended' }), { ok: false, code: 'org_not_active' });
    for (const bad of [null, undefined, {}, { result: null }, { result: 'duplicate' }, { result: 'no_extension' }, 'applied', { result: 'APPLIED' }]) {
      assert.deepEqual(f(bad), { ok: false, code: 'extension_not_applied' }, JSON.stringify(bad));
    }
    const actions = read('src/app/actions/billing.ts');
    const body = actions.slice(actions.indexOf('export async function extendSubscription'));
    const fn = body.slice(0, body.indexOf('\n}\n'));
    assert.match(fn, /extensionOutcome\(data\)/);
    // Sonuç denetimi önbellek tazelemeden ve başarı dönüşünden ÖNCE
    assert.ok(fn.indexOf('extensionOutcome(data)') < fn.indexOf('refreshPublicSite('), 'izin listesi önbellek yenilemeden önce');
    assert.ok(fn.indexOf('extensionOutcome(data)') < fn.indexOf('revalidatePath('), 'izin listesi revalidatePath öncesi');
    assert.doesNotMatch(fn, /result === 'org_not_active'/, 'tek tek ret yerine izin listesi');
  });
  test('(D-1, D-4) gövde sırası: yetki → not_found → dönem sonu / not → kilit → ofis durumu (for share) → abonelik', () => {
    const px = read('supabase/pending/20270607000001_payment_manual_extension.sql');
    const fn = px.slice(px.indexOf('create or replace function public.platform_extend_subscription'));
    const order = ["'forbidden'", "'not_found'", "'invalid_period_end'", "'invalid_note'", 'pg_advisory_xact_lock', 'for share;', "'org_not_active'", 'from public.subscriptions s'];
    const idx = order.map((k) => fn.indexOf(k));
    for (let i = 0; i < idx.length; i++) assert.ok(idx[i] > 0, order[i]);
    for (let i = 1; i < idx.length; i++) assert.ok(idx[i - 1] < idx[i], `${order[i - 1]} → ${order[i]}`);
    assert.match(fn, /select o\.status into v_org_status from public\.organizations o where o\.id = p_org for share;/);
  });
});

