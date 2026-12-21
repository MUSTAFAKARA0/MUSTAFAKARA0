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
