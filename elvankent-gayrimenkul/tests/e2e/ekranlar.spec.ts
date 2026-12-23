import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page, type Request } from '@playwright/test';
import { panelThemeCss } from '../../src/platform/branding/panel-theme';
import { dismissConsent, scrollThrough } from '../support/tasarim';

/**
 * Tasarım karşılaştırması (APEX + SIGNATURE, 2027): dört yüzeyin ana ekranlarının ekran görüntüsü, 1440 ve 390 px.
 * Hiçbir şeyi doğrulamaz ve başarısız olmaz: bir sayfa açılmazsa o görüntü atlanır. Görüntüler
 * test-results/ekranlar/<yüzey>-<ekran>-<genişlik>.png olarak yazılır (yüzey: karay | giris | site | panel | konsol).
 * CI'da her görüntünün küçük bir JPEG kopyası günlüğe "EKRB64|ad|parça|toplam|veri" satırlarıyla basılır (artefakt
 * indirilemeyen ortamlarda günlükten birleştirilip çözülür). Yerelde önce/sonra karşılaştırması için aynı ad düzeni
 * kullanılır. Yaklaşım önceki APEX denemesinin (PR #75/#77/#79) ekran görüntüsü testinden alınmıştır.
 * Gerekli: E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD (ofis sahibi + platform yöneticisi; CI'da create-admin ile)
 */
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;
const OUT = path.join(process.cwd(), 'test-results', 'ekranlar');
const WIDTHS = [1440, 390] as const;

test.describe.configure({ mode: 'serial' });
test.setTimeout(300_000);

type Open = (page: Page, url: string) => Promise<unknown>;
const openIdle: Open = (page, url) => page.goto(url, { waitUntil: 'networkidle', timeout: 30_000 });

/**
 * /site-onizleme için `networkidle` karşılığı. Önizlemedeki hayalî ilanların (/ilan/ornek-…) RSC ön yüklemelerinde yanıt
 * milisaniyeler içinde gelir ama gövdesi okunmadan bırakılır; Chromium isteği 7-30 sn sonra bitmiş sayar ve `networkidle`
 * o kadar bekler. Burada YALNIZ ön yüklemelerin bitişi beklenmez (sessizlik süresini onlar da baştan başlatır); öteki bütün
 * istekler (betik, stil, yazı tipi, görsel) sonuna kadar beklenir ve ölçüt aynıdır: 500 ms ağ sessizliği. Ardından yazı
 * tiplerinin hazır, ekrandaki görsellerin yüklü ve sayfa ölçülerinin durağan olması beklenir.
 */
const openPreview: Open = async (page, url) => {
  const pending = new Set<Request>();
  let quietSince = Date.now();
  const start = (r: Request) => {
    if (!r.headers()['next-router-prefetch']) pending.add(r);
    quietSince = Date.now();
  };
  const end = (r: Request) => {
    if (pending.delete(r)) quietSince = Date.now();
  };
  // Önceki belge kapanır: yarım kalan isteklerine bitiş olayı gelmeyebilir, bu sayfanın hesabına karışmasın
  await page.goto('about:blank');
  page.on('request', start).on('requestfinished', end).on('requestfailed', end);
  try {
    const res = await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
    expect(res?.status(), 'önizleme yanıtı').toBe(200);
    await expect
      .poll(() => (Date.now() - quietSince < 500 ? 'ağ etkin' : [...pending].map((r) => r.url()).join(' ')), { message: '500 ms ağ sessizliği', timeout: 30_000, intervals: [50] })
      .toBe('');
  } finally {
    page.off('request', start).off('requestfinished', end).off('requestfailed', end);
  }
  await page.waitForFunction(
    async () => {
      await document.fonts.ready;
      const loaded = [...document.images].every((i) => {
        const b = i.getBoundingClientRect();
        const onScreen = b.width > 0 && b.height > 0 && b.bottom > 0 && b.top < innerHeight && b.right > 0 && b.left < innerWidth;
        return i.complete || !onScreen;
      });
      const size = () => [document.documentElement.scrollWidth, document.documentElement.scrollHeight].join('x');
      const before = size();
      await new Promise((r) => setTimeout(r, 100));
      return loaded && document.fonts.status === 'loaded' && size() === before;
    },
    undefined,
    { timeout: 30_000 },
  );
};

async function shoot(page: Page, name: string, url: string | null, after?: (p: Page) => Promise<void>, open: Open = openIdle) {
  for (const width of WIDTHS) {
    try {
      if (!url) throw new Error('adres bulunamadı');
      await page.setViewportSize({ width, height: width > 600 ? 900 : 844 });
      await open(page, url);
      if (after) await after(page);
      // Giriş/kaydırma animasyonları bitsin (GSAP ve CSS): sayfa bir kez sonuna kadar kaydırılır
      await scrollThrough(page);
      await page.waitForTimeout(1500);
      await page.screenshot({ path: path.join(OUT, `${name}-${width}.png`), fullPage: true, animations: 'disabled' });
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

async function login(page: Page, where: '/admin/giris' | '/platform/giris') {
  await page.goto(where);
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).not.toHaveURL(/\/giris/);
}

test.beforeAll(() => mkdirSync(OUT, { recursive: true }));
test.beforeEach(async ({ page }) => dismissConsent(page));

test('EKR-1 oturumsuz yüzeyler: karays.com, girişler, ofis sitesi', async ({ page }) => {
  await shoot(page, 'karay-anasayfa', '/karay');
  await shoot(page, 'giris-ofis', '/admin/giris');
  await shoot(page, 'giris-platform', '/platform/giris');
  await shoot(page, 'site-anasayfa', '/');
  await shoot(page, 'site-ilanlar', '/ilanlar');
  // İlan detayı: listedeki ilk ilan (seed'deki sabit bir adrese bağlanmaz)
  await page.goto('/ilanlar', { waitUntil: 'networkidle' }).catch(() => null);
  const detail = await page.evaluate(() => {
    const a = document.querySelector<HTMLAnchorElement>('a[href^="/ilan/"]');
    return a ? new URL(a.href).pathname : null;
  });
  await shoot(page, 'site-ilan-detay', detail);
  await shoot(page, 'site-iletisim', '/iletisim');
});

const PANEL = [
  ['panel-genel-bakis', '/admin'],
  ['panel-ilanlar', '/admin/ilanlar'],
  ['panel-musteriler', '/admin/musteriler'],
  ['panel-talepler', '/admin/talepler'],
  ['panel-analitik', '/admin/analitik'],
  ['panel-ayarlar', '/admin/ayarlar'],
  // APEX panel PR'ı: günlük iş ekranları
  ['panel-bugun', '/admin/bugun'],
  ['panel-gorevler', '/admin/gorevler'],
  ['panel-takvim', '/admin/takvim'],
  ['panel-satis', '/admin/satis'],
  ['panel-eslesmeler', '/admin/eslesmeler'],
] as const;

test('EKR-2 emlakçı paneli', async ({ page }) => {
  test.skip(!email || !password, 'E2E_ADMIN_* tanımlı değil');
  await login(page, '/admin/giris');
  for (const [name, url] of PANEL) await shoot(page, name, url);
});

/**
 * EKR-2b: panel başka ofis renklerinde. Sunucunun kullandığı aynı panelThemeCss ile üretilen --pn-* değişkenleri sayfaya
 * eklenir (veritabanına dokunulmaz): yan menü, düğmeler, aktif menü ve grafikler ofis rengiyle birlikte değişmelidir.
 */
test('EKR-2b emlakçı paneli iki farklı ofis renginde', async ({ page }) => {
  test.skip(!email || !password, 'E2E_ADMIN_* tanımlı değil');
  await login(page, '/admin/giris');
  for (const [tag, primary, accent] of [['yesil', '#0e4d45', '#b5813a'], ['bordo', '#8b2232', '#c9962b']] as const) {
    const css = panelThemeCss(primary, accent, 'html body [data-org-theme],html body:has([data-org-theme])');
    const paint = async (p: Page) => {
      await p.addStyleTag({ content: css });
      await p.waitForTimeout(200);
    };
    await shoot(page, `panel-genel-bakis-${tag}`, '/admin', paint);
    await shoot(page, `panel-ilanlar-${tag}`, '/admin/ilanlar', paint);
  }
});

test('EKR-3 platform konsolu', async ({ page }) => {
  test.skip(!email || !password, 'E2E_ADMIN_* tanımlı değil');
  await login(page, '/platform/giris');
  await shoot(page, 'konsol-genel-bakis', '/platform');
  await shoot(page, 'konsol-organizasyonlar', '/platform/organizasyonlar');
});

/**
 * EKR-4: ofis sitelerinin yenilenen üç teması (Klasik Güven, Kurumsal Portföy, Yalın Galeri) yan yana: ana sayfa, ilan
 * listesi, ilan detayı. KARAY önizleme rotası (süper admin; kiracı bileşenlerinin aynısı, örnek içerikle) kullanılır:
 * veritabanına yazmaz ve ofise aile izni gerektirmez. Görüntü adı: site-<aile>-<yüzey>-<genişlik>.png
 */
test('EKR-4 ofis siteleri: yenilenen üç tema', async ({ page }) => {
  test.skip(!email || !password, 'E2E_ADMIN_* tanımlı değil');
  await login(page, '/platform/giris');
  const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  for (const family of ['klasik-guven', 'kurumsal-portfoy', 'yalin-galeri']) {
    const p = enc({ manifest: { siteType: 'real-estate-office', designFamily: family, variants: {} }, info: { siteName: 'Örnek Emlak', address: { city: 'Ankara' }, social: {}, seo: {} } });
    for (const s of ['ana-sayfa', 'ilanlar', 'ilan']) {
      const url = `/site-onizleme?p=${p}&s=${s}`;
      await shoot(page, `site-${family}-${s}`, url, undefined, openPreview);
      // Görüntünün yanında gerçek doğrulama: her iki genişlikte yatay taşma yok, sayfada tek h1
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: width > 600 ? 900 : 844 });
        await openPreview(page, url);
        const r = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, h1: document.querySelectorAll('h1').length }));
        expect(r.overflow, `${family} ${s} @${width}: yatay taşma`).toBeLessThanOrEqual(0);
        expect(r.h1, `${family} ${s} @${width}: h1 sayısı`).toBe(1);
      }
    }
  }
});

/**
 * EKR-5 (PR #87 incelemesi): Yalın temada fotoğraf üstü hero (overlay / centered) seçilirse arama paneli fotoğraf
 * perdesine biner; panel yine OPAK yüzeydir ve üst satırı ("Detaylı arama") panel zeminiyle AA (>= 4.5:1) okunur.
 * Yalın temanın saydam "çizgi formu" yalnız açık zemindeki panele uygulanır.
 */
test('EKR-5 yalın + fotoğraf üstü hero: arama paneli opak ve okunur', async ({ page }) => {
  test.skip(!email || !password, 'E2E_ADMIN_* tanımlı değil');
  await login(page, '/platform/giris');
  const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  for (const hero of ['centered', 'overlay'] as const) {
    const p = enc({ manifest: { siteType: 'real-estate-office', designFamily: 'yalin-galeri', variants: { hero } }, info: { siteName: 'Örnek Emlak', address: { city: 'Ankara' }, social: {}, seo: {} } });
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: width > 600 ? 900 : 844 });
      await page.goto(`/site-onizleme?p=${p}&s=ana-sayfa`, { waitUntil: 'networkidle' });
      await expect(page.locator('[data-site-theme]').first()).toHaveAttribute('data-site-theme', 'yalin');
      const form = page.locator('form.hero-search[data-tone="photo"]');
      await expect(form, `${hero}: fotoğraf tonlu panel`).toHaveCount(1);
      const r = await form.evaluate((el) => {
        const cv = document.createElement('canvas');
        cv.width = cv.height = 1;
        const cx = cv.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
        const rgba = (c: string) => {
          cx.clearRect(0, 0, 1, 1);
          cx.fillStyle = '#000';
          cx.fillStyle = c;
          cx.fillRect(0, 0, 1, 1);
          const d = cx.getImageData(0, 0, 1, 1).data;
          return [d[0], d[1], d[2], d[3] / 255];
        };
        const lum = (c: number[]) => {
          const f = c.slice(0, 3).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
          return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
        };
        const bg = rgba(getComputedStyle(el).backgroundColor);
        const link = el.querySelector('a[href="/ilanlar"]') as HTMLElement;
        const fg = rgba(getComputedStyle(link).color);
        const [a, b] = [lum(fg), lum(bg)].sort((m, n) => n - m);
        return { alpha: bg[3], ratio: (a + 0.05) / (b + 0.05) };
      });
      expect(r.alpha, `${hero} @${width}: panel zemini opak`).toBeGreaterThanOrEqual(0.99);
      expect(r.ratio, `${hero} @${width}: "Detaylı arama" kontrastı`).toBeGreaterThanOrEqual(4.5);
    }
  }
});
