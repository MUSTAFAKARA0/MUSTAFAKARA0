/**
 * Elle dönem uzatmanın türü ("ücretsiz" / "havaleyle ödendi") ve havalenin ödeme bilgisi: zorunlu alanlar, Türkçe tutar, kişisel numara
 * reddi, geçerli değer. Veritabanı: tests/security/extension-type.test.mjs · ekran: tests/e2e/billing-pages.spec.ts PAY-1, PAY-4, PAY-5 ·
 * silme: tests/security/ofis-teslim.test.mjs
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { accountNumberIn, groupExtensionHistory, normalizeCorrectionReason, normalizeDocumentNo, paidOnError, parseExtensionPayment, parseTurkishAmount } from '@/modules/billing/extension-payment';
import { officePayments, withExtensionPayments } from '@/modules/billing/extension-payments-read';
import { EXTENSION_TYPES, parseExtensionType } from '@/modules/billing/manual-extension';
import { eventLabel } from '@/modules/billing/payment-admin';
import { extensionTypeAvailable } from '@/modules/billing/rpc-probe';
import { PLATFORM_ISLEMLERI } from '../../scripts/ofis-ortak.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const ORG = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2027-03-10T09:00:00Z');
const HAVALE = { type: 'bank_transfer', amount: '1.250,50', paidOn: '2027-03-09', documentNo: '' };
const kod = (girdi) => {
  const r = parseExtensionPayment(girdi, NOW);
  return r.ok ? r.value : r.code;
};

/** Eylem fonksiyonunun kaynağı */
const eylem = (ad) => {
  const actions = read('src/app/actions/billing.ts');
  const body = actions.slice(actions.indexOf(`export async function ${ad}`));
  return body.slice(0, body.indexOf('\n}\n'));
};

describe('UT-U seçim ve zorunlu alanlar', () => {
  test('UT-U1 yalnız iki değer kabul edilir; seçilmemiş ya da tanınmayan değer null', () => {
    assert.deepEqual([...EXTENSION_TYPES], ['free', 'bank_transfer']);
    for (const v of EXTENSION_TYPES) assert.equal(parseExtensionType(v), v);
    for (const v of [undefined, null, '', ' free', 'FREE', 'cash', 0, true, ['free'], { toString: () => 'free' }]) assert.equal(parseExtensionType(v), null, String(v));
  });

  test('UT-U2 havalede tutar ve ödeme tarihi zorunlu, numara isteğe bağlı', () => {
    assert.deepEqual(kod(HAVALE), { type: 'bank_transfer', amount: '1250.50', paidOn: '2027-03-09', documentNo: null });
    assert.deepEqual(kod({ ...HAVALE, documentNo: ' DK-2027/15.a ' }).documentNo, 'DK-2027/15.a');
    for (const bos of [undefined, null, '', '   ']) {
      assert.equal(kod({ ...HAVALE, amount: bos }), 'amount_required');
      assert.equal(kod({ ...HAVALE, paidOn: bos }), 'paid_on_required');
      assert.equal(kod({ ...HAVALE, documentNo: bos }).documentNo, null);
    }
    // İstemci dışından gelen beklenmedik biçimler
    for (const g of [null, undefined, 'bank_transfer', ['bank_transfer'], { ...HAVALE, type: null }, { ...HAVALE, type: 'cash' }]) assert.equal(kod(g), 'extension_type_required');
    for (const v of [1250, {}, ['1'], true]) assert.equal(kod({ ...HAVALE, amount: v }), 'invalid_amount');
    for (const v of [20270309, {}, true]) assert.equal(kod({ ...HAVALE, paidOn: v }), 'invalid_paid_on');
    for (const v of [12, {}, true]) assert.equal(kod({ ...HAVALE, documentNo: v }), 'invalid_document_no');
  });

  test('UT-U3 ücretsizde ödeme bilgisi gönderilirse reddedilir', () => {
    assert.deepEqual(kod({ type: 'free' }), { type: 'free', amount: null, paidOn: null, documentNo: null });
    assert.deepEqual(kod({ type: 'free', amount: '', paidOn: '', documentNo: ' ' }), { type: 'free', amount: null, paidOn: null, documentNo: null });
    for (const ek of [{ amount: '0' }, { amount: 0 }, { paidOn: '2027-03-09' }, { documentNo: 'A1' }]) assert.equal(kod({ type: 'free', ...ek }), 'free_with_payment');
  });

  test('UT-U4 Türkçe tutar: nokta binlik, virgül kuruş; belirsiz ve sınır dışı yazım reddedilir', () => {
    const tamam = { '1.250,50': '1250.50', '1250,5': '1250.50', '1250': '1250.00', '1.250': '1250.00', '0,01': '0.01', '1.000.000': '1000000.00', '1.000.000,00': '1000000.00', ' 12.345,67 ': '12345.67', '1.250,50 TL': '1250.50', '₺1.250': '1250.00' };
    for (const [yazi, deger] of Object.entries(tamam)) assert.deepEqual(parseTurkishAmount(yazi), { ok: true, value: deger }, yazi);
    for (const yazi of ['1250.50', '12.50', '1,250.50', '1.25', '1.2500', '12,345', '1,', ',50', '-5', '+5', '1e3', 'bin', '1 250', '0.250', 'NaN', '٥']) {
      const r = parseTurkishAmount(yazi);
      assert.equal(r.ok, false, yazi);
      assert.match(r.error, /1\.250,50/, yazi);
    }
    for (const yazi of ['0', '0,00', '1.000.000,01', '99999999999999999999']) {
      const r = parseTurkishAmount(yazi);
      assert.equal(r.ok, false, yazi);
      assert.match(r.error, /1\.000\.000,00/, yazi);
    }
  });

  test('UT-U5 ödeme tarihi Türkiye gününe göre gelecekte olamaz', () => {
    // 21.30 UTC = ertesi gün 00.30 (İstanbul)
    const gece = new Date('2027-03-09T21:30:00Z');
    assert.equal(paidOnError('2027-03-10', gece), null);
    assert.match(paidOnError('2027-03-11', gece), /ileri/);
    assert.match(paidOnError('2027-03-10', new Date('2027-03-09T20:30:00Z')), /ileri/);
    for (const v of ['2027-02-30', '10.03.2027', '2027-3-1', '0202-01-01', '2019-12-31']) assert.ok(paidOnError(v, NOW), v);
    assert.equal(paidOnError('2020-01-01', NOW), null);
  });

  test('UT-U6 IBAN ve kart numarası belge numarası olarak reddedilir, nedeni söylenir; e-Fatura numarası kabul edilir', () => {
    for (const v of ['TR330006100519786457841326', 'tr33 0006 1005 1978 6457 8413 26', 'TR33-0006-1005-1978-6457-8413-26', '330006100519786457841326', 'NoTR330006100519786457841326']) {
      const r = normalizeDocumentNo(v);
      assert.equal(r.code, 'document_no_personal', v);
      assert.match(r.error, /IBAN/, v);
    }
    for (const v of ['4111111111111111', '4111-1111-1111-1111', '4111 1111 1111 1111', '4111.1111.1111.1111', '378282246310005', 'K4111111111111111']) {
      const r = normalizeDocumentNo(v);
      assert.equal(r.code, 'document_no_personal', v);
      assert.match(r.error, /kart/, v);
    }
    // Son 13 hanesi Luhn'a uyan e-Fatura numarası da geçerlidir
    for (const v of ['ABC2027000000001', 'ABC2027000000008', 'KRY-2027-000000008', '4111111111111112', '0123456789', 'Ş-1/2.3']) assert.deepEqual(normalizeDocumentNo(v), { ok: true, value: v }, v);
    for (const v of ['A B', 'A_1', 'a@b', '<b>', 'x'.repeat(41), 'A\u200b1']) assert.equal(normalizeDocumentNo(v).code, 'invalid_document_no', v);
  });

  test('UT-U7 düzeltme nedeni zorunlu, kısa ve tek satır; IBAN ve kart numarası içeremez, tarih ve tutar içerebilir', () => {
    assert.deepEqual(normalizeCorrectionReason('  Tutar yanlış girildi '), { ok: true, value: 'Tutar yanlış girildi' });
    assert.equal(normalizeCorrectionReason('12.05.2026 yerine 13.05.2026, 1.250,50 TL').ok, true);
    for (const v of [undefined, null, '', '  ', 'ab', 'x'.repeat(201), 'iki\nsatır', 'gizli\u202eyazı', 5]) assert.equal(normalizeCorrectionReason(v).code, 'invalid_reason', String(v));
    for (const v of ['gönderen TR33 0006 1005 1978 6457 8413 26', 'kart 4111 1111 1111 1111']) assert.equal(normalizeCorrectionReason(v).code, 'reason_personal', v);
    assert.equal(accountNumberIn('düz yazı 2027'), null);
  });
});

describe('UT-U eylem ve ekran', () => {
  test('UT-U8 ödeme bilgisi uzatmadan önce denetlenir; türsüz eski fonksiyona düşen yol ve ikinci adım yok', () => {
    const fn = eylem('extendSubscription');
    assert.ok(fn.indexOf('parseExtensionPayment(') > 0 && fn.indexOf('parseExtensionPayment(') < fn.indexOf("rpc('platform_extend_subscription_typed'"), 'denetim önce');
    const actions = read('src/app/actions/billing.ts');
    assert.doesNotMatch(actions, /rpc\('platform_extend_subscription'/);
    assert.doesNotMatch(actions, /logSecurityEvent/);
    assert.match(fn, /PGRST202[^]*?extension_unavailable/);
    assert.ok(!existsSync(new URL('../../src/modules/billing/extension-apply.ts', import.meta.url)));
    assert.match(read('src/components/platform/extension-form.tsx'), /type: null/, 'önceden seçili tür yok');
  });

  test('UT-U9 düzeltme eylemi yalnız iki adımlı süper yöneticiye açık ve yalnız veritabanı fonksiyonunu çağırır', () => {
    const fn = eylem('correctExtension');
    assert.match(fn, /requireSuperAdmin\(\)/);
    assert.match(fn, /mfa\.aal !== 'aal2'/);
    assert.match(fn, /rpc\('platform_correct_extension'/);
    assert.doesNotMatch(fn, /\.from\(|refreshPublicSite/, 'satıra dokunmaz, dönemi değiştirmez');
  });

  test('UT-U10 kayıt yeri yoksa uzatma kapalı gösterilir ve nedeni yazılır', () => {
    const panel = read('src/components/platform/org-payments.tsx');
    assert.match(panel, /!extensionTypeReady \? \([^]*?data-testid="extension-type-unavailable"[^]*?\) : \(\s*<ExtensionForm/);
  });

  test('UT-U11 yoklama salt okunur (GET) ve geçersiz türle yapılır', async () => {
    const seen = [];
    const client = (code) => ({ rpc: async (...a) => (seen.push(a), { error: { code } }) });
    assert.equal(await extensionTypeAvailable(client('PGRST202')), false);
    assert.equal(await extensionTypeAvailable(client('42501')), true);
    const [fn, args, options] = seen[0];
    assert.equal(fn, 'platform_extend_subscription_typed');
    assert.equal(parseExtensionType(args.p_type), null);
    assert.deepEqual(options, { get: true });
  });
});

describe('UT-U ödeme geçmişi', () => {
  const ext = { kind: 'payment_succeeded', status: 'succeeded', provider: 'manual', provider_event_id: 'manual-ext-1', organization_id: ORG, created_at: '2027-03-01T00:00:00Z' };
  const satir = (id, alan = {}) => ({ ...ext, id, amount: null, currency: null, ...alan });
  function istemci(varsayilan, yanitlar = {}) {
    const calls = [];
    const q = (ad, args) => {
      const yanit = yanitlar[ad] ?? varsayilan;
      const c = { ad, args, suzgec: [] };
      calls.push(c);
      const zincir = { eq: (...a) => (c.suzgec.push(['eq', ...a]), zincir), gte: (...a) => (c.suzgec.push(['gte', ...a]), zincir), then: (f, r) => Promise.resolve(yanit).then(f, r) };
      return zincir;
    };
    return { calls, rpc: q };
  }

  test('UT-U12 tür etiketi; türü seçilmemiş eski uzatma için iddia yok', () => {
    assert.deepEqual(eventLabel({ ...ext, extension_type: 'free' }), { label: 'Ücretsiz uzatma', tone: 'info' });
    assert.deepEqual(eventLabel({ ...ext, extension_type: 'bank_transfer' }), { label: 'Havaleyle ödendi', tone: 'success' });
    for (const t of [null, undefined, 'baska']) assert.equal(eventLabel({ ...ext, extension_type: t }).label, 'Dönem uzatıldı');
  });

  test('UT-U13 geçerli değer son düzeltmedir; okunamazsa özgün değer doğruymuş gibi gösterilmez', async () => {
    const gecerli = { id: 'a', extension_type: 'bank_transfer', amount: 1250.5, currency: 'TRY', paid_on: '2027-02-28', corrections: 2 };
    const c = istemci({ data: [gecerli], error: null }, { extension_refunds: { data: null, error: { code: 'PGRST202' } } });
    const r = await withExtensionPayments(c, [satir('a', { extension_type: 'free' }), satir('b')], ORG);
    assert.equal(r.failed, false);
    assert.deepEqual(r.rows[0], { ...satir('a'), ...gecerli, refunded: 0 });
    assert.deepEqual(r.rows[1], { ...satir('b'), corrections: 0 });
    assert.deepEqual(c.calls.map((x) => [x.ad, x.args]), [['extension_payments', { p_org: ORG }], ['extension_refunds', { p_org: ORG }]]);
    // Türlü satır yoksa sorgu yapılmaz (geçiş uygulanmamış veritabanı)
    const bos = istemci({ data: null, error: { code: 'PGRST202' } });
    assert.deepEqual((await withExtensionPayments(bos, [satir('b')], ORG)).failed, false);
    assert.equal(bos.calls.length, 0);
    const hata = await withExtensionPayments(istemci({ data: null, error: { code: '57014' } }), [satir('a', { extension_type: 'free' })], null);
    assert.equal(hata.failed, true);
    assert.equal(hata.rows[0].extension_type, null, 'tür iddiası yok');
  });

  test('UT-U15 ofisin geçmişi: uzatma yalnız geçerli değeriyle gelir, tarih sırası ve sınır korunur; okunamazsa söylenir', async () => {
    const uzatma = (id, created_at) => ({ id, created_at, occurred_at: created_at, period_end: '2027-05-01T00:00:00Z', extension_type: 'bank_transfer', amount: 700, currency: 'TRY', paid_on: '2027-02-28', corrections: null });
    const eski = satir('eski', { created_at: '2027-03-02T00:00:00Z' });
    // office_payments (IK) yokken: extension_payments okunur. IK varken: tests/unit/payment-refund.test.mjs IK-U20
    const oku = async (yanit, sinir = 50) => {
      const calls = [];
      const q = (y) => {
        const z = { order: (...a) => (calls.push(a), z), limit: (n) => (calls.push(n), z), then: (f, r) => Promise.resolve(y).then(f, r) };
        return z;
      };
      return { calls, ...(await officePayments({ rpc: (...a) => (calls.push(a), q(a[0] === 'office_payments' ? { data: null, error: { code: 'PGRST202' } } : yanit)) }, [eski, satir('ham', { extension_type: 'free' })], ORG, sinir)) };
    };
    const r = await oku({ data: [uzatma('yeni', '2027-03-03T00:00:00+00:00'), uzatma('ilk', '2027-03-01T00:00:00+00:00')], error: null });
    assert.deepEqual(r.calls, ['office_payments', 'extension_payments'].flatMap((fn) => [[fn, { p_org: ORG }], ['created_at', { ascending: false }], 50]));
    assert.deepEqual([r.failed, r.rows.map((x) => x.id)], [false, ['yeni', 'eski', 'ilk']], 'ham türlü satır listeye girmez');
    assert.equal(eventLabel(r.rows[0]).label, 'Havaleyle ödendi');
    assert.ok(!('corrections' in r.rows[0]));
    assert.deepEqual((await oku({ data: [uzatma('yeni', '2027-03-03T00:00:00+00:00')], error: null }, 1)).rows.map((x) => x.id), ['yeni']);
    assert.deepEqual([(await oku({ data: null, error: { code: 'PGRST202' } })).failed, (await oku({ data: null, error: { code: '57014' } })).failed], [false, true]);
  });

  test('UT-U16 ofise kapalı işlem kayıtları: geçişteki kural ile teslim paketinin listesi aynı; notta IBAN / kart reddedilir', () => {
    const sql = read('supabase/pending/20270618000001_extension_type.sql');
    // Bu geçişin kendi iki kaydı; iadeninkiler: tests/unit/payment-refund.test.mjs IK-U23
    const kapali = PLATFORM_ISLEMLERI.filter((x) => x.startsWith('subscription.extension_'));
    const kural = sql.match(/create policy audit_extension_platform_only[^;]*action not in \(([^)]*)\)/)[1];
    assert.deepEqual([...kural.matchAll(/'([^']+)'/g)].map((m) => m[1]), kapali);
    assert.deepEqual([...new Set([...sql.matchAll(/write_audit\([^,]+, '([^']+)'/g)].map((m) => m[1]))].sort(), [...kapali].sort(), 'geçişin yazdığı her kayıt kapalı');
    assert.match(eylem('extendSubscription'), /accountNumberIn\(n\.value\)[^]*rpc\(/);
  });

  test('UT-U14 düzeltme zinciri: özgün kayıt, sıra ve son geçerli değer', () => {
    const k = (event_id, seq, extension_type, created_at) => ({ event_id, seq, extension_type, created_at, amount: null, currency: null, paid_on: null, document_no: null, reason: null, created_by_name: 'x' });
    const g = groupExtensionHistory([k('e1', 1, 'bank_transfer', '2027-03-03'), k('e2', 0, 'free', '2027-03-02'), k('e1', 0, 'free', '2027-03-01')]);
    assert.deepEqual(g.map((x) => [x.eventId, x.current.seq, x.current.extension_type, x.chain.map((y) => y.seq)]), [['e2', 0, 'free', [0]], ['e1', 1, 'bank_transfer', [0, 1]]]);
  });
});
