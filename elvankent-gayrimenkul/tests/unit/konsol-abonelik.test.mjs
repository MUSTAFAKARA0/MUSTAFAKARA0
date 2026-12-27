/**
 * Konsol abonelik ekranı: mevcut süreyi koruyan plan ataması (plan-change.ts, plan-assign.ts), "süre dolunca ne olur" metinleri
 * (term-rules.ts), bekleyen fonksiyon yoklaması (rpc-probe.ts), askıya alma onayı ve ofise gösterilen KARAYS iletişimi.
 * Ekran akışları: tests/e2e/billing-pages.spec.ts PAY-2, PAY-3.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runAction } from '@/platform/actions';
import { assignOrganizationPlan } from '@/modules/billing/plan-assign';
import { currentEnd, initialPlanSelection, PLAN_CONFIRM_CODE, planChangeWarning, TRIAL_PLAN_UNAVAILABLE, trialEndToKeep } from '@/modules/billing/plan-change';
import { extensionAvailable, trialPlanChangeAvailable } from '@/modules/billing/rpc-probe';
import { presetRenewalDay } from '@/modules/billing/subscription-term';
import { termPolicy, termRule } from '@/modules/billing/term-rules';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const NOW = new Date('2027-01-15T07:00:00Z');
const at = (days) => new Date(NOW.getTime() + days * 86_400_000).toISOString();
const active = (renewalAt) => ({ status: 'active', trialEndsAt: null, renewalAt });
const trial = (trialEndsAt) => ({ planId: 'baslangic', status: 'trialing', trialEndsAt, renewalAt: null });
const ORG = '11111111-1111-4111-8111-111111111111';

describe('G-02 hazır dönem mevcut bitişten sayar', () => {
  test('erken ödeyen gün kaybetmez; bitmiş ya da bilinmeyen bitişte bugünden', () => {
    assert.equal(presetRenewalDay('1m', NOW, new Date('2027-02-10T20:59:59Z')), '2027-03-10');
    assert.equal(presetRenewalDay('1y', NOW, new Date('2027-01-31T20:59:59Z')), '2028-01-31');
    assert.equal(presetRenewalDay('1m', NOW, new Date('2027-01-31T20:59:59Z')), '2027-02-28');
    assert.equal(presetRenewalDay('1m', NOW, new Date('2027-01-01T20:59:59Z')), '2027-02-15');
    assert.equal(presetRenewalDay('1m', NOW, null), '2027-02-15');
  });

  test('geriye tarih uyarılır; aynı gün, ileri tarih ve bitmiş dönem uyarılmaz', () => {
    const cur = active('2027-02-10T20:59:59Z');
    assert.match(planChangeWarning(cur, 'active', new Date('2027-02-09T20:59:59Z'), NOW), /kalan günlerini kaybeder/);
    assert.equal(planChangeWarning(cur, 'active', new Date('2027-02-10T20:59:59Z'), NOW), null);
    assert.equal(planChangeWarning(cur, 'active', new Date('2027-03-10T20:59:59Z'), NOW), null);
    assert.equal(planChangeWarning(active(at(-5)), 'active', new Date(at(1)), NOW), null);
    // Süresiz aboneliğe tarih vermek konsolun istediği düzeltmedir; deneme bitişinden önceye ödeme dönemi uyarılır
    assert.equal(planChangeWarning(active(null), 'active', new Date(at(30)), NOW), null);
    assert.match(planChangeWarning(trial(at(60)), 'active', new Date(at(30)), NOW), /deneme bitişi/);
    assert.equal(planChangeWarning({ status: null, trialEndsAt: null, renewalAt: null }, 'trialing', null, NOW), null);
  });

  test('ödeme gecikmiş ve denemeye dönüş her zaman onay ister', () => {
    assert.match(planChangeWarning(active(at(20)), 'past_due', null, NOW), /bugün başlar.*bir kez.*silinir/);
    assert.match(planChangeWarning(trial(at(-3)), 'past_due', null, NOW), /bugün başlar.*bir kez/);
    // Ek süre zaten işliyorsa hiçbir şey kaybolmaz: onay istenmez
    assert.equal(planChangeWarning(active(at(-3)), 'past_due', null, NOW), null);
    assert.equal(planChangeWarning({ status: 'past_due', trialEndsAt: null, renewalAt: null }, 'past_due', null, NOW), null);
    assert.match(planChangeWarning(active(at(20)), 'trialing', null, NOW), /14 günlük denemeye geçer.*silinir/);
    assert.match(planChangeWarning(active(null), 'trialing', null, NOW), /14 günlük/);
  });
});

describe('G-05 form mevcut durum ve tarihle açılır', () => {
  test('başlangıç değerleri', () => {
    assert.deepEqual(initialPlanSelection(trial(at(60)), NOW), { status: 'trialing', renewalDay: '' });
    assert.deepEqual(initialPlanSelection(active('2027-02-10T20:59:59Z'), NOW), { status: 'active', renewalDay: '2027-02-10' });
    // Geçmiş, bugünkü ya da olmayan dönem sonu seçili gelmez: yönetici açıkça seçer
    for (const r of [at(-3), '2027-01-15T20:59:59Z', null]) assert.deepEqual(initialPlanSelection(active(r), NOW), { status: 'active', renewalDay: '' });
    assert.deepEqual(initialPlanSelection({ status: 'past_due', trialEndsAt: null, renewalAt: null }, NOW), { status: 'past_due', renewalDay: '' });
    assert.deepEqual(initialPlanSelection({ status: null, trialEndsAt: null, renewalAt: null }, NOW), { status: 'active', renewalDay: '' });
  });

  test('korunacak bitiş: yalnız deneme → deneme ve süre bitmemişse', () => {
    assert.equal(trialEndToKeep(trial(at(60)), 'trialing', NOW)?.toISOString(), at(60));
    assert.equal(trialEndToKeep(trial(at(60)), 'active', NOW), null);
    assert.equal(trialEndToKeep(active(at(60)), 'trialing', NOW), null);
    assert.equal(trialEndToKeep(trial(at(0.5)), 'trialing', NOW)?.toISOString(), at(0.5), '1 günden az kalan süre de korunur');
    assert.equal(planChangeWarning(trial(at(0.5)), 'trialing', null, NOW), null);
    assert.equal(trialEndToKeep(trial(at(-1)), 'trialing', NOW), null);
    assert.match(planChangeWarning(trial(at(-2)), 'trialing', null, NOW), /yeni deneme açar/);
    assert.equal(currentEnd({ status: 'cancelled', trialEndsAt: null, renewalAt: at(5) }), null);
  });
});

/** Dönemi ileri alan atamada zorunlu seçim (kuralları: tests/unit/payment-refund.test.mjs) */
const UCRETSIZ = { type: 'free', amount: '', paidOn: '', documentNo: '' };

/** Yanıtlar: fonksiyon adı → hata; data: fonksiyon adı → dönüş */
function fake(errors = {}, aal = 'aal2', data = {}) {
  const calls = [];
  const supabase = {
    rpc: async (fn, args) => {
      calls.push([fn, args]);
      return { data: data[fn] ?? null, error: errors[fn] ?? null };
    },
  };
  return { session: { supabase, mfa: { aal } }, calls };
}
const assign = (f, input) => runAction(() => assignOrganizationPlan(f.session, { orgId: ORG, plan: 'kurumsal', ...input }, NOW));

describe('plan atama: onay ve deneme bitişinin korunması', () => {
  const seen = { plan: 'baslangic', endsAt: at(60) };
  const input = { status: 'trialing', seenTrial: seen, readCurrent: async () => trial(at(60)) };
  const call = ['platform_change_trial_plan', { p_org: ORG, p_plan: 'kurumsal', p_expected_plan: 'baslangic', p_expected_trial_end: at(60) }];

  test('süren denemede yalnız paket: TEK veritabanı çağrısı; platform_set_org_plan ve platform_set_trial_end çağrılmaz', async () => {
    for (const [result, data] of [['changed', { result: 'changed' }], ['unchanged', { result: 'unchanged' }]]) {
      const f = fake({}, 'aal2', { platform_change_trial_plan: data });
      const res = await assign(f, input);
      assert.deepEqual(res.data, { result });
      assert.deepEqual(f.calls, [call]);
    }
  });

  test('ekran değeri gelmezse sunucunun okuduğu paket ve bitiş beklenir', async () => {
    const f = fake();
    assert.equal((await assign(f, { ...input, seenTrial: undefined })).ok, true);
    assert.deepEqual(f.calls, [call]);
  });

  test('fonksiyon yoksa (bekleyen migration) hiçbir şey yazılmaz; onaylı istek de iki adımlı yola düşmez', async () => {
    for (const confirmed of [false, true]) {
      const f = fake({ platform_change_trial_plan: { code: 'PGRST202' } });
      const res = await assign(f, { ...input, confirmed });
      assert.equal(res.code, 'trial_plan_unavailable');
      assert.equal(res.error, TRIAL_PLAN_UNAVAILABLE);
      assert.deepEqual(f.calls.map((c) => c[0]), ['platform_change_trial_plan']);
    }
    const src = read('src/modules/billing/plan-assign.ts');
    const degisiklik = src.slice(src.indexOf('async function changeTrialPlan'), src.indexOf('export interface TrialEndInput'));
    assert.ok(degisiklik.length > 0);
    assert.doesNotMatch(degisiklik, /platform_set_trial_end/, 'iki adımlı geri yazma yolu kodda kalmadı');
  });

  test('"Aktif" atama fonksiyon yokken de çalışır', async () => {
    const f = fake({ platform_change_trial_plan: { code: 'PGRST202' } });
    const res = await assign(f, { status: 'active', renewalDay: '2027-04-20', seenTrial: seen, payment: UCRETSIZ, readCurrent: async () => trial(at(60)) });
    assert.deepEqual(res.data, { result: 'assigned' });
    assert.deepEqual(f.calls.map((c) => c[0]), ['platform_set_org_plan_typed']);
  });

  test('abonelik arada değişmişse açıklanır, yazılmaz (veritabanı reddi ve sunucunun okuduğu durum)', async () => {
    for (const message of ['subscription_changed', 'no_trial_subscription', 'trial_expired']) {
      const res = await assign(fake({ platform_change_trial_plan: { code: 'P0001', message } }), input);
      assert.equal(res.code, 'subscription_changed', message);
      assert.match(res.error, /hiçbir şey yazılmadı.*yenileyip/);
    }
    // Ekran denemede DEĞİLDİ, arada başka yönetici 60 günlük denemeye geçirdi: paket sessizce değiştirilmez
    const g = fake();
    const other = await assign(g, { ...input, seenTrial: null, confirmed: true });
    assert.equal(other.code, 'subscription_changed');
    assert.deepEqual(g.calls, []);
    // Ekranda deneme, sunucuda ödenmiş abonelik: onaylı istek bile 300 günlük dönemi 14 günlük denemeye çevirmez
    const f = fake();
    const res = await assign(f, { ...input, confirmed: true, readCurrent: async () => active(at(300)) });
    assert.equal(res.code, 'subscription_changed');
    assert.deepEqual(f.calls, []);
  });

  test('yetki ve bilinmeyen hata: ret açıklanır, ikinci çağrı yapılmaz', async () => {
    const denied = fake({ platform_change_trial_plan: { code: '42501', message: 'forbidden' } });
    assert.equal((await assign(denied, input)).code, 'forbidden');
    const broken = fake({ platform_change_trial_plan: { code: 'XX000', message: 'x' } });
    assert.equal((await assign(broken, input)).ok, false);
    assert.equal(broken.calls.length, 1);
  });

  test('bitmiş denemede yeni 14 günlük deneme yalnız onayla açılır', async () => {
    const f = fake();
    const ended = { status: 'trialing', payment: UCRETSIZ, seenTrial: { plan: 'baslangic', endsAt: at(-2) }, readCurrent: async () => trial(at(-2)) };
    assert.equal((await assign(f, ended)).code, PLAN_CONFIRM_CODE);
    assert.deepEqual(f.calls, []);
    assert.deepEqual((await assign(f, { ...ended, confirmed: true })).data, { result: 'assigned' });
    assert.deepEqual(f.calls.map((c) => [c[0], c[1].p_type]), [['platform_set_org_plan_typed', 'free']]);
  });

  test('atamadan sonraki tazeleme bitene kadar form kilitli (arada yapılan seçim silinmez)', () => {
    const src = read('src/components/platform/org-controls.tsx');
    const form = src.slice(src.indexOf('function PlanFields('), src.indexOf('export function CreateOrgForm'));
    assert.match(form, /const busy = pending \|\| refreshing;/);
    for (const id of ['org-plan', 'org-sub', 'org-renewal']) assert.match(form, new RegExp(`id="${id}"[^>]*disabled=\\{busy\\}`), id);
    assert.match(form, /type="submit" loading=\{busy\}/);
  });

  test('form: ekranda görünen deneme gönderilir; fonksiyon yoksa düğme kapalı ve nedeni yazılı', () => {
    const src = read('src/components/platform/org-controls.tsx');
    assert.match(src, /const seenTrial = status === 'trialing' && trialEndsAt \? \{ plan: current \?\? '', endsAt: trialEndsAt \} : null;/);
    assert.match(src, /const trialPlanClosed = Boolean\(keptTrialEnd\) && !trialPlanReady;/);
    assert.match(src, /disabled=\{[^}]*\|\| trialPlanClosed \|\| periodClosed \|\| lateClosed\}/);
    assert.match(src, /trialPlanReady \? `Paket değişse de deneme bitişi korunur[^\n]*: TRIAL_PLAN_UNAVAILABLE\}/);
    assert.match(read('src/app/platform/(konsol)/organizasyonlar/[id]/page.tsx'), /'trialing' \? trialPlanChangeAvailable\(session\.supabase\)/);
  });

  test('G-02 geriye tarih onaysız yazılmaz, onayla yazılır', async () => {
    const f = fake();
    const input = { status: 'active', renewalDay: '2027-01-20', readCurrent: async () => active(at(60)) };
    const res = await assign(f, input);
    assert.equal(res.code, PLAN_CONFIRM_CODE);
    assert.deepEqual(f.calls, []);
    assert.equal((await assign(f, { ...input, confirmed: true })).ok, true);
    assert.equal(f.calls.length, 1);
  });

  test('onay yetkiyi gevşetmez: aal1 oturumda abonelik okunmaz, atama yapılmaz', async () => {
    const f = fake({}, 'aal1');
    let reads = 0;
    const res = await assign(f, { status: 'active', renewalDay: '2027-02-20', confirmed: true, readCurrent: async () => (reads++, active(at(5))) });
    assert.equal(res.code, 'forbidden');
    assert.equal(reads, 0);
    assert.deepEqual(f.calls, []);
  });
});

describe('G-03 uzatma fonksiyonu yoksa form kapalı görünür', () => {
  test('yoklama salt okunur (GET) ve reddedilen değerlerle; yalnız PGRST202 "yok" sayılır', async () => {
    for (const [probe, fn] of [[extensionAvailable, 'platform_extend_subscription'], [trialPlanChangeAvailable, 'platform_change_trial_plan']]) {
      const seen = [];
      const client = (error) => ({ rpc: async (...a) => (seen.push(a), { error }) });
      assert.equal(await probe(client({ code: 'PGRST202' })), false);
      assert.equal(await probe(client({ code: 'P0001' })), true);
      assert.equal(await probe(client({ code: '42501' })), true);
      for (const [name, args, options] of seen) {
        assert.equal(name, fn);
        assert.deepEqual(options, { get: true });
        assert.equal(args.p_org, '00000000-0000-0000-0000-000000000000');
        assert.ok(new Date(args.p_period_end ?? args.p_expected_trial_end) < NOW);
      }
    }
  });

  test('panel ve iki süresiz abonelik uyarısı duruma göre çalışan yolu gösterir', () => {
    const panel = read('src/components/platform/org-payments.tsx');
    assert.match(panel, /\{!extensionReady \? \([^]*?\) : !extensionTypeReady \? \([^]*?\) : \(\s+<ExtensionForm/);
    assert.match(panel, /data-testid="extension-unavailable"/);
    const detail = read('src/app/platform/(konsol)/organizasyonlar/[id]/page.tsx');
    assert.match(detail, /extensionAvailable\(session\.supabase\)/);
    assert.match(detail, /\{extensionReady && extensionTypeReady \? \(/, 'uzatma formu kapalıyken forma yönlendirilmez');
    assert.match(detail, /durum Aktif iken bir dönem sonu seçip uygulayın/);
    assert.match(read('src/app/platform/(konsol)/organizasyonlar/page.tsx'), /await extensionTypeAvailable\(session\.supabase\)/);
    assert.match(read('src/app/platform/(konsol)/organizasyonlar/page.tsx'), /extensionReady \? 'Ödemeler › Dönemi uzat/);
  });
});

describe('G-01 süre dolunca ne olur: metin veritabanı bayrağına göre', () => {
  const row = { enforced: true, paid_grace_days: 7, site_suspend_after_days: 30 };
  test('bayrak açık: denemede ek süre yok, ödenende 7 gün; 30 gün sonra site kapanır', () => {
    const t = termRule('trial', termPolicy(row));
    assert.match(t, /^Tarih geçince ek süre olmadan ofis kısıtlanır/);
    assert.match(t, /talep formları kapanır.*30 gün sonra ziyaretçi sitesi kapanır/);
    assert.match(termRule('paid', termPolicy({ ...row, paid_grace_days: 5, site_suspend_after_days: 45 })), /5 gün ek süre.*45 gün sonra/);
  });
  test('bayrak kapalı: kısıtlama yok; okunamadı: iki durum birlikte', () => {
    assert.match(termRule('trial', termPolicy({ ...row, enforced: false })), /kapalı: tarih geçince ofis kısıtlanmaz/);
    const unknown = termRule('trial', termPolicy(null));
    assert.match(unknown, /açıksa.*kısıtlanır.*Kapalıysa yalnız uyarı/);
    for (const kind of ['trial', 'paid']) assert.doesNotMatch(termRule(kind, termPolicy(null)), /\d|null/, 'ayar okunamadıysa gün sayısı yazılmaz');
    assert.match(termRule('paid', termPolicy(null)), /tarih geçince ek süre işler, sonra ofis kısıtlanır.*ayarda yazan sürenin sonunda ziyaretçi sitesi kapanır/);
    assert.match(termRule('paid', termPolicy({ ...row, paid_grace_days: 0 })), /^Tarih geçince ek süre olmadan ofis kısıtlanır/);
  });
  test('eski yanlış ipucu kalmadı', () => {
    assert.doesNotMatch(read('src/components/platform/org-controls.tsx'), /yalnız panelde gösterilen deneme süresi/);
  });
});

describe('G-04 askıya alma onayı ve G-06 iletişim', () => {
  test('üç durum da onay metni taşır; onaylı değer doğrudan kaydedilmez', () => {
    const detail = read('src/app/platform/(konsol)/organizasyonlar/[id]/page.tsx');
    for (const k of ['active', 'suspended', 'cancelled']) assert.match(detail, new RegExp(`\\b${k}: \\{ title: \`\\$\\{org\\.name\\}`));
    const ctl = read('src/components/panel/action-controls.tsx');
    assert.match(ctl, /if \(confirm\?\.\[next\]\) \{\s+setAsked\(next\);\s+setOpen\(true\);\s+return;/);
  });
  test('ofis sahibine yalnız kayıtlı KARAYS iletişimi gösterilir; uydurma değer yok', () => {
    const page = read('src/app/admin/(panel)/abonelik/page.tsx');
    assert.match(page, /<PlatformContact contact=\{contact\} \/>/);
    assert.match(page, /getPlatformContact\(\)/);
    assert.doesNotMatch(page, /platform yöneticinizle/);
    const c = read('src/components/admin/billing/platform-contact.tsx');
    assert.match(c, /if \(items\.length === 0\) return null;/);
    assert.doesNotMatch(c, /@[a-z]+\.(com|tr)|\+90/);
  });
});
