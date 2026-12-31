import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

/**
 * Oturum akışları: hesap menüsünden çıkış (menü içindeki form DOM'dan kalkınca
 * gönderilmeyen hataya karşı), girişliyken giriş sayfasının `next` hedefine dönmesi.
 *
 * Gerekli: E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD
 */
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;

test.skip(!email || !password, 'E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD tanımlı değil');

async function login(page: Page) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  // P2-C1: next yoksa varsayılan açılış Bugün ekranı (genel bakış /admin'de kalır)
  await expect(page).toHaveURL(/\/admin\/bugun(\?|$)/);
}

test('Hesap menüsünden çıkış yapılır; panel yeniden giriş ister', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: 'Hesap menüsü' }).first().click();
  await page.getByRole('menuitem', { name: /Çıkış yap/ }).click();
  await expect(page).toHaveURL(/\/admin\/giris/);
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/admin\/giris/);
});

test('Girişliyken giriş sayfası next hedefine döner, dış adrese dönmez', async ({ page }) => {
  await login(page);
  await page.goto('/admin/giris?next=/admin/ilanlar');
  await expect(page).toHaveURL(/\/admin\/ilanlar/);
  await page.goto('/admin/giris?next=//evil.example.com');
  await expect(page).toHaveURL(/\/admin\/bugun(\?|$)/);
  // Açık bağlantı korunur: /admin (genel bakış) istenirse oraya döner
  await page.goto('/admin/giris?next=/admin');
  await expect(page).toHaveURL(/\/admin(\?|$)/);
});

test('G-SEC-09b: Supabase oturum çerezi HttpOnly gelir, sayfa betiği okuyamaz', async ({ page, context }) => {
  await login(page);
  const session = (await context.cookies()).filter((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name));
  expect(session.length, 'oturum çerezi yazılmalı').toBeGreaterThan(0);
  for (const c of session) {
    expect(c.httpOnly, c.name).toBe(true);
    expect(c.sameSite, c.name).toBe('Lax');
    expect(c.path, c.name).toBe('/');
  }
  expect(await page.evaluate(() => document.cookie)).not.toMatch(/auth-token/);
  // Proxy'nin geçtiği başka bir panel sayfasında oturum sürer ve çerez yine HttpOnly kalır
  await page.goto('/admin/ilanlar');
  await expect(page).toHaveURL(/\/admin\/ilanlar/);
  const after = (await context.cookies()).filter((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name));
  expect(after.length).toBeGreaterThan(0);
  expect(after.every((c) => c.httpOnly)).toBe(true);
});

test('Oturum çerezi 30 gün sürer; süresi dolunca panel yeniden giriş ister', async ({ page, context }) => {
  await login(page);
  const session = (await context.cookies()).filter((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name));
  expect(session.length).toBeGreaterThan(0);
  const days = (c: { expires: number }) => (c.expires - Date.now() / 1000) / 86_400;
  for (const c of session) {
    expect(days(c), c.name).toBeGreaterThan(29.9);
    expect(days(c), c.name).toBeLessThanOrEqual(30);
  }
  // Sürenin dolması: tarayıcı çerezi atar
  await context.addCookies(session.map((c) => ({ ...c, expires: Math.floor(Date.now() / 1000) - 60 })));
  await page.goto('/admin/ilanlar');
  await expect(page).toHaveURL(/\/admin\/giris\?next=/);
});

test('Giriş denemesi sınırı uygulamada da denetlenir; başka bağlantı etkilenmez', async ({ page }) => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  test.skip(!url || !key || !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(url), 'Yalnızca yerel Supabase ile çalışır');
  const service = createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } });
  const octet = () => 1 + Math.floor(Math.random() * 254);
  const net = `198.18.${octet()}`;
  const submit = async (pass: string) => {
    await page.goto('/admin/giris');
    await page.getByLabel('E-posta').fill(email!);
    await page.getByLabel('Şifre', { exact: true }).fill(pass);
    await page.getByRole('button', { name: 'Giriş yap' }).click();
  };
  const since = new Date(Date.now() - 1000).toISOString();
  let ipHash: string | undefined;
  try {
    await page.setExtraHTTPHeaders({ 'x-forwarded-for': `${net}.10` });
    await submit('yanlis-sifre-123');
    await expect(page.getByText('E-posta veya şifre hatalı.')).toBeVisible();
    const { data } = await service.from('audit_logs').select('ip_hash').eq('action', 'auth.login_failed').gte('created_at', since).order('id', { ascending: false }).limit(1).single();
    ipHash = data!.ip_hash as string;
    for (let i = 0; i < 19; i++) {
      const { error } = await service.rpc('log_security_event', {
        p_org: null, p_action: 'auth.login_failed', p_actor: null, p_target_type: null, p_target_id: null, p_target_label: null,
        p_metadata: { reason: 'invalid_credentials' }, p_ip_hash: ipHash,
      });
      expect(error).toBeNull();
    }
    // Sınır dolu: doğru şifre de kimlik hizmetine gönderilmez, açık ileti görünür
    await submit(password!);
    await expect(page.getByText('çok fazla başarısız giriş denemesi')).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/giris/);
    // Aynı hesap başka bağlantıdan girer (hesap kilitlenmez)
    await page.setExtraHTTPHeaders({ 'x-forwarded-for': `${net}.11` });
    await login(page);
  } finally {
    if (ipHash) await service.from('audit_logs').delete().eq('ip_hash', ipHash);
  }
});
