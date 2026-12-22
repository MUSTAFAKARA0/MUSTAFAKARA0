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
import { currentEnd, initialPlanSelection, PLAN_CONFIRM_CODE, planChangeWarning, trialEndLostMessage, trialEndToKeep } from '@/modules/billing/plan-change';
import { extensionAvailable, trialEndAvailable } from '@/modules/billing/rpc-probe';
import { presetRenewalDay } from '@/modules/billing/subscription-term';
import { termPolicy, termRule } from '@/modules/billing/term-rules';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const NOW = new Date('2027-01-15T07:00:00Z');
const at = (days) => new Date(NOW.getTime() + days * 86_400_000).toISOString();
const active = (renewalAt) => ({ status: 'active', trialEndsAt: null, renewalAt });
const trial = (trialEndsAt) => ({ status: 'trialing', trialEndsAt, renewalAt: null });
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
    assert.match(planChangeWarning(active(at(20)), 'past_due', null, NOW), /yeniden başlar.*silinir/);
    assert.match(planChangeWarning(active(at(-3)), 'past_due', null, NOW), /yeniden başlar/);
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

  test('korunacak bitiş: yalnız deneme → deneme ve 1 günden fazla kalmışsa', () => {
    assert.equal(trialEndToKeep(trial(at(60)), 'trialing', NOW)?.toISOString(), at(60));
    assert.equal(trialEndToKeep(trial(at(60)), 'active', NOW), null);
    assert.equal(trialEndToKeep(active(at(60)), 'trialing', NOW), null);
    assert.equal(trialEndToKeep(trial(at(0.5)), 'trialing', NOW), null);
    assert.match(planChangeWarning(trial(at(-2)), 'trialing', null, NOW), /yeni deneme açar/);
    assert.equal(currentEnd({ status: 'cancelled', trialEndsAt: null, renewalAt: at(5) }), null);
  });
});

/** Yanıtlar: fonksiyon adı → hata (GET yoklaması `fn:get` adıyla ayrılır) */
function fake(errors = {}, aal = 'aal2') {
  const calls = [];
  const supabase = {
    rpc: async (fn, args, options) => {
      const key = options?.get ? `${fn}:get` : fn;
      calls.push([key, args]);
      return { data: null, error: errors[key] ?? null };
    },
  };
  return { session: { supabase, mfa: { aal } }, calls };
}
const probeOk = { 'platform_set_trial_end:get': { code: 'P0001', message: 'invalid_trial_end' } };
const assign = (f, input) => runAction(() => assignOrganizationPlan(f.session, { orgId: ORG, plan: 'kurumsal', ...input }, NOW));

describe('plan atama: onay ve deneme bitişinin korunması', () => {
  test('G-05 yalnız paket: atamadan sonra bitiş aynı anla geri yazılır', async () => {
    const f = fake(probeOk);
    const res = await assign(f, { status: 'trialing', readCurrent: async () => trial(at(60)) });
    assert.deepEqual(res.data, { trialEndLost: null });
    assert.deepEqual(f.calls.slice(1), [
      ['platform_set_org_plan', { p_org: ORG, p_plan: 'kurumsal', p_status: 'trialing' }],
      ['platform_set_trial_end', { p_org: ORG, p_ends_at: at(60) }],
    ]);
    assert.equal(f.calls[0][0], 'platform_set_trial_end:get');
  });

  test('geri yazma başarısızsa eski bitiş hem dönüşte hem sunucu günlüğünde kalır (hata yanıtı ve kopan istek)', async (t) => {
    const log = t.mock.method(console, 'error', () => {});
    const input = { status: 'trialing', readCurrent: async () => trial(at(60)) };
    const res = await assign(fake({ ...probeOk, platform_set_trial_end: { code: 'XX000', message: 'x' } }), input);
    assert.deepEqual(res.data, { trialEndLost: at(60) });
    assert.deepEqual(log.mock.calls[0].arguments, ['deneme bitişi geri yazılamadı', { org: ORG, code: 'XX000', previousEnd: at(60) }]);

    const f = fake(probeOk);
    const rpc = f.session.supabase.rpc;
    f.session.supabase.rpc = async (fn, args, options) => {
      if (fn === 'platform_set_trial_end' && !options?.get) throw new TypeError('fetch failed');
      return rpc(fn, args, options);
    };
    assert.deepEqual((await assign(f, input)).data, { trialEndLost: at(60) });
    assert.equal(log.mock.calls[1].arguments[1].previousEnd, at(60));
  });

  test('kaybolan bitiş ekranda tarihle ve kalıcı uyarı olarak gösterilir', () => {
    assert.match(trialEndLostMessage('2027-03-16T07:00:00Z'), /Eski bitiş 16 Mart 2027;/);
    assert.match(read('src/app/actions/platform.ts'), /message: trialEndLostMessage\(res\.data\.trialEndLost\)/);
    const src = read('src/components/platform/org-controls.tsx');
    const outer = src.slice(src.indexOf('export function PlanForm('), src.indexOf('function PlanFields('));
    // Uyarı, atamadan sonra yeniden kurulan (key) alanların DIŞINDA durur
    assert.match(outer, /useState<string \| null>\(null\)[\s\S]*data-testid="plan-trial-lost"[\s\S]*<PlanFields key=/);
  });

  test('atamadan sonraki tazeleme bitene kadar form kilitli (arada yapılan seçim silinmez)', () => {
    const src = read('src/components/platform/org-controls.tsx');
    const form = src.slice(src.indexOf('function PlanFields('), src.indexOf('export function CreateOrgForm'));
    assert.match(form, /const busy = pending \|\| refreshing;/);
    for (const id of ['org-plan', 'org-sub', 'org-renewal']) assert.match(form, new RegExp(`id="${id}"[^>]*disabled=\\{busy\\}`), id);
    assert.match(form, /type="submit" loading=\{busy\}/);
  });

  test('form metni ve sunucu onayı aynı yoklamaya bağlı', () => {
    assert.match(read('src/components/platform/org-controls.tsx'), /trialEndReady\s+\? `Paket değişse de deneme bitişi korunur[\s\S]*korunamıyor/);
    assert.match(read('src/app/platform/(konsol)/organizasyonlar/[id]/page.tsx'), /'trialing' \? trialEndAvailable\(session\.supabase\)/);
    assert.match(read('src/modules/billing/plan-assign.ts'), /trialEndAvailable\(session\.supabase\)/);
  });

  test('bitişi yazan fonksiyon yoksa atamadan ÖNCE onay istenir', async () => {
    const f = fake({ 'platform_set_trial_end:get': { code: 'PGRST202' } });
    const input = { status: 'trialing', readCurrent: async () => trial(at(60)) };
    const res = await assign(f, input);
    assert.equal(res.code, PLAN_CONFIRM_CODE);
    assert.deepEqual(f.calls.map((c) => c[0]), ['platform_set_trial_end:get']);
    assert.equal((await assign(f, { ...input, confirmed: true })).ok, true);
    assert.equal(f.calls.at(-1)[0], 'platform_set_org_plan');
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
    for (const [probe, fn] of [[extensionAvailable, 'platform_extend_subscription'], [trialEndAvailable, 'platform_set_trial_end']]) {
      const seen = [];
      const client = (error) => ({ rpc: async (...a) => (seen.push(a), { error }) });
      assert.equal(await probe(client({ code: 'PGRST202' })), false);
      assert.equal(await probe(client({ code: 'P0001' })), true);
      assert.equal(await probe(client({ code: '42501' })), true);
      for (const [name, args, options] of seen) {
        assert.equal(name, fn);
        assert.deepEqual(options, { get: true });
        assert.equal(args.p_org, '00000000-0000-0000-0000-000000000000');
        assert.ok(new Date(args.p_period_end ?? args.p_ends_at) < NOW);
      }
    }
  });

  test('panel ve iki süresiz abonelik uyarısı duruma göre çalışan yolu gösterir', () => {
    const panel = read('src/components/platform/org-payments.tsx');
    assert.match(panel, /\{extensionReady \? \(\s+<ExtensionForm/);
    assert.match(panel, /data-testid="extension-unavailable"/);
    const detail = read('src/app/platform/(konsol)/organizasyonlar/[id]/page.tsx');
    assert.match(detail, /extensionAvailable\(session\.supabase\)/);
    assert.match(detail, /durum Aktif iken bir dönem sonu seçip uygulayın/);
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
