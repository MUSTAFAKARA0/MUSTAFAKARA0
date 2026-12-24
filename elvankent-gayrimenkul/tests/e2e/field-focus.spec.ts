import { devices, expect, test, type Page } from '@playwright/test';

/**
 * Kayıt reddedilince imleç ilk hatalı alana gider. Eskiden alan, işaret ekrana yansımadan aranıyor ve bazen bulunamıyordu.
 * Bu sıra burada zorlanır: çizim öncesi geri çağrılar (requestAnimationFrame) hemen çalıştırılır.
 *   ODK-01 KARAYS ayarları · ODK-02 ofisin marka formu
 */
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;
test.skip(!email || !password, 'E2E yöneticisi tanımlı değil');

async function login(page: Page, where: string) {
  await page.goto(where);
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).not.toHaveURL(/\/giris/);
}

/** Kaydet'e basılmadan hemen önce: işaretin ekrana yansımasını bekleyecek bir çizim turu kalmaz */
const noFrameDelay = (page: Page) => page.evaluate(() => void (window.requestAnimationFrame = (cb) => (cb(performance.now()), 0)));

const { viewport, isMobile, hasTouch, deviceScaleFactor } = devices['Pixel 7'];
for (const [name, use] of [
  ['masaüstü', {}],
  ['telefon', { viewport, isMobile, hasTouch, deviceScaleFactor }],
] as const) {
  test.describe(name, () => {
    test.use(use);
    for (const [title, loginPath, path] of [
      ['ODK-01 KARAYS ayarları', '/platform/giris', '/platform/ayarlar'],
      ['ODK-02 ofisin marka formu', '/admin/giris', '/admin/site/iletisim'],
    ] as const) {
      test(`${title}: hatalı bağlantıda imleç o alana gider, kayıt yapılmaz`, async ({ page }) => {
        await login(page, loginPath);
        await page.goto(path);
        const field = page.getByLabel('Instagram');
        await field.fill('instagram.com/ofis');
        await expect(page.getByText(/^Kaydedilmemiş değişiklikler var/).first()).toBeVisible();
        await noFrameDelay(page);
        await page.getByRole('button', { name: /^(Kaydet|Taslağa kaydet)$/ }).first().click();
        await expect(field).toHaveAttribute('aria-invalid', 'true');
        await expect(field).toBeFocused();
        await expect(page.locator('[id$="-instagram_url-error"]')).toContainText('https://');
        await expect(field).toHaveValue('instagram.com/ofis');
      });
    }
  });
}
