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

/**
 * Sayfa belgesi oluşurken (MutationObserver: ayrıştırıcının her eklemesinde) ve her karede (requestAnimationFrame)
 * ilk görünür satır menü düğmesinin belge konumunu ölçer. Ölçümler iki aşamaya ayrılır:
 *  - iskelet: ListingsFiltersSkeleton DOM'da, gerçek süzgeçler (#listing-search) yok
 *  - süzgeç:  gerçek süzgeçler DOM'da, iskelet yok
 * Kayma iki aşamadaki TÜM ölçümler üzerinden hesaplanır.
 */
const RECORDER = () => {
  const s = { skel: [] as number[], filt: [] as number[], sawSkeleton: false, sawFilters: false };
  (window as unknown as { __kayma: typeof s }).__kayma = s;
  const measure = () => {
    const skel = document.querySelector('[data-testid="listings-filters-skeleton"]');
    const filt = document.querySelector('#listing-search');
    if (skel) s.sawSkeleton = true;
    if (filt) s.sawFilters = true;
    const btn = [...document.querySelectorAll<HTMLElement>('button[aria-label$=" için işlemler"]')].find((b) => b.offsetParent !== null);
    if (!btn) return;
    const top = Math.round(btn.getBoundingClientRect().top + window.scrollY);
    if (skel && !filt) s.skel.push(top);
    else if (filt && !skel) s.filt.push(top);
  };
  new MutationObserver(measure).observe(document, { childList: true, subtree: true });
  const tick = () => {
    measure();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

type Kayma = { skel: number[]; filt: number[]; sawSkeleton: boolean; sawFilters: boolean };
const read = (page: Page) => page.evaluate(() => (window as unknown as { __kayma: Kayma }).__kayma);

for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1440, 900],
] as const) {
  test(`İlan listesi ${width}px: iskelet → süzgeç geçişinde ilk satır kaymaz; satır menüsünde "Çöpe taşı" ekranda`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await login(page);

    // 1) Sunucu yanıtı Suspense iskeletini içerir (geçiş gerçekten var; iskelet sunucudan gelir)
    const html = await (await page.request.get('/admin/ilanlar')).text();
    expect(html, 'sunucu HTML\'inde ListingsFiltersSkeleton yok: Suspense geçişi sınanamaz').toContain('data-testid="listings-filters-skeleton"');

    // 2) Tarayıcıda iki aşama da ölçülür
    await page.addInitScript(RECORDER);
    await page.goto('/admin/ilanlar');
    await expect(page.locator('#listing-search')).toBeVisible();
    await expect(page.locator('[data-testid="listings-filters-skeleton"]')).toHaveCount(0);
    await expect.poll(async () => (await read(page)).filt.length, { message: 'süzgeç aşamasında ölçüm yok' }).toBeGreaterThan(0);
    const k = await read(page);
    const all = [...k.skel, ...k.filt];
    const shift = all.length ? Math.max(...all) - Math.min(...all) : NaN;
    const ozet = `${width}px · iskelet görüldü: ${k.sawSkeleton} (${k.skel.length} ölçüm: ${[...new Set(k.skel)].join(', ') || '-'}) · süzgeç yüklendi: ${k.sawFilters} (${k.filt.length} ölçüm: ${[...new Set(k.filt)].join(', ') || '-'}) · kayma: ${shift}px`;
    console.log(`[KAYMA] ${ozet}`);
    test.info().annotations.push({ type: 'kayma', description: ozet });

    // Geçiş yakalanmadıysa test BAŞARISIZ olur (iskeleti görmeden geçemez)
    expect(k.sawSkeleton, `${ozet}: iskelet tarayıcıda hiç görülmedi`).toBe(true);
    expect(k.skel.length, `${ozet}: iskelet aşamasında ilk satır ölçülemedi`).toBeGreaterThan(0);
    expect(k.sawFilters, `${ozet}: gerçek süzgeçler yüklenmedi`).toBe(true);
    expect(shift, ozet).toBeLessThanOrEqual(1);

    // 3) Gerçek süzgeçler geldikten sonra satır menüsü: "Çöpe taşı" görünür ve ekranın içinde (işlem yapılmaz)
    const trigger = page.locator('button[aria-label$=" için işlemler"]').filter({ visible: true }).first();
    await trigger.click();
    const trash = page.getByRole('menuitem', { name: 'Çöpe taşı' });
    await expect(trash).toBeVisible();
    await expect(trash).toBeInViewport();
    await page.keyboard.press('Escape');
    await expect(trash).toHaveCount(0);
  });
}
