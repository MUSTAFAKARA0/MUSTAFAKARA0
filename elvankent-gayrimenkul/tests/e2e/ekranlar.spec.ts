import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

/**
 * Tasarım karşılaştırması (APEX + SIGNATURE, 2027): dört yüzeyin ana ekranlarının ekran görüntüsü, 1440 ve 390 px.
 * Hiçbir şeyi doğrulamaz ve başarısız olmaz: bir sayfa açılmazsa o görüntü atlanır. Görüntüler
 * test-results/ekranlar/ altına yazılır; CI bu klasörü "ekranlar" adıyla her koşuda yükler (önce/sonra karşılaştırması).
 * Gerekli: E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD (ofis sahibi + platform yöneticisi; CI'da create-admin ile)
 */
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;
const OUT = path.join(process.cwd(), 'test-results', 'ekranlar');
const WIDTHS = [1440, 390] as const;
const DETAIL = '/ilan/elvankent-site-icinde-satilik-3-1-daire';

test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000);

async function shoot(page: Page, name: string, url: string) {
  for (const width of WIDTHS) {
    try {
      await page.setViewportSize({ width, height: width > 600 ? 900 : 844 });
      await page.goto(url, { waitUntil: 'networkidle', timeout: 30_000 });
      // Giriş/kaydırma animasyonları bitsin (GSAP ve CSS); görünmeyen bölümler için sayfa bir kez sonuna kadar kaydırılır
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 600) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 60));
        }
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(1500);
      await page.screenshot({ path: path.join(OUT, `${name}-${width}.png`), fullPage: true, animations: 'disabled' });
      // CI günlüğüne küçük bir JPEG kopyası (üstten en çok 2400 px): artefakt indirilemeyen ortamlarda da incelenebilsin.
      // Satır başı "EKRB64|ad|parça|toplam|veri"; günlükten birleştirilip çözülür. Yalnız CI'da.
      if (process.env.CI) {
        const height = await page.evaluate(() => Math.min(document.documentElement.scrollHeight, 2400));
        const jpg = await page.screenshot({ type: 'jpeg', quality: 55, fullPage: true, clip: { x: 0, y: 0, width, height }, animations: 'disabled' });
        const b64 = jpg.toString('base64');
        const parts = Math.ceil(b64.length / 8000);
        for (let i = 0; i < parts; i++) console.log(`EKRB64|${name}-${width}|${i}|${parts}|${b64.slice(i * 8000, (i + 1) * 8000)}`);
      }
    } catch (e) {
      console.log(`ekran atlandı: ${name} ${width}: ${(e as Error).message.split('\n')[0]}`);
    }
  }
}

test.beforeAll(() => mkdirSync(OUT, { recursive: true }));

test('EKR-1 oturumsuz yüzeyler: karays.com, girişler, ofis sitesi', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('eg:consent', JSON.stringify({ v: 1, analytics: false, at: new Date().toISOString() })));
  await shoot(page, 'karays-com', '/karay');
  await shoot(page, 'giris-ofis', '/admin/giris');
  await shoot(page, 'giris-platform', '/platform/giris');
  await shoot(page, 'site-ana-sayfa', '/');
  await shoot(page, 'site-ilanlar', '/ilanlar');
  await shoot(page, 'site-ilan-detay', DETAIL);
});

test('EKR-2 emlakçı paneli', async ({ page }) => {
  test.skip(!email || !password, 'E2E_ADMIN_* tanımlı değil');
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).not.toHaveURL(/\/giris/);
  for (const [name, url] of [
    ['panel-genel-bakis', '/admin'],
    ['panel-bugun', '/admin/bugun'],
    ['panel-ilanlar', '/admin/ilanlar'],
    ['panel-ilan-yeni', '/admin/ilanlar/yeni'],
    ['panel-musteriler', '/admin/musteriler'],
    ['panel-talepler', '/admin/talepler'],
    ['panel-analitik', '/admin/analitik'],
    ['panel-ayarlar', '/admin/ayarlar'],
  ] as const)
    await shoot(page, name, url);
});

test('EKR-3 platform konsolu', async ({ page }) => {
  test.skip(!email || !password, 'E2E_ADMIN_* tanımlı değil');
  await page.goto('/platform/giris');
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/platform$/);
  for (const [name, url] of [
    ['konsol-ana', '/platform'],
    ['konsol-organizasyonlar', '/platform/organizasyonlar'],
    ['konsol-kullanicilar', '/platform/kullanicilar'],
  ] as const)
    await shoot(page, name, url);
});

/**
 * EKR-3: üç yeni ofis teması (Modern Kurumsal, Lüks Konut, Çağdaş) KARAY önizleme rotasında, örnek içerikle:
 * ana sayfa ve ilan detayı, 1440 ve 390 px. Her tema iki farklı ofis rengiyle (önizleme yükü).
 */
test('EKR-3 üç yeni ofis teması', async ({ page }) => {
  test.skip(!email || !password, 'E2E_ADMIN_* tanımlı değil');
  test.setTimeout(420_000);
  await page.goto('/platform/giris');
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/platform$/);
  const info = { siteName: 'Örnek Emlak', address: { city: 'Ankara' }, social: {}, seo: {} };
  const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  for (const family of ['apex-kurumsal', 'apex-seckin', 'apex-cagdas']) {
    const p = enc({ manifest: { siteType: 'real-estate-office', designFamily: family, variants: {} }, info });
    await shoot(page, `tema-${family}-ana`, `/site-onizleme?p=${p}&s=ana-sayfa`);
    await shoot(page, `tema-${family}-ilan`, `/site-onizleme?p=${p}&s=ilan`);
  }
});
