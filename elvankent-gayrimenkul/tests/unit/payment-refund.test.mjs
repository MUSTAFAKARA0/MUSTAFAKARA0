/**
 * Havale iadesi, dönemi ileri alan plan / deneme işleminde zorunlu tür seçimi ve ofise gösterilen yapan adı.
 * Veritabanı: tests/security/payment-refund.test.mjs · ekran: tests/e2e/billing-pages.spec.ts PAY-2, PAY-7 · silme: tests/security/ofis-teslim.test.mjs
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runAction } from '@/platform/actions';
import { officeActorLabel, PLATFORM_ACTOR } from '@/modules/audit/platform-actor';
import { officePayments, withExtensionPayments } from '@/modules/billing/extension-payments-read';
import { assignOrganizationPlan, setTrialEnd } from '@/modules/billing/plan-assign';
import { endedLateNote, keptLateStart, movesPeriodForward, PAST_DUE_UNAVAILABLE, PLAN_CONFIRM_CODE } from '@/modules/billing/plan-change';
import { groupRefundHistory, parseRefund, refundableAmount, REFUND_ERRORS, refundErrorField } from '@/modules/billing/refund';
import { periodPathsAvailable } from '@/modules/billing/rpc-probe';
import { PLATFORM_ISLEMLERI, PLATFORM_YAPAN } from '../../scripts/ofis-ortak.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const ORG = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2027-01-15T07:00:00Z');
const at = (days) => new Date(NOW.getTime() + days * 86_400_000).toISOString();
const active = (renewalAt) => ({ planId: 'baslangic', status: 'active', trialEndsAt: null, renewalAt });
const trial = (trialEndsAt) => ({ planId: 'baslangic', status: 'trialing', trialEndsAt, renewalAt: null });
const HAVALE = { type: 'bank_transfer', amount: '1.250,50', paidOn: '2027-01-10', documentNo: 'DK-1' };
const UCRETSIZ = { type: 'free', amount: '', paidOn: '', documentNo: '' };
const SQL_HAVALE = { p_type: 'bank_transfer', p_amount: '1250.50', p_paid_on: '2027-01-10', p_document_no: 'DK-1' };

function fake(errors = {}, aal = 'aal2') {
  const calls = [];
  const rpc = async (fn, args) => (calls.push([fn, args]), { data: null, error: errors[fn] ?? null });
  return { session: { supabase: { rpc }, mfa: { aal } }, calls };
}

describe('"Ödeme gecikmiş" ek süreyi yeniden başlatmaz', () => {
  const gecik = (sub) => ({ status: 'past_due', planId: 'baslangic', trialEndsAt: null, renewalAt: sub });
  const ata = (f, current) => runAction(() => assignOrganizationPlan(f.session, { orgId: ORG, plan: 'kurumsal', status: 'past_due', confirmed: true, readCurrent: async () => current }, NOW));

  test('korunacak başlangıç: gecikmiş ya da dönem sonu geçmiş aktif abonelik; ötekilerde ilk kez başlar', () => {
    const kept = (sub, target = 'past_due') => keptLateStart(sub, target, NOW);
    assert.equal(kept(gecik(at(-5))).since.toISOString(), at(-5));
    assert.equal(kept(gecik(at(4))).since.toISOString(), at(4), 'ödenmiş dönemi süren gecikme');
    assert.deepEqual(kept(gecik(null)), { since: null }, 'başlangıcı yazılmamış eski satır');
    assert.equal(kept(active(at(-3))).since.toISOString(), at(-3));
    for (const sub of [active(at(3)), active(null), trial(at(-3)), trial(at(3)), null, { status: null, trialEndsAt: null, renewalAt: null }]) assert.equal(kept(sub), false);
    assert.equal(kept(gecik(at(-5)), 'active'), false);
  });

  test('etkin aboneliği görünmeyen ofiste ek süre verilmeyebileceği yazılır; öteki seçimlerde yazılmaz', () => {
    const biten = [null, 'cancelled', 'expired'].map((status) => ({ status, trialEndsAt: null, renewalAt: null }));
    for (const sub of [null, ...biten]) {
      assert.match(endedLateNote(sub, 'past_due'), /etkin aboneliği yok\. Önceki aboneliğinin süresi bittiyse yeniden ek süre verilmeyebilir\./);
      for (const hedef of ['active', 'trialing']) assert.equal(endedLateNote(sub, hedef), null);
    }
    for (const sub of [gecik(at(-5)), gecik(null), active(at(3)), active(at(-3)), trial(at(3))]) assert.equal(endedLateNote(sub, 'past_due'), null);
  });

  test('geçiş varken atanır; yokken ek süresi işleyen ofiste hiçbir şey yazılmaz, ilk seçim eskisi gibi çalışır', async () => {
    for (const sub of [gecik(at(-5)), gecik(null), active(at(-3))]) {
      const yeni = fake();
      assert.equal((await ata(yeni, sub)).ok, true);
      assert.deepEqual(yeni.calls.map(([fn]) => fn), ['platform_set_org_plan_typed']);
      const eski = fake({ platform_set_org_plan_typed: { code: 'PGRST202' } });
      const r = await ata(eski, sub);
      assert.deepEqual([r.ok, r.code, r.error], [false, 'past_due_unavailable', PAST_DUE_UNAVAILABLE]);
      assert.deepEqual(eski.calls.map(([fn]) => fn), ['platform_set_org_plan_typed'], 'eski fonksiyon çağrılmaz');
    }
    const ilk = fake({ platform_set_org_plan_typed: { code: 'PGRST202' } });
    assert.equal((await ata(ilk, active(at(3)))).ok, true);
    assert.deepEqual(ilk.calls.map(([fn]) => fn), ['platform_set_org_plan_typed', 'platform_set_org_plan']);
  });
});

describe('IK-U dönemi ileri alan işlem', () => {
  test('IK-U1 ileri kuralı: Türkiye günü olarak daha geç bitiş; süresize bitiş ve gecikmişe atama ileri değildir', () => {
    const son = (iso) => new Date(iso);
    const ileri = (sub, hedef, bitis = null) => movesPeriodForward(sub, hedef, bitis, NOW);
    assert.equal(ileri(active('2027-02-10T10:00:00Z'), 'active', son('2027-02-10T20:59:59Z')), false, 'aynı gün');
    assert.equal(ileri(active('2027-02-10T10:00:00Z'), 'active', son('2027-02-11T20:59:59Z')), true);
    assert.equal(ileri(active(at(60)), 'active', son(at(30))), false);
    assert.equal(ileri(active(at(-5)), 'active', son(at(30))), true, 'süresi geçmiş');
    assert.equal(ileri(active(null), 'active', son(at(300))), false, 'süresiz');
    assert.equal(ileri({ status: 'past_due', trialEndsAt: null, renewalAt: null }, 'active', son(at(30))), true);
    assert.equal(ileri(trial(at(60)), 'active', son(at(30))), false);
    assert.equal(ileri(trial(at(5)), 'active', son(at(30))), true);
    for (const sub of [active(at(5)), trial(at(5)), null]) assert.equal(ileri(sub, 'past_due'), false);
    assert.equal(ileri(trial(at(3)), 'trialing'), false, 'süren deneme korunur');
    assert.equal(ileri(trial(at(-3)), 'trialing'), true, 'yeni 14 gün');
    assert.equal(ileri(active(at(60)), 'trialing'), false);
    assert.equal(ileri(active(at(5)), 'trialing'), true);
    for (const sub of [null, { status: null, trialEndsAt: null, renewalAt: null }, { status: 'cancelled', trialEndsAt: null, renewalAt: at(90) }]) assert.equal(ileri(sub, 'active', son(at(30))), true, 'güncel abonelik yok');
  });

  const assign = (f, input) => runAction(() => assignOrganizationPlan(f.session, { orgId: ORG, plan: 'kurumsal', ...input }, NOW));
  const ILERI = { status: 'active', renewalDay: '2027-03-20', readCurrent: async () => active(at(20)) };
  const GERI = { status: 'active', renewalDay: '2027-01-25', confirmed: true, readCurrent: async () => active(at(20)) };
  const NEW = 'platform_set_org_plan_typed';

  test('IK-U2 ileri alırken seçimsiz ya da eksik istek veritabanına gitmez; seçim aynı çağrıyla yazılır', async () => {
    for (const [payment, code, field] of [[undefined, 'extension_type_required', 'type'], [{ ...HAVALE, amount: '' }, 'amount_required', 'amount'], [{ ...HAVALE, paidOn: '2027-01-16' }, 'invalid_paid_on', 'paidOn'], [{ ...UCRETSIZ, amount: '5' }, 'free_with_payment', 'type']]) {
      const f = fake();
      const r = await assign(f, { ...ILERI, payment });
      assert.deepEqual([r.ok, r.code, Object.keys(r.fieldErrors ?? {})], [false, code, [field]]);
      assert.deepEqual(f.calls, []);
    }
    const ort = { p_org: ORG, p_plan: 'kurumsal', p_status: 'active', p_renewal_at: '2027-03-20T20:59:59.000Z' };
    const h = fake();
    assert.equal((await assign(h, { ...ILERI, payment: HAVALE })).ok, true);
    assert.deepEqual(h.calls, [[NEW, { ...ort, ...SQL_HAVALE }]]);
    const u = fake();
    assert.equal((await assign(u, { ...ILERI, payment: UCRETSIZ })).ok, true);
    assert.deepEqual(u.calls, [[NEW, { ...ort, p_type: 'free' }]]);
    // Bitmiş denemeyi yenilemek hem seçim hem onay ister
    const y = fake();
    const yeni = { status: 'trialing', readCurrent: async () => trial(at(-2)) };
    assert.equal((await assign(y, yeni)).code, 'extension_type_required');
    assert.equal((await assign(y, { ...yeni, payment: UCRETSIZ })).code, PLAN_CONFIRM_CODE);
    assert.deepEqual(y.calls, []);
  });

  test('IK-U3 ileri almayan değişiklik sormaz; sessizce gönderilmiş ödeme bilgisi reddedilir', async () => {
    const f = fake();
    assert.equal((await assign(f, { ...GERI, payment: { ...UCRETSIZ, type: null } })).ok, true);
    assert.deepEqual(f.calls, [[NEW, { p_org: ORG, p_plan: 'kurumsal', p_status: 'active', p_renewal_at: '2027-01-25T20:59:59.000Z' }]]);
    const g = fake();
    assert.equal((await assign(g, { ...GERI, payment: HAVALE })).code, 'subscription_changed');
    assert.deepEqual(g.calls, []);
  });

  test('IK-U4 geçiş yokken ileri almak kapalı, eski fonksiyona düşmez; ileri almayan değişiklik eskisi gibi çalışır', async () => {
    const yok = { [NEW]: { code: 'PGRST202' } };
    const f = fake(yok);
    const r = await assign(f, { ...ILERI, payment: HAVALE });
    assert.deepEqual([r.code, f.calls.map((c) => c[0])], ['extension_unavailable', [NEW]]);
    assert.match(r.error, /payment_refund.*Hiçbir şey değişmedi/);
    const g = fake(yok);
    assert.equal((await assign(g, GERI)).ok, true);
    assert.deepEqual(g.calls.map((c) => c[0]), [NEW, 'platform_set_org_plan']);
  });

  test('IK-U5 veritabanının retleri: tür gerekli alanın altında; "ileri almıyor" sayfa eskidi demektir', async () => {
    const t = await assign(fake({ [NEW]: { code: '22023', message: 'extension_type_required' } }), GERI);
    assert.deepEqual([t.code, Object.keys(t.fieldErrors)], ['extension_type_required', ['type']]);
    assert.equal((await assign(fake({ [NEW]: { code: '22023', message: 'not_an_extension' } }), { ...ILERI, payment: UCRETSIZ })).code, 'subscription_changed');
  });

  test('IK-U5b bitişi görünmeyen aktif abonelik: kararı veritabanı verir; seçim gönderilince atama tamamlanır', async () => {
    const suresiz = { ...ILERI, readCurrent: async () => ({ planId: 'kurumsal', status: 'active', trialEndsAt: null, renewalAt: null }) };
    // İptal bildirimi olan abonelikte veritabanı seçim ister; form seçimi gösterir ve yeniden gönderir
    assert.equal((await assign(fake({ [NEW]: { code: '22023', message: 'extension_type_required' } }), suresiz)).code, 'extension_type_required');
    const f = fake();
    assert.equal((await assign(f, { ...suresiz, payment: HAVALE })).ok, true);
    assert.deepEqual(f.calls, [[NEW, { p_org: ORG, p_plan: 'kurumsal', p_status: 'active', p_renewal_at: '2027-03-20T20:59:59.000Z', ...SQL_HAVALE }]]);
    // Gerçekten süresizse veritabanı reddeder; ödeme alanları burada da denetlenir; geçiş yoksa seçim sessizce düşürülmez
    assert.equal((await assign(fake({ [NEW]: { code: '22023', message: 'not_an_extension' } }), { ...suresiz, payment: UCRETSIZ })).code, 'subscription_changed');
    const g = fake();
    assert.equal((await assign(g, { ...suresiz, payment: { ...HAVALE, amount: '' } })).code, 'amount_required');
    assert.deepEqual(g.calls, []);
    const h = fake({ [NEW]: { code: 'PGRST202' } });
    assert.equal((await assign(h, { ...suresiz, payment: UCRETSIZ })).code, 'extension_unavailable');
    assert.deepEqual(h.calls.map((c) => c[0]), [NEW]);
  });

  test('IK-U6 deneme bitişi: aynı kural', async () => {
    const son = (f, day, payment, current = trial(at(20))) => runAction(() => setTrialEnd(f.session, { orgId: ORG, day, payment, readCurrent: async () => current }));
    const T = 'platform_set_trial_end_typed';
    const f = fake();
    assert.equal((await son(f, '2027-03-20')).code, 'extension_type_required');
    assert.deepEqual(f.calls, []);
    assert.equal((await son(f, '2027-03-20', UCRETSIZ)).ok, true);
    assert.equal((await son(f, '2027-01-25')).ok, true);
    assert.deepEqual(f.calls, [[T, { p_org: ORG, p_ends_at: '2027-03-20T20:59:59.000Z', p_type: 'free' }], [T, { p_org: ORG, p_ends_at: '2027-01-25T20:59:59.000Z' }]]);
    const yok = { [T]: { code: 'PGRST202' } };
    const g = fake(yok);
    assert.equal((await son(g, '2027-03-20', UCRETSIZ)).code, 'extension_unavailable');
    assert.deepEqual(g.calls.map((c) => c[0]), [T]);
    const h = fake(yok);
    assert.equal((await son(h, '2027-01-25')).ok, true);
    assert.deepEqual(h.calls.map((c) => c[0]), [T, 'platform_set_trial_end']);
    for (const [message, code] of [['invalid_trial_end', 'invalid_trial_end'], ['no_trial_subscription', 'no_trial']]) assert.equal((await son(fake({ [T]: { code: 'P0001', message } }), '2027-01-25')).code, code);
    assert.equal((await son(fake(), '2027-02-30', UCRETSIZ)).ok, false);
  });

  test('IK-U7 yoklama salt okunur; dönemi ileri alan başka fonksiyon çağrısı kodda yok', async () => {
    const seen = [];
    const client = (code) => ({ rpc: async (...a) => (seen.push(a), { error: { code } }) });
    assert.deepEqual([await periodPathsAvailable(client('PGRST202')), await periodPathsAvailable(client('42501'))], [false, true]);
    assert.deepEqual([seen[0][0], seen[0][2]], [NEW, { get: true }]);
    assert.doesNotMatch(read('src/app/actions/platform.ts'), /rpc\('platform_set_(org_plan|trial_end)/, 'yalnız plan-assign.ts');
  });
});

describe('IK-U iade', () => {
  const kod = (x) => { const r = parseRefund(x, NOW); return r.ok ? r.value : r.code; };
  const IADE = { amount: '100,5', refundedOn: '2027-01-12', documentNo: '' };

  test('IK-U10 tutar ve tarih zorunlu, belge no isteğe bağlı; iade diliyle ileti', () => {
    assert.deepEqual(kod(IADE), { amount: '100.50', refundedOn: '2027-01-12', documentNo: null });
    assert.equal(kod({ ...IADE, documentNo: ' D-1 ' }).documentNo, 'D-1');
    for (const v of ['', '  ', null, undefined]) assert.deepEqual([kod({ ...IADE, amount: v }), kod({ ...IADE, refundedOn: v })], ['amount_required', 'paid_on_required']);
    for (const v of ['1250.50', '0', '1.000.000,01', 5]) assert.equal(kod({ ...IADE, amount: v }), 'invalid_amount');
    for (const v of ['2027-01-16', '2027-02-30', 5]) assert.equal(kod({ ...IADE, refundedOn: v }), 'invalid_paid_on');
    assert.equal(kod({ ...IADE, documentNo: 'TR330006100519786457841326' }), 'document_no_personal');
    for (const x of [null, undefined, 'x']) assert.equal(kod(x), 'amount_required');
    assert.match(parseRefund({ ...IADE, refundedOn: '' }, NOW).error, /İade tarihi/);
    assert.match(REFUND_ERRORS.paid_on_required, /İade tarihi/);
    assert.deepEqual(['refund_exceeds_payment', 'refund_before_payment', 'invalid_reason', 'forbidden'].map(refundErrorField), ['amount', 'paidOn', 'reason', null]);
  });

  const k = (refund_id, seq, amount, x = {}) => ({ event_id: 'e1', refund_id, seq, voided: false, amount, currency: 'TRY', refunded_on: '2027-01-1' + seq, document_no: null, reason: null, created_at: `2027-01-1${seq}T00:00:00Z`, created_by_name: 'x', ...x });
  test('IK-U11 zincir ve kalan tutar: geçerli iade son kayıttır, geçersiz sayılan toplama girmez; kuruş kaybolmaz', () => {
    const g = groupRefundHistory([k('b', 1, 0.2), k('a', 0, 5), k('b', 0, 9), k('c', 1, null, { voided: true }), k('c', 0, 50), { ...k('d', 0, 70), event_id: 'e2' }]);
    assert.deepEqual(g.get('e1').map((r) => [r.refundId, r.current.amount, r.current.voided, r.chain.map((x) => x.seq)]), [['a', 5, false, [0]], ['b', 0.2, false, [0, 1]], ['c', null, true, [0, 1]]]);
    assert.equal(refundableAmount(5.3, g.get('e1')), 0.1);
    assert.equal(refundableAmount(5.2, g.get('e1')), 0);
    assert.equal(refundableAmount(70, []), 70);
    assert.equal(g.get('e2').length, 1);
  });

  test('IK-U12 eylemler: yalnız iki adımlı süper yönetici, yalnız veritabanı fonksiyonu; ödeme düzeltmesinin iade retleri çevrilir', () => {
    const src = read('src/app/actions/billing.ts');
    for (const [ad, fn] of [['addRefund', 'platform_add_refund'], ['correctRefund', 'platform_correct_refund']]) {
      const govde = src.slice(src.indexOf(`export async function ${ad}`)).split('\n}\n')[0];
      assert.match(govde, /requireSuperAdmin\(\)/);
      assert.match(govde, /mfa\.aal !== 'aal2'/);
      assert.match(govde, new RegExp(`rpc\\('${fn}'`));
      assert.doesNotMatch(govde, /\.from\(|refreshPublicSite/, 'dönem değişmez');
    }
    for (const c of ['refund_blocks_free', 'amount_below_refunds', 'paid_on_after_refund']) assert.match(src, new RegExp(`${c}: '`));
    const ekran = read('src/components/platform/refund-records.tsx');
    assert.match(ekran, /dönem[^<]*değiştirmez/i);
    assert.match(ekran, /NO_PERSONAL_DATA/);
  });
});

describe('IK-U ofisin gördüğü', () => {
  const istemci = (yanitlar) => {
    const calls = [];
    return { calls, rpc: (fn, args) => {
      calls.push([fn, args]);
      const q = { order: () => q, limit: () => q, gte: () => q, then: (f, r) => Promise.resolve(yanitlar[fn]).then(f, r) };
      return q;
    } };
  };
  const satir = (id, x = {}) => ({ id, created_at: '2027-03-02T00:00:00Z', occurred_at: null, period_end: null, kind: 'payment_succeeded', status: 'succeeded', provider: 'manual', provider_event_id: `manual-ext-${id}`, extension_type: null, amount: null, currency: null, paid_on: null, ...x });

  test('IK-U20 geçiş varken yazanı olan bütün satırlar ve iadeler office_payments ile gelir; yoksa eski okuma', async () => {
    const yeni = istemci({ office_payments: { data: [satir('eski'), satir('havale', { created_at: '2027-03-03T00:00:00Z', extension_type: 'bank_transfer', amount: 700, refunds: [{ amount: 100, refunded_on: '2027-03-04' }] })], error: null } });
    const r = await officePayments(yeni, [satir('saglayici', { provider: 'iyzico', created_at: '2027-03-01T00:00:00Z' }), satir('eski')], ORG, 50);
    assert.deepEqual(r.rows.map((x) => x.id), ['havale', 'eski', 'saglayici'], 'aynı satır iki kez gelmez');
    assert.deepEqual(r.rows[0].refunds, [{ amount: 100, refunded_on: '2027-03-04' }]);
    assert.deepEqual(yeni.calls, [['office_payments', { p_org: ORG }]]);
    const eski = istemci({ office_payments: { data: null, error: { code: 'PGRST202' } }, extension_payments: { data: [], error: null } });
    assert.deepEqual([(await officePayments(eski, [satir('a')], ORG, 50)).failed, eski.calls.map((c) => c[0])], [false, ['office_payments', 'extension_payments']]);
    const hata = istemci({ office_payments: { data: null, error: { code: '57014' } } });
    assert.equal((await officePayments(hata, [], ORG, 50)).failed, true);
  });

  test('IK-U21 konsol listesi geçerli iade toplamını gösterir; okunamazsa sessiz kalmaz', async () => {
    const satirlar = [satir('a', { extension_type: 'bank_transfer', amount: 5 })];
    const gecerli = { data: [{ id: 'a', extension_type: 'bank_transfer', amount: 700, currency: 'TRY', paid_on: '2027-03-01', corrections: 0 }], error: null };
    const iade = (amount) => ({ refund_id: String(amount), event_id: 'a', amount, currency: 'TRY', refunded_on: '2027-03-04' });
    const r = await withExtensionPayments(istemci({ extension_payments: gecerli, extension_refunds: { data: [iade(0.1), iade(0.2)], error: null } }), satirlar, ORG);
    assert.deepEqual([r.failed, r.rows[0].refunded], [false, 0.3]);
    assert.equal((await withExtensionPayments(istemci({ extension_payments: gecerli, extension_refunds: { data: null, error: { code: 'PGRST202' } } }), satirlar, ORG)).failed, false);
    assert.equal((await withExtensionPayments(istemci({ extension_payments: gecerli, extension_refunds: { data: null, error: { code: '57014' } } }), satirlar, ORG)).failed, true);
  });

  test('IK-U22 platform işleminde ofise "KARAYS" yazar; ofisin kendi işlemi değişmez', () => {
    assert.equal(PLATFORM_ACTOR, 'KARAYS');
    for (const a of ['subscription.extended', 'subscription.plan_set', 'organization.status_changed', 'design_family.toggled', 'platform.x', 'plan.y']) assert.equal(officeActorLabel(a, 'Yönetici Adı'), 'KARAYS', a);
    for (const a of ['property.updated', 'site.published', 'settings.updated', 'planlar.x']) assert.equal(officeActorLabel(a, 'Ofis Kişisi'), 'Ofis Kişisi', a);
    assert.equal(officeActorLabel('subscription.changed', null), null, 'yapanı yazılmamış kayıt "Sistem" kalır');
    // Ofis ekranı bu etiketle, konsol gerçek adla okur
    assert.match(read('src/app/admin/(panel)/guvenlik/page.tsx'), /listAuditLogs\(ctx\.supabase, \{ viewer: 'office'/);
    for (const p of ['kayitlar/page.tsx', 'page.tsx', 'siteler/[id]/gecmis/page.tsx', 'organizasyonlar/[id]/page.tsx']) assert.match(read(`src/app/platform/(konsol)/${p}`), /listAuditLogs\(session\.supabase, \{ viewer: 'platform'/, p);
  });

  test('IK-U23 geçiş, uygulama ve teslim betiği aynı platform kodlarını ve aynı kapalı kayıtları kullanır', () => {
    const ik = read('supabase/pending/20270619000001_payment_refund.sql');
    const desen = ik.match(/p_action ~ '(\^\([^']+)'/)[1];
    assert.equal(desen, PLATFORM_YAPAN);
    assert.ok(read('src/modules/audit/platform-actor.ts').includes(desen), 'uygulama');
    const kapali = [...read('supabase/pending/20270618000001_extension_type.sql').matchAll(/create policy audit_extension_platform_only[^;]*action not in \(([^)]*)\)/g), ...ik.matchAll(/create policy audit_refund_platform_only[^;]*action not in \(([^)]*)\)/g)];
    assert.deepEqual(kapali.flatMap((m) => [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1])), PLATFORM_ISLEMLERI);
    for (const m of ik.matchAll(/write_audit\([^,]+, '([^']+)'/g)) assert.ok(PLATFORM_ISLEMLERI.includes(m[1]), m[1]);
  });
});
