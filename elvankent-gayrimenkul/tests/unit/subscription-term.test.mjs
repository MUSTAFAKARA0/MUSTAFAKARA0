/**
 * Abonelik dönemi (ST): konsoldan elle "Aktif" atamada dönem sonu (src/modules/billing/subscription-term.ts) ve konsolun
 * süresiz aktif abonelik uyarısı. Veritabanı tarafı tests/security/subscription-term.test.mjs (ST-01…07) ile sınanır.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MAX_RENEWAL_DAYS,
  RENEWAL_PRESETS,
  isOpenEndedActive,
  presetRenewalDay,
  renewalEndFromDay,
  renewalEndError,
} from '../../src/modules/billing/subscription-term.ts';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const DAY = 86_400_000;

describe('ST dönem sonu yardımcıları', () => {
  test('hazır dönemler: 1 ay ve 1 yıl (İstanbul günü; ay sonu taşmaz)', () => {
    assert.deepEqual(RENEWAL_PRESETS.map((p) => [p.id, p.label]), [['1m', '1 ay'], ['1y', '1 yıl']]);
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

  test('süresiz aktif: yalnız Aktif + dönem sonu yok', () => {
    assert.equal(isOpenEndedActive({ subscription_status: 'active', renewal_at: null }), true);
    assert.equal(isOpenEndedActive({ subscription_status: 'active', renewal_at: '2027-02-15T20:59:59Z' }), false);
    for (const s of ['trialing', 'past_due', 'cancelled', 'expired', null]) assert.equal(isOpenEndedActive({ subscription_status: s, renewal_at: null }), false, String(s));
  });
});

describe('ST konsol: elle "Aktif" atama dönem sonu yazar; süresiz abonelikler uyarıyla görünür', () => {
  test('işlem dönem sonunu yalnız Aktif için gönderir ve veritabanı hatasını anlaşılır iletir', () => {
    const src = read('src/app/actions/platform.ts');
    const fn = src.slice(src.indexOf('export async function setOrganizationPlan'), src.indexOf('export async function setOrganizationTrialEnd'));
    assert.match(fn, /setOrganizationPlan\(orgId: string, plan: string, status: string, renewalDay\?: string \| null\)/);
    assert.match(fn, /subStatus === 'active'/);
    assert.match(fn, /renewalEndFromDay\(/);
    assert.match(fn, /renewalEndError\(/);
    assert.match(fn, /p_renewal_at: renewalAt/);
    assert.match(fn, /invalid_renewal_at/);
    assert.match(fn, /PGRST202/);
  });

  test('plan formu: Aktif seçiliyken dönem sonu alanı (zorunlu) ve 1 ay / 1 yıl kısayolu', () => {
    const src = read('src/components/platform/org-controls.tsx');
    const form = src.slice(src.indexOf('export function PlanForm'), src.indexOf('export function CreateOrgForm'));
    assert.match(form, /id="org-renewal"/);
    assert.match(form, /type="date"/);
    assert.match(form, /sub === 'active'/);
    assert.match(form, /RENEWAL_PRESETS\.map/);
    assert.match(form, /presetRenewalDay\(/);
    assert.match(form, /setOrganizationPlan\(orgId, plan, sub, sub === 'active' \? renewal : null\)/);
    assert.match(form, /required/);
  });

  test('organizasyon sayfası süresiz aktif aboneliği uyarır ve dönem sonunu gösterir', () => {
    const src = read('src/app/platform/(konsol)/organizasyonlar/[id]/page.tsx');
    assert.match(src, /isOpenEndedActive\(org\)/);
    assert.match(src, /data-testid="open-ended-warning"/);
    assert.match(src, /dönem sonu \{formatDate\(org\.renewal_at\)\}/);
  });

  test('organizasyon listesi süresiz aktif abonelikleri listeler', () => {
    const src = read('src/app/platform/(konsol)/organizasyonlar/page.tsx');
    assert.match(src, /all\.filter\(\(r\) => r\.status === 'active' && isOpenEndedActive\(r\)\)/);
    assert.match(src, /data-testid="open-ended-list"/);
    assert.match(src, /href=\{`\/platform\/organizasyonlar\/\$\{r\.id\}`\}/);
  });

  test('veritabanı türleri yeni parametreyi içerir', () => {
    const types = read('src/types/supabase.ts');
    const block = types.slice(types.indexOf('platform_set_org_plan: {'), types.indexOf('platform_set_org_plan: {') + 400);
    assert.match(block, /p_renewal_at\?: string/);
  });
});
