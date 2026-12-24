/**
 * P1-C: abonelik aşaması — panel bildirimi ve ziyaretçi sitesi durumu (uygulama katmanı). Aşama hesabının kendisi
 * veritabanındadır ve tests/security/subscription-entitlements.test.mjs (SE-01…08) ile gerçek Supabase'e karşı sınanır.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { entitlementNotice } from '@/modules/billing/entitlement-notice';
import { resolveSiteState, SUSPENDED_SITE_MESSAGE } from '@/platform/tenant/subscription-site-state';

const row = (phase, extra = {}) => ({ phase, reason: 'active', days_over: 3, enforced: true, paid_grace_days: 7, site_suspend_after_days: 30, ...extra });
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

describe('entitlementNotice', () => {
  test('bayrak kapalıyken ya da tam hakta bildirim yok (eski şerit geçerli)', () => {
    assert.equal(entitlementNotice(null, { canExport: true }), null);
    assert.equal(entitlementNotice(row('restricted', { enforced: false }), { canExport: true }), null);
    assert.equal(entitlementNotice(row('full'), { canExport: true }), null);
  });
  test('ek süre: kalan gün ve kısıtlamaya geçiş anlatılır', () => {
    const n = entitlementNotice(row('grace', { days_over: 3 }), { canExport: true });
    assert.equal(n.state, 'grace');
    assert.equal(n.tone, 'warning');
    assert.match(n.message, /5 gün içinde yenilerseniz/);
    assert.match(n.message, /silinmez/);
  });
  test('kısıtlı: yeni kayıt yok, formlar kapalı, site askısına kalan gün, veri silinmez', () => {
    const n = entitlementNotice(row('restricted', { days_over: 10 }), { canExport: true });
    assert.equal(n.state, 'restricted');
    assert.match(n.message, /Yeni ilan, kullanıcı, medya ve müşteri kaydı oluşturulamaz/);
    assert.match(n.message, /21 gün sonra askıya alınır/);
    assert.match(n.message, /indirebilirsiniz/);
    assert.equal(entitlementNotice(row('restricted', { reason: 'trial' }), { canExport: false }).title, 'Deneme süreniz bitti');
    assert.match(entitlementNotice(row('restricted'), { canExport: false }).message, /ofis yöneticinizle/);
  });
  test('askı: site kapalı, yenileme haklarını geri getirir', () => {
    const n = entitlementNotice(row('suspended', { days_over: 40 }), { canExport: true });
    assert.equal(n.state, 'suspended');
    assert.match(n.message, /siteniz ziyaretçilere kapalı/);
    assert.equal(n.policy, 'P1-C');
  });
});

describe('ziyaretçi sitesi durumu', () => {
  test('resolveSiteState: yalnız bilinen değerler; hata (fonksiyon yok) açık sayılır', () => {
    assert.equal(resolveSiteState({ data: 'open', error: null }), 'open');
    assert.equal(resolveSiteState({ data: 'restricted', error: null }), 'restricted');
    assert.equal(resolveSiteState({ data: 'suspended', error: null }), 'suspended');
    assert.equal(resolveSiteState({ data: 'x', error: null }), 'open');
    assert.equal(resolveSiteState({ data: null, error: { code: 'PGRST202' } }), 'open');
  });
  test('askıdaki site bakım sayfasına düşer; kısıtlıda randevu ve form kapalı', () => {
    const t = read('src/platform/tenant/tenant.ts');
    assert.match(t, /status: siteState === 'suspended' \? 'maintenance'/);
    assert.match(t, /crm: \(plan\?\.crm_enabled \?\? false\) && siteState === 'open'/);
    assert.match(read('src/app/actions/public.ts'), /if \(tenant\.siteState !== 'open'\) \{/);
    assert.doesNotMatch(SUSPENDED_SITE_MESSAGE, /abonelik|ödeme/i, 'ziyaretçiye abonelik ayrıntısı söylenmez');
  });
  test('veritabanı hata kodları Türkçe mesaja çevrilir', async () => {
    // İletiler sözlüğe taşındı (i18n/tr/panel/eylem.ts): kaynakta anahtar aramak yerine çıkan ileti sınanır
    const { mapDbError } = await import('@/platform/actions');
    assert.match(mapDbError({ message: 'subscription_restricted' }), /^Aboneliğiniz kısıtlı modda: /);
    assert.match(mapDbError({ message: 'plan_feature_crm' }), /^Bu kayıt türü \(randevu \/ seçki\) planınızda bulunmuyor\.$/);
  });
});

describe('runbook: 06 aşama raporu salt okunur', () => {
  test('tek SELECT, yazma ifadesi yok, kişisel veri sütunu yok', () => {
    const sql = read('supabase/ops/subscription_entitlements/06_asama_raporu.sql');
    const code = sql.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n').replace(/'(?:[^']|'')*'/g, "''").trim();
    assert.match(code, /^select\b/i);
    assert.equal(code.match(/;/g)?.length, 1);
    assert.doesNotMatch(code, /\b(insert|update|delete|alter|create|drop|grant|revoke|truncate|do|set|execute)\b/i);
    assert.doesNotMatch(code, /email|phone|full_name|o\.name/i);
  });
});
