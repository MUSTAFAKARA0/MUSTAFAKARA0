import { expect, test, type Page } from '@playwright/test';

/**
 * İlan listesi düzen kayması (iPhone kabul testi kök nedeni, 21.12.2026).
 * /admin/ilanlar'da süzgeç paneli Suspense içinde sonradan gelir. Eskiden yer tutucu 44 px'ti; telefonda süzgeçler
 * ~256 px olunca liste ~210 px aşağı kayıyor, önceden açılmış satır menüsü ekran dışına iniyordu (sayfa kaydırması
 * menü açıkken kilitli). Bu test ilk ilan satırının belge içindeki konumunu sayfa açılır açılmaz (ilk karelerden)
 * süzgeçler gelene kadar her karede ölçer ve konumun DEĞİŞMEDİĞİNİ doğrular. Bekleme süresi eklenmez; ölçüm
 * tarayıcıda requestAnimationFrame ile yapılır.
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
  await expect(page).toHaveURL(/\/admin\/bugun(\?|$)/);
}

/** Sayfa yüklenirken her karede ilk görünür satır menü düğmesinin belge konumunu ve süzgeç / iskelet durumunu kaydeder */
const RECORDER = () => {
  const w = window as unknown as { __kayma: { tops: number[]; skeleton: boolean; filters: boolean } };
  w.__kayma = { tops: [], skeleton: false, filters: false };
  const tick = () => {
    const btn = [...document.querySelectorAll<HTMLElement>('button[aria-label$=" için işlemler"]')].find((b) => b.offsetParent !== null);
    if (btn) w.__kayma.tops.push(Math.round(btn.getBoundingClientRect().top + window.scrollY));
    if (document.querySelector('[data-testid="listings-filters-skeleton"]')) w.__kayma.skeleton = true;
    if (document.querySelector('#listing-search')) w.__kayma.filters = true;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1440, 900],
] as const) {
  test(`İlan listesi ${width}px: süzgeçler yüklenince ilk satır kaymaz; satır menüsünde "Çöpe taşı" ekranda`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await login(page);
    await page.addInitScript(RECORDER);
    await page.goto('/admin/ilanlar');
    await expect(page.locator('#listing-search')).toBeVisible();
    const trigger = page.locator('button[aria-label$=" için işlemler"]').filter({ visible: true }).first();
    await expect(trigger).toBeVisible();
    // Süzgeçler geldikten SONRA da en az bir kare ölçülmüş olmalı (ölçüm tarayıcının kendi kare döngüsünde)
    await expect.poll(() => page.evaluate(() => (window as unknown as { __kayma: { filters: boolean } }).__kayma.filters)).toBe(true);
    const k = await page.evaluate(() => (window as unknown as { __kayma: { tops: number[]; skeleton: boolean } }).__kayma);
    expect(k.tops.length, 'ilk satır en az bir karede ölçülmeli').toBeGreaterThan(0);
    const shift = Math.max(...k.tops) - Math.min(...k.tops);
    test.info().annotations.push({ type: 'kayma', description: `${width}px: ${shift}px (kare ${k.tops.length}, iskelet görüldü: ${k.skeleton})` });
    expect(shift, `${width}px: ilk satırın konumu süzgeçler yüklenirken ${shift}px değişti (${[...new Set(k.tops)].join(', ')})`).toBeLessThanOrEqual(1);

    // Satır menüsü: "Çöpe taşı" görünür ve ekranın içinde (işlem yapılmaz; menü kapatılır)
    await trigger.click();
    const trash = page.getByRole('menuitem', { name: 'Çöpe taşı' });
    await expect(trash).toBeVisible();
    await expect(trash).toBeInViewport();
    await page.keyboard.press('Escape');
    await expect(trash).toHaveCount(0);
  });
}
