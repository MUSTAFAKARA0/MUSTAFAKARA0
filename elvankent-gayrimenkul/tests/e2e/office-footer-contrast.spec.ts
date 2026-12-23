import { randomBytes } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * Ofis sitesi renk kontrastı (axe-core, WCAG 2 AA "color-contrast"; production build).
 *  FC-01  Demo kiracı: ana sayfa, liste, ilan detayı ve iletişim (390 ve 1440 px) kontrast ihlali yok
 *  FC-02  "Doğal Yaşam" kurgusu (natural-estate, footer 'brand', düzen 'contact'; 21.12 denetiminde 2,91:1 ölçülen yer):
 *         alt bilgi zemini --primary-deep (#465e33), iletişim kartları ve logo alt yazısı dahil alt bilgide ihlal yok
 *  FC-03  Aynı kurgu, premium-gold: zemin özgün altın (#8a6a2b; koyulaştırılmaz), kartların üzerine gelince de ihlal yok
 *  FC-04  premium-gold, düzen 'classic': telefon düğmesi üzerine gelince saydamlaşmaz, okunur kalır
 *  FC-05  Klavye odak çerçevesi alt bilgideki ve koyu üst menüdeki her bağlantıda zeminden ayrılır (WCAG 1.4.11, >= 3:1): Doğal Yaşam, premium-gold
 *         ve kendi odak rengini yazan "gece" teması (premium-gold, koyu üst menü ile)
 *  FC-06  Ana sayfadaki iletişim listesi geçerli tanım listesidir (axe definition-list)
 * Paletler × tonlar hesabı birim testinde: tests/unit/footer-inverse-contrast.test.mjs.
 * FC-02 … FC-06 geçici birer kiracı yazar ve test sonunda siler. Yalnızca yerel DB (CI'da işin kendi geçici Supabase'i).
 */
const DETAIL = '/ilan/elvankent-site-icinde-satilik-3-1-daire';
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const RUN = randomBytes(3).toString('hex');
const NATURAL = { slug: `fc-${RUN}`, host: `fc-${RUN}.e2e.test`, preset: 'natural-estate' };
const GOLD = { slug: `fc-altin-${RUN}`, host: `fc-altin-${RUN}.e2e.test`, preset: 'premium-gold' };
const GOLD_CLASSIC = { slug: `fc-altin-klasik-${RUN}`, host: `fc-altin-klasik-${RUN}.e2e.test`, preset: 'premium-gold', layout: 'classic' };
const GOLD_NIGHT = { slug: `fc-gece-${RUN}`, host: `fc-gece-${RUN}.e2e.test`, preset: 'premium-gold', theme: 'gece', header: 'dark' };
const PORT = new URL(baseURL).port || '80';

test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined, args: [`--host-resolver-rules=MAP ${NATURAL.host} 127.0.0.1,MAP ${GOLD.host} 127.0.0.1,MAP ${GOLD_CLASSIC.host} 127.0.0.1,MAP ${GOLD_NIGHT.host} 127.0.0.1`] } });

const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const orgIds: string[] = [];

test.beforeEach(async ({ page }) => {
  // Çerez bandı kapalı: bant yazıları ayrı denetlenir, burada sayfanın kendi kontrastı ölçülür
  await page.addInitScript(() => localStorage.setItem('eg:consent', JSON.stringify({ v: 1, analytics: false, at: new Date().toISOString() })));
});

test.afterAll(async () => {
  if (orgIds.length) await service!.from('organizations').delete().in('id', orgIds);
});

/** axe color-contrast ihlallerini okunur özet olarak döner (boş dizi = ihlal yok) */
async function contrastViolations(page: Page, include?: string) {
  let axe = new AxeBuilder({ page }).withRules(['color-contrast']);
  if (include) axe = axe.include(include);
  const { violations } = await axe.analyze();
  return violations.flatMap((v) =>
    v.nodes.map((n) => `${n.target.join(' ')} → ${(n.any[0]?.data as { contrastRatio?: number } | undefined)?.contrastRatio ?? '?'}:1 ${n.html.slice(0, 120)}`),
  );
}

for (const width of [390, 1440]) {
  test(`FC-01 demo kiracı sayfalarında renk kontrastı ihlali yok @${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/', '/ilanlar', DETAIL, '/iletisim']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      expect(await contrastViolations(page), `${path} @${width}`).toEqual([]);
    }
  });
}

test.describe('Brand alt bilgi, iletişim düzeni (Doğal Yaşam kurgusu ve premium-gold)', () => {
  test.skip(!service || !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yerel Supabase ve sunucu gerekir');

  test.beforeAll(async () => {
    for (const office of [NATURAL, GOLD, GOLD_CLASSIC, GOLD_NIGHT]) {
      const org = await service!.from('organizations').insert({ slug: office.slug, name: `Kontrast ${RUN}`, reference_prefix: await freePrefix(service!, 'K'), status: 'active' }).select('id').single();
      if (org.error) throw org.error;
      const orgId = org.data.id;
      orgIds.push(orgId);
      const settings = await service!.from('organization_settings').insert({
        organization_id: orgId,
        display_name: `Kontrast Gayrimenkul ${RUN}`,
        address_city: 'Ankara',
        address_district: 'Etimesgut',
        service_area: 'Ankara',
        phone: '03120000000',
        whatsapp: '05000000000',
        email: `kontrast-${RUN}@example.test`,
      });
      if (settings.error) throw settings.error;
      await service!.from('subscriptions').insert({ organization_id: orgId, plan_id: 'kurumsal', status: 'active' });
      await service!.from('organization_domains').insert({ organization_id: orgId, hostname: office.host, is_primary: true, verified_at: new Date().toISOString(), status: 'active', activated_at: new Date().toISOString() });
      // Canlıdaki ofisin seçtiği aile ile aynı: tema doga, palet natural-estate (FC-03'te premium-gold), alt bilgi brand + iletişim düzeni
      const published = { theme: 'theme' in office ? office.theme : 'doga', colors: { mode: 'preset', preset: office.preset, scheme: 'light' }, style: { footer: 'brand', footerLayout: 'layout' in office ? office.layout : 'contact', ...('header' in office ? { header: office.header } : {}) } };
      const sc = await service!.from('site_configs').upsert({ organization_id: orgId, published, draft: published, published_version: 1 });
      if (sc.error) throw sc.error;
    }
  });

  for (const width of [390, 1440]) {
    test(`FC-02 alt bilgi: --primary-deep zemin, iletişim kartları ve logo alt yazısı okunur @${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`http://${NATURAL.host}:${PORT}/`);
      const footer = page.locator('footer.site-footer');
      await expect(footer).toBeVisible();
      // iletişim düzeni gerçekten çizildi (ölçülen öğeler sayfada)
      for (const label of ['Telefon', 'WhatsApp', 'E-posta']) await expect(footer.getByText(label, { exact: true })).toBeVisible();
      // natural-estate ana rengi #4f6b3a beyazla 6,01:1; brand alt bilgi zemini 7:1 tonu #465e33 olmalı
      expect(await footer.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(70, 94, 51)');
      // harf kutusu zeminle bütün (ayrı kare değil); üst menüdeki kutu ana renkte kalır
      await expect(footer.locator('.ftr-monogram')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(page.locator('header a[href="/"] > span[aria-hidden]').first()).toHaveCSS('background-color', 'rgb(79, 107, 58)');
      await footer.scrollIntoViewIfNeeded();
      expect(await contrastViolations(page, 'footer.site-footer'), `alt bilgi @${width}`).toEqual([]);
    });

    test(`FC-03 premium-gold: özgün altın zemin; kartlar normal ve üzerine gelince okunur @${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`http://${GOLD.host}:${PORT}/`);
      const footer = page.locator('footer.site-footer');
      await expect(footer).toBeVisible();
      expect(await footer.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgb(138, 106, 43)');
      await footer.scrollIntoViewIfNeeded();
      expect(await contrastViolations(page, 'footer.site-footer'), `alt bilgi @${width}`).toEqual([]);
      const card = footer.getByRole('link', { name: /^Telefon/ });
      await card.hover();
      await expect(card).toHaveCSS('background-color', 'rgba(0, 0, 0, 0.08)');
      expect(await contrastViolations(page, 'footer.site-footer'), `kart üzerinde @${width}`).toEqual([]);
    });

    test(`FC-04 premium-gold klasik düzen: telefon düğmesi üzerine gelince okunur @${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`http://${GOLD_CLASSIC.host}:${PORT}/`);
      const button = page.locator('footer.site-footer .ftr-banner a[href^="tel:"]');
      await button.scrollIntoViewIfNeeded();
      await button.hover();
      expect(await button.evaluate((el) => el.matches(':hover'))).toBe(true);
      // geçiş (150 ms) bittikten sonraki değer
      expect(await button.evaluate(async (el) => (await Promise.all(el.getAnimations().map((a) => a.finished)), getComputedStyle(el).opacity))).toBe('1');
      expect(await contrastViolations(page, 'footer.site-footer'), `düğme üzerinde @${width}`).toEqual([]);
    });
  }

  test('FC-05 alt bilgide ve koyu üst menüde klavye odak çerçevesi zeminden ayrılır (>= 3:1)', async ({ page }) => {
    for (const office of [NATURAL, GOLD, GOLD_NIGHT]) {
      await page.goto(`http://${office.host}:${PORT}/`);
      await expect(page.locator('footer.site-footer')).toBeVisible();
      await page.keyboard.press('Tab'); // klavye kullanımı: sonraki odaklar :focus-visible olur
      const rows = await page.locator("footer.site-footer :is(a, button), header[data-header-style='dark'] :is(a, button)").evaluateAll((els) => {
        const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
        const rgba = (color: string) => {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, 1, 1);
          return [...ctx.getImageData(0, 0, 1, 1).data];
        };
        const lum = (c: number[]) => {
          const [r, g, b] = c.slice(0, 3).map((x) => (x / 255 <= 0.03928 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4));
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        return els
          .filter((el) => el.getClientRects().length > 0 && el.checkVisibility({ visibilityProperty: true }))
          .map((el) => {
            (el as HTMLElement).focus();
            const style = getComputedStyle(el);
            // Çerçeve öğenin dışına çizilir (outline-offset): zemin, öğeyi saran ilk (neredeyse) opak yüzeydir
            let parent = el.parentElement!;
            while (parent.parentElement && rgba(getComputedStyle(parent).backgroundColor)[3] < 200) parent = parent.parentElement;
            const a = lum(rgba(style.outlineColor));
            const b = lum(rgba(getComputedStyle(parent).backgroundColor));
            return { name: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 40), visible: el.matches(':focus-visible') && style.outlineStyle === 'solid', ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };
          });
      });
      expect(rows.length, office.slug).toBeGreaterThan(3);
      expect(rows.filter((r) => !r.visible || r.ratio < 3).map((r) => `${r.name}: ${r.ratio.toFixed(2)}`), office.slug).toEqual([]);
    }
  });

  test('FC-06 ana sayfadaki iletişim listesi geçerli', async ({ page }) => {
    await page.goto(`http://${NATURAL.host}:${PORT}/`);
    await expect(page.locator('section[aria-labelledby="iletisim-ozet"] dl')).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).withRules(['definition-list', 'dlitem']).analyze();
    expect(violations.flatMap((v) => v.nodes.map((n) => n.html.slice(0, 120)))).toEqual([]);
  });
});
