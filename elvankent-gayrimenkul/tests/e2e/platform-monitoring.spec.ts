import { expect, test } from '@playwright/test';

/**
 * P1-D: Platform › KARAYS ayarları › "Hata bildirimi testi". Yerel/CI ortamında SENTRY_DSN ve ERROR_WEBHOOK_URL tanımlı
 * olmadığından sonuç "tanımlı değil" olmalı (gerçek Sentry'ye istek gitmez). Gerekli: E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD
 */
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;
test.skip(!email || !password, 'E2E_ADMIN_* tanımlı değil');

test('PMON-1 süper admin hata bildirimi testini gönderir; hedef başına sonuç görünür', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop', 'yalnız masaüstü');
  test.skip(!!process.env.SENTRY_DSN, 'SENTRY_DSN tanımlı: gerçek olay gönderilmesin');
  await page.goto('/platform/giris');
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/platform$/);
  await page.goto('/platform/ayarlar');
  const section = page.getByRole('region', { name: 'Hata bildirimi testi' });
  await expect(section).toBeVisible();
  await section.getByRole('button', { name: 'Test hata bildirimi gönder' }).click();
  await expect(section.getByText('Sentry: tanımlı değil')).toBeVisible();
  await expect(section.getByText('Webhook (Slack/Discord): tanımlı değil')).toBeVisible();
});
