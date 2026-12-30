import { expect, test, type Page } from '@playwright/test';

/** Panelde sayfa geçişi: yavaş bağlantıda menü tıklamasından sonra ilerleme çizgisi görünür, sayfa gelince kaybolur */
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;
test.skip(!email || !password, 'E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD tanımlı değil');

async function login(page: Page) {
  await page.goto('/admin/giris?next=%2Fadmin%2Filanlar');
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await page.waitForURL((u) => u.pathname === '/admin/ilanlar');
}

/** Hedef sayfanın sunucu yanıtı `release` çağrılana dek bekletilir */
async function hold(page: Page, path: string) {
  let release = () => {};
  const gate = new Promise<void>((r) => (release = r));
  await page.route(
    (u) => u.pathname === path,
    async (route) => {
      await gate;
      await route.continue();
    },
  );
  return release;
}

const line = (page: Page) => page.getByRole('progressbar', { name: 'Sayfa yükleniyor' });

test('GC-01 menü: çizgi tıklamadan hemen sonra çıkar, sayfa gelince kaybolur', async ({ page }) => {
  await login(page);
  await expect(line(page)).toHaveCount(0);
  const release = await hold(page, '/admin/medya');
  await page.getByRole('navigation', { name: 'Yönetim menüsü' }).getByRole('link', { name: 'Medya', exact: true }).click();
  await expect(line(page)).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/ilanlar$/);
  release();
  await expect(page).toHaveURL(/\/admin\/medya$/);
  await expect(line(page)).toHaveCount(0);
});

test('GC-02 telefon: menü kapansa da çizgi yeni sayfa gelene dek kalır', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  const release = await hold(page, '/admin/medya');
  await page.getByRole('button', { name: 'Menüyü aç' }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'Medya', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(line(page)).toBeVisible();
  release();
  await expect(page).toHaveURL(/\/admin\/medya$/);
  await expect(line(page)).toHaveCount(0);
});
