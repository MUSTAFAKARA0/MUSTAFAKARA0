import { expect, test, type Browser } from '@playwright/test';
import { dismissConsent } from '../support/tasarim';

/**
 * Ofis sitesi ana sayfası › vitrin kartı (FeaturedPropertyCard, PR #87 D-1): kartın büyük görseli de ilana götürür.
 *  VTR-1  masaüstü (1440) ve telefon (390, dokunmatik): görselin ortasına tıklama/dokunma → ilan detayı
 *  VTR-2  başlığa tıklama → ilan detayı
 *  VTR-3  klavye: aynı hedefe TEK sekme durağı (başlık bağlantısı; görsel yüzeyi sekme sırasında yok), odak halkası
 *         görünür, Enter → ilan detayı; ekran okuyucu için bağlantı adı ilan başlığıdır, görsel yüzeyi gizlidir
 * Genişlikler aynı spec içinde ayarlanır (mobil projelerin testMatch'i bu dosyayı kapsamaz).
 */
const WIDTHS = [
  { width: 1440, height: 900, touch: false },
  { width: 390, height: 844, touch: true },
] as const;

async function open(browser: Browser, w: (typeof WIDTHS)[number]) {
  const ctx = await browser.newContext({ viewport: { width: w.width, height: w.height }, hasTouch: w.touch, isMobile: w.touch });
  const page = await ctx.newPage();
  await dismissConsent(page);
  await page.goto('/', { waitUntil: 'networkidle' });
  const card = page.locator('section[aria-labelledby="vitrin"] .featured-card').first();
  await expect(card, 'vitrin kartı').toBeVisible();
  const title = card.locator('h3 a');
  const href = (await title.getAttribute('href'))!;
  expect(href).toMatch(/^\/ilan\/[^/]+$/);
  return { ctx, page, card, title, href, name: (await title.innerText()).trim() };
}

for (const w of WIDTHS) {
  test(`VTR-1/2 @${w.width}: görselin ortası ve başlık ilan detayına götürür`, async ({ browser }) => {
    const { ctx, page, card, title, href } = await open(browser, w);
    const media = card.locator('.site-media').first();
    await media.scrollIntoViewIfNeeded();
    const box = (await media.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    if (w.touch) await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    await page.waitForURL((u) => u.pathname === decodeURI(href) || u.pathname === href, { timeout: 15_000 });

    await page.goBack({ waitUntil: 'networkidle' });
    await title.scrollIntoViewIfNeeded();
    await title.click();
    await page.waitForURL((u) => u.pathname === decodeURI(href) || u.pathname === href, { timeout: 15_000 });
    await ctx.close();
  });

  test(`VTR-3 @${w.width}: klavyede tek odak durağı, görünür odak halkası, Enter ile ilan detayı`, async ({ browser }) => {
    const { ctx, page, card, href, name } = await open(browser, w);
    // Ekran okuyucu: kartta bu hedefe giden tek ADLANDIRILMIŞ bağlantı başlıktır; görsel yüzeyi erişilebilirlik ağacında yok
    await expect(card.getByRole('link')).toHaveCount(1);
    await expect(card.getByRole('link', { name })).toHaveAttribute('href', href);
    for (const a of await card.locator(`a[href="${href}"]`).all()) {
      if ((await a.getAttribute('aria-hidden')) === 'true') await expect(a).toHaveAttribute('tabindex', '-1');
    }
    // Bölüm eyleminden (kartın hemen öncesi) başlayıp Tab ile kartın içinden geçilir
    await page.locator('section[aria-labelledby="vitrin"] .section-action').first().focus();
    const stops: string[] = [];
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      const s = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        return el ? `${el.tagName.toLowerCase()} ${el.getAttribute('href') ?? el.getAttribute('aria-label') ?? ''}` : '';
      });
      stops.push(s);
      if (s === `a ${href}`) break;
    }
    expect(stops.filter((s) => s === `a ${href}`), `sekme durakları: ${stops.join(' | ')}`).toHaveLength(1);
    expect(stops[stops.length - 1]).toBe(`a ${href}`);
    const ring = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const cs = getComputedStyle(el);
      return { visible: el.matches(':focus-visible'), outline: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0, shadow: cs.boxShadow !== 'none' };
    });
    expect(ring.visible, 'odak :focus-visible').toBe(true);
    expect(ring.outline || ring.shadow, 'odak halkası görünür').toBe(true);
    await page.keyboard.press('Enter');
    await page.waitForURL((u) => u.pathname === decodeURI(href) || u.pathname === href, { timeout: 15_000 });
    await ctx.close();
  });
}
