import AxeBuilder from '@axe-core/playwright';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

/**
 * Konsol ve ilan broşürü: axe-core WCAG 2.2 A/AA (production build, 390 ve 1440 px).
 *  AXE-01  Konsol: organizasyon sayfası (Kullanım listesi), Ödemeler (ödeme modu listesi), site sihirbazı (logo dosya alanı),
 *          tasarım kataloğu ve site teması (seçili süzgecin sayısı)
 *  AXE-02  Giriş ve şifre sayfaları: açılış canlandırması bitince karşıtlık ihlali yok
 *  AXE-03  İlan broşürü: özellik başlıklarının karşıtlığı, QR kodunun adı
 * label-content-name-mismatch (2.5.3) bu dosyanın kapsamında değildir: menü ve tema düğmelerinde bilinen bulguları var, ayrı ele alınır. Yalnız okur; kayıt oluşturmaz.
 */
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

test.skip(!email || !password || !url || !serviceKey, 'E2E_ADMIN_* ve Supabase anahtarları tanımlı değil');
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;

const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

/** İhlaller okunur özet olarak (boş dizi = ihlal yok) */
async function violations(page: Page) {
  const { violations: found } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).disableRules(['label-content-name-mismatch']).analyze();
  return found.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')} ${n.html.slice(0, 120)}`));
}

async function login(page: Page, area: 'admin' | 'platform') {
  await page.goto(`/${area}/giris`);
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await page.waitForURL((u) => !u.pathname.endsWith('/giris'), { timeout: 30_000 });
  await page.waitForLoadState('networkidle');
}

/** Varsayılan (demo) ofis ve yayındaki bir ilanı */
async function demo() {
  const org = await service!.from('organizations').select('id').eq('is_default', true).single();
  if (org.error) throw org.error;
  const property = await service!.from('properties').select('id').eq('organization_id', org.data.id).eq('status', 'published').is('deleted_at', null).limit(1).single();
  if (property.error) throw property.error;
  return { orgId: org.data.id as string, propertyId: property.data.id as string };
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
    // Parseller sırayla belirir; belirirken yarı saydamdır, ölçüm oturmuş hâlde yapılır
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => null))));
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
