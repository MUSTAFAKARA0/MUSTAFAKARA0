/**
 * P1-A: platform yöneticisi MFA zorunluluğu — uygulama tarafı karar fonksiyonu ve sunucu katmanı bağlantısı.
 * Veritabanı davranışı tests/security/platform-admin-mfa.test.mjs'te (PM-01…07) gerçek Supabase'e karşı sınanır.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolvePlatformMfaRequired } from '@/platform/auth/platform-mfa';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

describe('resolvePlatformMfaRequired', () => {
  test('veritabanı bayrağı varsa o geçerlidir; ortam değişkeni yok sayılır', () => {
    assert.equal(resolvePlatformMfaRequired({ data: true, error: null }, undefined), true);
    assert.equal(resolvePlatformMfaRequired({ data: true, error: null }, 'false'), true, 'ortam değişkeni veritabanı zorunluluğunu kapatamaz');
    assert.equal(resolvePlatformMfaRequired({ data: false, error: null }, 'true'), false);
  });
  test('fonksiyon yoksa (K uygulanmamış: PGRST202 / 42883) eski davranış: yalnız PLATFORM_ADMIN_MFA_REQUIRED=true', () => {
    for (const code of ['PGRST202', '42883']) {
      const missing = { data: null, error: { code, message: 'function not found' } };
      assert.equal(resolvePlatformMfaRequired(missing, 'true'), true);
      assert.equal(resolvePlatformMfaRequired(missing, undefined), false);
      assert.equal(resolvePlatformMfaRequired(missing, 'TRUE'), false);
    }
  });
  test('başka her hata ve boolean olmayan yanıt güvenli tarafta: MFA zorunlu (fail-closed)', () => {
    for (const error of [{ code: '08006', message: 'bağlantı koptu' }, { message: 'fetch failed' }, 'timeout', { code: 'PGRST301' }]) {
      assert.equal(resolvePlatformMfaRequired({ data: null, error }, undefined), true, JSON.stringify(error));
      assert.equal(resolvePlatformMfaRequired({ data: null, error }, 'false'), true, JSON.stringify(error));
    }
    for (const data of [null, 'true', 1, {}, []]) {
      assert.equal(resolvePlatformMfaRequired({ data, error: null }, undefined), true, JSON.stringify(data));
    }
  });
});

describe('sunucu katmanı bağlantısı', () => {
  const session = read('src/platform/auth/session.ts');
  const mfa = read('src/app/actions/mfa.ts');
  test('getMfaRequirement süper admin için veritabanı bayrağını kullanır', () => {
    assert.match(session, /const platformRequires = session\.profile\.isSuperAdmin && \(await platformAdminMfaRequired\(\)\);/);
    assert.match(session, /session\.supabase\.rpc\('platform_admin_mfa_required'\)/);
    assert.equal((session.match(/process\.env\.PLATFORM_ADMIN_MFA_REQUIRED/g) ?? []).length, 1, 'ortam değişkeni yalnız geri dönüş kararında okunur');
  });
  test('süper admin işlemleri MFA gereksinimi varken reddedilir (sunucu eylemi ve sayfa)', () => {
    assert.match(session, /if \(session\.profile\.isSuperAdmin && \(await getMfaRequirement\(\)\)\) throw new ForbiddenError/);
    assert.match(session, /if \(await getMfaRequirement\(\)\) redirect\(mfaUrl\('\/platform'\)\);/);
  });
  test('zorunluyken süper admin kendi MFA\'sını kapatamaz', () => {
    assert.match(mfa, /if \(s\.profile\.isSuperAdmin && \(await platformAdminMfaRequired\(\)\)\) \{/);
    assert.doesNotMatch(mfa, /PLATFORM_ADMIN_MFA_REQUIRED/);
  });
});
