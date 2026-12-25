/**
 * Abonelik dönemi (ST): konsoldan elle "Aktif" atamada dönem sonu (src/modules/billing/subscription-term.ts), plan atama
 * eylem gövdesi (src/modules/billing/plan-assign.ts; sahte istemciyle: aal2 şartı, yeni kod + eski veritabanı PGRST202) ve
 * konsolun süresiz aktif abonelik uyarısı. Veritabanı tarafı tests/security/subscription-term.test.mjs (ST-01…08) ile sınanır.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MAX_RENEWAL_DAYS,
  RENEWAL_PRESETS,
  isOpenEndedActive,
  presetRenewalDay,
  renewalDayBounds,
  renewalEndFromDay,
  renewalEndError,
} from '../../src/modules/billing/subscription-term.ts';
import { PLAN_AAL2_REQUIRED, assignOrganizationPlan } from '../../src/modules/billing/plan-assign.ts';
import { runAction } from '../../src/platform/actions.ts';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const DAY = 86_400_000;

describe('ST dönem sonu yardımcıları', () => {
  test('hazır dönemler: +1 ay ve +1 yıl (İstanbul günü; ay sonu taşmaz)', () => {
    assert.deepEqual(RENEWAL_PRESETS.map((p) => [p.id, p.label]), [['1m', '+1 ay'], ['1y', '+1 yıl']]);
    // 15.01.2027 10:00 İstanbul
    const now = new Date('2027-01-15T07:00:00Z');
    assert.equal(presetRenewalDay('1m', now), '2027-02-15');
    assert.equal(presetRenewalDay('1y', now), '2028-01-15');
    // 31.01 + 1 ay = 28.02 (03.03 değil); 29.02 + 1 yıl = 28.02
    assert.equal(presetRenewalDay('1m', new Date('2027-01-31T07:00:00Z')), '2027-02-28');
    assert.equal(presetRenewalDay('1y', new Date('2028-02-29T07:00:00Z')), '2029-02-28');
    // UTC'de önceki gün, İstanbul'da 01.03 → 01.04
    assert.equal(presetRenewalDay('1m', new Date('2027-02-28T22:30:00Z')), '2027-04-01');
  });

  test('gün → İstanbul gün sonu; geçersiz gün null', () => {
    assert.equal(renewalEndFromDay('2027-02-15')?.toISOString(), '2027-02-15T20:59:59.000Z');
    for (const bad of ['', '2027-2-15', '15.02.2027', '2027-13-40', null, undefined]) assert.equal(renewalEndFromDay(bad), null, String(bad));
  });

  test('sınır: bugünden sonra, en çok 400 gün (veritabanıyla aynı)', () => {
    const now = new Date('2027-01-15T07:00:00Z');
    assert.equal(MAX_RENEWAL_DAYS, 400);
    assert.match(renewalEndError(new Date(now.getTime() - 1000), now), /bugünden sonra/);
    assert.match(renewalEndError(now, now), /bugünden sonra/);
    assert.match(renewalEndError(new Date(now.getTime() + 401 * DAY), now), /400 gün/);
    assert.equal(renewalEndError(new Date(now.getTime() + DAY), now), null);
    assert.equal(renewalEndError(new Date(now.getTime() + 400 * DAY), now), null);
  });

  test('D-6 "bugün" kabul edilmez (mesajla tutarlı); tarih alanı sınırları yarın … bugün+399 (sunucunun her zaman kabul ettiği son gün)', () => {
    // 15.01.2027 10:00 İstanbul; bugün seçilirse dönem sonu bu gece 23:59 olurdu
    const now = new Date('2027-01-15T07:00:00Z');
    assert.match(renewalEndError(renewalEndFromDay('2027-01-15'), now), /bugünden sonra/);
    assert.equal(renewalEndError(renewalEndFromDay('2027-01-16'), now), null);
    // İstanbul'da gece yarısından sonra (UTC'de önceki gün) "bugün" İstanbul günüdür
    const late = new Date('2027-01-15T21:30:00Z'); // 16.01 00:30 İstanbul
    assert.match(renewalEndError(renewalEndFromDay('2027-01-16'), late), /bugünden sonra/);
    assert.deepEqual(renewalDayBounds(now), { min: '2027-01-16', max: '2028-02-18' });
    const { min, max } = renewalDayBounds(now);
    assert.equal(renewalEndError(renewalEndFromDay(min), now), null);
    assert.equal(renewalEndError(renewalEndFromDay(max), now), null);
    // max'tan sonraki gün (bugün+400) her zaman 400 günü aşar: sunucu reddeder
    assert.match(renewalEndError(renewalEndFromDay('2028-02-19'), now), /400 gün/);
    // Hazır dönemler her zaman sınır içinde
    for (const p of RENEWAL_PRESETS) {
      const day = presetRenewalDay(p.id, now);
      assert.ok(day >= min && day <= max, `${p.id}: ${day}`);
    }
  });

  test('D-2 süresiz aktif: iptal bildirimi (cancelled_at) olan satır süresiz sayılmaz', () => {
    assert.equal(isOpenEndedActive({ subscription_status: 'active', renewal_at: null, cancelled_at: '2027-01-10T00:00:00Z' }), false);
    assert.equal(isOpenEndedActive({ subscription_status: 'active', renewal_at: null, cancelled_at: null }), true);
  });

  test('süresiz aktif: yalnız Aktif + dönem sonu yok', () => {
    assert.equal(isOpenEndedActive({ subscription_status: 'active', renewal_at: null }), true);
    assert.equal(isOpenEndedActive({ subscription_status: 'active', renewal_at: '2027-02-15T20:59:59Z' }), false);
    for (const s of ['trialing', 'past_due', 'cancelled', 'expired', null]) assert.equal(isOpenEndedActive({ subscription_status: s, renewal_at: null }), false, String(s));
  });
});

/** Sahte Supabase istemcisi: her çağrıyı kaydeder; rpc sonucu verilen yanıttır. rpc dışındaki her erişim (from, storage) kayda girer. */
function fakeSession(aal, rpcResult = { data: null, error: null }) {
  const calls = [];
  const supabase = {
    rpc: async (fn, args) => {
      calls.push(['rpc', fn, args]);
      return rpcResult;
    },
    from: (t) => {
      calls.push(['from', t]);
      throw new Error('beklenmeyen tablo erişimi');
    },
  };
  return { session: { supabase, mfa: { aal } }, calls };
}
const ORG = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2027-01-15T07:00:00Z');
const UCRETSIZ = { type: 'free', amount: '', paidOn: '', documentNo: '' };
/** Süresiz abonelik: bitiş vermek dönemi ileri almaz, ödeme bilgisi istenmez */
const ILERI_DEGIL = async () => ({ planId: 'profesyonel', status: 'active', trialEndsAt: null, renewalAt: null });

describe('ST plan atama eylemi (sahte istemci)', () => {
  test('O-1 aal1 süper yönetici: veritabanına gidilmez, anlaşılır Türkçe hata', async () => {
    const { session, calls } = fakeSession('aal1');
    const res = await runAction(() => assignOrganizationPlan(session, { orgId: ORG, plan: 'profesyonel', status: 'active', renewalDay: '2027-02-15' }, NOW));
    assert.equal(res.ok, false);
    assert.equal(res.code, 'forbidden');
    assert.equal(res.error, PLAN_AAL2_REQUIRED);
    assert.match(res.error, /^Bu işlem için iki adımlı doğrulama gerekir/);
    assert.deepEqual(calls, []);
    // Deneme ataması da (ödemesiz hak durumunu değiştirir) aal2 ister
    const trial = await runAction(() => assignOrganizationPlan(session, { orgId: ORG, plan: 'profesyonel', status: 'trialing' }, NOW));
    assert.equal(trial.code, 'forbidden');
    assert.deepEqual(calls, []);
  });

  test('D-5 yeni kod + eski veritabanı (PGRST202): açık hata, dönemi ileri almayan atama iki fonksiyonu sırayla yoklar, başka yazım yok', async () => {
    const { session, calls } = fakeSession('aal2', { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.platform_set_org_plan(p_org, p_plan, p_renewal_at, p_status) in the schema cache' } });
    const res = await runAction(() => assignOrganizationPlan(session, { orgId: ORG, plan: 'profesyonel', status: 'active', renewalDay: '2027-02-15', readCurrent: ILERI_DEGIL }, NOW));
    assert.equal(res.ok, false);
    assert.equal(res.code, 'renewal_unavailable');
    assert.match(res.error, /bekleyen migration ST/);
    const args = { p_org: ORG, p_plan: 'profesyonel', p_status: 'active', p_renewal_at: '2027-02-15T20:59:59.000Z' };
    assert.deepEqual(calls, [['rpc', 'platform_set_org_plan_typed', args], ['rpc', 'platform_set_org_plan', args]]);
  });

  test('aal2: Aktif dönem sonuyla, deneme dönem sonusuz gider; veritabanı reddi anlaşılır iletilir', async () => {
    const ok = fakeSession('aal2');
    assert.equal((await runAction(() => assignOrganizationPlan(ok.session, { orgId: ORG, plan: 'profesyonel', status: 'trialing', renewalDay: '2027-02-15', payment: UCRETSIZ }, NOW))).ok, true);
    assert.deepEqual(ok.calls, [['rpc', 'platform_set_org_plan_typed', { p_org: ORG, p_plan: 'profesyonel', p_status: 'trialing', p_type: 'free' }]]);
    const forbidden = fakeSession('aal2', { data: null, error: { code: '42501', message: 'forbidden' } });
    const r = await runAction(() => assignOrganizationPlan(forbidden.session, { orgId: ORG, plan: 'profesyonel', status: 'active', renewalDay: '2027-02-15', payment: UCRETSIZ }, NOW));
    assert.equal(r.code, 'forbidden');
    assert.equal(r.error, PLAN_AAL2_REQUIRED);
    const invalid = fakeSession('aal2', { data: null, error: { code: 'P0001', message: 'invalid_renewal_at' } });
    assert.equal((await runAction(() => assignOrganizationPlan(invalid.session, { orgId: ORG, plan: 'profesyonel', status: 'active', renewalDay: '2027-02-15', payment: UCRETSIZ }, NOW))).code, 'invalid_renewal_at');
  });

  test('istemci doğrulaması veritabanından önce: "bugün", geçersiz kurum ve plan reddedilir', async () => {
    for (const input of [
      { orgId: ORG, plan: 'profesyonel', status: 'active', renewalDay: '2027-01-15' },
      { orgId: ORG, plan: 'profesyonel', status: 'active', renewalDay: null },
      { orgId: 'x', plan: 'profesyonel', status: 'active', renewalDay: '2027-02-15' },
      { orgId: ORG, plan: 'Hack!', status: 'active', renewalDay: '2027-02-15' },
    ]) {
      const f = fakeSession('aal2');
      assert.equal((await runAction(() => assignOrganizationPlan(f.session, input, NOW))).ok, false, JSON.stringify(input));
      assert.deepEqual(f.calls, [], JSON.stringify(input));
    }
  });
});

describe('ST konsol: elle "Aktif" atama dönem sonu yazar; süresiz abonelikler uyarıyla görünür', () => {
  test('eylem süper yönetici oturumunu doğrular ve gövdeyi plan-assign modülüne bırakır', () => {
    const src = read('src/app/actions/platform.ts');
    const fn = src.slice(src.indexOf('export async function setOrganizationPlan'), src.indexOf('export async function setOrganizationTrialEnd'));
    assert.match(fn, /setOrganizationPlan\(\s*orgId: string,\s*plan: string,\s*status: string,\s*renewalDay\?: string \| null,\s*confirmed\?: boolean,/);
    assert.match(fn, /^\s+const session = await requireSuperAdmin\(\);/m);
    assert.match(fn, /await assignOrganizationPlan\(session, \{ orgId, plan, status, renewalDay, confirmed: confirmed === true, seenTrial: seen, payment, readCurrent \}\);/);
    assert.ok(fn.includes('currentSubscription(session') && fn.indexOf('requireSuperAdmin()') < fn.indexOf('currentSubscription(session'), 'önce yetki');
    const mod = read('src/modules/billing/plan-assign.ts');
    assert.match(mod, /session\.mfa\.aal !== 'aal2'/);
    assert.match(mod, /p_renewal_at: renewalAt/);
    assert.match(mod, /PGRST202/);
  });

  test('plan formu: Aktif seçiliyken dönem sonu alanı (zorunlu) ve 1 ay / 1 yıl kısayolu', () => {
    const src = read('src/components/platform/org-controls.tsx');
    const form = src.slice(src.indexOf('export function PlanForm'), src.indexOf('export function CreateOrgForm'));
    assert.match(form, /id="org-renewal"/);
    assert.match(form, /type="date"/);
    assert.match(form, /sub === 'active'/);
    assert.match(form, /RENEWAL_PRESETS\.map/);
    assert.match(form, /presetRenewalDay\(/);
    assert.match(form, /setOrganizationPlan\(orgId, plan, sub, sub === 'active' \? renewal : null, confirmed, seenTrial, forward \? payment\.value : null\)/);
    assert.match(form, /required/);
    // D-6: yarın … bugün+399 (sunucu sınırıyla aynı)
    assert.match(form, /min=\{bounds\.min\}/);
    assert.match(form, /max=\{bounds\.max\}/);
    // O-1: aal1 oturumda form gönderilemez, neden yazılır
    assert.match(form, /data-testid="plan-aal2-required"/);
    assert.match(form, /disabled=\{!aal2 \|\| \(sub === 'active' && !renewal\) \|\| trialPlanClosed \|\| periodClosed \|\| lateClosed\}/);
  });

  test('organizasyon sayfası süresiz aktif aboneliği uyarır ve dönem sonunu gösterir', () => {
    const src = read('src/app/platform/(konsol)/organizasyonlar/[id]/page.tsx');
    // D-2: veritabanı tanımı (Aktif, dönem sonu yok, iptal bildirimi yok); ofis durumu ne olursa olsun
    assert.match(src, /listOpenEndedOrgIds\(session, org\.id\)/);
    assert.match(src, /openEnded\.has\(org\.id\)/);
    // O-1: plan formuna oturumun aal2 olup olmadığı geçer
    assert.match(src, /aal2=\{session\.mfa\.aal === 'aal2'\}/);
    assert.match(src, /data-testid="open-ended-warning"/);
    assert.match(src, /dönem sonu \{formatDate\(org\.renewal_at\)\}/);
  });

  test('D-2 organizasyon listesi süresiz aktif abonelikleri ofis durumundan bağımsız listeler (askıdakiler dahil, iptal bildirimi hariç)', () => {
    const src = read('src/app/platform/(konsol)/organizasyonlar/page.tsx');
    assert.doesNotMatch(src, /r\.status === 'active' && isOpenEndedActive/);
    assert.match(src, /listOpenEndedOrgIds\(session\)/);
    assert.match(src, /data-testid="open-ended-list"/);
    assert.match(src, /href=\{`\/platform\/organizasyonlar\/\$\{r\.id\}`\}/);
    assert.match(src, /ORG_STATUS_LABELS\[r\.status\]\?\.label/);
    const q = read('src/modules/billing/open-ended.ts');
    assert.match(q, /rpc\('platform_open_ended_orgs'\)/);
    // Kesin tanım veritabanında (ST-09 davranışı sınar): Aktif, dönem sonu yok, iptal bildirimi yok
    const pending = read('supabase/pending/20270524000001_subscription_term.sql');
    const fn = pending.slice(pending.indexOf('create or replace function public.platform_open_ended_orgs'));
    assert.match(fn, /perform public\.assert_super_admin\(\);/);
    assert.match(fn, /s\.status = 'active' and s\.renewal_at is null and s\.cancelled_at is null/);
    assert.doesNotMatch(fn.slice(0, fn.indexOf('$$;')), /organizations/, 'ofis durumuna göre süzülmez');
  });

  test('veritabanı türleri yeni parametreyi içerir', () => {
    const types = read('src/types/supabase.ts');
    const block = types.slice(types.indexOf('platform_set_org_plan: {'), types.indexOf('platform_set_org_plan: {') + 400);
    assert.match(block, /p_renewal_at\?: string/);
  });
});

describe('D-3 ortak İstanbul günü modülü; süresiz abonelik uyarısı "Dönem uzat"a yönlendirir', () => {
  test('gün hesabı tek modülde: dönem sonu (ST) ve elle uzatma (PX) aynı yardımcıları kullanır', async () => {
    const day = await import('../../src/modules/billing/istanbul-day.ts');
    assert.equal(day.istanbulDayEnd('2027-02-15')?.toISOString(), '2027-02-15T20:59:59.000Z');
    for (const bad of ['2027-02-30', '2027-2-15', '', null, undefined]) assert.equal(day.istanbulDayEnd(bad), null, String(bad));
    assert.equal(day.istanbulDay(new Date('2027-02-28T22:30:00Z')), '2027-03-01');
    assert.equal(day.addMonthsDay('2027-01-31', 1), '2027-02-28');
    assert.equal(day.addMonthsDay('2028-02-29', 12), '2029-02-28');
    assert.equal(day.addMonthsDay('2027-11-15', 3), '2028-02-15');
    assert.equal(day.istanbulDayPlus(new Date('2027-01-15T21:30:00Z'), 1), '2027-01-17');
    for (const f of ['src/modules/billing/subscription-term.ts', 'src/modules/billing/manual-extension.ts']) {
      const src = read(f);
      assert.match(src, /from '@\/modules\/billing\/istanbul-day'/, f);
      assert.doesNotMatch(src, /T23:59:59\+03:00/, `${f}: gün sonu kopyası`);
      assert.doesNotMatch(src, /Date\.UTC\(year, month \+ 1, 0\)/, `${f}: ay sonu kopyası`);
      assert.doesNotMatch(src, /timeZone: TZ/, `${f}: saat dilimi kopyası`);
    }
  });

  test('konsol uyarıları süresiz aboneliği "Ödemeler › Dönemi uzat" yoluna yönlendirir (satır korunur)', () => {
    const detail = read('src/app/platform/(konsol)/organizasyonlar/[id]/page.tsx');
    const warn = detail.slice(detail.indexOf('data-testid="open-ended-warning"'), detail.indexOf('</p>', detail.indexOf('data-testid="open-ended-warning"')));
    assert.match(warn, /href="#odemeler"/);
    assert.match(warn, /Dönemi uzat/);
    assert.doesNotMatch(warn, /&quot;Aktif&quot; ile bir dönem sonu atayın/);
    const list = read('src/app/platform/(konsol)/organizasyonlar/page.tsx');
    assert.match(list, /Ödemeler › Dönemi uzat/);
    assert.doesNotMatch(list, /Plan ve abonelik › Aktif ile dönem sonu atayın/);
  });
});
