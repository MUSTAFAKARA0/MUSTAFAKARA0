import { expect, test, type Page } from '@playwright/test';

/**
 * PR-3 (UI-08): ofis paneli ofisin renginde. Yan menü rengi --pn-side-bg'den gelir (KARAYS mavisi yok), panel
 * <html data-surface="panel">, tema anahtarı (ky:admin-theme) varsayılan açık / isteğe bağlı koyu, hareket ky:admin-motion.
 * Gerekli: E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD (ofis sahibi)
 */
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;

async function login(page: Page) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  // P2-C1: next yoksa varsayılan açılış Bugün ekranı (genel bakış /admin'de kalır)
  await expect(page).toHaveURL(/\/admin\/bugun(\?|$)/);
}

test('PT-1: panel ofis renginde: yan menü --pn-side-bg, KARAYS mavisi yok, varsayılan açık tema', async ({ page }) => {
  test.skip(!email || !password, 'E2E_ADMIN_* tanımlı değil');
  await login(page);
  await expect(page.locator('html')).toHaveAttribute('data-surface', 'panel');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  const r = await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.background = 'var(--pn-side-bg)';
    document.querySelector('[data-org-theme]')!.appendChild(probe);
    const side = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const blue = [...document.querySelectorAll('body *')].filter((el) => /rgb\(0, 76, 250\)/.test(`${getComputedStyle(el).color}${getComputedStyle(el).backgroundColor}${getComputedStyle(el).borderTopColor}`)).length;
    const aside = document.querySelector('aside.pn-side');
    return { side, asideBg: aside ? getComputedStyle(aside).backgroundColor : null, blue, font: getComputedStyle(document.body).fontFamily };
  });
  expect(r.blue).toBe(0);
  expect(r.font).toMatch(/DM ?Sans/i);
  if ((page.viewportSize()?.width ?? 0) >= 1024) expect(r.asideBg).toBe(r.side);
  await expect(page.getByText('KARAYS altyapısıyla çalışır').first()).toBeAttached();
});

test('PT-2: koyu tema anahtarı kalıcı (ky:admin-theme), hareket tercihi ayrı anahtarda (ky:admin-motion)', async ({ page }) => {
  test.skip(!email || !password, 'E2E_ADMIN_* tanımlı değil');
  await login(page);
  const toggle = page.getByRole('button', { name: 'Koyu tema' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await page.evaluate(() => localStorage.getItem('ky:admin-theme'))).toBe('dark');
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).not.toBe('rgb(255, 255, 255)');
  // açık temaya dön
  await page.getByRole('button', { name: 'Koyu tema' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  // hareket: seviye 1 yalnız ky:admin-motion'a yazılır
  if ((page.viewportSize()?.width ?? 0) >= 1024) {
    await page.getByRole('button', { name: 'Hareket seviyesi 1' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-motion', '1');
    expect(await page.evaluate(() => [localStorage.getItem('ky:admin-motion'), localStorage.getItem('ky:motion')])).toEqual(['1', null]);
  }
  await page.evaluate(() => localStorage.removeItem('ky:admin-theme'));
});

test('PT-3: platform konsolu ve KARAY data-theme/data-surface=panel yazmaz', async ({ page }) => {
  await page.goto('/platform/giris');
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
  await expect(page.locator('html')).not.toHaveAttribute('data-surface', 'panel');
  await page.goto('/karay');
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
  await expect(page.locator('html')).not.toHaveAttribute('data-surface', 'panel');
});
