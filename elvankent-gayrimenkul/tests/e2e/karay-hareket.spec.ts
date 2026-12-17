import { expect, test, type Page } from '@playwright/test';

/**
 * karays.com hareketi gerçek tarayıcıda (APEX 2027, "high motion" kararı):
 *  KH-1  GSAP açılışı çalışır ve biter; hero yolculuğu adımları kendiliğinden ilerler ve sahnede ilgili parçayı öne çıkarır
 *  KH-2  ziyaretçi bir adıma dokununca otomatik ilerleme durur, seçtiği adım kalır
 *  KH-3  "hareketi azalt" tercihinde: GSAP satır içi dönüşüm yok, adımlar kendiliğinden ilerlemez, dokununca yine çalışır
 *  KH-4  ScrollTrigger: modül kutuları kaydırınca yerine oturur (son durumda dönüşüm yok)
 *  KH-5  390 ve 1440 px'te yatay taşma yok, adım düğmeleri en az 44 px
 */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('eg:consent', JSON.stringify({ v: 1, analytics: false, at: new Date().toISOString() })));
});

const active = (page: Page) => page.locator('section.ky-hero').getAttribute('data-flow-active');
const SETTLED = /^(none|matrix\(1, 0, 0, 1, 0, 0\)|matrix3d\(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1\))$/;

test('KH-1: GSAP açılışı biter, yolculuk adımları sırayla ilerler ve sahne vurgulanır', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/karay', { waitUntil: 'networkidle' });
  await expect.poll(() => active(page), { timeout: 8000 }).toBe('1');
  await expect.poll(() => active(page), { timeout: 8000 }).toBe('2');
  const ring = await page.locator('.ky-float--b').evaluate((el) => getComputedStyle(el).boxShadow);
  expect(ring).not.toBe('none');
  await expect.poll(() => active(page), { timeout: 12000 }).toBe('4');
  // Son adımda durur (bir tur)
  await page.waitForTimeout(3000);
  expect(await active(page)).toBe('4');
  // Açılış bitti: pencere son konumunda
  await expect.poll(() => page.locator('.ky-hero .ky-win--main').evaluate((el) => getComputedStyle(el).transform)).toMatch(SETTLED);
});

test('KH-2: dokunulan adım kalır, otomatik ilerleme durur', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/karay', { waitUntil: 'networkidle' });
  const step = page.getByRole('button', { name: /Talep panele düşer/ });
  await step.click();
  await expect(step).toHaveAttribute('aria-pressed', 'true');
  expect(await active(page)).toBe('3');
  await page.waitForTimeout(5000);
  expect(await active(page)).toBe('3');
});

test('KH-3: hareketi azalt: GSAP dönüşümü yok, kendiliğinden ilerleme yok, dokunma çalışır', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto('/karay', { waitUntil: 'networkidle' });
  await page.waitForTimeout(5000);
  expect(await active(page)).toBeNull();
  const inline = await page.locator('.ky-hero .ky-win--main').evaluate((el) => (el as HTMLElement).style.transform);
  expect(inline).toBe('');
  await page.getByRole('button', { name: /Sitenizde yayında/ }).click();
  expect(await active(page)).toBe('2');
  await ctx.close();
});

test('KH-4: ScrollTrigger: modül kutuları kaydırınca yerine oturur', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/karay', { waitUntil: 'networkidle' });
  const mod = page.locator('.ky-mod').first();
  await mod.scrollIntoViewIfNeeded();
  // Son durumda kayma, dönme ve ölçek yok (GSAP'ın bıraktığı perspektif terimi -1/1200 dışında birim matris)
  await expect
    .poll(
      () =>
        mod.evaluate((el) => {
          const t = getComputedStyle(el).transform;
          if (t === 'none') return true;
          const m = new DOMMatrix(t);
          return Math.abs(m.m41) < 0.5 && Math.abs(m.m42) < 0.5 && Math.abs(m.m11 - 1) < 0.001 && Math.abs(m.m22 - 1) < 0.001 && Math.abs(m.m23) < 0.001;
        }),
      { timeout: 6000 },
    )
    .toBe(true);
});

test('KH-5: 390 ve 1440 px: taşma yok, adım düğmeleri en az 44 px', async ({ page }) => {
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/karay', { waitUntil: 'networkidle' });
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, `${width} px`).toBeLessThanOrEqual(0);
    for (const b of await page.locator('.ky-flow button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
});
