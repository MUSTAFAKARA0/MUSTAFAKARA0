/**
 * UT · elle dönem uzatmanın türü, ödeme bilgisi ve düzeltmesi (supabase/pending/20270618000001_extension_type.sql). Yerel Supabase'e
 * karşı; kendi ofislerini kurar ve siler.
 *
 *   UT-01  türsüz / tanınmayan tür, eksik ya da sınır dışı tutar ve tarih, IBAN / kart numarası, ücretsizde ödeme bilgisi reddedilir;
 *          hiçbir satır yazılmaz, dönem uzamaz
 *   UT-02  ziyaretçi, ofis sahibi, danışman, sunucu anahtarı ve iki adımlı doğrulamasız süper yönetici uzatamaz ve düzeltemez
 *   UT-03  iki tür: havalede tutar, tarih ve numara satırda, ücretsizde boş; işlem kaydında tutar yok
 *   UT-04  türsüz eski fonksiyon süper yöneticinin oturumuna da kapalı
 *   UT-05  askıdaki ofis: uzatma ve ödeme bilgisi yazılmaz; PX hataları aynen döner; eşzamanlı iki aynı uzatmadan biri uygulanır
 *   UT-06  kısıtlar tabloda da geçerli
 *   UT-07  özgün satır ve düzeltme sunucu anahtarıyla da değişmez, silinmez; ofis satırı da silinemez; yönetici hesabı silinince bağ boşalır
 *   UT-08  düzeltme ayrı satırdır: dönem değişmez, zincir kim / ne zaman / neden taşır, tür iki yönde değişebilir
 *   UT-09  düzeltmenin retleri: aynı değer, eski sıra, eski türsüz satır, nedensiz; eşzamanlı iki düzeltmeden yalnız biri eklenir
 *   UT-10  ofis sahibi yalnız geçerli değeri görür; düzeltildiğini, eski değeri, nedeni ve yapanı ne ödeme satırından ne işlem kaydından
 *          okuyabilir; ofis yöneticisi, danışman ve başka ofis hiçbirini göremez
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { platformActor } from '../support/platform-actor.mjs';
import { elevateToAal2 } from '../support/platform-admin.mjs';
import { anon, makeWorld, missing, ok, psql, service } from '../support/security-org.mjs';

const w = makeWorld('uztur');
const FN = 'platform_extend_subscription_typed';
let skip = missing ? 'Supabase anahtarları ve DB_URL tanımlı değil' : false;
let sup;
let supAal1;
const gun = (n) => new Date(Date.now() + n * 864e5).toISOString();
const bugun = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const yarin = () => new Date(Date.now() + 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
const HAVALE = { p_type: 'bank_transfer', p_amount: '1250.50', p_paid_on: '2026-01-02' };
const UCRETSIZ = { p_type: 'free' };
const uzat = (client, org, n, odeme) => client.rpc(FN, { p_org: org, p_period_end: gun(n), ...odeme });
const duzelt = (client, olay, sira, odeme, neden = 'yanlış girildi') =>
  client.rpc('platform_correct_extension', { p_event: olay, p_expected_seq: sira, p_type: null, p_amount: null, p_paid_on: null, p_document_no: null, p_reason: neden, ...odeme });
const olaylar = async (org) => ok(await service.from('subscription_payment_events').select('*').eq('organization_id', org).order('created_at'));
const duzeltmeler = async (org) => ok(await service.from('subscription_extension_corrections').select('*').eq('organization_id', org).order('seq'));
const kayitlar = async (org, action) => Promise.all(ok(await service.from('audit_logs').select('id, actor_id, metadata').eq('organization_id', org).eq('action', action).order('id')).map(async (x) => ({ actor_id: await platformActor(service, x.id, x), metadata: x.metadata })));
/** Ofisin bu işle ilgili bütün izleri */
const iz = async (org) => psql(`select json_build_array(
  (select json_agg(t order by t.id) from public.subscriptions t where organization_id = '${org}'), (select json_agg(t order by t.id) from public.subscription_payment_events t where organization_id = '${org}'),
  (select json_agg(t order by t.id) from public.subscription_extension_corrections t where organization_id = '${org}'),
  (select count(*) from public.audit_logs where organization_id = '${org}'), (select count(*) from public.platform_org_notes where organization_id = '${org}'))`);

/** [girdi, beklenen hata]; uzatma ve düzeltmede aynıdır */
const RETLER = () => [
  [{}, 'extension_type_required'],
  ...[null, '', 'FREE', ' free', 'cash', 'ücretsiz'].map((t) => [{ ...HAVALE, p_type: t }, 'extension_type_required']),
  [{ ...HAVALE, p_amount: null }, 'amount_required'],
  ...['0', '-5', '0.001', '1250.555', '1000000.01', 'NaN', 'Infinity'].map((a) => [{ ...HAVALE, p_amount: a }, 'invalid_amount']),
  [{ ...HAVALE, p_paid_on: null }, 'paid_on_required'],
  ...[yarin(), '2019-12-31', '0202-01-01'].map((d) => [{ ...HAVALE, p_paid_on: d }, 'invalid_paid_on']),
  ...['TR330006100519786457841326', 'tr33 0006 1005 1978 6457 8413 26', '330006100519786457841326', '4111111111111111', '4111-1111.1111 1111', '378282246310005'].map((n) => [{ ...HAVALE, p_document_no: n }, 'document_no_personal']),
  ...['a b', 'a_b', '<x>', 'x'.repeat(41)].map((n) => [{ ...HAVALE, p_document_no: n }, 'invalid_document_no']),
  ...[{ p_amount: '1' }, { p_paid_on: '2026-01-02' }, { p_document_no: 'A1' }].map((x) => [{ p_type: 'free', ...x }, 'free_with_payment']),
];

before(async () => {
  if (skip) return;
  if (psql(`select to_regclass('public.subscription_extension_corrections') is null`) === 't') {
    if (process.env.CI) throw new Error('CI: extension_type geçişi uygulanmamış');
    skip = 'extension_type (bekleyen) bu veritabanında uygulanmamış';
    return;
  }
  await w.start();
  [sup, supAal1] = [await w.user('sup'), await w.user('sup1')];
  ok(await service.from('profiles').update({ is_super_admin: true }).in('id', [sup.id, supAal1.id]));
  ok(await service.from('profiles').update({ full_name: 'Uzatma Yöneticisi' }).eq('id', sup.id));
  await elevateToAal2(sup.client, `uztur-${w.run}`);
});
after(async () => {
  if (!skip) await w.stop();
});

describe('UT elle uzatmanın türü ve ödeme bilgisi', () => {
  test('UT-01 eksik ya da geçersiz ödeme bilgisi reddedilir; hiçbir satır yazılmaz', async (t) => {
    if (skip) return t.skip(skip);
    const o = await w.org('a', { sahip: 'owner' });
    const once = await iz(o.id);
    for (const [girdi, hata] of RETLER()) {
      // Parametre hiç gönderilmezse fonksiyon eşleşmez: varsayılan tür yoktur
      const r = await uzat(sup.client, o.id, 60, girdi);
      if (!('p_type' in girdi)) assert.equal(r.error?.code, 'PGRST202');
      else assert.deepEqual([r.error?.message, r.error?.code], [hata, '22023'], JSON.stringify(girdi));
    }
    for (const not of ['TR33 0006 1005 1978 6457 8413 26', 'kart 4111 1111 1111 1111']) assert.equal((await uzat(sup.client, o.id, 60, { ...HAVALE, p_note: not })).error?.message, 'note_personal');
    assert.equal(await iz(o.id), once);
  });

  test('UT-02 yetkisizler uzatamaz ve düzeltemez', async (t) => {
    if (skip) return t.skip(skip);
    const o = await w.org('b', { sahip: 'owner', danisman: 'agent' });
    ok(await uzat(sup.client, o.id, 60, UCRETSIZ));
    const [olay] = await olaylar(o.id);
    const once = await iz(o.id);
    for (const [kim, client] of [['ziyaretçi', anon], ['sunucu anahtarı', service], ['sahip', o.u.sahip.client], ['danışman', o.u.danisman.client], ['aal1 süper yönetici', supAal1.client]]) {
      for (const g of [UCRETSIZ, HAVALE, { p_type: 'cash' }]) {
        assert.equal((await uzat(client, o.id, 90, g)).error?.code, '42501', `${kim} uzatma`);
        assert.equal((await duzelt(client, olay.id, 0, g)).error?.code, '42501', `${kim} düzeltme`);
      }
      assert.equal((await client.rpc('platform_extension_history', { p_org: o.id })).error?.code, '42501', `${kim} geçmiş`);
      for (const [f, a] of [['extension_payment_check', { p_type: 'free', p_amount: null, p_paid_on: null, p_document_no: null }], ['extension_text_problem', { p_text: 'x' }]]) assert.equal((await client.rpc(f, a)).error?.code, '42501', `${kim} ${f}`);
      const yaz = await client.from('subscription_extension_corrections').insert({ organization_id: o.id, event_id: olay.id, seq: 1, extension_type: 'free', reason: 'elle' });
      assert.equal(yaz.error?.code, '42501', `${kim} doğrudan ekleme`);
    }
    assert.equal(await iz(o.id), once);
  });

  test('UT-03 iki tür satırda; havalede tutar, tarih ve numara; işlem kaydında tutar yok', async (t) => {
    if (skip) return t.skip(skip);
    const o = await w.org('c', { sahip: 'owner' });
    const a = ok(await uzat(sup.client, o.id, 60, UCRETSIZ));
    const b = ok(await uzat(sup.client, o.id, 90, { ...HAVALE, p_paid_on: bugun(), p_document_no: ' ABC2027000000001 ', p_note: 'dekont geldi' }));
    const c = ok(await uzat(sup.client, o.id, 120, { ...HAVALE, p_amount: '1000000' }));
    assert.deepEqual([a.result, a.extension_type, b.result, b.extension_type, c.result], ['applied', 'free', 'applied', 'bank_transfer', 'applied']);
    const satirlar = await olaylar(o.id);
    assert.deepEqual(satirlar.map((x) => [x.provider_event_id, x.extension_type, x.amount, x.currency, x.paid_on, x.document_no, x.kind, x.applied, x.created_by]), [
      [a.event_id, 'free', null, null, null, null, 'payment_succeeded', true, sup.id],
      [b.event_id, 'bank_transfer', 1250.5, 'TRY', bugun(), 'ABC2027000000001', 'payment_succeeded', true, sup.id],
      [c.event_id, 'bank_transfer', 1000000, 'TRY', '2026-01-02', null, 'payment_succeeded', true, sup.id],
    ]);
    assert.deepEqual(await kayitlar(o.id, 'subscription.extension_type'), [a, b, c].map((x) => ({ actor_id: sup.id, metadata: { event_id: x.event_id, extension_type: x.extension_type } })));
    assert.equal((await kayitlar(o.id, 'subscription.extended')).length, 3, 'PX denetimi aynen');
  });

  test('UT-04 türsüz eski fonksiyon oturuma kapalı', async (t) => {
    if (skip) return t.skip(skip);
    const o = await w.org('d', { sahip: 'owner' });
    const once = await iz(o.id);
    for (const client of [sup.client, o.u.sahip.client, service, anon]) assert.equal((await client.rpc('platform_extend_subscription', { p_org: o.id, p_period_end: gun(60) })).error?.code, '42501');
    assert.equal(await iz(o.id), once);
  });

  test('UT-05 askıdaki ofis, PX hataları ve eşzamanlı uzatma', async (t) => {
    if (skip) return t.skip(skip);
    const o = await w.org('e', { sahip: 'owner' });
    const g = { p_org: o.id, p_period_end: gun(60), ...HAVALE };
    const ikili = await Promise.all([sup.client.rpc(FN, g), sup.client.rpc(FN, g)]);
    assert.deepEqual(ikili.map((r) => r.error?.message ?? r.data.result).sort(), ['applied', 'not_forward']);
    assert.equal((await uzat(sup.client, o.id, 30, UCRETSIZ)).error?.message, 'not_forward');
    assert.equal((await uzat(sup.client, o.id, 500, UCRETSIZ)).error?.message, 'invalid_period_end');
    assert.equal((await uzat(sup.client, randomUUID(), 60, UCRETSIZ)).error?.message, 'not_found');
    ok(await service.from('organizations').update({ status: 'suspended' }).eq('id', o.id));
    assert.equal(ok(await uzat(sup.client, o.id, 90, HAVALE)).result, 'org_not_active');
    assert.equal((await olaylar(o.id)).length, 1);
    assert.equal((await kayitlar(o.id, 'subscription.extension_type')).length, 1);
    assert.equal((await kayitlar(o.id, 'subscription.extension_rejected')).length, 1);
  });

  test('UT-06 kısıtlar tabloda da geçerli', async (t) => {
    if (skip) return t.skip(skip);
    const o = await w.org('f', { sahip: 'owner' });
    const ekle = (alan) => {
      const x = { provider: 'manual', status: 'succeeded', extension_type: 'bank_transfer', amount: 10, currency: 'TRY', paid_on: '2026-01-02', document_no: null, ...alan };
      const v = Object.values(x).map((y) => (y === null ? 'null' : `'${y}'`)).join(', ');
      return () => psql(`begin; insert into public.subscription_payment_events (organization_id, provider_event_id, ${Object.keys(x).join(', ')}) values ('${o.id}', 'kisit-${randomUUID()}', ${v}); rollback;`);
    };
    ekle({})();
    ekle({ extension_type: 'free', amount: null, currency: null, paid_on: null })();
    for (const x of [{ extension_type: 'cash' }, { extension_type: 'free' }, { extension_type: null }, { provider: 'deneme' }, { status: 'cancelled' }, { amount: null }, { amount: 0 }, { amount: 1000000.01 }, { currency: null }, { currency: 'USD' }, { paid_on: null }, { paid_on: '2019-12-31' }, { document_no: 'a b' }])
      assert.throws(ekle(x), /extension_type_check/, JSON.stringify(x));
  });

  test('UT-07 kayıt ve düzeltme değişmez, silinmez; yönetici hesabı silinince yalnız bağ boşalır', async (t) => {
    if (skip) return t.skip(skip);
    const o = await w.org('g', { sahip: 'owner' });
    const gecici = await w.user('gecici');
    ok(await service.from('profiles').update({ is_super_admin: true }).eq('id', gecici.id));
    await elevateToAal2(gecici.client, `uztur-g-${w.run}`);
    ok(await uzat(gecici.client, o.id, 60, HAVALE));
    const [olay] = await olaylar(o.id);
    ok(await duzelt(gecici.client, olay.id, 0, UCRETSIZ));
    const once = await iz(o.id);
    const T = ['subscription_payment_events', 'subscription_extension_corrections'];
    for (const client of [service, sup.client, o.u.sahip.client, anon])
      for (const tablo of T) {
        for (const r of [await client.from(tablo).update({ amount: 5 }).eq('organization_id', o.id).select('id'), await client.from(tablo).delete().eq('organization_id', o.id).select('id')]) assert.ok(r.error || r.data.length === 0, tablo);
      }
    assert.match((await service.from('subscription_payment_events').delete().eq('id', olay.id)).error?.message ?? '', /extension_record_immutable/);
    assert.match((await service.from('organizations').delete().eq('id', o.id)).error?.message ?? '', /extension_record_immutable/, 'ofis satırı da silinemez');
    // Veritabanı sahibi de izin yazmadan ya da başka ofisin kimliğiyle silemez; izin yalnız silmeyi açar, değiştirmeyi açmaz
    for (const sql of [
      ...T.flatMap((x) => [`delete from public.${x} where organization_id = '${o.id}'`, `update public.${x} set amount = 5 where organization_id = '${o.id}'`]),
      `set local karays.ofis_silme = '${randomUUID()}'; delete from public.organizations where id = '${o.id}'`,
      `set local karays.ofis_silme = '${o.id}'; update public.subscription_payment_events set amount = 5 where id = '${olay.id}'`,
    ]) assert.throws(() => psql(`begin; ${sql}; commit;`), /extension_record_immutable/, sql);
    assert.equal(await iz(o.id), once);
    assert.throws(() => psql(`begin; update public.subscription_payment_events set created_by = '${sup.id}' where id = '${olay.id}'; commit;`), /extension_record_immutable/, 'kaydı başkasına mal etmek');

    ok(await service.auth.admin.deleteUser(gecici.id));
    const [sonra] = await olaylar(o.id);
    assert.deepEqual(sonra, { ...olay, created_by: null });
    assert.deepEqual((await duzeltmeler(o.id)).map((x) => [x.seq, x.extension_type, x.created_by]), [[1, 'free', null]]);
  });
});

describe('UT düzeltme', () => {
  test('UT-08 düzeltme ayrı satırdır; dönem değişmez; zincir kim, ne zaman ve neden taşır', async (t) => {
    if (skip) return t.skip(skip);
    const o = await w.org('k', { sahip: 'owner' });
    ok(await uzat(sup.client, o.id, 60, UCRETSIZ));
    const [olay] = await olaylar(o.id);
    const abone = async () => psql(`select json_agg(t) from public.subscriptions t where organization_id = '${o.id}'`);
    const once = await abone();
    // Kapalı ofiste de düzeltilebilir: dönem değişmez
    ok(await service.from('organizations').update({ status: 'cancelled' }).eq('id', o.id));
    assert.deepEqual(ok(await duzelt(sup.client, olay.id, 0, { ...HAVALE, p_document_no: 'DK-1' }, 'havale seçilecekti')), { result: 'corrected', seq: 1 });
    assert.deepEqual(ok(await duzelt(sup.client, olay.id, 1, { ...HAVALE, p_amount: '1300' }, 'tutar yanlış')), { result: 'corrected', seq: 2 });
    assert.equal(ok(await duzelt(sup.client, olay.id, 2, UCRETSIZ, 'ücretsizmiş')).seq, 3);
    assert.deepEqual((await olaylar(o.id)), [olay], 'özgün satır aynı');
    assert.equal(await abone(), once, 'dönem ve abonelik aynı');
    const gecmis = ok(await sup.client.rpc('platform_extension_history', { p_org: o.id }));
    assert.deepEqual(gecmis.map((x) => [x.event_id, x.seq, x.extension_type, x.amount, x.currency, x.paid_on, x.document_no, x.reason, x.created_by_name]), [
      [olay.id, 0, 'free', null, null, null, null, null, 'Uzatma Yöneticisi'],
      [olay.id, 1, 'bank_transfer', 1250.5, 'TRY', '2026-01-02', 'DK-1', 'havale seçilecekti', 'Uzatma Yöneticisi'],
      [olay.id, 2, 'bank_transfer', 1300, 'TRY', '2026-01-02', null, 'tutar yanlış', 'Uzatma Yöneticisi'],
      [olay.id, 3, 'free', null, null, null, null, 'ücretsizmiş', 'Uzatma Yöneticisi'],
    ]);
    assert.ok(gecmis.every((x, i) => Math.abs(Date.now() - Date.parse(x.created_at)) < 120_000 && (i === 0 || x.created_at >= gecmis[i - 1].created_at)));
    assert.deepEqual(await kayitlar(o.id, 'subscription.extension_corrected'), [['bank_transfer', 1], ['bank_transfer', 2], ['free', 3]].map(([tur, seq]) => ({ actor_id: sup.id, metadata: { event_id: olay.provider_event_id, extension_type: tur, seq } })));
  });

  test('UT-09 düzeltmenin retleri; eşzamanlı iki düzeltmeden yalnız biri eklenir', async (t) => {
    if (skip) return t.skip(skip);
    const o = await w.org('m', { sahip: 'owner' });
    ok(await uzat(sup.client, o.id, 60, HAVALE));
    const [olay] = await olaylar(o.id);
    const eski = `manual-ext-${randomUUID()}`;
    ok(await service.rpc('platform_apply_payment_event', { p_provider: 'manual', p_event_id: eski, p_kind: 'payment_succeeded', p_occurred_at: new Date().toISOString(), p_org: o.id, p_period_end: gun(70) }));
    const tursuz = (await olaylar(o.id)).find((x) => x.provider_event_id === eski);
    const once = await iz(o.id);
    const ret = async (hata, ...args) => assert.equal((await duzelt(sup.client, ...args)).error?.message, hata, JSON.stringify(args));
    for (const [girdi, hata] of RETLER()) await ret(hata, olay.id, 0, girdi);
    await ret('correction_unchanged', olay.id, 0, HAVALE);
    await ret('correction_conflict', olay.id, 1, UCRETSIZ);
    await ret('correction_conflict', olay.id, null, UCRETSIZ);
    await ret('not_correctable', tursuz.id, 0, UCRETSIZ);
    await ret('not_correctable', randomUUID(), 0, UCRETSIZ);
    for (const neden of [null, '', '  ', 'ab', 'x'.repeat(201), 'iki\nsatır', 'gizli\u202eyazı', 'sıfır\u200bgenişlik']) await ret('invalid_reason', olay.id, 0, UCRETSIZ, neden);
    for (const neden of ['TR33 0006 1005 1978 6457 8413 26 yanlış', 'kart 4111 1111 1111 1111']) await ret('reason_personal', olay.id, 0, UCRETSIZ, neden);
    assert.equal(await iz(o.id), once);

    const ikili = await Promise.all(['1', '2'].map((a) => duzelt(sup.client, olay.id, 0, { ...HAVALE, p_amount: a }, '12.05.2026 yerine 1.250,50')));
    assert.deepEqual(ikili.map((r) => r.error?.message ?? r.data.result).sort(), ['corrected', 'correction_conflict']);
    assert.equal((await duzeltmeler(o.id)).length, 1);
  });

  test('UT-10 ofis sahibi yalnız geçerli değeri, yalnız kendi ofisi için görür; işlem kaydında da iz yok', async (t) => {
    if (skip) return t.skip(skip);
    const [x, y] = [await w.org('n', { sahip: 'owner', yonetici: 'admin', danisman: 'agent' }), await w.org('p', { sahip: 'owner' })];
    ok(await uzat(sup.client, x.id, 60, UCRETSIZ));
    ok(await uzat(sup.client, x.id, 90, HAVALE));
    const [bir, iki] = await olaylar(x.id);
    ok(await duzelt(sup.client, bir.id, 0, { ...HAVALE, p_amount: '700' }, 'gizli neden'));
    const oku = async (c, org) => ok(await c.rpc('extension_payments', org ? { p_org: org } : {})).filter((r) => [x.id, y.id].includes(r.organization_id)).sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
    const an = (e) => ({ organization_id: x.id, created_at: e.created_at, occurred_at: e.occurred_at, period_end: e.period_end });
    const beklenen = [
      { id: bir.id, ...an(bir), extension_type: 'bank_transfer', amount: 700, currency: 'TRY', paid_on: '2026-01-02', corrections: 1 },
      { id: iki.id, ...an(iki), extension_type: 'bank_transfer', amount: 1250.5, currency: 'TRY', paid_on: '2026-01-02', corrections: 0 },
    ];
    for (const org of [null, x.id]) {
      assert.deepEqual(await oku(sup.client, org), beklenen);
      assert.deepEqual(await oku(x.u.sahip.client, org), beklenen.map((r) => ({ ...r, corrections: null })), 'düzeltildiği bile söylenmez');
    }
    for (const c of [x.u.yonetici.client, x.u.danisman.client, y.u.sahip.client, supAal1.client]) for (const org of [null, x.id]) assert.deepEqual(await oku(c, org), []);
    assert.equal((await anon.rpc('extension_payments', { p_org: x.id })).error?.code, '42501');
    const ofistekiler = [x.u.sahip.client, x.u.yonetici.client, x.u.danisman.client, y.u.sahip.client];
    for (const c of [...ofistekiler, supAal1.client]) assert.deepEqual(ok(await c.from('subscription_extension_corrections').select('*')), []);
    assert.equal((await anon.from('subscription_extension_corrections').select('id')).error?.code, '42501');

    // Özgün satır (eski tutar, belge numarası, yazan) ofise kapalı; türü olmayan ödeme satırı açık kalır
    ok(await service.rpc('platform_apply_payment_event', { p_provider: 'manual', p_event_id: `ut10-${w.run}`, p_kind: 'payment_succeeded', p_occurred_at: new Date().toISOString(), p_org: x.id, p_period_end: gun(100) }));
    const satirlar = async (c) => ok(await c.from('subscription_payment_events').select('id, provider_event_id').eq('organization_id', x.id).order('created_at')).map((r) => r.provider_event_id);
    assert.deepEqual(await satirlar(x.u.sahip.client), [`ut10-${w.run}`]);
    assert.deepEqual(await satirlar(sup.client), [bir.provider_event_id, iki.provider_event_id, `ut10-${w.run}`]);

    // İşlem kaydı: tür ve düzeltme platformundur; ofisin öteki kayıtları (uzatmanın kendisi dâhil) açık kalır
    const islemler = async (c) => ok(await c.from('audit_logs').select('action, metadata').eq('organization_id', x.id).like('action', 'subscription.extension%'));
    assert.deepEqual((await islemler(sup.client)).map((r) => r.action).sort(), ['subscription.extension_corrected', 'subscription.extension_type', 'subscription.extension_type']);
    for (const c of [...ofistekiler, supAal1.client]) assert.deepEqual(await islemler(c), []);
    for (const c of [x.u.sahip.client, x.u.yonetici.client]) assert.equal(ok(await c.from('audit_logs').select('id').eq('organization_id', x.id).eq('action', 'subscription.extended')).length, 2);
  });
});
