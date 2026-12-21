import { expect, test } from '@playwright/test';

/**
 * KT-09 — formlarda yerel doğrulama mesajları Türkçe ve alanın altında (gerçek tarayıcı).
 *  KT09-1  ofis girişi boş gönderilir: E-posta ve Şifre altında Türkçe mesaj, ilk alana odak; tarayıcı kabarcığı yok
 *  KT09-2  geçersiz e-posta + kısa şifre: Türkçe biçim ve uzunluk mesajı; düzeltilince mesaj kalkar
 * KT09-3 radyo grubu tek mesaj; KT09-4 sıfırla/kaldır/kısıt değişimi; KT09-5 görünmeyen alan uyarısı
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

/** Sınama formu: gerçek sayfaya (kök düzendeki dinleyici belgede çalışır) eklenir; kod metnine değil davranışa bakılır */
async function injectForm(page: import('@playwright/test').Page) {
  await page.goto('/admin/giris');
  await page.evaluate(() => {
    const f = document.createElement('form');
    f.id = 'kt09-form';
    f.innerHTML = `
      <fieldset><legend>Tür</legend>
        <label><input type="radio" name="tur" value="a" required> A</label>
        <label><input type="radio" name="tur" value="b"> B</label>
        <label><input type="radio" name="tur" value="c"> C</label>
      </fieldset>
      <button type="submit" id="kt09-submit">Gönder</button>
      <button type="reset" id="kt09-reset">Sıfırla</button>`;
    f.addEventListener('submit', (e) => e.preventDefault());
    document.body.prepend(f);
  });
}

test('KT09-3 radyo grubu: tek mesaj, seçim yapınca kalkar', async ({ page }) => {
  await injectForm(page);
  await page.click('#kt09-submit');
  await expect(page.locator('#kt09-form p[role="alert"]')).toHaveCount(1);
  await expect(page.locator('#kt09-form p[role="alert"]')).toHaveText('Lütfen bir seçim yapın.');
  await page.locator('#kt09-form input[value="b"]').check();
  await expect(page.locator('#kt09-form p[role="alert"]')).toHaveCount(0);
  await expect(page.locator('#kt09-form [aria-invalid="true"]')).toHaveCount(0);
});

test('KT09-4 form sıfırlanınca ve alan kalkınca eski mesaj kalmaz', async ({ page }) => {
  await injectForm(page);
  await page.click('#kt09-submit');
  await expect(page.locator('#kt09-form p[role="alert"]')).toHaveCount(1);
  await page.click('#kt09-reset');
  await expect(page.locator('#kt09-form p[role="alert"]')).toHaveCount(0);
  await page.click('#kt09-submit');
  await expect(page.locator('#kt09-form p[role="alert"]')).toHaveCount(1);
  await page.evaluate(() => document.querySelectorAll('#kt09-form input').forEach((i) => i.remove()));
  await expect(page.locator('[data-kt09-node]')).toHaveCount(0);
  // zorunluluk kalkınca (kod değiştirir) mesaj da kalkar
  await injectForm(page);
  await page.click('#kt09-submit');
  await expect(page.locator('#kt09-form p[role="alert"]')).toHaveCount(1);
  await page.evaluate(() => (document.querySelector('#kt09-form input[name="tur"]') as HTMLInputElement).removeAttribute('required'));
  await expect(page.locator('#kt09-form p[role="alert"]')).toHaveCount(0);
});

test('KT09-5 görünmeyen geçersiz alan: formun başında görünür uyarı', async ({ page }) => {
  await page.goto('/admin/giris');
  await page.evaluate(() => {
    const f = document.createElement('form');
    f.id = 'kt09-hidden';
    f.innerHTML = `<label for="gizli">Gizli kod</label><input id="gizli" required style="display:none"><button type="submit" id="kt09-hsubmit">Gönder</button>`;
    f.addEventListener('submit', (e) => e.preventDefault());
    document.body.prepend(f);
  });
  await page.click('#kt09-hsubmit');
  const summary = page.locator('#kt09-hidden [data-kt09-summary]');
  await expect(summary).toBeVisible();
  await expect(summary).toContainText('Gizli kod');
  await expect(summary).toHaveAttribute('role', 'alert');
});
