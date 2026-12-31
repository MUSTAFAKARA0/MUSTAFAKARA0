import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { settled, SIZES, violations } from '../support/erisilebilirlik';

/**
 * Ofis sitesi, ofis paneli, konsol ve ilan broşürü: axe-core WCAG 2.2 A/AA (production build, 390 ve 1440 px).
 *  AXE-01  Konsol: organizasyon sayfası (Kullanım listesi), Ödemeler (ödeme modu listesi), site sihirbazı (logo dosya alanı),
 *          tasarım kataloğu ve site teması (seçili süzgecin sayısı)
 *  AXE-02  Giriş ve şifre sayfaları: açılış canlandırması bitince karşıtlık ihlali yok
 *  AXE-03  İlan broşürü: özellik başlıklarının karşıtlığı, QR kodunun adı
 *  AXE-04  Ofis sitesi: ana sayfa, ilan listesi, ilan ayrıntısı, iletişim
 *  AXE-05  Ofis paneli: özet, ilanlar, talepler, müşteriler, görevler
 *  Öteki panel, konsol ve site ekranları: ekran-okuyucu.spec.ts
 * "Görünen yazı erişilebilir adda geçmeli" kuralı (label-content-name-mismatch, 2.5.3) da açıktır. Yalnız okur; kayıt oluşturmaz.
 */
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

test.skip(!email || !password || !url || !serviceKey, 'E2E_ADMIN_* ve Supabase anahtarları tanımlı değil');
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;

async function login(page: Page, area: 'admin' | 'platform') {
  await page.goto(`/${area}/giris`);
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await page.waitForURL((u) => !u.pathname.endsWith('/giris'), { timeout: 30_000 });
  await page.waitForLoadState('networkidle');
}

/** Varsayılan (demo) ofis ve yayındaki en çok fotoğraflı ilanı */
async function demo() {
  const org = await service!.from('organizations').select('id').eq('is_default', true).single();
  if (org.error) throw org.error;
  const list = await service!.from('properties').select('id, slug, fotograflar:media_assets!media_assets_property_id_fkey(id)').eq('organization_id', org.data.id).eq('status', 'published').is('deleted_at', null).order('slug');
  if (list.error) throw list.error;
  // En çok fotoğraflı ilan: galerinin bütün düğmeleri ("+N fotoğraf" dahil) görünür; seçim her koşuda aynıdır
  const property = list.data.reduce((a, b) => (b.fotograflar.length > a.fotograflar.length ? b : a));
  return { orgId: org.data.id as string, propertyId: property.id as string, slug: property.slug as string };
}

test('AXE-01 konsol ekranlarında ihlal yok; logo dosya alanının adı var', async ({ page }) => {
  test.setTimeout(180_000);
  const { orgId } = await demo();
  await login(page, 'platform');
  for (const size of SIZES) {
    await page.setViewportSize(size);
    for (const path of [`/platform/organizasyonlar/${orgId}`, '/platform/odemeler', '/platform/siteler/yeni', '/platform/siteler/tasarim-katalogu', `/platform/siteler/${orgId}/tema`]) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await violations(page), `${path} @${size.width}`).toEqual([]);
    }
  }
  await page.goto('/platform/siteler/yeni');
  await expect(page.getByLabel('Logo', { exact: false }).and(page.locator('input[type=file]'))).toHaveCount(1);
});

test('AXE-02 platform giriş ve şifre sayfaları: canlandırma bitince ihlal yok', async ({ page }) => {
  await page.setViewportSize(SIZES[0]);
  for (const path of ['/platform/giris', '/platform/sifremi-unuttum']) {
    await page.goto(path);
    await settled(page);
    expect(await violations(page), path).toEqual([]);
  }
});

test('AXE-03 ilan broşüründe ihlal yok; QR kodu adıyla okunur', async ({ page }) => {
  const { propertyId } = await demo();
  await login(page, 'admin');
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await page.goto(`/admin/ilanlar/${propertyId}/brosur`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await violations(page), `broşür @${size.width}`).toEqual([]);
  }
  await expect(page.getByRole('img', { name: 'İlan sayfasının QR kodu' })).toBeVisible();
});

test('AXE-04 ofis sitesinin ana sayfası, listesi, ilanı ve iletişim sayfasında ihlal yok', async ({ page }) => {
  const { slug } = await demo();
  for (const size of SIZES) {
    await page.setViewportSize(size);
    for (const path of ['/', '/satilik', `/ilan/${slug}`, '/iletisim']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await settled(page);
      expect(await violations(page), `${path} @${size.width}`).toEqual([]);
    }
  }
});

test('AXE-05 ofis panelinin beş ekranında ihlal yok', async ({ page }) => {
  await login(page, 'admin');
  for (const size of SIZES) {
    await page.setViewportSize(size);
    for (const path of ['/admin', '/admin/ilanlar', '/admin/talepler', '/admin/musteriler', '/admin/gorevler']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await settled(page);
      expect(await violations(page), `${path} @${size.width}`).toEqual([]);
    }
  }
});
