/**
 * G-SEC-11: şifre değişikliği bekleyen (profiles.password_change_required) kullanıcı panelde zorunlu yönlendirilir.
 *  PCG-01  requirePageContext: bayrak açıksa Hesabım'a yönlendirir; yalnız açıkça izin veren çağrı (Hesabım ve onu saran
 *          panel düzeni) geçer. Yönlendirme, iki adımlı doğrulama kararından SONRA gelir (sıra korunur).
 *  PCG-02  requireOrgContext (ve onu kullanan requirePermission): bayrak açıksa işlem reddedilir.
 *  PCG-03  kilitlenme yok: şifre değiştirme, çıkış, profil adı ve iki adımlı doğrulama eylemleri bu kapıdan geçmez;
 *          şifre yenileme ve doğrulama sayfaları kapıyı çağırmaz; düzen, bayrak açıkken kurulum sayfasına yönlendirmez.
 *  PCG-05  M-1: getOrgContext (doğrudan kullanan API uçları ve eylemler) bayraklı kullanıcıya bağlam vermez; kapısız iç
 *          yükleyici yalnız kapıyı kendisi uygulayan yollarda; giriş sayfası Hesabım'a gönderir; zil ve sabah özeti gizli
 *  PCG-06  M-2: bayrak temizleme hatası yutulmaz: bir kez yeniden denenir, olmazsa açık ileti; günlükte yalnız hata kodu
 *  PCG-04  kurtarma e-postası: ofis sıfırlamasında "yok sayabilirsiniz; şifreniz değişmez" denmez; bağlantı gövdededir.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { turkceKaynak } from '../support/turkce-kaynak.mjs';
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
    assert.match(fn(session, 'const loadOrgContext = cache('), /if \(await getMfaRequirement\(\)\) return null;/);
    assert.match(page, /const ctx = await loadOrgContext\(\);/);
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

describe('PCG-05 M-1 merkezi kapı: getOrgContext', () => {
  const session = read('src/platform/auth/session.ts');
  test('getOrgContext bayraklı kullanıcıya null döner; kapısız yükleyici dışarı açılmaz', () => {
    assert.match(
      session,
      /export const getOrgContext = cache\(async \(\): Promise<OrgContext \| null> => \{\n\s+const ctx = await loadOrgContext\(\);\n\s+return ctx && !ctx\.profile\.passwordChangeRequired \? ctx : null;\n\}\);/,
    );
    assert.doesNotMatch(session, /export const loadOrgContext/);
    // Kapısız yükleyiciyi yalnız: getOrgContext, marka (görünüm), requireOrgContext ve requirePageContext (ikisi kapıyı uygular)
    const uses = session.split('await loadOrgContext()').length - 1;
    assert.equal(uses, 4);
    assert.match(fn(session, 'export const getOrgBrand'), /await loadOrgContext\(\)/);
    assert.match(fn(session, 'export async function requireOrgContext('), /await loadOrgContext\(\)/);
  });
  test('doğrudan getOrgContext kullanan uç ve eylemler kapıdan geçer (kendi bağlam kopyaları yok)', () => {
    for (const p of [
      'src/app/api/admin/export/[entity]/route.ts',
      'src/app/api/admin/musteriler/[id]/kisisel-veri/route.ts',
      'src/app/api/admin/analitik/talep/route.ts',
      'src/app/api/admin/analitik/ekip/route.ts',
      'src/app/api/admin/bildirimler/route.ts',
      'src/app/api/admin/branding/route.ts',
      'src/app/api/admin/gorev-hedef/route.ts',
      'src/app/api/admin/properties/[id]/qr/route.ts',
      'src/app/actions/admin-tasks.ts',
      'src/app/actions/admin-digest.ts',
    ]) {
      const src = read(p);
      assert.match(src, /const ctx = await getOrgContext\(\);\n\s+if \(!ctx\)/, p);
      assert.doesNotMatch(src, /loadOrgContext|session_context/, p);
    }
  });
  test("giriş sayfası bayraklı oturumu Hesabım'a gönderir; zil ve sabah özeti bayrak açıkken yok", () => {
    const login = read('src/app/admin/giris/page.tsx');
    assert.match(login, /if \(session && !platformSession && session\.profile\.passwordChangeRequired\) redirect\(PASSWORD_CHANGE_PATH\);/);
    assert.ok(login.indexOf('passwordChangeRequired) redirect') < login.indexOf('await getOrgContext()'));
    assert.match(read('src/app/admin/(panel)/layout.tsx'), /headerExtra=\{ctx\.profile\.passwordChangeRequired \? null : <NotificationBell \/>\}/);
    assert.match(read('src/app/admin/(panel)/hesap/page.tsx'), /const digestAvailable = !digest\.error && !ctx\.profile\.passwordChangeRequired;/);
    // Uyarı yalnız hesabın gerçek durumundan okunur: adresteki ?sifre=degistir şifre değiştikten sonra da kalır
    assert.match(read('src/app/admin/(panel)/hesap/page.tsx'), /\{ctx\.profile\.passwordChangeRequired && \(\s+<p role="alert"/);
    assert.doesNotMatch(read('src/app/admin/(panel)/hesap/page.tsx'), /searchParams|firstParam/);
  });
});

describe('PCG-06 M-2 bayrak temizleme', () => {
  const load = () => import('@/platform/auth/password-flag');
  test('ilk denemede başarılı: tek çağrı, log yok', async () => {
    const { clearPasswordChangeFlag } = await load();
    const logs = [];
    let calls = 0;
    assert.equal(
      await clearPasswordChangeFlag(
        async () => (calls++, { error: null }),
        (...a) => logs.push(a),
      ),
      true,
    );
    assert.deepEqual([calls, logs.length], [1, 0]);
  });
  test('ilk deneme hata, ikinci başarılı: iki çağrı, log yok', async () => {
    const { clearPasswordChangeFlag } = await load();
    const logs = [];
    let calls = 0;
    const rpc = async () => (++calls === 1 ? { error: { code: '57014', message: 'zaman aşımı' } } : { error: null });
    assert.equal(await clearPasswordChangeFlag(rpc, (...a) => logs.push(a)), true);
    assert.deepEqual([calls, logs.length], [2, 0]);
  });
  test('iki deneme de başarısız (hata ya da istisna): false, tek log yalnız hata koduyla', async () => {
    const { clearPasswordChangeFlag } = await load();
    for (const rpc of [
      async () => ({ error: { code: 'PGRST301', message: 'kisi@example.test için hata' } }),
      async () => {
        throw new Error('kisi@example.test');
      },
    ]) {
      const logs = [];
      let calls = 0;
      assert.equal(
        await clearPasswordChangeFlag(
          async () => (calls++, rpc()),
          (...a) => logs.push(a),
        ),
        false,
      );
      assert.equal(calls, 2);
      assert.equal(logs.length, 1);
      assert.equal(logs[0][0], '[auth] clear_password_change_required failed');
      assert.deepEqual(Object.keys(logs[0][1]), ['code']);
      assert.doesNotMatch(JSON.stringify(logs), /example\.test|kisi/);
    }
  });
  test('updatePassword hatayı yutmaz: temizlenemezse açık ileti döner', async () => {
    const auth = await turkceKaynak('src/app/actions/auth.ts');
    const body = fn(auth, 'export async function updatePassword(');
    assert.match(body, /const cleared = await clearPasswordChangeFlag\(\(\) =>\n\s+service\n\s+\? service\.from\('profiles'\)\.update\(\{ password_change_required: false \}\)\.eq\('id', session\.user\.id\)\n\s+: session\.supabase\.rpc\('clear_password_change_required'\),\n\s+\);/);
    // C-1: temizleme şifre değişikliğinden SONRA (aynı istekte, başarılı updateUser ardından)
    assert.ok(body.indexOf('auth.updateUser({ password: parsed.data })') < body.indexOf('clearPasswordChangeFlag('));
    assert.match(body.slice(body.indexOf('auth.updateUser({'), body.indexOf('clearPasswordChangeFlag(')), /if \(error\) \{\n\s+return \{ error: authPasswordErrorMessage\(error\.message, t\) \};/);
    assert.match(body, /if \(!cleared\) return \{ error: 'Şifreniz güncellendi ancak [^\n]+' \};\n\s+return \{ message: 'Şifreniz güncellendi\.' \};/);
    assert.doesNotMatch(body, /await session\.supabase\.rpc\('clear_password_change_required'\);/);
  });
});
