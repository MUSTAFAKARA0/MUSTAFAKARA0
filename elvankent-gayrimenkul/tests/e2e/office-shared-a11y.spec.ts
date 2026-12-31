import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * PR-5 (UI-06/07) — ofis genel sitelerinde ortak bileşenlerin erişilebilirliği (production build, demo kiracı).
 *  OSA-01  Galeri tam ekran: klavye (oklar, Home/End, Esc), gizli slaytlar inert, odak tetikleyiciye döner
 *  OSA-02  Sayfalama: "Önceki sayfa" / "Sonraki sayfa" erişilebilir adları ve >= 44 px hedefler (390 ve 1440 px)
 *  OSA-03  İletişim formu: KVKK hatası onay kutusuna aria-describedby ile bağlanır
 *  OSA-04  Ofis sitesi sayfalarında KARAY/KARAYS marka metni yok (yasal metinler hariç)
 *
 * OSA-02 için geçici bir kiracıya 13 yayında ilan yazılır (sayfa boyutu 12) ve test sonunda silinir. Yalnızca yerel DB.
 */
const DETAIL = '/ilan/elvankent-site-icinde-satilik-3-1-daire';
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const RUN = randomBytes(3).toString('hex');
const HOST = `osa-${RUN}.e2e.test`;
const PORT = new URL(baseURL).port || '80';

test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined, args: [`--host-resolver-rules=MAP ${HOST} 127.0.0.1`] } });

const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
let orgId: string | undefined;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('eg:consent', JSON.stringify({ v: 1, analytics: false, at: new Date().toISOString() })));
});

test.afterAll(async () => {
  if (orgId) await service!.from('organizations').delete().eq('id', orgId);
});

const counter = (page: Page) => page.getByRole('dialog').getByRole('status');

test('OSA-01 galeri klavye akışı: oklar, Home/End, inert, Esc ve odak dönüşü', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(DETAIL);
  const trigger = page.getByRole('button', { name: /Fotoğraf 1 – tam ekran aç/ }).and(page.locator(':visible'));
  await trigger.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(counter(page)).toContainText('Fotoğraf 1 /');
  const total = Number(/\/ (\d+)/.exec((await counter(page).textContent()) ?? '')?.[1]);
  expect(total).toBeGreaterThan(1);

  // yalnız etkin slayt etkileşimlidir: diğerleri inert
  await expect(dialog.locator('[inert]')).toHaveCount(total - 1);

  await page.keyboard.press('ArrowRight');
  await expect(counter(page)).toContainText('Fotoğraf 2 /');
  await expect(dialog.locator('[inert]')).toHaveCount(total - 1);
  await page.keyboard.press('ArrowLeft');
  await expect(counter(page)).toContainText('Fotoğraf 1 /');
  await page.keyboard.press('End');
  await expect(counter(page)).toContainText(`Fotoğraf ${total} /`);
  await page.keyboard.press('Home');
  await expect(counter(page)).toContainText('Fotoğraf 1 /');

  // odak tuzağı: Tab ile gezinirken odak diyalogun dışına çıkmaz
  for (let i = 0; i < 6; i++) await page.keyboard.press('Tab');
  expect(await page.evaluate(() => Boolean(document.activeElement?.closest('[role=dialog]')))).toBe(true);

  // dokunmatik hedefler: kontrol düğmeleri >= 44 px
  for (const name of ['Galeriyi kapat', 'Tam ekran']) {
    const b = await dialog.getByRole('button', { name }).boundingBox();
    if (b) expect(Math.min(b.width, b.height), name).toBeGreaterThanOrEqual(44);
  }

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test.describe('sayfalama', () => {
  test.skip(!service || !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yerel Supabase ve sunucu gerekir');

  test.beforeAll(async () => {
    const org = await service!.from('organizations').insert({ slug: `osa-${RUN}`, name: `Sayfalama ${RUN}`, reference_prefix: await freePrefix(service!, 'Q'), status: 'active' }).select('id').single();
    if (org.error) throw org.error;
    orgId = org.data.id;
    await service!.from('organization_settings').insert({ organization_id: orgId, display_name: `Sayfalama ${RUN}`, address_city: 'Ankara', service_area: 'Ankara' });
    await service!.from('subscriptions').insert({ organization_id: orgId, plan_id: 'kurumsal', status: 'active' });
    await service!.from('organization_domains').insert({ organization_id: orgId, hostname: HOST, is_primary: true, verified_at: new Date().toISOString(), status: 'active', activated_at: new Date().toISOString() });
    const type = await service!.from('property_types').select('id').eq('slug', 'daire').single();
    const district = await service!.from('districts').select('id, city_id').limit(1).single();
    if (type.error || district.error) throw type.error ?? district.error;
    for (let i = 0; i < 13; i++) {
      const p = await service!.from('properties').insert({
        organization_id: orgId,
        title: `Sayfalama ilanı ${i + 1} ${RUN}`,
        description: 'Bu ilan yalnızca otomatik sayfalama testi için oluşturulur ve test sonunda silinir.',
        listing_type: 'sale',
        category: 'konut',
        property_type_id: type.data.id,
        city_id: district.data.city_id,
        district_id: district.data.id,
        price: 1_000_000 + i,
        currency: 'TRY',
        status: 'draft',
        slug: `osa-${RUN}-${i}`,
        reference_no: '',
      }).select('id').single();
      if (p.error) throw p.error;
      const media = await service!.from('media_assets').insert({ organization_id: orgId, property_id: p.data.id, kind: 'property_photo', status: 'ready', public_base: '/demo/living-room', variant_widths: [320, 640, 960, 1440, 1920], width: 1920, height: 1280, sort_order: 0, is_cover: true });
      if (media.error) throw media.error;
      const pub = await service!.from('properties').update({ status: 'published' }).eq('id', p.data.id);
      if (pub.error) throw pub.error;
    }
  });

  for (const width of [390, 1440]) {
    test(`OSA-02 sayfalama erişilebilir adlar ve 44 px hedef @${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`http://${HOST}:${PORT}/ilanlar`);
      const nav = page.getByRole('navigation', { name: 'Sayfalama' });
      await expect(nav).toBeVisible();
      // 1. sayfada "Önceki" kullanılamaz ama adı vardır; "Sonraki" gerçek bağlantıdır (metin mobilde gizli olsa da)
      await expect(nav.getByRole('link', { name: 'Önceki sayfa' })).toHaveAttribute('aria-disabled', 'true');
      const next = nav.getByRole('link', { name: 'Sonraki sayfa' });
      await expect(next).toHaveAttribute('href', /sayfa=2/);
      await expect(nav.getByRole('link', { name: 'Sayfa 1' })).toHaveAttribute('aria-current', 'page');
      for (const link of await nav.getByRole('link').all()) {
        const b = await link.boundingBox();
        expect(b && Math.min(b.width, b.height), (await link.getAttribute('aria-label')) ?? 'bağlantı').toBeGreaterThanOrEqual(44);
      }
      await next.click();
      await expect(page).toHaveURL(/sayfa=2/);
      const nav2 = page.getByRole('navigation', { name: 'Sayfalama' });
      await expect(nav2.getByRole('link', { name: 'Önceki sayfa' })).toHaveAttribute('href', /ilanlar/);
      await expect(nav2.getByRole('link', { name: 'Sayfa 2' })).toHaveAttribute('aria-current', 'page');
      await expect(nav2.getByRole('link', { name: 'Sonraki sayfa' })).toHaveAttribute('aria-disabled', 'true');
    });
  }
});

test('OSA-03 KVKK hatası onay kutusuna aria-describedby ile bağlıdır', async ({ page }) => {
  await page.goto('/iletisim');
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Mesajı gönder' }) });
  const kvkk = form.getByRole('checkbox');
  await expect(kvkk).not.toHaveAttribute('aria-describedby', /.+/);
  await page.waitForTimeout(3000); // bot korumasının en kısa doldurma süresi
  await form.getByRole('button', { name: 'Mesajı gönder' }).click();
  const error = form.getByText(/KVKK aydınlatma metnini okuduğunuzu işaretleyin/);
  await expect(error).toBeVisible();
  await expect(kvkk).toHaveAttribute('aria-invalid', 'true');
  const describedBy = await kvkk.getAttribute('aria-describedby');
  expect(describedBy).toBeTruthy();
  await expect(page.locator(`[id="${describedBy}"]`)).toHaveText(/KVKK aydınlatma metnini okuduğunuzu işaretleyin/);
  await expect(kvkk).toHaveAccessibleDescription(/KVKK aydınlatma metnini okuduğunuzu işaretleyin/);
});

test('OSA-04 ofis sitesinde KARAY marka metni yok', async ({ page }) => {
  for (const p of ['/', '/ilanlar', '/iletisim', '/bolgeler', '/blog', DETAIL]) {
    await page.goto(p);
    const text = await page.locator('body').innerText();
    expect(text, p).not.toMatch(/KARAYS?\b/i);
    expect(await page.locator('[data-platform-brand]').count(), `${p} platform marka öğesi`).toBe(0);
  }
});
