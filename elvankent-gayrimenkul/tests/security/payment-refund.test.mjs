/**
 * IK · havale iadesi, dönemi ileri alan yollar ve platform yöneticisinin kimliği (supabase/pending/20270619000001_payment_refund.sql).
 * Yerel Supabase'e karşı; kendi ofislerini kurar ve siler.
 *
 *   IK-01  eksik ya da geçersiz iade reddedilir; ücretsiz, eski türsüz ve bilinmeyen kayda iade eklenmez; hiçbir satır yazılmaz
 *   IK-02  ziyaretçi, ofis sahibi, danışman, sunucu anahtarı ve iki adımlı doğrulamasız süper yönetici iade ekleyemez, düzeltemez
 *   IK-03  birden çok iade; toplam geçerli tutarı aşamaz (kuruşuna kadar); dönem ve abonelik değişmez; aynı istek iki kez yazılmaz
 *   IK-04  eşzamanlı iki iade ve eşzamanlı iade + ödeme düzeltmesi toplamı aşamaz
 *   IK-05  ödeme düzeltmesi iadeyle çelişemez: ücretsize dönmez, tutar iadenin altına inmez, tarih iadeden sonraya geçmez
 *   IK-06  iade düzeltmesi ayrı satırdır; geçersiz sayma; retler ve çakışma
 *   IK-07  iade kaydı sunucu anahtarıyla da değişmez, silinmez; kısıtlar tabloda da geçerli
 *   IK-08  ofis sahibi yalnız geçerli tutar ve tarihi görür; ofis yöneticisi, danışman ve başka ofis hiçbirini göremez
 *   IK-10  plan ataması dönemi ileri alıyorsa tür zorunlu, ödeme satırı aynı işlemde; almıyorsa sorulmaz
 *   IK-11  deneme bitişi ileri alınırken de aynı
 *   IK-12  türsüz eski fonksiyonlar ve ödeme olayı oturuma kapalı; yetkisizler ve iç fonksiyon
 *   IK-20  ofis, platform işleminin yapanını hiçbir okumada göremez; konsol görür
 *   IK-21  ofisin üyesi olan yöneticinin ofis işlemi kendi adıyla kalır; üye olmayanınki kapanır
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { elevateToAal2 } from '../support/platform-admin.mjs';
import { anon, makeWorld, missing, ok, psql, service } from '../support/security-org.mjs';

const w = makeWorld('iade');
let skip = missing ? 'Supabase anahtarları ve DB_URL tanımlı değil' : false;
let sup;
let supAal1;
const ADI = 'İade Yöneticisi';
const gun = (n) => new Date(Date.now() + n * 864e5).toISOString();
const tr = (n = 0) => new Date(Date.now() + n * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const HAVALE = { p_type: 'bank_transfer', p_amount: '1000.50', p_paid_on: '2026-01-10' };
const UCRETSIZ = { p_type: 'free' };
const IADE = { p_amount: '100', p_refunded_on: '2026-01-10' };
const rpc = (c, f, a) => c.rpc(f, a);
const uzat = (org, n, odeme) => rpc(sup.client, 'platform_extend_subscription_typed', { p_org: org, p_period_end: gun(n), ...odeme });
const iadeEt = (c, olay, x = {}, no = randomUUID()) => rpc(c, 'platform_add_refund', { p_event: olay, p_refund: no, ...IADE, ...x });
const iadeDuzelt = (c, iade, sira, x, neden = 'yanlış girildi') =>
  rpc(c, 'platform_correct_refund', { p_refund: iade, p_expected_seq: sira, p_voided: false, p_amount: null, p_refunded_on: null, p_document_no: null, p_reason: neden, ...x });
const odemeDuzelt = (olay, sira, x) => rpc(sup.client, 'platform_correct_extension', { p_event: olay, p_expected_seq: sira, p_type: null, p_amount: null, p_paid_on: null, p_document_no: null, p_reason: 'düzeltme', ...x });
const plan = (c, org, x) => rpc(c, 'platform_set_org_plan_typed', { p_org: org, p_plan: 'profesyonel', p_status: 'active', ...x });
const deneme = (c, org, n, x = {}) => rpc(c, 'platform_set_trial_end_typed', { p_org: org, p_ends_at: gun(n), ...x });
const olaylar = async (org) => ok(await service.from('subscription_payment_events').select('*').eq('organization_id', org).order('created_at'));
const iadeler = async (org) => ok(await service.from('subscription_extension_refunds').select('*').eq('organization_id', org).order('created_at').order('seq'));
const abone = (org) => psql(`select json_agg(t order by t.created_at) from public.subscriptions t where organization_id = '${org}'`);
const guncel = async (org) => ok(await service.from('subscriptions').select('*').eq('organization_id', org).in('status', ['trialing', 'active', 'past_due']).maybeSingle());
/** Ofisin bu işle ilgili bütün izleri */
const iz = (org) => psql(`select json_build_array((select json_agg(t order by t.id) from public.subscriptions t where organization_id = '${org}'),
  (select json_agg(t order by t.id) from public.subscription_payment_events t where organization_id = '${org}'), (select json_agg(t order by t.id) from public.subscription_extension_corrections t where organization_id = '${org}'),
  (select json_agg(t order by t.id) from public.subscription_extension_refunds t where organization_id = '${org}'), (select count(*) from public.audit_logs where organization_id = '${org}'))`);
/** Havaleyle uzatılmış ofis ve ödeme satırı */
async function odemeli(ad, roller = { sahip: 'owner' }, odeme = HAVALE) {
  const o = await w.org(ad, roller);
  ok(await uzat(o.id, 60, odeme));
  return { ...o, olay: (await olaylar(o.id))[0] };
}
const hata = async (r, kod) => assert.equal((await r).error?.message, kod);

before(async () => {
  if (skip) return;
  if (psql(`select to_regclass('public.subscription_extension_refunds') is null`) === 't') {
    if (process.env.CI) throw new Error('CI: payment_refund geçişi uygulanmamış');
    skip = 'payment_refund (bekleyen) bu veritabanında uygulanmamış';
    return;
  }
  await w.start();
  [sup, supAal1] = [await w.user('sup'), await w.user('sup1')];
  ok(await service.from('profiles').update({ is_super_admin: true, full_name: ADI }).in('id', [sup.id, supAal1.id]));
  await elevateToAal2(sup.client, `iade-${w.run}`);
});
after(async () => {
  if (!skip) await w.stop();
});

describe('IK iade', () => {
  test('IK-01 eksik ya da geçersiz iade reddedilir; hiçbir satır yazılmaz', async (t) => {
    if (skip) return t.skip(skip);
    const o = await odemeli('a');
    ok(await uzat(o.id, 90, UCRETSIZ));
    const ucretsiz = (await olaylar(o.id))[1];
    const eskiNo = `manual-ext-${randomUUID()}`;
    ok(await service.rpc('platform_apply_payment_event', { p_provider: 'manual', p_event_id: eskiNo, p_kind: 'payment_succeeded', p_occurred_at: new Date().toISOString(), p_org: o.id, p_period_end: gun(100) }));
    const tursuz = (await olaylar(o.id))[2];
    const once = iz(o.id);
    for (const [x, kod] of [
      [{ p_amount: null }, 'amount_required'],
      ...['0', '-5', '0.001', '10.555', '1000000.01', 'NaN'].map((a) => [{ p_amount: a }, 'invalid_amount']),
      [{ p_refunded_on: null }, 'paid_on_required'],
      ...[tr(1), '2019-12-31'].map((d) => [{ p_refunded_on: d }, 'invalid_paid_on']),
      [{ p_refunded_on: '2026-01-09' }, 'refund_before_payment'],
      [{ p_amount: '1000.51' }, 'refund_exceeds_payment'],
      ...['TR330006100519786457841326', '4111111111111111'].map((n) => [{ p_document_no: n }, 'document_no_personal']),
      ...['a b', '<x>', 'x'.repeat(41)].map((n) => [{ p_document_no: n }, 'invalid_document_no']),
    ]) await hata(iadeEt(sup.client, o.olay.id, x), kod);
    for (const olay of [ucretsiz.id, tursuz.id, randomUUID(), null]) await hata(iadeEt(sup.client, olay), 'refund_not_transfer');
    await hata(iadeEt(sup.client, o.olay.id, {}, null), 'refund_not_transfer');
    assert.equal(iz(o.id), once);
  });

  test('IK-02 yetkisizler iade ekleyemez, düzeltemez, geçmişi okuyamaz', async (t) => {
    if (skip) return t.skip(skip);
    const o = await odemeli('b', { sahip: 'owner', danisman: 'agent' });
    const no = randomUUID();
    ok(await iadeEt(sup.client, o.olay.id, {}, no));
    const once = iz(o.id);
    for (const [kim, c] of [['ziyaretçi', anon], ['sunucu anahtarı', service], ['sahip', o.u.sahip.client], ['danışman', o.u.danisman.client], ['aal1 süper yönetici', supAal1.client]]) {
      assert.equal((await iadeEt(c, o.olay.id)).error?.code, '42501', `${kim} iade`);
      assert.equal((await iadeDuzelt(c, no, 0, { p_voided: true })).error?.code, '42501', `${kim} düzeltme`);
      assert.equal((await c.rpc('platform_refund_history', { p_org: o.id })).error?.code, '42501', `${kim} geçmiş`);
      const yaz = await c.from('subscription_extension_refunds').insert({ organization_id: o.id, event_id: o.olay.id, refund_id: randomUUID(), seq: 0, amount: 1, currency: 'TRY', refunded_on: '2026-02-01' });
      assert.equal(yaz.error?.code, '42501', `${kim} doğrudan ekleme`);
      if (c !== service && c !== anon) {
        assert.deepEqual(ok(await c.from('subscription_extension_refunds').select('*')), [], kim);
        assert.deepEqual(ok(await c.rpc('extension_refunds', { p_org: o.id })), [], kim);
      }
    }
    assert.equal(iz(o.id), once);
  });

  test('IK-03 birden çok iade; toplam ödemeyi aşamaz; dönem değişmez; yinelenen istek yazılmaz', async (t) => {
    if (skip) return t.skip(skip);
    const o = await odemeli('c');
    const once = abone(o.id);
    const [bir, iki] = [randomUUID(), randomUUID()];
    // İade çoğu zaman ofis kapandıktan sonra yapılır
    ok(await service.from('organizations').update({ status: 'cancelled' }).eq('id', o.id));
    assert.deepEqual(ok(await iadeEt(sup.client, o.olay.id, { p_amount: '600.25', p_document_no: ' İADE-1/a ' }, bir)), { result: 'added', refund_id: bir });
    await hata(iadeEt(sup.client, o.olay.id, { p_amount: '600.25' }, bir), 'refund_duplicate');
    const asan = await iadeEt(sup.client, o.olay.id, { p_amount: '400.26' });
    assert.deepEqual([asan.error?.message, asan.error?.details], ['refund_exceeds_payment', '400.25']);
    ok(await iadeEt(sup.client, o.olay.id, { p_amount: '400.25', p_refunded_on: tr() }, iki));
    await hata(iadeEt(sup.client, o.olay.id, { p_amount: '0.01' }), 'refund_exceeds_payment');
    assert.deepEqual((await iadeler(o.id)).map((x) => [x.refund_id, x.event_id, x.seq, x.voided, x.amount, x.currency, x.refunded_on, x.document_no, x.reason, x.created_by]), [
      [bir, o.olay.id, 0, false, 600.25, 'TRY', '2026-01-10', 'İADE-1/a', null, sup.id],
      [iki, o.olay.id, 0, false, 400.25, 'TRY', tr(), null, null, sup.id],
    ]);
    assert.equal(abone(o.id), once, 'dönem ve abonelik aynı');
    assert.deepEqual(await olaylar(o.id), [o.olay], 'ödeme satırı aynı');
    const kayit = ok(await service.from('audit_logs').select('metadata').eq('organization_id', o.id).eq('action', 'subscription.refund_added').order('id'));
    assert.deepEqual(kayit.map((x) => x.metadata), [bir, iki].map((r) => ({ event_id: o.olay.provider_event_id, refund_id: r })), 'işlem kaydında tutar yok');
  });

  test('IK-04 eşzamanlı iadeler ve eşzamanlı ödeme düzeltmesi toplamı aşamaz', async (t) => {
    if (skip) return t.skip(skip);
    const o = await odemeli('d');
    const r = await Promise.all([1, 2, 3, 4].map(() => iadeEt(sup.client, o.olay.id, { p_amount: '600' })));
    assert.deepEqual(r.map((x) => x.error?.message ?? x.data.result).sort(), ['added', ...Array(3).fill('refund_exceeds_payment')]);
    const p = await odemeli('e');
    const ikili = await Promise.all([iadeEt(sup.client, p.olay.id, { p_amount: '900' }), odemeDuzelt(p.olay.id, 0, { ...HAVALE, p_amount: '800' })]);
    const sonuc = ikili.map((x) => x.error?.message ?? x.data.result);
    assert.ok([['added', 'amount_below_refunds'], ['refund_exceeds_payment', 'corrected']].some((b) => String(b) === String(sonuc)), String(sonuc));
  });

  test('IK-05 ödeme düzeltmesi iadeyle çelişemez', async (t) => {
    if (skip) return t.skip(skip);
    const o = await odemeli('f');
    const no = randomUUID();
    ok(await iadeEt(sup.client, o.olay.id, { p_amount: '300', p_refunded_on: '2026-02-01' }, no));
    const once = iz(o.id);
    await hata(odemeDuzelt(o.olay.id, 0, UCRETSIZ), 'refund_blocks_free');
    const alt = await odemeDuzelt(o.olay.id, 0, { ...HAVALE, p_amount: '299.99' });
    assert.deepEqual([alt.error?.message, alt.error?.details], ['amount_below_refunds', '300.00']);
    await hata(odemeDuzelt(o.olay.id, 0, { ...HAVALE, p_paid_on: '2026-02-02' }), 'paid_on_after_refund');
    assert.equal(iz(o.id), once);
    // Sınırdaki değer olur; sonraki iade artık düzeltilmiş tutara bakar
    ok(await odemeDuzelt(o.olay.id, 0, { ...HAVALE, p_amount: '300', p_paid_on: '2026-02-01' }));
    await hata(iadeEt(sup.client, o.olay.id, { p_amount: '0.01', p_refunded_on: '2026-02-01' }), 'refund_exceeds_payment');
    // Geçersiz sayılan iade engel değildir; ücretsize dönen kayda iade eklenmez ve geçersiz iade geri canlandırılamaz
    ok(await iadeDuzelt(sup.client, no, 0, { p_voided: true }));
    ok(await odemeDuzelt(o.olay.id, 1, UCRETSIZ));
    await hata(iadeEt(sup.client, o.olay.id), 'refund_not_transfer');
    await hata(iadeDuzelt(sup.client, no, 1, IADE), 'refund_not_transfer');
  });

  test('IK-06 iade düzeltmesi ayrı satırdır; geçersiz sayma, retler ve çakışma', async (t) => {
    if (skip) return t.skip(skip);
    const o = await odemeli('g');
    const [no, diger] = [randomUUID(), randomUUID()];
    ok(await iadeEt(sup.client, o.olay.id, { p_amount: '500' }, no));
    ok(await iadeEt(sup.client, o.olay.id, { p_amount: '200' }, diger));
    const ilk = await iadeler(o.id);
    const once = iz(o.id);
    const yeni = { p_amount: '800.50', p_refunded_on: '2026-01-11', p_document_no: 'D-2' };
    for (const [args, kod] of [
      [[no, 0, { ...yeni, p_amount: '800.51' }], 'refund_exceeds_payment'],
      [[no, 0, { ...yeni, p_refunded_on: '2026-01-01' }], 'refund_before_payment'],
      [[no, 0, { ...yeni, p_refunded_on: tr(1) }], 'invalid_paid_on'],
      [[no, 0, { ...yeni, p_amount: null }], 'amount_required'],
      [[no, 0, { ...yeni, p_voided: true }], 'void_with_values'],
      [[no, 0, { p_amount: '500', p_refunded_on: '2026-01-10' }], 'correction_unchanged'],
      [[no, 1, yeni], 'correction_conflict'],
      [[no, null, yeni], 'correction_conflict'],
      [[randomUUID(), 0, yeni], 'refund_not_correctable'],
      ...[null, ' ', 'ab', 'x'.repeat(201), 'iki\nsatır', 'gizli\u202eyazı'].map((n) => [[no, 0, yeni, n], 'invalid_reason']),
      [[no, 0, yeni, 'kart 4111 1111 1111 1111'], 'reason_personal'],
    ]) await hata(iadeDuzelt(sup.client, ...args), kod);
    assert.equal(iz(o.id), once);

    assert.deepEqual(ok(await iadeDuzelt(sup.client, no, 0, yeni, 'tutar eksikti')), { result: 'corrected', seq: 1 });
    await hata(iadeEt(sup.client, o.olay.id, { p_amount: '0.01' }), 'refund_exceeds_payment');
    assert.equal(ok(await iadeDuzelt(sup.client, no, 1, { p_voided: true }, 'başka ödemeye aitmiş')).seq, 2);
    const kendi = async () => ok(await sup.client.rpc('extension_refunds', { p_org: o.id })).map((x) => [x.refund_id, x.event_id, x.amount, x.currency, x.refunded_on]);
    assert.deepEqual(await kendi(), [[diger, o.olay.id, 200, 'TRY', '2026-01-10']], 'geçersiz sayılan toplama girmez');
    assert.deepEqual((await iadeler(o.id)).filter((x) => x.seq === 0), ilk, 'özgün satırlar aynı');
    const zincir = ok(await sup.client.rpc('platform_refund_history', { p_org: o.id })).filter((x) => x.refund_id === no);
    assert.deepEqual(zincir.map((x) => [x.seq, x.voided, x.amount, x.refunded_on, x.document_no, x.reason, x.created_by_name]), [
      [0, false, 500, '2026-01-10', null, null, ADI],
      [1, false, 800.5, '2026-01-11', 'D-2', 'tutar eksikti', ADI],
      [2, true, null, null, null, 'başka ödemeye aitmiş', ADI],
    ]);
    assert.ok(zincir.every((x) => Math.abs(Date.now() - Date.parse(x.created_at)) < 120_000));
    const ikili = await Promise.all(['1', '2'].map((a) => iadeDuzelt(sup.client, diger, 0, { ...IADE, p_amount: a })));
    assert.deepEqual(ikili.map((r) => r.error?.message ?? r.data.result).sort(), ['corrected', 'correction_conflict']);
  });

  test('IK-07 iade kaydı değişmez, silinmez; kısıtlar tabloda da geçerli', async (t) => {
    if (skip) return t.skip(skip);
    const o = await w.org('h', { sahip: 'owner' });
    const gecici = await w.user('gecici');
    ok(await service.from('profiles').update({ is_super_admin: true }).eq('id', gecici.id));
    await elevateToAal2(gecici.client, `iade-g-${w.run}`);
    ok(await uzat(o.id, 60, HAVALE));
    const [olay] = await olaylar(o.id);
    const no = randomUUID();
    ok(await iadeEt(gecici.client, olay.id, {}, no));
    ok(await iadeDuzelt(sup.client, no, 0, { ...IADE, p_amount: '90' }));
    const once = iz(o.id);
    const T = 'subscription_extension_refunds';
    for (const c of [service, sup.client, o.u.sahip.client, anon])
      for (const r of [await c.from(T).update({ amount: 5 }).eq('organization_id', o.id).select('id'), await c.from(T).delete().eq('organization_id', o.id).select('id')]) assert.equal(r.error?.code, '42501');
    for (const [sql, ileti] of [
      [`delete from public.${T} where organization_id = '${o.id}'`, /refund_record_immutable/],
      [`update public.${T} set amount = 5 where organization_id = '${o.id}'`, /refund_record_immutable/],
      [`update public.${T} set created_by = '${sup.id}' where refund_id = '${no}' and seq = 0`, /refund_record_immutable/],
      [`set local karays.ofis_silme = '${randomUUID()}'; delete from public.${T} where organization_id = '${o.id}'`, /refund_record_immutable/],
      [`set local karays.ofis_silme = '${o.id}'; update public.${T} set amount = 5 where organization_id = '${o.id}'`, /refund_record_immutable/],
      [`delete from public.organizations where id = '${o.id}'`, /record_immutable/],
    ]) assert.throws(() => psql(`begin; ${sql}; commit;`), ileti, sql);
    const ekle = (x) => () => {
      const v = { organization_id: o.id, event_id: olay.id, refund_id: randomUUID(), seq: 0, voided: false, amount: 1, currency: 'TRY', refunded_on: '2026-02-01', document_no: null, reason: null, ...x };
      psql(`begin; insert into public.${T} (${Object.keys(v).join(', ')}) values (${Object.values(v).map((y) => (y === null ? 'null' : `'${y}'`)).join(', ')}); rollback;`);
    };
    ekle({})();
    for (const x of [{ currency: 'USD' }, { currency: null }, { amount: 0 }, { document_no: 'a b' }, { voided: true }, { voided: true, amount: null, currency: null, refunded_on: null }, { reason: 'neden' }, { seq: -1 }]) assert.throws(ekle(x), /check constraint/, JSON.stringify(x));
    // Fonksiyon dışından eklense de toplam ve kiracı denetlenir
    assert.throws(ekle({ amount: 5000 }), /refund_exceeds_payment/);
    const baska = await w.org('h2', {});
    assert.throws(ekle({ organization_id: baska.id }), /refund_not_transfer/);
    assert.equal(iz(o.id), once);

    ok(await service.auth.admin.deleteUser(gecici.id));
    assert.deepEqual((await iadeler(o.id)).map((x) => [x.seq, x.amount, x.created_by]), [[0, 100, null], [1, 90, sup.id]]);
  });

  test('IK-08 ofis sahibi yalnız geçerli tutar ve tarihi, yalnız kendi ofisi için görür', async (t) => {
    if (skip) return t.skip(skip);
    const x = await odemeli('k', { sahip: 'owner', yonetici: 'admin', danisman: 'agent' });
    const y = await w.org('m', { sahip: 'owner' });
    const [no, gecersiz] = [randomUUID(), randomUUID()];
    ok(await iadeEt(sup.client, x.olay.id, { p_amount: '321.09', p_document_no: 'GIZLI-NO' }, no));
    ok(await iadeDuzelt(sup.client, no, 0, { p_amount: '250.75', p_refunded_on: '2026-03-01' }, 'gizli neden'));
    ok(await iadeEt(sup.client, x.olay.id, { p_amount: '77.31' }, gecersiz));
    ok(await iadeDuzelt(sup.client, gecersiz, 0, { p_voided: true }, 'gizli neden'));
    const satir = ok(await x.u.sahip.client.rpc('office_payments', { p_org: x.id }));
    assert.equal(satir.length, 1);
    assert.deepEqual(Object.keys(satir[0]).sort(), ['amount', 'created_at', 'currency', 'extension_type', 'id', 'kind', 'occurred_at', 'organization_id', 'paid_on', 'period_end', 'provider', 'provider_event_id', 'refunds', 'status']);
    assert.deepEqual([satir[0].amount, satir[0].paid_on, satir[0].refunds], [1000.5, '2026-01-10', [{ amount: 250.75, refunded_on: '2026-03-01' }]]);
    assert.doesNotMatch(JSON.stringify(satir), /GIZLI|gizli|321\.09|77\.31/);
    for (const c of [x.u.yonetici.client, x.u.danisman.client, y.u.sahip.client, supAal1.client]) assert.deepEqual(ok(await c.rpc('office_payments', { p_org: x.id })), []);
    assert.equal((await anon.rpc('office_payments', { p_org: x.id })).error?.code, '42501');
    for (const c of [x.u.sahip.client, x.u.yonetici.client, x.u.danisman.client, y.u.sahip.client]) {
      assert.deepEqual(ok(await c.from('subscription_extension_refunds').select('*')), []);
      assert.deepEqual(ok(await c.rpc('extension_refunds')), []);
      assert.deepEqual(ok(await c.from('audit_logs').select('action').eq('organization_id', x.id).like('action', 'subscription.refund%')), []);
    }
    assert.equal(ok(await sup.client.from('audit_logs').select('action').eq('organization_id', x.id).like('action', 'subscription.refund%')).length, 4);
  });
});

describe('IK dönemi ileri alan yollar', () => {
  const kur = (ad, sub) => w.org(ad, { sahip: 'owner' }, sub);
  const DENEME = (n) => ({ status: 'trialing', trial_ends_at: gun(n) });

  test('IK-10 plan ataması ileri alıyorsa tür zorunlu; almıyorsa sorulmaz ve yazılmaz', async (t) => {
    if (skip) return t.skip(skip);
    // [ad, güncel abonelik (null: yok), atama, ileri mi]
    const durumlar = [
      ['deneme, aktife ileri', DENEME(5), { p_renewal_at: gun(60) }, true],
      ['deneme, aktife geri', DENEME(50), { p_renewal_at: gun(20) }, false],
      ['aktif, ileri', { renewal_at: gun(20) }, { p_renewal_at: gun(50) }, true],
      ['aktif, aynı gün paket değişikliği', { renewal_at: gun(20) }, { p_renewal_at: gun(20), p_plan: 'kurumsal' }, false],
      ['aktif, geri', { renewal_at: gun(50) }, { p_renewal_at: gun(20) }, false],
      ['aktif, süresi geçmiş', { renewal_at: gun(-20) }, { p_renewal_at: gun(20) }, true],
      ['aktif, tarih verilmedi (1 ay)', { renewal_at: gun(3) }, {}, true],
      ['süresiz aktife bitiş', {}, { p_renewal_at: gun(300) }, false],
      ['gecikmiş, aktife', { status: 'past_due' }, { p_renewal_at: gun(20) }, true],
      ['aktif, gecikmişe', { renewal_at: gun(20) }, { p_status: 'past_due' }, false],
      ['bitmiş deneme, yeni deneme', DENEME(-3), { p_status: 'trialing' }, true],
      ['aktif, kısa denemeye', { renewal_at: gun(60) }, { p_status: 'trialing' }, false],
      ['güncel abonelik yok', { status: 'cancelled', cancelled_at: gun(-1) }, { p_renewal_at: gun(20) }, true],
      ['güncel abonelik yok, deneme', { status: 'cancelled', cancelled_at: gun(-1) }, { p_status: 'trialing' }, true],
    ];
    const planlar = ok(await service.from('plans').select('id')).map((p) => p.id);
    for (const [i, [ad, sub, x, ileri]] of durumlar.entries()) {
      const a = { ...x, ...(x.p_plan && !planlar.includes(x.p_plan) ? { p_plan: planlar.find((p) => p !== 'profesyonel') } : {}) };
      const o = await kur(`p${i}`, sub);
      const once = iz(o.id);
      if (!ileri) {
        for (const y of [UCRETSIZ, HAVALE, { p_amount: '5' }]) await hata(plan(sup.client, o.id, { ...a, ...y }), 'not_an_extension');
        assert.equal(iz(o.id), once, ad);
        const r = ok(await plan(sup.client, o.id, a));
        assert.deepEqual([r.result, r.extended, r.event_id], ['assigned', false, null], ad);
        assert.deepEqual(await olaylar(o.id), [], ad);
        continue;
      }
      for (const [y, kod] of [[{}, 'extension_type_required'], [{ p_type: 'cash' }, 'extension_type_required'], [{ p_type: 'bank_transfer' }, 'amount_required'], [{ ...HAVALE, p_paid_on: null }, 'paid_on_required'], [{ p_type: 'free', p_amount: '1' }, 'free_with_payment'], [{ ...HAVALE, p_document_no: 'TR330006100519786457841326' }, 'document_no_personal']])
        await hata(plan(sup.client, o.id, { ...a, ...y }), kod);
      assert.equal(iz(o.id), once, `${ad}: ret hiçbir şey yazmaz`);
      const havale = i % 2 === 0;
      const r = ok(await plan(sup.client, o.id, { ...a, ...(havale ? { ...HAVALE, p_document_no: 'DK-1' } : UCRETSIZ) }));
      assert.deepEqual([r.result, r.extended], ['assigned', true], ad);
      const s = await guncel(o.id);
      const [e, ...fazla] = await olaylar(o.id);
      assert.equal(fazla.length, 0, ad);
      assert.deepEqual([e.provider_event_id, e.subscription_id, e.extension_type, e.amount, e.currency, e.paid_on, e.document_no, e.kind, e.applied, e.created_by, e.period_end], [
        r.event_id, s.id, ...(havale ? ['bank_transfer', 1000.5, 'TRY', '2026-01-10', 'DK-1'] : ['free', null, null, null, null]), 'payment_succeeded', true, sup.id, s.renewal_at ?? s.trial_ends_at,
      ], ad);
      // Aynı kayıt: düzeltilebilir ve havalede iade edilebilir
      if (havale) ok(await iadeEt(sup.client, e.id));
      else ok(await odemeDuzelt(e.id, 0, HAVALE));
    }
  });

  test('IK-14 "Ödeme gecikmiş" ek süresi aynı dönem için bir kez verilir; yeniden seçmek ilk başlangıcı korur', async (t) => {
    if (skip) return t.skip(skip);
    const gecik = (org, x = {}) => plan(sup.client, org, { p_status: 'past_due', ...x });
    const asama = async (org) => {
      const [e] = ok(await sup.client.rpc('org_entitlement', { p_org: org }));
      return [new Date(e.anchor).toISOString(), e.days_over, e.phase];
    };
    const planlar = ok(await service.from('plans').select('id')).map((p) => p.id);
    const baska = planlar.find((p) => p !== 'profesyonel');
    // [ad, güncel abonelik (renewal_at = korunacak başlangıç), gecikme günü, aşama]
    for (const [i, [ad, sub, gunSayisi, faz]] of [
      ['gecikmiş, 5 gün önce başlamış', { status: 'past_due', renewal_at: gun(-5) }, 6, 'grace'],
      ['gecikmiş, ek süresi dolmuş', { status: 'past_due', renewal_at: gun(-10) }, 11, 'restricted'],
      ['aktif, dönem sonu 3 gün önce geçmiş', { renewal_at: gun(-3) }, 4, 'grace'],
      ['gecikmiş, ödenmiş dönemi sürüyor', { status: 'past_due', renewal_at: gun(4) }, 0, 'full'],
      ['iptal edilmiş, dönem sonu geçmiş', { status: 'cancelled', renewal_at: gun(-9), cancelled_at: gun(-20) }, 10, 'restricted'],
    ].entries()) {
      const o = await kur(`geca${i}`, sub);
      const beklenen = [new Date(sub.renewal_at).toISOString(), gunSayisi, faz];
      for (const x of [{}, { p_plan: baska }, {}]) {
        assert.equal(ok(await gecik(o.id, x)).extended, false, ad);
        assert.deepEqual(await asama(o.id), beklenen, ad);
      }
      assert.deepEqual(await olaylar(o.id), [], `${ad}: ödeme satırı yazılmaz`);
    }
    // Dönem sonu yazılmamış eski gecikme satırı: ilk seçimin anı korunur
    const eski = await kur('gecc', { status: 'past_due' });
    const once = await asama(eski.id);
    await new Promise((r) => setTimeout(r, 1100));
    ok(await gecik(eski.id));
    ok(await service.from('subscriptions').update({ plan_id: baska }).eq('organization_id', eski.id).eq('status', 'past_due').select('id'));
    ok(await gecik(eski.id));
    assert.deepEqual(await asama(eski.id), once, 'satıra dokunmak da ek süreyi yenilemez');
    // Başlangıcı silecek durumlar doğrudan çağrıda da reddedilir
    const izi = iz(eski.id);
    for (const p_status of ['cancelled', 'expired']) await hata(plan(sup.client, eski.id, { p_status }), 'invalid_status');
    assert.equal(iz(eski.id), izi);
    // İlk seçim: ek süre o andan işler (süren dönem, deneme, süresiz abonelik, abonelik yok); ikinci seçim onu korur
    for (const [i, sub] of [{ renewal_at: gun(20) }, DENEME(-3), DENEME(5), {}, { status: 'cancelled', cancelled_at: null }].entries()) {
      const o = await kur(`gecb${i}`, sub);
      const t0 = Date.now();
      ok(await gecik(o.id));
      const [bas, n, faz] = await asama(o.id);
      if (i < 4) assert.ok(Math.abs(new Date(bas) - t0) < 30_000, JSON.stringify(sub));
      assert.deepEqual([n, faz], [1, 'grace'], JSON.stringify(sub));
      ok(await gecik(o.id));
      assert.equal((await asama(o.id))[0], bas, JSON.stringify(sub));
    }
    // Yeni dönem yeni ek süredir: ücretsiz ya da havale seçilerek uzatılır, sonra gecikme yeniden başlar
    const y = await kur('gecd', { status: 'past_due', renewal_at: gun(-10) });
    await hata(plan(sup.client, y.id, { p_renewal_at: gun(20) }), 'extension_type_required');
    ok(await plan(sup.client, y.id, { p_renewal_at: gun(20), ...UCRETSIZ }));
    ok(await gecik(y.id));
    assert.deepEqual((await asama(y.id)).slice(1), [1, 'grace']);
  });

  test('IK-11 deneme bitişi ileri alınırken tür zorunlu; geri alınırken sorulmaz', async (t) => {
    if (skip) return t.skip(skip);
    const o = await kur('q', DENEME(10));
    const once = iz(o.id);
    await hata(deneme(sup.client, o.id, 30), 'extension_type_required');
    await hata(deneme(sup.client, o.id, 5, UCRETSIZ), 'not_an_extension');
    await hata(deneme(sup.client, o.id, 400, UCRETSIZ), 'invalid_trial_end');
    assert.equal(iz(o.id), once);
    assert.equal(ok(await deneme(sup.client, o.id, 5)).extended, false);
    assert.deepEqual(await olaylar(o.id), []);
    assert.equal(ok(await deneme(sup.client, o.id, 30, UCRETSIZ)).extended, true);
    const [e] = await olaylar(o.id);
    const s = await guncel(o.id);
    assert.deepEqual([e.extension_type, e.subscription_id, e.period_end, s.status], ['free', s.id, s.trial_ends_at, 'trialing'], 'deneme deneme olarak kalır');
    const aktif = await kur('q2', { renewal_at: gun(5) });
    await hata(deneme(sup.client, aktif.id, 30, UCRETSIZ), 'no_trial_subscription');
    const ikili = await Promise.all([deneme(sup.client, o.id, 60, UCRETSIZ), deneme(sup.client, o.id, 60, UCRETSIZ)]);
    assert.deepEqual(ikili.map((r) => r.error?.message ?? r.data.result).sort(), ['not_an_extension', 'updated']);
  });

  test('IK-12 türsüz yollar (plan, deneme, ödeme olayı) oturuma kapalı; yetkisizler ve iç fonksiyon', async (t) => {
    if (skip) return t.skip(skip);
    const o = await kur('r', DENEME(10));
    const once = iz(o.id);
    for (const [kim, c] of [['aal2 süper yönetici', sup.client], ['aal1 süper yönetici', supAal1.client], ['sahip', o.u.sahip.client], ['sunucu anahtarı', service], ['ziyaretçi', anon]]) {
      assert.equal((await c.rpc('platform_set_org_plan', { p_org: o.id, p_plan: 'profesyonel', p_status: 'active', p_renewal_at: gun(60) })).error?.code, '42501', `${kim} plan`);
      assert.equal((await c.rpc('platform_set_trial_end', { p_org: o.id, p_ends_at: gun(60) })).error?.code, '42501', `${kim} deneme`);
      assert.equal((await c.rpc('extension_event_write', { p_org: o.id, p_subscription: null, p_period_end: gun(60), p_type: 'free', p_amount: null, p_paid_on: null, p_document_no: null })).error?.code, '42501', `${kim} iç fonksiyon`);
      // Ödeme olayı seçimsiz dönem yazar: yalnız sunucu anahtarı (sağlayıcı bildirimi) çağırır, süper yönetici oturumu da çağıramaz
      if (c !== service) assert.equal((await c.rpc('platform_apply_payment_event', { p_provider: 'manual', p_event_id: `ik12-${randomUUID()}`, p_kind: 'payment_succeeded', p_occurred_at: new Date().toISOString(), p_org: o.id, p_period_end: gun(300) })).error?.code, '42501', `${kim} ödeme olayı`);
      if (c === sup.client) continue;
      assert.equal((await plan(c, o.id, { p_renewal_at: gun(60), ...UCRETSIZ })).error?.code, '42501', `${kim} yeni plan`);
      assert.equal((await deneme(c, o.id, 60, UCRETSIZ)).error?.code, '42501', `${kim} yeni deneme`);
    }
    // Abonelik satırı oturumla doğrudan da değişmez
    for (const c of [sup.client, o.u.sahip.client]) assert.ok((await c.from('subscriptions').update({ trial_ends_at: gun(99) }).eq('organization_id', o.id).select('id')).error);
    assert.equal(iz(o.id), once);
    // Kapalı küme: oturuma açık olup aboneliği yazan ya da türsüz iç yola giden her fonksiyon burada adıyla sayılır; yeni yol eklenirse düşer
    const yazan = psql(`select string_agg(distinct proname, ' ' order by proname) from pg_proc where pronamespace = 'public'::regnamespace and has_function_privilege('authenticated', oid, 'execute')
      and prosrc ~* '(insert into|update|delete from)\\s+public\\.subscriptions\\M|public\\.(platform_apply_payment_event|platform_set_org_plan|platform_set_trial_end|platform_extend_subscription|platform_record_payment_event)\\s*\\('`);
    assert.equal(yazan, 'platform_change_trial_plan platform_create_organization platform_extend_subscription_typed platform_set_org_plan_typed platform_set_trial_end_typed');
    for (const n of ['subscriptions', 'subscription_payment_events']) assert.equal(psql(`select string_agg(privilege_type, ',') from information_schema.role_table_grants where table_schema = 'public' and table_name = '${n}' and grantee in ('authenticated', 'anon')`), 'SELECT', n);
    // Sunucu anahtarının bildirim yolu çalışmaya devam eder
    assert.equal(ok(await service.rpc('platform_apply_payment_event', { p_provider: 'manual', p_event_id: `ik12-${randomUUID()}`, p_kind: 'payment_pending', p_occurred_at: new Date(Date.now() - 60_000).toISOString(), p_org: o.id })), 'recorded');
  });
});

describe('IK platform yöneticisinin kimliği', () => {
  test('IK-20 ofis hiçbir okumada yapanı göremez; konsol gerçek adı okur', async (t) => {
    if (skip) return t.skip(skip);
    const o = await odemeli('s', { sahip: 'owner', yonetici: 'admin' });
    ok(await iadeEt(sup.client, o.olay.id));
    ok(await odemeDuzelt(o.olay.id, 0, { ...HAVALE, p_amount: '1500' }));
    ok(await plan(sup.client, o.id, { p_renewal_at: gun(200), ...UCRETSIZ }));
    // Türü seçilmemiş eski uzatma: yazanı satırda durur
    psql(`insert into public.subscription_payment_events (organization_id, provider, provider_event_id, status, kind, occurred_at, period_end, applied, created_by) values ('${o.id}', 'manual', 'manual-ext-${randomUUID()}', 'succeeded', 'payment_succeeded', now(), now(), true, '${sup.id}')`);
    ok(await sup.client.rpc('platform_set_org_status', { p_org: o.id, p_status: 'suspended' }));
    ok(await sup.client.rpc('platform_set_org_status', { p_org: o.id, p_status: 'active' }));
    const gizli = new RegExp(`${sup.id}|${ADI}|${sup.email}`);
    const kayit = async (c) => ok(await c.from('audit_logs').select('*').eq('organization_id', o.id).order('id'));
    for (const c of [o.u.sahip.client, o.u.yonetici.client]) {
      const k = await kayit(c);
      assert.ok(k.some((x) => x.action === 'subscription.extended') && k.some((x) => x.action === 'subscription.plan_set') && k.some((x) => x.action === 'organization.status_changed'));
      assert.doesNotMatch(JSON.stringify(k), gizli);
      assert.ok(k.filter((x) => /^(subscription\.(extended|plan_set|payment_event)|organization\.)/.test(x.action)).every((x) => x.actor_label === 'KARAYS' && x.actor_id === null));
      assert.deepEqual(ok(await c.from('audit_logs').select('id').eq('actor_id', sup.id)), [], 'süzgeçle de bulunmaz');
      assert.deepEqual(ok(await c.from('audit_platform_actors').select('*')), []);
      const odeme = ok(await c.from('subscription_payment_events').select('*').eq('organization_id', o.id));
      assert.deepEqual(odeme, [], 'yazanı olan satır kapalı');
    }
    const ofis = ok(await o.u.sahip.client.rpc('office_payments', { p_org: o.id }));
    assert.deepEqual(ofis.map((x) => x.extension_type).sort(), ['bank_transfer', 'free', null], 'eski uzatma da geçmişte kalır');
    assert.doesNotMatch(JSON.stringify(ofis), gizli);
    assert.equal((await anon.from('audit_platform_actors').select('*')).error?.code, '42501');

    const kapali = (await kayit(sup.client)).filter((x) => x.actor_label === 'KARAYS');
    const gercek = ok(await sup.client.from('audit_platform_actors').select('audit_id, actor_id, actor_label').in('audit_id', kapali.map((x) => x.id)));
    assert.equal(gercek.length, kapali.length);
    assert.ok(gercek.every((x) => x.actor_id === sup.id && x.actor_label === ADI));
    // Yan kayıt elle değiştirilemez; ana satırla birlikte silinir
    for (const c of [sup.client, service]) assert.equal((await c.from('audit_platform_actors').delete().eq('audit_id', kapali[0].id)).error?.code, '42501');
    ok(await service.from('audit_logs').delete().eq('id', kapali[0].id));
    assert.deepEqual(ok(await service.from('audit_platform_actors').select('audit_id').eq('audit_id', kapali[0].id)), []);
  });

  test('IK-21 üye olan yöneticinin ofis işlemi kendi adıyla kalır, üye olmayanınki kapanır; kod denemesi sayacı etkilenmez', async (t) => {
    if (skip) return t.skip(skip);
    const o = await w.org('u', { sahip: 'owner' });
    const yaz = async (action, actor, org = o.id) => {
      ok(await service.rpc('log_security_event', { p_org: org, p_action: action, p_actor: actor, p_target_type: null, p_target_id: null, p_target_label: null, p_metadata: {}, p_ip_hash: null }));
      const [x] = ok(await service.from('audit_logs').select('id, actor_id, actor_label').eq('action', action).order('id', { ascending: false }).limit(1));
      return [x.actor_id, x.actor_label];
    };
    const KAPALI = [null, 'KARAYS'];
    assert.deepEqual(await yaz('site.published', sup.id), KAPALI, 'üye olmayan yönetici');
    assert.deepEqual(await yaz('auth.mfa_failed', sup.id), [sup.id, ADI]);
    assert.deepEqual(await yaz('platform.lead_updated', sup.id, null), [sup.id, ADI], 'ofissiz platform kaydı');
    assert.deepEqual((await yaz('site.published', o.u.sahip.id))[0], o.u.sahip.id, 'ofis üyesi');
    ok(await service.from('organization_members').insert({ organization_id: o.id, user_id: sup.id, role: 'admin', status: 'active' }));
    assert.deepEqual(await yaz('site.published', sup.id), [sup.id, ADI], 'üye olarak yapılan ofis işlemi');
    assert.deepEqual(await yaz('subscription.plan_set', sup.id), KAPALI, 'platform işlemi üyeyken de kapalı');
    ok(await service.from('organization_members').delete().eq('organization_id', o.id).eq('user_id', sup.id));
  });
});
