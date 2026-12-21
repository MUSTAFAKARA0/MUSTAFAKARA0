/**
 * G-SEC-11: şifre değişikliği bekleyen (profiles.password_change_required) kullanıcı panelde zorunlu yönlendirilir.
 *  PCG-01  requirePageContext: bayrak açıksa Hesabım'a yönlendirir; yalnız açıkça izin veren çağrı (Hesabım ve onu saran
 *          panel düzeni) geçer. Yönlendirme, iki adımlı doğrulama kararından SONRA gelir (sıra korunur).
 *  PCG-02  requireOrgContext (ve onu kullanan requirePermission): bayrak açıksa işlem reddedilir.
 *  PCG-03  kilitlenme yok: şifre değiştirme, çıkış, profil adı ve iki adımlı doğrulama eylemleri bu kapıdan geçmez;
 *          şifre yenileme ve doğrulama sayfaları kapıyı çağırmaz; düzen, bayrak açıkken kurulum sayfasına yönlendirmez.
 *  PCG-04  kurtarma e-postası: ofis sıfırlamasında "yok sayabilirsiniz; şifreniz değişmez" denmez; bağlantı gövdededir.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('../../', import.meta.url).pathname;
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const fn = (src, start) => {
  const i = src.indexOf(start);
  assert.ok(i >= 0, `bulunamadı: ${start}`);
  return src.slice(i, src.indexOf('\n}\n', i) + 2);
};

describe('şifre değişikliği kapısı (session.ts)', () => {
  const session = read('src/platform/auth/session.ts');

  test('PCG-01 sayfa kapısı: bayrak açıksa Hesabım; izin yalnız açık seçenekle; MFA kararından sonra', () => {
    const page = fn(session, 'export async function requirePageContext(');
    assert.match(page, /requirePageContext\(next\?: string, options: \{ allowPasswordChangePending\?: boolean \} = \{\}\)/);
    assert.match(page, /if \(ctx\) \{\n\s+if \(ctx\.profile\.passwordChangeRequired && !options\.allowPasswordChangePending\) redirect\(PASSWORD_CHANGE_PATH\);\n\s+return ctx;\n\s+\}/);
    // getOrgContext MFA tamamlanmadan bağlam vermez: bayrak kapısı ancak bağlam varken (MFA sonrası) çalışır
    assert.match(fn(session, 'export const getOrgContext'), /if \(await getMfaRequirement\(\)\) return null;/);
    assert.match(session, /export const PASSWORD_CHANGE_PATH = '\/admin\/hesap\?sifre=degistir';/);
  });

  test('PCG-01 izin verilen çağrılar yalnız Hesabım sayfası ve panel düzeni', () => {
    const hits = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(name) && readFileSync(full, 'utf8').includes('allowPasswordChangePending: true')) hits.push(full.slice(ROOT.length));
      }
    };
    walk(join(ROOT, 'src'));
    assert.deepEqual(hits.sort(), ['src/app/admin/(panel)/hesap/page.tsx', 'src/app/admin/(panel)/layout.tsx']);
    assert.match(read('src/app/admin/(panel)/hesap/page.tsx'), /requirePageContext\('\/admin\/hesap', \{ allowPasswordChangePending: true \}\)/);
  });

  test('PCG-02 eylem kapısı: requireOrgContext bayrak açıksa reddeder; requirePermission bundan geçer', () => {
    const action = fn(session, 'export async function requireOrgContext(');
    assert.match(action, /if \(ctx\.profile\.passwordChangeRequired\) throw new ForbiddenError\(PASSWORD_CHANGE_REQUIRED_MESSAGE\);\n\s+return ctx;/);
    assert.match(fn(session, 'export async function requirePermission('), /const ctx = await requireOrgContext\(\);/);
    assert.match(fn(session, 'export async function requirePagePermission('), /const ctx = await requirePageContext\(\);/);
  });

  test('PCG-03 kilitlenme yok: şifre, çıkış, profil ve doğrulama eylemleri oturum kullanıcısıyla çalışır', () => {
    const auth = read('src/app/actions/auth.ts');
    for (const name of ['updatePassword', 'signOut', 'updateProfileName']) {
      const body = fn(auth, `export async function ${name}(`);
      assert.match(body, /await getSessionUser\(\)/, name);
      assert.doesNotMatch(body, /requireOrgContext|requirePermission|requirePageContext/, name);
    }
    assert.match(fn(auth, 'export async function updatePassword('), /clear_password_change_required/);
    const mfa = read('src/app/actions/mfa.ts');
    for (const name of ['startMfaEnrollment', 'confirmMfaEnrollment', 'verifyMfaCode', 'removeMyMfa']) {
      assert.doesNotMatch(fn(mfa, `export async function ${name}(`), /requireOrgContext|requirePermission/, name);
    }
    for (const p of ['src/app/admin/sifre-yenile/page.tsx', 'src/app/admin/dogrulama/page.tsx']) {
      assert.doesNotMatch(read(p), /requirePageContext|requirePagePermission/, p);
    }
    const layout = read('src/app/admin/(panel)/layout.tsx');
    assert.match(layout, /requirePageContext\(undefined, \{ allowPasswordChangePending: true \}\)/);
    assert.match(layout, /if \(!ctx\.profile\.passwordChangeRequired && shouldRedirectToSetup\(setup, ctx\.can\('settings\.manage'\)\)\) redirect\('\/admin\/kurulum'\);/);
  });
});

describe('PCG-04 kurtarma e-postası metni', () => {
  test('ofis sıfırlaması: önceki şifre geçersiz denir, "yok sayabilirsiniz" denmez; kişinin kendi isteği değişmez', async () => {
    const { buildPasswordResetEmail } = await import('@/modules/notifications/auth-emails');
    const link = 'https://panel.example.test/admin/auth/callback?token_hash=abc&type=recovery&next=%2Fadmin%2Fsifre-yenile';
    const self = buildPasswordResetEmail({ link, platform: false });
    assert.match(self.text, /şifreniz değişmez/);
    assert.equal(self.subject, 'Yönetim paneli şifre yenileme');
    for (const reason of ['office_password', 'office_mfa']) {
      const m = buildPasswordResetEmail({ link, platform: false, reason });
      assert.doesNotMatch(m.text, /yok sayabilirsiniz|şifreniz değişmez/, reason);
      assert.match(m.text, /Önceki şifreniz artık geçersiz/);
      assert.match(m.text, /Şifremi unuttum/);
      assert.ok(m.text.includes(link));
      assert.ok(m.html.includes(link.replace(/&/g, '&amp;')));
      assert.doesNotMatch(m.subject, /http|token/i);
      assert.equal(/iki adımlı doğrulama/.test(m.text), reason === 'office_mfa');
    }
  });
});
