import { expect, test } from '@playwright/test';

/**
 * KT-09 — formlarda yerel doğrulama mesajları Türkçe ve alanın altında (gerçek tarayıcı).
 *  KT09-1  ofis girişi boş gönderilir: E-posta ve Şifre altında Türkçe mesaj, ilk alana odak; tarayıcı kabarcığı yok
 *  KT09-2  geçersiz e-posta + kısa şifre: Türkçe biçim ve uzunluk mesajı; düzeltilince mesaj kalkar
 * Veritabanı gerekmez (giriş ekranı gönderilmeden istemcide durur).
 */
const ENGLISH = /please|fill out|include an|should be|at least \d+ char|valid email/i;

test('KT09-1 boş giriş formu: Türkçe, alan altında, odak ilk alanda', async ({ page }) => {
  await page.goto('/admin/giris');
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  const email = page.getByLabel('E-posta');
  const password = page.getByLabel('Şifre', { exact: true });
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  await expect(password).toHaveAttribute('aria-invalid', 'true');
  const alerts = page.locator('form p[role="alert"]');
  await expect(alerts).toHaveCount(2);
  for (const t of await alerts.allTextContents()) {
    expect(t).toBe('Bu alan zorunludur.');
    expect(t).not.toMatch(ENGLISH);
  }
  await expect(email).toBeFocused();
  // Mesaj alanın hemen altında ve alana bağlı
  const id = await email.getAttribute('aria-describedby');
  expect(id).toBeTruthy();
  const box = await email.boundingBox();
  const msg = await page.locator(`#${id}`).boundingBox();
  expect(msg!.y).toBeGreaterThanOrEqual(box!.y + box!.height - 1);
});

test('KT09-2 e-posta biçimi ve şifre uzunluğu Türkçe; düzeltilince kalkar', async ({ page }) => {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill('ad-soyad');
  await page.getByLabel('Şifre', { exact: true }).fill('abc');
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page.getByText('Geçerli bir e-posta adresi girin (örn. ad@alanadi.com).')).toBeVisible();
  await expect(page.getByText('En az 6 karakter girin (şu an 3).')).toBeVisible();
  await page.getByLabel('E-posta').fill('ad@alanadi.com');
  await expect(page.getByText('Geçerli bir e-posta adresi girin')).toHaveCount(0);
});
