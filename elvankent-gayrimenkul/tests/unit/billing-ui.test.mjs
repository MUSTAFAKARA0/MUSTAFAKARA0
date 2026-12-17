/**
 * P6-2 · Ödeme arayüzü (konsol + ofis /admin/abonelik) saf yardımcıları ve yüzey kuralları. Veritabanı davranışı
 * tests/security/payment-extension.test.mjs (PX-xx) ile, ekranlar tests/e2e/billing-pages.spec.ts ile sınanır.
 *
 *   BU-01  fatura bilgisi şeması (zod): VKN 10 hane, TCKN 11 hane + sağlama (yalnız biçim), KVKK en az alan, temizleme
 *   BU-02  TCKN maskeli gösterilir; boş vergi numarası yalnız aynı türdeki kayıtlı numarayı korur
 *   BU-03  elle uzatma günü → İstanbul gün sonu; yalnız ileri tarih, en çok 400 gün; hazır süreler; not sınırı;
 *          (B-3) notta yön denetim karakteri (U+202A–202E, U+2066–2069) reddedilir
 *   BU-04  ödeme modu kartı: yalnız ad (değer asla), sürücü / yapılandırma / kilit; açma düğmesi yok
 *   BU-05  /platform/odemeler süzgeçleri: yalnız izinli değerler; bilinmeyen değer yok sayılır
 *   BU-06  paket karşılaştırma: fiyat yoksa "Teklif alın"; özellik adları katalogdan; bilinmeyen anahtar gösterilmez
 *   BU-07  yüzey kuralları: sayfa ve eylemler doğru yetkiyle korunur; kurum kimliği oturumdan; kilit arayüzden açılamaz;
 *          panel düzeni ve tasarım dosyalarına dokunulmaz
 *   BU-08  (B-4) fatura bilgisi ilk kaydı: eşzamanlı ilk kayıtta 23505 gelirse bir kez güncellemeyle yeniden denenir
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { billingProfileSchema, isValidTckn, isValidVkn, maskTaxNumber, resolveTaxNumber } from '@/modules/billing/billing-profile';
import { writeBillingProfile } from '@/modules/billing/billing-profile-write';
import { extensionEndFromDay, extensionError, MAX_EXTENSION_DAYS, normalizeExtensionNote, presetExtensionDay } from '@/modules/billing/manual-extension';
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
  test('(B-3) not: yön denetim karakteri (U+202A–202E, U+2066–2069) reddedilir; LRM/RLM ve ZWJ korunur', () => {
    const bidi = [0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069];
    for (const c of bidi) {
      const r = normalizeExtensionNote(`Havale ${String.fromCodePoint(c)}dekont`);
      assert.equal(r.ok, false, `U+${c.toString(16)}`);
      assert.match(r.error, /yön denetim/);
    }
    for (const ok of ['a\u200eb', 'a\u200fb', 'a\u200db', 'Kadıköy şubesi']) {
      assert.equal(normalizeExtensionNote(ok).ok, true, JSON.stringify(ok));
    }
  });
  test('(B-3) veritabanı da aynı aralığı reddeder (PX gövdesi)', () => {
    const px = read('supabase/pending/20270426000001_payment_manual_extension.sql');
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
    const sel = await selectPaymentProvider({ NODE_ENV: 'production', PAYMENT_PROVIDER: 'iyzico', IYZICO_SECRET_KEY: 'gizli-deger-123456' });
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
    assert.match(fn, /rpc\('platform_extend_subscription'/);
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
