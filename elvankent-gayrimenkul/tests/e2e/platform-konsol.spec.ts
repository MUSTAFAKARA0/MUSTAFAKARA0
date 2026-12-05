import { expect, test, type Page } from '@playwright/test';

/**
 * PR-4 (UI-09b): KARAYS platform konsolu, Gün Işığı kabuğu. Yan menü + üst çubuk, kadastro haritasında gerçek demo ofisi parseli,
 * tabloda klavye odağı, 390 px'te yatay taşma yok, hareket seviyesi (ky:platform-motion, "hareketi azalt" → 0).
 * Gerekli: E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD (süper admin)
 */
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;

async function login(page: Page) {
  await page.goto('/platform/giris');
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/platform$/);
}

test.beforeEach(() => test.skip(!email || !password, 'E2E_ADMIN_* tanımlı değil'));

test('PKE-1: konsol kabuğu: üst çubuk (logo), yan menü gerçek etiketlerle, geçerli sayfa işaretli', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await expect(page.locator('html')).toHaveAttribute('data-surface', 'platform');
  await expect(page.getByRole('banner').getByRole('img', { name: 'KARAYS' })).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Platform menüsü' });
  const labels = ['Genel bakış', 'Organizasyonlar', 'Web Siteleri', 'KARAYS talepleri', 'Planlar ve abonelikler', 'Tüm kullanıcılar', 'Sistem kayıtları', 'KARAYS ayarları'];
  await expect(nav.getByRole('link')).toHaveText(labels);
  await expect(nav.getByRole('link', { name: 'Genel bakış' })).toHaveAttribute('aria-current', 'page');
  // yan menü yapışkan: kaydırınca görünür kalır
  await page.evaluate(() => window.scrollTo(0, 600));
  await expect(nav.getByRole('link', { name: 'Organizasyonlar' })).toBeInViewport();
  await nav.getByRole('link', { name: 'Organizasyonlar' }).click();
  await expect(page).toHaveURL(/\/platform\/organizasyonlar$/);
  await expect(nav.getByRole('link', { name: 'Organizasyonlar' })).toHaveAttribute('aria-current', 'page');
  // KARAYS stilleri yalnız konsol alt ağacında; belge kökü (body) platform temasında kalır
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.konsol')!).getPropertyValue('--primary').trim().toLowerCase())).toBe('#004cfa');
  expect(await page.evaluate(() => getComputedStyle(document.body).getPropertyValue('--primary').trim().toLowerCase())).toBe('#0b1b3a');
});

test('PKE-2: Genel bakış: gerçek demo ofisi parsel olarak (durum rozeti şekil + metin), "ilk müşteri", yalnız gerçek değerler', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  const map = page.getByRole('region', { name: 'Platform yapısı' });
  const parcel = map.getByRole('link', { name: /Elvankent Gayrimenkul/ });
  await expect(parcel).toContainText('ilk müşteri');
  const li = map.locator('li.k-parcel').filter({ hasText: 'Elvankent Gayrimenkul' });
  // durum yalnız renkle değil: rozet metni + şekil (::before) var
  const badge = li.locator('.k-b[data-k]').first();
  await expect(badge).toHaveText(/Yayında|Kurulumda|Yayına hazır|Dikkat|Davet bekliyor|Askıda/);
  expect(await badge.evaluate((el) => getComputedStyle(el, '::before').content)).toBe('""');
  // Müşteri durumu zaten "Yayında" ise site satırı ikinci bir "Yayında" rozeti yerine "Ziyaretçiye açık" yazar
  await expect(li.locator('[data-site]').first()).toHaveText(/^(Taslak|Yayında|Bakımda|Ziyaretçiye açık)$/);
  // parsel sayısı = tablodaki gerçek ofis sayısı (uydurma parsel yok)
  const rows = await page.locator('tr[data-customer-status]').count();
  await expect(map.locator('li.k-parcel')).toHaveCount(Math.min(rows, 12));
  await expect(page.locator('body')).not.toContainText(/örnek veri|prototip/i);
  await parcel.click();
  await expect(page).toHaveURL(/\/platform\/siteler\/[0-9a-f-]{36}/);
});

test('PKE-3: organizasyon tablosu: sticky başlık, klavyeyle satır bağlantısına odak ve satır vurgusu', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await page.goto('/platform/organizasyonlar');
  const th = page.getByRole('columnheader', { name: 'Müşteri' });
  expect(await th.evaluate((el) => getComputedStyle(el).position)).toBe('sticky');
  const link = page.locator('tr[data-customer-status] a[href^="/platform/organizasyonlar/"]').first();
  await link.focus();
  await expect(link).toBeFocused();
  const row = link.locator('xpath=ancestor::tr');
  expect(await row.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe('none');
  expect(await link.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/platform\/organizasyonlar\/[0-9a-f-]{36}$/);
});

test('PKE-4: 390 px: yatay taşma yok, menü çekmecesi açılıp kapanır, tablo kart olur', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  for (const p of ['/platform', '/platform/organizasyonlar', '/platform/talepler', '/platform/kayitlar']) {
    await page.goto(p);
    const w = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    expect(w.sw, p).toBeLessThanOrEqual(w.cw);
  }
  await page.goto('/platform');
  const side = page.locator('#k-side');
  await expect(side).toBeHidden();
  await page.getByRole('button', { name: 'Menüyü aç' }).click();
  await expect(side).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Platform menüsü' }).getByRole('link', { name: 'Organizasyonlar' })).toBeVisible();
  // odak çekmecede: ilk menü bağlantısı odakta; Tab çekmece + düğme dışına çıkmaz; Esc odağı düğmeye döndürür
  await expect(side.getByRole('link').first()).toBeFocused();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('#k-side, .k-burger'))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(side).toBeHidden();
  await expect(page.getByRole('button', { name: 'Menüyü aç' })).toBeFocused();
  await page.getByRole('button', { name: 'Menüyü aç' }).click();
  await page.getByRole('navigation', { name: 'Platform menüsü' }).getByRole('link', { name: 'Organizasyonlar' }).click();
  await expect(page).toHaveURL(/organizasyonlar$/);
  await expect(page.locator('#k-side')).toBeHidden();
  // kart kipi: başlık satırı yalnız ekran okuyucuya (1 px kırpılmış), satırlar blok
  expect((await page.locator('table.data-table thead').first().boundingBox())!.width).toBeLessThanOrEqual(1);
  expect(await page.locator('table.data-table tbody tr').first().evaluate((el) => getComputedStyle(el).display)).toBe('block');
  // 44 px hedefler
  const box = await page.getByRole('button', { name: 'Menüyü aç' }).boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
});

test('PKE-5: hareket: seviye ky:platform-motion anahtarına yazılır (diğer yüzeylere değil); "hareketi azalt" → 0', async ({ page, browser }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await page.getByText('Görünüm', { exact: true }).click();
  const btn = page.getByRole('button', { name: 'Hareket seviyesi 1' });
  await btn.click();
  await expect(page.locator('html')).toHaveAttribute('data-motion', '1');
  expect(await page.evaluate(() => [localStorage.getItem('ky:platform-motion'), localStorage.getItem('ky:motion'), localStorage.getItem('ky:admin-motion')])).toEqual(['1', null, null]);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-motion', '1');
  const ctx = await browser.newContext({ ...test.info().project.use, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const rp = await ctx.newPage();
  await login(rp);
  await expect(rp.locator('html')).toHaveAttribute('data-motion', 'off');
  const anim = await rp.evaluate(() => [...document.querySelectorAll('.konsol .k-parcel, .konsol .k-cad, .konsol .k-ruler')].map((el) => getComputedStyle(el).animationName));
  expect(anim.every((a) => a === 'none')).toBe(true);
  await ctx.close();
});
