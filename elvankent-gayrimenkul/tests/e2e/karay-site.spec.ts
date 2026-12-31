import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';
import { HalfLoadedServer } from './half-loaded';

/**
 * KARAY şirket sayfası (/karay), KARAY talepleri ve 15 tema — KARAY-01…18; platform giriş logosu (KARAY-19);
 * KARAYS görsel paketi: paylaşım görseli ve simgeler (KARAY-20), maskotlar ve KARO animasyonu (KARAY-21…22);
 * tanıtım videosu, posteri ve Türkçe altyazısı (KARAY-24); "Canlı Vitrin" yeniden tasarımı: hareket, erişilebilirlik,
 * düzen kararlılığı, taşma ve dürüstlük denetimleri (KARAY-25…32). 17.12.2026: APEX + SIGNATURE yeniden tasarımı için KARAY-01, 25, 26,
 * 30, 31 bilinçli güncellendi (yeni başlık/menü/bölümler; hareket CSS'ten GSAP'a geçti; kayan şerit ve hero penceresi kalktı).
 *
 *   KARAY (platform sahibi) ── /karay (kendi markası, kendi talep tablosu: platform_leads)
 *     ├─ Elvankent (varsayılan kiracı; görünümü DEĞİŞTİRİLMEZ, yalnızca okunur)
 *     └─ Kiracı B (geçici; kendi test alan adı ks-<run>.e2e.test)
 *
 * Elvankent'e süper admin olmayan geçici bir sahip (E) eklenir. Test sonunda B kiracısı,
 * geçici hesap, testte oluşan KARAY talebi silinir ve KARAY ayarları eski hâline döner.
 * Yalnızca yerel/demo veritabanı.
 */
const adminEmail = process.env.E2E_ADMIN_EMAIL;
const adminPassword = process.env.E2E_ADMIN_PASSWORD;
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';

test.describe.configure({ mode: 'serial' });
test.skip(!adminEmail || !adminPassword || !url || !anonKey || !serviceKey, 'E2E_ADMIN_* ve Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const HOST = `ks-${RUN}.e2e.test`;
const PORT = new URL(baseURL).port || '80';
const SITE_B = `http://${HOST}:${PORT}`;
const PASSWORD = `Ksite-${randomBytes(6).toString('hex')}-4b`;
const B_NAME = `E2E KARAY Kiracı ${RUN}`;
const LEAD_NAME = `E2E KARAY Aday ${RUN}`;
const LEAD_EMAIL = `aday-${RUN}@example.test`;
const TENANT_LEAD_NAME = `E2E Kiracı Müşterisi ${RUN}`;
const KARAY_MAIL = `iletisim-${RUN}@example.test`;
// Hız sınırı IP özetine göre çalışır; her koşu ayrı bir (belgelere ayrılmış) adres kullanır
const FAKE_IP = `198.51.100.${(parseInt(RUN.slice(0, 2), 16) % 250) + 1}`;

test.use({
  extraHTTPHeaders: { 'x-forwarded-for': FAKE_IP },
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
    args: [`--host-resolver-rules=MAP ${HOST} 127.0.0.1`, `--unsafely-treat-insecure-origin-as-secure=${SITE_B}`],
  },
});

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const service = url && serviceKey ? createClient(url, serviceKey, opts) : null;
const S: {
  elvId?: string;
  elvName?: string;
  elvTheme?: string | null;
  bId?: string;
  e?: { id: string; email: string };
  eClient?: SupabaseClient;
  settings?: Record<string, unknown>;
} = {};

test.beforeAll(async () => {
  if (!service) return;
  const elv = await service.from('organizations').select('id, name').eq('is_default', true).single();
  if (elv.error) throw elv.error;
  S.elvId = elv.data.id;
  S.elvName = elv.data.name;
  const cfg = await service.from('site_configs').select('published').eq('organization_id', S.elvId).maybeSingle();
  S.elvTheme = ((cfg.data?.published as { theme?: string } | null)?.theme ?? null) || 'klasik';
  const st = await service.from('platform_settings').select('*').eq('id', true).single();
  if (st.error) throw st.error;
  S.settings = st.data;

  const org = await service
    .from('organizations')
    .insert({ slug: `e2eks-${RUN}`, name: B_NAME, reference_prefix: await freePrefix(service!, 'Y'), status: 'active' })
    .select('id')
    .single();
  if (org.error) throw org.error;
  S.bId = org.data.id;
  await service.from('organization_settings').insert({ organization_id: S.bId, display_name: B_NAME, primary_color: '#7a1f5c', accent_color: '#1f7a5c' });
  await service.from('subscriptions').insert({ organization_id: S.bId, plan_id: 'baslangic', status: 'active' });
  const dom = await service.from('organization_domains').insert({ organization_id: S.bId, hostname: HOST, is_primary: true, verified_at: new Date().toISOString(), status: 'active', activated_at: new Date().toISOString() });
  if (dom.error) throw dom.error;
  // B'nin kendi (kiracı) müşteri talebi: KARAY tarafında görünmemeli
  const customer = await service.from('customers').insert({ organization_id: S.bId, full_name: TENANT_LEAD_NAME, phone: '05320000000' }).select('id').single();
  if (customer.error) throw customer.error;
  const lead = await service.from('leads').insert({ organization_id: S.bId, customer_id: customer.data.id, status: 'new', source: 'website', intent: 'buy' });
  if (lead.error) throw lead.error;

  const email = `ksite-${RUN}@example.test`;
  const created = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'Test Elvankent Sahibi' } });
  if (created.error) throw created.error;
  S.e = { id: created.data.user.id, email };
  const m = await service.from('organization_members').insert({ organization_id: S.elvId, user_id: S.e.id, role: 'owner', status: 'active' });
  if (m.error) throw m.error;
  S.eClient = createClient(url!, anonKey!, opts);
  const signIn = await S.eClient.auth.signInWithPassword({ email, password: PASSWORD });
  if (signIn.error) throw signIn.error;
});

test.afterAll(async () => {
  if (!service) return;
  if (S.settings) {
    // Kimlik ve denetim sütunları geri yazılmaz (KI-18: kullanılmayan değişken bırakmadan ayıklanır)
    const rest = Object.fromEntries(Object.entries(S.settings).filter(([key]) => !['id', 'updated_at', 'updated_by'].includes(key)));
    await service.from('platform_settings').update(rest).eq('id', true);
  }
  await service.from('platform_leads').delete().in('email', [LEAD_EMAIL]);
  if (S.bId) await service.from('organizations').delete().eq('id', S.bId);
  if (S.e) await service.auth.admin.deleteUser(S.e.id);
});

test.beforeEach(async ({ context }) => {
  await prepare(context);
});

async function prepare(context: BrowserContext) {
  await context.addInitScript(() => localStorage.setItem('eg:consent', JSON.stringify({ v: 1, analytics: false, at: new Date().toISOString() })));
  await context.route(new RegExp(`^https://${HOST.replace(/\./g, '\\.')}/`), (route) =>
    route.fulfill({ status: 302, headers: { location: route.request().url().replace(`https://${HOST}/`, `${SITE_B}/`) } }),
  );
}

async function newContext(browser: Browser, viewport = { width: 1280, height: 800 }) {
  const ctx = await browser.newContext({ ...test.info().project.use, viewport, extraHTTPHeaders: { 'x-forwarded-for': FAKE_IP } });
  await prepare(ctx);
  return ctx;
}

async function loginPlatform(page: Page) {
  await page.goto('/platform/giris');
  await page.getByLabel('E-posta').fill(adminEmail!);
  await page.getByLabel('Şifre', { exact: true }).fill(adminPassword!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/platform$/);
}

const tabB = (p = '') => `/platform/siteler/${S.bId}${p ? `/${p}` : ''}`;
const siteTheme = (page: Page) => page.locator('[data-site-theme]').first().getAttribute('data-site-theme');
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function saveDraft(page: Page) {
  await page.getByRole('button', { name: 'Taslağa kaydet' }).click();
  await expect(page.getByText('taslağa kaydedildi', { exact: false }).first()).toBeVisible();
}

async function publish(page: Page, note: string) {
  await page.goto(tabB());
  await page.getByRole('button', { name: 'Değişiklikleri yayınla' }).click();
  await page.getByLabel('Sürüm notu').fill(note);
  await page.getByRole('button', { name: 'Yayınla', exact: true }).click();
  await expect(page.getByText(/Yayınlandı \(sürüm \d+\)/)).toBeVisible();
}

/** Önizleme çerezi olmayan ayrı bağlamda bir sayfa */
async function open(browser: Browser, target: string, viewport?: { width: number; height: number }) {
  const ctx = await newContext(browser, viewport);
  const page = await ctx.newPage();
  const res = await page.goto(target);
  return { page, res, close: () => ctx.close() };
}

/** Sayfanın simgeleri (favicon, apple-touch) yönlendirmesiz görsel olarak sunulur */
async function expectIconsServed(page: Page) {
  const icons = await page.locator('link[rel="icon"], link[rel="apple-touch-icon"]').evaluateAll((els) => els.map((e) => e.getAttribute('href') ?? ''));
  expect(icons.length).toBeGreaterThan(0);
  for (const href of icons) {
    const res = await page.request.get(href, { maxRedirects: 0 });
    expect(res.status(), href).toBe(200);
    expect(res.headers()['content-type'] ?? '', href).toMatch(/^image\//);
  }
}

async function scrollThrough(page: Page) {
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < h; y += 700) await page.evaluate((v) => window.scrollTo(0, v), y);
}

test('KARAY-01: KARAY şirket sayfası açılır (kendi header, menü, bölümler, footer)', async ({ page }) => {
  const res = await page.goto('/karay');
  expect(res?.status()).toBe(200);
  await expect(page).toHaveTitle(/KARAYS/);
  // 17.12.2026 (APEX + SIGNATURE): yeni hero başlığı, menü ve bölümler (Paketler eklendi; oyun alanı kalktı)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Talepten satışa, ofisinizin bütün işi tek panelde.');
  const nav = page.getByRole('navigation', { name: 'KARAYS menüsü' });
  for (const name of ['Nasıl çalışır', 'Özellikler', 'Ofis siteleri', 'Paketler', 'Güvenlik', 'SSS']) await expect(nav.getByRole('link', { name, exact: true })).toBeVisible();
  for (const id of ['yolculuk', 'ozellikler', 'panel', 'siteler', 'tasarimlar', 'temalar', 'akis', 'tanitim', 'guvenlik', 'paketler', 'kurulum', 'sss', 'iletisim']) await expect(page.locator(`#${id}`), id).toBeAttached();
  await expect(page.getByRole('contentinfo')).toContainText('KARAYS');
  // Gerçek ürün ekran görüntüleri, header/footer logoları ve simgeler oturumsuz ziyaretçide yüklenir
  // (kırık görsel yok; K-15: logolar /platform altındayken giriş sayfasına yönleniyordu)
  await scrollThrough(page);
  const broken = await page.locator('img').evaluateAll((imgs) => (imgs as HTMLImageElement[]).filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.alt));
  expect(broken).toEqual([]);
  await expectIconsServed(page);
  // Kiracı (Elvankent) markası ve demo bandı KARAY sayfasında yok
  await expect(page.locator('main')).not.toContainText(S.elvName!);
  await expect(page.locator('.demo-notice')).toBeHidden();
  // Sahte istatistik / yorum yok; iletişim bilgisi girilmediyse gösterilmez, girildiyse yalnız alt bilgide
  await expect(page.locator('a[href^="mailto:"]')).toHaveCount(S.settings!.contact_email ? 1 : 0);
  await expect(page.locator('main a[href^="mailto:"], main a[href^="tel:"]')).toHaveCount(0);
});

test('KARAY-24: tanıtım videosu (poster, altyazı, oynatma ayarları) oturumsuz sunulur; kendiliğinden oynamaz; dar ekranda taşmaz', async ({ page, request, browser }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/karay');
  const section = page.locator('#tanitim');
  await expect(section.getByRole('heading', { level: 2 })).toHaveText("KARAYS'ı 2 dakikada görün");
  const video = section.locator('video');
  await expect(video).toHaveCount(1);
  await expect(video).toHaveAttribute('controls', '');
  await expect(video).toHaveAttribute('playsinline', '');
  await expect(video).toHaveAttribute('preload', 'none');
  await expect(video).not.toHaveAttribute('autoplay');
  // Sesli (Türkçe seslendirme ve hafif müzik); kendiliğinden oynamadığı için sessiz başlatılmaz
  expect(await video.evaluate((v: HTMLVideoElement) => v.muted)).toBe(false);
  // Poster sayfa açılırken inmez (ilk açılış baytları): video ekrana yaklaşınca atanır
  await video.scrollIntoViewIfNeeded();
  await expect(video).toHaveAttribute('poster', /^\/brand\/karays\/video\//);
  const poster = (await video.getAttribute('poster')) ?? '';
  const track = video.locator('track[kind="captions"]');
  await expect(track).toHaveAttribute('srclang', 'tr');
  const captions = (await track.getAttribute('src')) ?? '';
  const sources = await video.locator('source').evaluateAll((els) => els.map((e) => [e.getAttribute('src') ?? '', e.getAttribute('type') ?? '']));
  expect(sources.map(([, type]) => type)).toEqual(['video/mp4']);
  // Sabit 16:9 oran (yüklenirken kayma yok); hareket azaltma tercihinde de video duraklatılmış kalır
  const box = (await video.boundingBox())!;
  expect(Math.abs(box.width / box.height - 16 / 9)).toBeLessThan(0.02);
  await page.waitForTimeout(500);
  expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  // Dosyalar proxy öneklerinin dışında ve oturumsuz istekte yönlendirmesiz 200 döner (KARAY-01 dersi)
  const expected: [string, RegExp][] = [
    [poster, /^image\/webp/],
    [captions, /^text\/vtt/],
    ...sources.map(([src, type]): [string, RegExp] => [src, new RegExp(`^${type.replace('/', '\\/')}`)]),
  ];
  for (const [href, type] of expected) {
    expect(href, href).toMatch(/^\/brand\/karays\/video\//);
    const res = await request.get(href, { maxRedirects: 0 });
    expect(res.status(), href).toBe(200);
    expect(res.headers()['content-type'] ?? '', href).toMatch(type);
  }
  expect(await (await request.get(captions)).text()).toMatch(/^WEBVTT[\s\S]*KARAYS/);
  // 320 / 360 px: yatay taşma yok, video ekrana sığar
  for (const width of [320, 360]) {
    const { page: narrow, close } = await open(browser, '/karay', { width, height: 740 });
    const v = narrow.locator('#tanitim video');
    await v.scrollIntoViewIfNeeded();
    expect(await overflow(narrow), `${width}px`).toBeLessThanOrEqual(0);
    const b = (await v.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(width);
    await close();
  }
});

test('KARAY-23: platform yüzeylerinde eski marka adı (KARAY) görünmez; metin, başlık, meta, JSON-LD ve erişilebilir adlar', async ({ page }) => {
  // KARAYS (ve ekleri: KARAYS'in) kabul; KARAY'ın / "KARAY " gibi eski ad reddedilir. Teknik adlar (/karay yolu) görünür metin değildir.
  for (const path of ['/karay', '/platform/giris']) {
    await page.goto(path);
    const texts = await page.evaluate(() => [
      document.title,
      document.body.innerText,
      ...[...document.querySelectorAll('meta[content]')].map((m) => m.getAttribute('content') ?? ''),
      ...[...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent ?? ''),
      ...[...document.querySelectorAll('[alt], [aria-label], [title]')].flatMap((e) => [e.getAttribute('alt'), e.getAttribute('aria-label'), e.getAttribute('title')]).filter((v): v is string => Boolean(v)),
    ]);
    const old = texts.flatMap((t) => t.match(/\bKARAY(?![A-Za-zÇĞİÖŞÜçğıöşü])[^\n]{0,30}/g) ?? []);
    expect(old, `${path}: eski marka adı`).toEqual([]);
  }
});

test('KARAY-02: KARAY_HOSTS tanımsız paylaşılan adreste (/karay) production dışında noindex, production’da index; demo kiracının noindex kuralı korunur', async ({ page, request }) => {
  // KARAY ana alan adı (KARAY_HOSTS) dışındaki her adres production dışında (demo, preview, development) noindex'tir;
  // KARAY_HOSTS'lu hâli karay-dizinleme.spec.ts sınar. Başlık (proxy), meta robots, robots.txt ve site haritası aynı karardadır.
  const production = process.env.SITE_ENV === 'production';
  const res = await request.get('/karay');
  const tag = res.headers()['x-robots-tag'] ?? '';
  if (production) expect(tag).not.toContain('noindex');
  else expect(tag).toContain('noindex');
  await page.goto('/karay');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', production ? /index, follow/ : /noindex/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/karay$|^https?:\/\/[^/]+\/?$/);
  await expect(page.locator('script[type="application/ld+json"]').first()).toBeAttached();
  const sitemap = await request.get('/karay/sitemap.xml');
  expect(sitemap.status()).toBe(200);
  const sitemapText = await sitemap.text();
  if (production) expect(sitemapText).toContain('/karay');
  else expect(sitemapText).not.toContain('<loc>');
  const robots = await request.get('/karay/robots.txt');
  expect(await robots.text()).toMatch(production ? /Allow: \// : /Disallow: \/\n/);
  // Kiracı sayfaları: ortamın robots kuralı aynen devam eder; yasal sayfalar noindex
  const home = await request.get('/');
  const tenantRobots = home.headers()['x-robots-tag'] ?? '';
  if (!production) expect(tenantRobots).toContain('noindex');
  await page.goto('/karay/yasal/kvkk');
  await expect(page.getByText('Bu metin hazırlanıyor.', { exact: false })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
});

test('KARAY-03: başvuru kapalı: form ve satış çağrısı yok; sunucu eylemi doğrudan çağrılsa da kayıt yazılmaz', async ({ page, browser }) => {
  for (const width of [360, 390, 1440]) {
    const m = await open(browser, '/karay#demo', { width, height: 800 });
    await expect(m.page.locator('#iletisim').getByRole('heading', { level: 2 })).toBeInViewport();
    await expect(m.page.locator('main form, main input:not([type="radio"]), main textarea')).toHaveCount(0);
    await expect(m.page.locator('a[href$="#demo"], a[href$="#bilgi"], a[href$="#iletisim"]')).toHaveCount(0);
    // "Yakında" etiketi bağlantı ya da düğme değildir, odaklanmaz
    const soon = m.page.locator('.ky-soon');
    await expect(soon).toHaveCount(5);
    await expect(m.page.locator('.ky-plan .ky-soon')).toHaveCount(3);
    for (const el of await soon.all()) {
      await expect(el).toHaveText(/: Yakında$/);
      expect(await el.evaluate((e) => e.closest('a, button, [role="button"], [tabindex]') === null && getComputedStyle(e).cursor === 'default')).toBe(true);
    }
    const text = await m.page.locator('body').innerText();
    expect(text).not.toMatch(/bilgi al|demo iste|demo talep|teklif al|bize yaz|ücretsiz dene|fiyat ve/i);
    // Sayfa içi her bağlantının hedefi var
    const dead = await m.page.locator('a[href*="#"]').evaluateAll((els) => els.map((e) => new URL((e as HTMLAnchorElement).href).hash.slice(1)).filter((id) => id && !document.getElementById(id)));
    expect(dead).toEqual([]);
    await m.close();
  }
  await page.goto('/karay');
  const ld = (await page.locator('script[type="application/ld+json"]').allTextContents()).join(' ');
  expect(ld).not.toMatch(/Offer|ContactPoint|"email"|"telephone"|price/);

  // Eylem kimliği derleme çıktısından okunur; istek, sayfanın gönderdiği biçimde (Next-Action) yapılır
  const manifest = JSON.parse(readFileSync('.next/server/server-reference-manifest.json', 'utf8')) as { node: Record<string, { exportedName?: string }> };
  const [actionId] = Object.entries(manifest.node).find(([, v]) => v.exportedName === 'submitKarayLead') ?? [];
  expect(actionId, 'submitKarayLead derlemede').toBeTruthy();
  const fields = { kind: 'demo', fullName: LEAD_NAME, email: LEAD_EMAIL, phone: '', company: 'E2E Emlak', city: '', message: 'E2E test talebi', website: '', elapsed: '9000', kvkk: 'on' };
  const multipart: Record<string, string> = { '0': '[{"status":"idle"},"$K1"]' };
  for (const [k, v] of Object.entries(fields)) multipart[`1_${k}`] = v;
  const before = await service!.from('platform_leads').select('id', { count: 'exact', head: true });
  const res = await page.request.post('/karay', { headers: { 'next-action': actionId!, accept: 'text/x-component', origin: baseURL }, multipart });
  expect(res.status()).toBe(200);
  expect(await res.text()).toContain('Bilgi ve demo başvuruları şu anda kapalı.');
  const after = await service!.from('platform_leads').select('id', { count: 'exact', head: true });
  expect(after.error).toBeNull();
  expect(after.count).toBe(before.count);
  expect((await service!.from('platform_leads').select('id').eq('email', LEAD_EMAIL)).data).toEqual([]);
});

test('KARAY-03b: yasal sayfalar ve 404: iç not, köşeli parantez ve ölü bağlantı yok', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const INTERNAL = /taslak|[[\]●]|avukat|hukuk danışman|onaylanma|tarafından girilecek/i;
  const slugs = ['kvkk', 'gizlilik', 'cerez-politikasi', 'kullanim-kosullari', 'veri-isleme-sozlesmesi', 'saklama-ve-imha', 'basvuru', 'kunye'];
  for (const slug of slugs) {
    const res = await page.goto(`/karay/yasal/${slug}`);
    expect(res!.status(), slug).toBe(200);
    expect(await res!.text(), slug).not.toMatch(/TASLAK|\(taslak\)|HUKUK DANIŞMANI|MERSİS|\[KARAYS|\[açık adres\]/);
    expect(`${await page.title()} ${await page.locator('body').innerText()}`, slug).not.toMatch(INTERNAL);
    await expect(page.locator('main').getByText(/hazırlanıyor\./)).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  }
  for (const width of [360, 390, 1440]) {
    for (const p of [...slugs, 'olmayan-belge']) {
      const m = await open(browser, `/karay/yasal/${p}`, { width, height: 800 });
      expect(await overflow(m.page), `${p} ${width}px`).toBeLessThanOrEqual(0);
      await m.close();
    }
  }
  // Bilinmeyen belge ve hiçbir rotayla eşleşmeyen adres: 404; ilan listesine düğme yok
  for (const p of ['/karay/yasal/olmayan-belge', '/karay/olmayan-sayfa']) {
    const res = await page.goto(p);
    expect(res!.status(), p).toBe(404);
    expect(await page.locator('body').innerText(), p).not.toMatch(INTERNAL);
    await expect(page.getByRole('link', { name: 'Ana sayfaya dön' }), p).toBeVisible();
    await expect(page.locator('a[href="/ilanlar"]'), p).toHaveCount(0);
  }
  await page.goto('/karay/yasal/olmayan-belge');
  await page.getByRole('link', { name: 'Ana sayfaya dön' }).click();
  await expect(page).toHaveURL(/\/karay$/);
});

test('KARAY-04: KARAY talebi ile kiracı talebi birbirine karışmaz', async ({ page, browser }) => {
  // Başvuru formu kapalı: konsol ekranı ve yalıtım, veritabanı işleviyle yazılan bir taleple sınanır
  const seed = await service!.rpc('submit_platform_lead', { p_kind: 'demo', p_full_name: LEAD_NAME, p_email: LEAD_EMAIL, p_phone: '', p_company: 'E2E Emlak', p_city: '', p_message: 'E2E test talebi', p_kvkk_consent: true, p_ip_hash: `ks-${RUN}`, p_user_agent: 'e2e' });
  expect(seed.error).toBeNull();
  // KARAY talebi hiçbir kiracının CRM'ine düşmez
  const tenantLeads = await service!.from('customers').select('id').eq('full_name', LEAD_NAME);
  expect(tenantLeads.data).toHaveLength(0);
  // Ofis sahibi KARAY taleplerini okuyamaz, güncelleyemez
  const read = await S.eClient!.from('platform_leads').select('id').eq('email', LEAD_EMAIL);
  expect(read.data ?? []).toHaveLength(0);
  const lead = await service!.from('platform_leads').select('id').eq('email', LEAD_EMAIL).single();
  const upd = await S.eClient!.rpc('platform_update_lead', { p_id: lead.data!.id, p_status: 'closed', p_note: 'x' });
  expect(upd.error).not.toBeNull();

  // KARAY talepleri ekranı: KARAY talebi var, kiracının müşteri talebi yok
  await loginPlatform(page);
  await page.goto('/platform/talepler');
  await expect(page.getByText(LEAD_NAME)).toBeVisible();
  await expect(page.getByText(TENANT_LEAD_NAME)).toHaveCount(0);
  // Durum güncellenir ve işlem kaydına yazılır
  const item = page.locator('li', { hasText: LEAD_NAME });
  await item.getByLabel('Durum').selectOption('contacted');
  await item.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByText('güncellendi', { exact: false }).first()).toBeVisible();
  const after = await service!.from('platform_leads').select('status, handled_by').eq('id', lead.data!.id).single();
  expect(after.data!.status).toBe('contacted');
  expect(after.data!.handled_by).toBeTruthy();

  // Elvankent ofis paneli KARAY talebini göstermez
  const ctx = await newContext(browser);
  const office = await ctx.newPage();
  await office.goto('/admin/giris');
  await office.getByLabel('E-posta').fill(S.e!.email);
  await office.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await office.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(office).not.toHaveURL(/\/giris/);
  await office.goto('/admin/talepler');
  await expect(office.getByText(LEAD_NAME)).toHaveCount(0);
  await ctx.close();
});

const THEME_NAMES = ['Klasik', 'Marble', 'Atlas', 'Prestij', 'Kent', 'Yalın', 'Rezidans', 'Doğa', 'Dergi', 'Grafit', 'Deniz', 'Plaza', 'Tarla', 'Miras', 'Gece'];

test('KARAY-05: 15 tema listelenir (Site Kontrol Merkezi ve KARAY sayfası)', async ({ page }) => {
  await loginPlatform(page);
  await page.goto(tabB('tema'));
  const select = page.getByRole('button', { name: /temasını seç$/ });
  await expect(select).toHaveCount(THEME_NAMES.length);
  for (const name of THEME_NAMES) {
    await expect(page.getByRole('button', { name: `${name} temasını seç` })).toBeVisible();
    await expect(page.getByRole('button', { name: `${name} temasını önizle` })).toBeVisible();
  }
  await page.goto('/karay#temalar');
  await expect(page.getByRole('radiogroup', { name: 'Tema seçin' }).getByRole('radio')).toHaveCount(THEME_NAMES.length);
});

test('KARAY-06: tema önizlemesi gerçek tema motoruyla çizilir; temalar birbirinden farklıdır', async ({ page }) => {
  await loginPlatform(page);
  await page.goto(tabB('tema'));
  await page.getByRole('button', { name: 'Prestij temasını önizle' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const preview = dialog.locator('[data-site-theme]').first();
  await expect(preview).toHaveAttribute('data-site-theme', 'prestij');
  for (const text of ['Size uygun', 'İlan detayı', 'Değerleme talebi']) await expect(dialog.getByText(text, { exact: false }).first()).toBeVisible();
  const prestij = await preview.evaluate((el) => {
    const h = el.querySelector('h1, h2, h3') as HTMLElement;
    return { font: getComputedStyle(h).fontFamily, card: el.getAttribute('data-site-card'), image: el.getAttribute('data-site-image') };
  });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Kent temasını önizle' }).click();
  const kent = await page
    .getByRole('dialog')
    .locator('[data-site-theme]')
    .first()
    .evaluate((el) => {
      const h = el.querySelector('h1, h2, h3') as HTMLElement;
      return { theme: el.getAttribute('data-site-theme'), font: getComputedStyle(h).fontFamily, card: el.getAttribute('data-site-card'), image: el.getAttribute('data-site-image') };
    });
  expect(kent.theme).toBe('kent');
  expect([kent.font !== prestij.font, kent.card !== prestij.card, kent.image !== prestij.image].filter(Boolean).length).toBeGreaterThanOrEqual(2);
  // Önizleme diyaloğundan seçim yapılabilir
  await page.getByRole('dialog').getByRole('button', { name: 'Bu temayı seç' }).click();
  await expect(page.getByRole('button', { name: 'Kent temasını seç' })).toHaveAttribute('aria-pressed', 'true');

  // KARAY sayfasındaki tema vitrini
  await page.goto('/karay#temalar');
  await page.getByRole('radio', { name: /^Grafit/ }).click();
  await expect(page.locator('#temalar [data-site-theme]').first()).toHaveAttribute('data-site-theme', 'grafit');
});

test('KARAY-07: tema taslağa kaydedilir; canlı site değişmez', async ({ page, browser }) => {
  await loginPlatform(page);
  await page.goto(tabB('tema'));
  await page.getByRole('button', { name: 'Kent temasını seç' }).click();
  await saveDraft(page);
  const { data } = await service!.from('site_configs').select('draft, published').eq('organization_id', S.bId!).single();
  expect((data!.draft as { theme: string }).theme).toBe('kent');
  const live = await open(browser, `${SITE_B}/`);
  expect(live.res?.status()).toBe(200);
  expect(await siteTheme(live.page)).toBe('klasik');
  await live.close();
});

test('KARAY-08: tema yayınlanınca canlı siteye geçer', async ({ page, browser }) => {
  await loginPlatform(page);
  await publish(page, 'E2E tema Kent');
  const live = await open(browser, `${SITE_B}/`);
  expect(await siteTheme(live.page)).toBe('kent');
  await live.close();
});

test('KARAY-09: tema geri alınır (önceki sürüme dönülür)', async ({ page, browser }) => {
  await loginPlatform(page);
  await page.goto(tabB('tema'));
  await page.getByRole('button', { name: 'Dergi temasını seç' }).click();
  await saveDraft(page);
  await publish(page, 'E2E tema Dergi');
  let live = await open(browser, `${SITE_B}/`);
  expect(await siteTheme(live.page)).toBe('dergi');
  await live.close();

  await page.goto(tabB('gecmis'));
  await page.locator('li', { hasText: 'E2E tema Kent' }).getByRole('button', { name: 'Geri yükle' }).click();
  await page.getByRole('button', { name: 'Geri yükle', exact: true }).last().click();
  await expect(page.getByText('geri yüklendi', { exact: false }).first()).toBeVisible();
  live = await open(browser, `${SITE_B}/`);
  expect(await siteTheme(live.page)).toBe('kent');
  await live.close();
});

test('KARAY-10: kiracı B tema değişikliği Elvankent\'i etkilemez', async ({ browser }) => {
  const elv = await open(browser, '/');
  expect(await siteTheme(elv.page)).toBe(S.elvTheme);
  await elv.close();
  const { data } = await service!.from('site_configs').select('published').eq('organization_id', S.elvId!).maybeSingle();
  expect(((data?.published as { theme?: string } | null)?.theme ?? null) || 'klasik').toBe(S.elvTheme);
});

test('KARAY-11: kiracı markası KARAY markasını değiştirmez', async ({ browser }) => {
  const k = await open(browser, '/karay');
  await expect(k.page.getByRole('link', { name: 'KARAYS ana sayfa' })).toBeVisible();
  const html = await k.page.content();
  expect(html).not.toContain(B_NAME);
  expect(html.toLowerCase()).not.toContain('#7a1f5c');
  await expect(k.page.locator('main')).not.toContainText(S.elvName!);
  // KARAY sayfası kiracı tema kökünü kullanmaz (tema yalnızca vitrindeki önizlemede)
  expect(await k.page.locator('body > [data-site-theme], [data-site-theme]:not(#temalar [data-site-theme])').count()).toBe(0);
  await k.close();
});

test('KARAY-12: KARAY marka/iletişim ayarı kiracı sitelerine sızmaz', async ({ page, browser }) => {
  await loginPlatform(page);
  await page.goto('/platform/ayarlar');
  await page.getByLabel('E-posta').fill(KARAY_MAIL);
  await page.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByText('kaydedildi', { exact: false }).first()).toBeVisible();

  const k = await open(browser, '/karay');
  await expect(k.page.locator(`a[href="mailto:${KARAY_MAIL}"]`).first()).toBeVisible();
  await k.close();
  for (const target of [`${SITE_B}/`, `${SITE_B}/iletisim`, '/', '/iletisim']) {
    const t = await open(browser, target);
    expect(t.res?.status(), target).toBe(200);
    expect(await t.page.content(), target).not.toContain(KARAY_MAIL);
    await t.close();
  }
  const b = await service!.from('organization_settings').select('email, display_name').eq('organization_id', S.bId!).single();
  expect(b.data!.email ?? '').not.toBe(KARAY_MAIL);
  expect(b.data!.display_name).toBe(B_NAME);

  // Eski hâline (arayüzden: önbellek etiketi de yenilenir)
  await page.getByLabel('E-posta').fill(String(S.settings!.contact_email ?? ''));
  await page.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByText('kaydedildi', { exact: false }).first()).toBeVisible();
  await expect.poll(async () => (await page.request.get('/karay')).text(), { timeout: 15000 }).not.toContain(KARAY_MAIL);
});

test('KARAY-12b: KARAYS ayarlarında hatalı bağlantı alanında işaretlenir, hiçbir şey kaydedilmez', async ({ page }) => {
  await loginPlatform(page);
  await page.goto('/platform/ayarlar');
  const before = await service!.from('platform_settings').select('*').eq('id', true).single();
  const field = page.getByLabel('Instagram');
  await field.fill('instagram.com/karays');
  // Bu ekranda taslak yoktur, kayıt doğrudan geçerlidir
  await expect(page.getByRole('status').filter({ hasText: 'Kaydedilmemiş değişiklikler var.' })).toBeVisible();
  await expect(page.getByText(/taslağa/i)).toHaveCount(0);
  await page.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.locator('#kp-instagram_url-error')).toContainText('https:// ile başlayan geçerli bir adres');
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(field).toBeFocused();
  await expect(page.getByText('Lütfen işaretli alanları kontrol edin.').first()).toBeVisible();
  const after = await service!.from('platform_settings').select('*').eq('id', true).single();
  expect(after.data).toEqual(before.data);
  await page.getByRole('button', { name: 'Vazgeç' }).click();
  await expect(page.locator('#kp-instagram_url-error')).toHaveCount(0);
});

test('KARAY-13: KARAY sayfası telefonda çalışır (menü, son bölüm, taşma yok)', async ({ browser }) => {
  const m = await open(browser, '/karay', { width: 390, height: 844 });
  await expect(m.page.getByRole('heading', { level: 1 })).toBeVisible();
  await m.page.getByRole('button', { name: 'Menüyü aç' }).click();
  const menu = m.page.getByRole('navigation', { name: 'KARAYS mobil menü' });
  await expect(menu).toBeVisible();
  const sheet = m.page.getByRole('dialog', { name: 'Menü' });
  await expect(sheet.getByRole('link', { name: 'Müşteri girişi' })).toBeVisible();
  await expect(sheet.getByText(/bilgi al/i)).toHaveCount(0);
  await sheet.getByRole('link', { name: 'Paketler', exact: true }).click();
  await expect(menu).toBeHidden();
  await expect(m.page.locator('#paketler')).toBeInViewport();
  await scrollThrough(m.page);
  expect(await overflow(m.page)).toBeLessThanOrEqual(0);
  // Dokunma hedefleri en az 44 px
  const small = await m.page.locator('header a, header button, #paketler summary, footer nav a, footer nav button').evaluateAll((els) => els.filter((e) => e.getClientRects().length > 0 && e.getBoundingClientRect().height < 44).length);
  expect(small).toBe(0);
  await m.close();
});

for (const [id, width] of [
  ['KARAY-14', 320],
  ['KARAY-15', 360],
] as const) {
  test(`${id}: ${width} px genişlikte yatay taşma yok (KARAY sayfası, yasal metin, tema vitrini)`, async ({ browser }) => {
    for (const p of ['/karay', '/karay/yasal/kvkk']) {
      const m = await open(browser, p, { width, height: 740 });
      await scrollThrough(m.page);
      expect(await overflow(m.page), p).toBeLessThanOrEqual(0);
      if (p === '/karay') {
        // Vitrin bölüm ekrana yaklaşınca yüklenir; sayfa etkileşime hazır olmadan sona kaydırılırsa hiç yüklenmez: önce bölüme dönülür
        await m.page.locator('#temalar').scrollIntoViewIfNeeded();
        await m.page.getByRole('radio', { name: /^Dergi/ }).click();
        expect(await overflow(m.page), 'tema vitrini').toBeLessThanOrEqual(0);
      }
      await m.close();
    }
  });
}

test('KARAY-16: KARAY rotası kiracı rotalarıyla karışmaz', async ({ browser, request }) => {
  // Kiracının kendi alan adında /karay yoktur (kiracı sitesine yeniden yazılır → 404)
  const b = await open(browser, `${SITE_B}/karay`);
  expect(b.res?.status()).toBe(404);
  await expect(b.page.getByRole('link', { name: 'KARAYS ana sayfa' })).toHaveCount(0);
  await b.close();
  const bLead = await open(browser, `${SITE_B}/karay/yasal/kvkk`);
  expect(bLead.res?.status()).toBe(404);
  await bLead.close();
  // Platform alanında /karay KARAY'dır; kiracı ana sayfası kiracıdır
  const k = await request.get('/karay');
  const karayHtml = await k.text();
  expect(karayHtml).not.toContain(S.elvName!);
  expect(karayHtml).not.toContain(B_NAME);
  const home = await open(browser, '/');
  await expect(home.page.getByRole('link', { name: 'KARAYS ana sayfa' })).toHaveCount(0);
  expect(await siteTheme(home.page)).toBe(S.elvTheme);
  await home.close();
  // Kiracı yolu /t/<slug>/karay dışarıdan açılamaz
  const ic = await request.get(`/t/e2eks-${RUN}/karay`, { maxRedirects: 0 });
  expect([ic.status(), ic.headers().location]).toEqual([307, '/']);
});

test('KARAY-17: kiracı kullanıcısı platforma (KARAY talepleri/ayarları dahil) erişemez', async ({ page }) => {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(S.e!.email);
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).not.toHaveURL(/\/giris/);
  for (const p of ['/platform', '/platform/talepler', '/platform/ayarlar', `/platform/siteler/${S.bId}/tema`]) {
    // Ofis oturumuna platform alanı hiç yokmuş gibi davranır (404; varlığı da sızdırılmaz)
    const res = await page.goto(p);
    expect(res?.status(), p).toBe(404);
    await expect(page.getByText('KARAYS talepleri'), p).toHaveCount(0);
  }
  const settings = await S.eClient!.from('platform_settings').select('*');
  expect(settings.data ?? []).toHaveLength(0);
  const upd = await S.eClient!.from('platform_settings').update({ company_name: 'Hacked' }).eq('id', true).select('id');
  expect(upd.data ?? []).toHaveLength(0);
  const { data } = await service!.from('platform_settings').select('company_name').eq('id', true).single();
  expect(data!.company_name).toBe(S.settings!.company_name);
});

test('KARAY-18: platform kullanıcısı yetkisiz olarak kiracı verisine erişemez', async ({ page }) => {
  // Süper admin B'nin üyesi değildir: veritabanı B'nin müşteri/talep kayıtlarını vermez
  const admin = createClient(url!, anonKey!, opts);
  const signIn = await admin.auth.signInWithPassword({ email: adminEmail!, password: adminPassword! });
  expect(signIn.error).toBeNull();
  const member = await service!.from('organization_members').select('user_id').eq('organization_id', S.bId!).eq('user_id', signIn.data.user!.id);
  expect(member.error).toBeNull();
  expect(member.data).toHaveLength(0);
  expect((await admin.from('leads').select('id').eq('organization_id', S.bId!)).data ?? []).toHaveLength(0);
  expect((await admin.from('customers').select('id').eq('organization_id', S.bId!)).data ?? []).toHaveLength(0);
  // Platform oturumu ofis paneline ve ofis API'sine girmez
  await loginPlatform(page);
  await page.goto('/admin/talepler');
  await expect(page).toHaveURL(/\/admin\/giris/);
  await expect(page.getByText(TENANT_LEAD_NAME)).toHaveCount(0);
  const api = await page.request.post('/api/admin/branding', { multipart: { kind: 'logo' } });
  expect(api.status()).toBeGreaterThanOrEqual(400);
  // KARAY talepleri ekranı kiracı talebini listelemez
  await page.goto('/platform/talepler?durum=tumu');
  await expect(page.getByText(TENANT_LEAD_NAME)).toHaveCount(0);
});

test('KARAY-19: platform giriş sayfasının logosu ve simgeleri oturumsuz ziyaretçide yüklenir', async ({ page }) => {
  // K-15: logo ve simgeler /platform altındayken proxy onları da konsol rotası sayıp girişe yönlendiriyordu
  await page.goto('/platform/giris');
  const logo = page.getByRole('img', { name: 'KARAYS', exact: true });
  await expect(logo).toBeVisible();
  await expect.poll(() => logo.evaluate((img: HTMLImageElement) => (img.complete ? img.naturalWidth : 0))).toBeGreaterThan(0);
  await expectIconsServed(page);
});

test('KARAY-20: paylaşım görseli, simgeler ve yapılandırılmış veri KARAYS paketinden; eski KARAY görselleri sunulmaz', async ({ page, request }) => {
  await page.goto('/karay');
  for (const sel of ['meta[property="og:image"]', 'meta[name="twitter:image"]']) {
    expect(new URL((await page.locator(sel).getAttribute('content'))!).pathname, sel).toBe('/karay/og-karays.png');
  }
  await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute('content', '1200');
  await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute('content', '630');
  const og = await request.get('/karay/og-karays.png', { maxRedirects: 0 });
  expect(og.status()).toBe(200);
  expect(og.headers()['content-type']).toBe('image/png');
  const org = (await page.locator('script[type="application/ld+json"]').allTextContents()).map((t) => JSON.parse(t)).find((d) => d['@type'] === 'Organization');
  expect(new URL(org.logo).pathname).toBe('/brand/karays/karays-icon-512.png');
  // K-16 öncesi KARAY dosyaları kaldırıldı (yönlendirme veya yedek kopya yok)
  for (const old of ['/karay/og-karay.png', '/brand/karay/favicon.ico', '/brand/karay/karay-logo-yatay.svg', '/brand/karay/uygulama-ikonu-512.png']) {
    expect((await request.get(old, { maxRedirects: 0 })).status(), old).toBe(404);
  }
});

const loaded = (img: Locator) => img.evaluate((el: HTMLImageElement) => (el.complete ? el.naturalWidth : 0));

test('KARAY-21: KARO ve yardımcı maskot platform yüzeylerinde, boyutları sabit ve dekoratif', async ({ page, browser }) => {
  // K-16: KARO /karay hero'sunda karşılar; yardımcı maskot son bölümde
  await page.goto('/karay');
  const karo = page.locator('[data-platform-brand="karo"]');
  const helper = page.locator('#iletisim [data-platform-brand="helper"]');
  await expect(karo).toHaveCount(1);
  for (const img of [karo, helper]) {
    await img.scrollIntoViewIfNeeded();
    await expect(img).toBeVisible();
    await expect(img).toHaveAttribute('alt', '');
    await expect(img).toHaveAttribute('width', /^\d+$/);
    await expect(img).toHaveAttribute('height', /^\d+$/);
    await expect.poll(() => loaded(img)).toBeGreaterThan(0);
  }
  // Hero overflow-hidden: KARO hiçbir genişlikte bölümün sol kenarından taşmaz (kırpılmaz)
  const hero = page.locator('section[aria-labelledby="karay-hero"]');
  for (const width of [390, 640, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const [k, h] = [await karo.boundingBox(), await hero.boundingBox()];
    expect(k!.x, `${width} px`).toBeGreaterThanOrEqual(h!.x);
  }
  // Platform girişi: geniş ekranda KARO kartın yanında; dar ekranda gösterilmez
  await page.goto('/platform/giris');
  await expect(page.locator('[data-platform-brand="karo"]')).toBeVisible();
  const narrow = await newContext(browser, { width: 390, height: 844 });
  const np = await narrow.newPage();
  await np.goto(`${baseURL}/platform/giris`);
  await expect(np.getByRole('img', { name: 'KARAYS', exact: true })).toBeVisible();
  await expect(np.locator('[data-platform-brand="karo"]')).toBeHidden();
  await narrow.close();
  // Konsol: talep listesi boşken yardımcı maskot boş durumu açıklar, doluyken görünmez
  await loginPlatform(page);
  const { count } = await service!.from('platform_leads').select('id', { count: 'exact', head: true }).eq('status', 'closed');
  await page.goto('/platform/talepler?durum=kapali');
  await expect(page.locator('main [data-platform-brand="helper"]')).toHaveCount(count === 0 ? 1 : 0);
  if (count === 0) await expect(page.getByText('Bu filtrede talep yok')).toBeVisible();
});

test('KARAY-22: KARO animasyonu bir kez oynar; "hareketi azalt" ve dar ekranda indirilmez', async ({ browser }) => {
  const animatedRequests = (p: Page) => {
    const urls: string[] = [];
    p.on('request', (r) => {
      if (r.url().includes('KARO-hareketli')) urls.push(r.url());
    });
    return urls;
  };
  // Geniş ekran, hareket serbest: sayfa yüklendikten sonra hazır animasyon bir döngü oynar, sabit poza döner
  const wide = await browser.newContext({ ...test.info().project.use, viewport: { width: 1280, height: 800 }, reducedMotion: 'no-preference' });
  await prepare(wide);
  const wp = await wide.newPage();
  const wideRequests = animatedRequests(wp);
  await wp.goto(`${baseURL}/karay`);
  const karo = wp.locator('[data-platform-brand="karo"]');
  const shown = () => karo.evaluate((img: HTMLImageElement) => img.currentSrc);
  await expect(karo).toHaveAttribute('data-karo', 'animated', { timeout: 15_000 });
  expect(await shown()).toMatch(/KARO-hareketli\.[\w-]+\.webp$/);
  await expect(karo).toHaveAttribute('data-karo', 'still', { timeout: 6_000 });
  await expect.poll(shown).not.toContain('KARO-hareketli');
  // Tekrar oynamaz (otomatik hareket 5 saniyeyi geçmez); 2,1 MB'lık dosya bir kez indirilir
  await wp.waitForTimeout(3_500);
  await expect(karo).toHaveAttribute('data-karo', 'still');
  expect(wideRequests).toHaveLength(1);
  await wide.close();

  // "Hareketi azalt" ve dar ekran: sabit poz kalır, animasyon dosyası hiç istenmez
  for (const [name, options] of [
    ['hareketi azalt', { viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }],
    ['dar ekran', { viewport: { width: 390, height: 844 }, reducedMotion: 'no-preference' }],
  ] as const) {
    const ctx = await browser.newContext({ ...test.info().project.use, ...options });
    await prepare(ctx);
    const p = await ctx.newPage();
    const requests = animatedRequests(p);
    await p.goto(`${baseURL}/karay`, { waitUntil: 'load' });
    const k = p.locator('[data-platform-brand="karo"]');
    await k.scrollIntoViewIfNeeded();
    await expect.poll(() => loaded(k), name).toBeGreaterThan(0);
    await p.waitForTimeout(2_000);
    await expect(k, name).toHaveAttribute('data-karo', 'still');
    expect(await k.evaluate((img: HTMLImageElement) => img.currentSrc), name).not.toContain('KARO-hareketli');
    expect(requests, name).toEqual([]);
    await ctx.close();
  }
});

// ---------------------------------------------------------------------------------------------------------------------
// "Canlı Vitrin" yeniden tasarımı (KARAY-25…32): hareketsiz sayfa eksiksiz, hareket kontrollü, metin hiç saydamlaşmaz, kayma yok
// ---------------------------------------------------------------------------------------------------------------------

test('KARAY-25: "hareketi azalt": animasyon yok, GSAP izi yok, sayfa durağan ve eksiksiz', async ({ page }) => {
  // 17.12.2026 (APEX + SIGNATURE): hareket GSAP'ta; "hareketi azalt"ta hiçbir tween/tetikleyici kurulmaz
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/karay');
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await scrollThrough(page);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // satır içi dönüşüm / kırpma yok; hero sahnesi ve talep yolu kurulmadı (sunucu çıktısı son halinde)
  expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('main *')].filter((e) => e.style.transform || e.style.clipPath).length)).toBe(0);
  await expect(page.locator('[data-hero-run]')).toHaveCount(0);
  await expect(page.locator('.ky-jr__list[data-live]')).toHaveCount(0);
  await expect(page.locator('#yolculuk .ky-jr__list > li')).toHaveCount(6);
  await expect(page.locator('#ozellikler .ky-mods > li')).toHaveCount(11);
  await expect(page.locator('#kurulum ol > li')).toHaveCount(4);
  await expect(page.locator('#akis .ky-walk > li')).toHaveCount(4);
  for (const t of ['Taslak', 'Önizleme', 'Canlı', 'Önceki sürüm']) await expect(page.locator('#akis .ky-walk').getByText(t, { exact: true })).toBeVisible();
  await expect(page.locator('#paketler .ky-plans > li')).toHaveCount(3);
  // sayaçlar baştan gerçek değerinde
  for (const c of await page.locator('[data-ks-motion="count"]').all()) expect(await c.locator('[aria-hidden="true"]').textContent()).toBe(await c.getAttribute('data-ks-final'));
});

test('KARAY-26: hareket açıkken hero ilk çizimde görünür, GSAP sahnesi biter ve iz bırakmaz; sonsuz hareket yok', async ({ page }) => {
  // 17.12.2026 (APEX + SIGNATURE): tek açılış sahnesi (HeroScene, GSAP). Kayan şerit kalktı: sayfada sonsuz animasyon yoktur.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/karay', { waitUntil: 'commit' });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('.ky-hero__scene')).toHaveAttribute('data-hero-run', '', { timeout: 15_000 });
  await expect(page.locator('.ky-hero__scene')).toHaveAttribute('data-hero-done', '', { timeout: 8_000 });
  const leftovers = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.ky-hero [data-hero]')].filter((e) => e.dataset.hero !== 'tilt' && (e.style.transform || e.style.strokeDashoffset)).map((e) => e.dataset.hero),
  );
  expect(leftovers).toEqual([]);
  const infinite = await page.evaluate(() => document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations === Infinity).length);
  expect(infinite).toBe(0);
  // Talep yolu: kaydırınca ilerleme çizgisi dolar, geçilen adım işaretlenir
  await page.locator('#yolculuk .ky-jr__list > li').last().scrollIntoViewIfNeeded();
  await expect(page.locator('#yolculuk .ky-jr__list')).toHaveAttribute('data-live', '');
  await expect.poll(() => page.locator('#yolculuk .ky-jr__list > li[data-on]').count()).toBeGreaterThan(3);
});

test('KARAY-27: hareket seçicisi yok; "hareketi azalt" tüm hareketi kapatır, eski seçicinin sakladığı tercih etkisiz', async ({ page, browser }) => {
  // 16.12.2026 ürün sahibi kararı: "Hareket 0-3" seçicisi kaldırıldı; seviye cihazdan ve sistem ayarından türer
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/karay');
  await page.evaluate(() => localStorage.setItem('ky:motion', 'off'));
  await page.reload();
  await expect(page.getByRole('button', { name: /hareket seviyesi|animasyonları durdur/i })).toHaveCount(0);
  await expect(page.locator('.karay-site')).toHaveAttribute('data-motion', '2');
  await page.evaluate(() => localStorage.removeItem('ky:motion'));
  const ctx = await browser.newContext({ ...test.info().project.use, reducedMotion: 'reduce' });
  const rp = await ctx.newPage();
  await rp.goto('/karay');
  await expect(rp.locator('.karay-site')).toHaveAttribute('data-motion', 'off');
  await rp.waitForTimeout(400);
  expect(await rp.evaluate(() => document.getAnimations().length)).toBe(0);
  await ctx.close();
});

test('KARAY-28: kaydırma sırasında hiçbir metin (ya da atası) saydamlaşmaz', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/karay');
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  const faded = () =>
    page.evaluate(() => {
      const bad: string[] = [];
      for (const el of Array.from(document.querySelectorAll('main *'))) {
        const own = Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent ?? '').trim().length > 0);
        if (!own || el.getClientRects().length === 0) continue;
        for (let a: Element | null = el; a && a.tagName !== 'BODY'; a = a.parentElement) {
          if (getComputedStyle(a).opacity !== '1') {
            bad.push(`${el.tagName}.${el.className} (${a.tagName}.${a.className})`);
            break;
          }
        }
      }
      return bad;
    });
  for (const f of [0, 0.2, 0.4, 0.6, 0.8]) {
    await page.evaluate((y) => window.scrollTo(0, y), Math.round(h * f));
    await page.waitForTimeout(150);
    expect(await faded(), `kaydırma %${f * 100}`).toEqual([]);
  }
});

async function watchShifts(ctx: BrowserContext) {
  // Kayma toplamıyla birlikte kayan öğeler de kaydedilir: CI'da seyrek görülen aşımda (12.12, 1280 px'te 0,098)
  // hata iletisi hangi öğenin ne kadar kaydığını söyler. Eşik değişmez.
  await ctx.addInitScript(() => {
    const w = window as unknown as { __cls: number; __clsSrc: string[] };
    w.__cls = 0;
    w.__clsSrc = [];
    const describe = (n: Node | null | undefined) => {
      if (!n || !(n instanceof Element)) return n ? n.nodeName : '?';
      const id = n.id ? `#${n.id}` : '';
      const cls = (n.getAttribute('class') ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 3).map((c) => `.${c}`).join('');
      return `${n.tagName.toLowerCase()}${id}${cls}`;
    };
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean; startTime: number; sources?: { node?: Node | null }[] }[]) {
        if (e.hadRecentInput) continue;
        w.__cls += e.value;
        const src = (e.sources ?? []).map((s) => describe(s.node)).join(', ') || '?';
        w.__clsSrc.push(`${e.value.toFixed(3)} @${Math.round(e.startTime)}ms ${src}`);
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
}
const readShifts = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __cls: number; __clsSrc: string[] };
    return { cls: w.__cls, src: w.__clsSrc };
  });

test('KARAY-29: düzen kayması (CLS) en çok 0,02; masaüstü ve telefon', async ({ browser }) => {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    const ctx = await newContext(browser, viewport);
    await watchShifts(ctx);
    const page = await ctx.newPage();
    await page.goto(`${baseURL}/karay`);
    await scrollThrough(page);
    await page.waitForTimeout(600);
    const { cls, src } = await readShifts(page);
    expect(cls, `${viewport.width}px · kaymalar: ${src.join(' | ') || 'yok'}`).toBeLessThanOrEqual(0.02);
    await ctx.close();
  }
});

test('KARAY-29c: sayfanın yarısı gelmişken çizilen ilk ekran, kalanı gelince kaymaz; masaüstü ve telefon', async ({ browser }) => {
  // KARAY-29'da seyrek görülen aşımın nedeni: ortalanan / alta yaslanan blok yarım çizilip sonradan büyüyordu
  const half = new HalfLoadedServer(baseURL);
  await half.start();
  try {
    for (const { viewport, after, last } of [
      { viewport: { width: 1280, height: 800 }, after: 'Bugünkü görevler', last: '.ky-mock__kpi' },
      { viewport: { width: 390, height: 844 }, after: 'class="ky-hero__cta"', last: '.ky-hero__lead' },
    ]) {
      const ctx = await newContext(browser, viewport);
      await watchShifts(ctx);
      const page = await ctx.newPage();
      const send = half.hold('/karay', after);
      await page.goto(`${half.url}/karay`, { waitUntil: 'commit' });
      await page.locator(last).first().waitFor({ state: 'attached' });
      // Yarım sayfa gerçekten çizilmiş olmalı; yoksa sınanan durum oluşmaz
      await page.waitForFunction(() => performance.getEntriesByName('first-contentful-paint').length > 0);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await expect(page.locator('.ky-hero__stage > .ky-note')).toHaveCount(0);
      await send();
      await page.waitForLoadState('load');
      await expect(page.locator('.ky-hero__copy')).toBeVisible();
      await expect(page.locator('.ky-mock')).toBeVisible();
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const { cls, src } = await readShifts(page);
      expect(cls, `${viewport.width}px · kaymalar: ${src.join(' | ') || 'yok'}`).toBeLessThanOrEqual(0.02);
      await ctx.close();
    }
  } finally {
    await half.stop();
  }
});

test('KARAY-29b: tema vitrini yer tutucusu yüklenen içerikten kısa değil (tembel yükleme düzeni kaydırmaz)', async ({ browser }) => {
  test.setTimeout(180_000);
  // KARAY-29 kök nedeni (P2-F): yer tutucu içerikten kısaydı; vitrin yüklenince alttaki bölüm kayıyordu
  for (const width of [320, 390, 639, 768, 1023, 1280, 1920]) {
    const m = await open(browser, '/karay#temalar', { width, height: 800 });
    await m.page.locator('.ky-theme').first().waitFor();
    await m.page.waitForTimeout(800);
    const [reserved, content] = await m.page.evaluate(() => [
      parseFloat(getComputedStyle(document.querySelector('.ky-theme-slot')!).minHeight),
      document.querySelector('.ky-theme')!.getBoundingClientRect().height,
    ]);
    expect(content, `${width}px: içerik ${content} > yer tutucu ${reserved}`).toBeLessThanOrEqual(reserved);
    expect(reserved - content, `${width}px: yer tutucu içerikten çok uzun (boşluk)`).toBeLessThanOrEqual(120);
    await m.close();
  }
});

test('KARAY-30: 320-1440 px yatay taşma yok; hero sahnesi ve yayın akışı ekran içinde', async ({ browser }) => {
  test.setTimeout(240_000);
  for (const width of [320, 360, 390, 768, 1024, 1440]) {
    const m = await open(browser, '/karay', { width, height: 800 });
    await m.page.mouse.move(width / 2, 300);
    await m.page.mouse.move(width / 2 + 120, 360);
    await scrollThrough(m.page);
    expect(await overflow(m.page), `${width}px`).toBeLessThanOrEqual(0);
    await m.page.evaluate(() => window.scrollTo(0, 0));
    const stack = (await m.page.locator('.ky-hero__stage').boundingBox())!;
    expect(stack.x, `yığın sol ${width}px`).toBeGreaterThanOrEqual(-1);
    expect(stack.x + stack.width, `yığın sağ ${width}px`).toBeLessThanOrEqual(width + 1);
    const fig = m.page.locator('#akis .ky-walk');
    await fig.scrollIntoViewIfNeeded();
    const f = (await fig.boundingBox())!;
    expect(f.x, `anlatım çerçevesi sol ${width}px`).toBeGreaterThanOrEqual(-1);
    expect(f.x + f.width, `anlatım çerçevesi sağ ${width}px`).toBeLessThanOrEqual(width + 1);
    await m.close();
  }
});

test('KARAY-31: rakam şeridi dizilerden türer; sayfada uydurma istatistik / yorum yok', async ({ page }) => {
  // 17.12.2026 (APEX + SIGNATURE): şerit modül, tema, tasarım ailesi, rol ve paket sayısını gösterir (sayaçlar "hareketi azalt"ta baştan son değerde)
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/karay');
  // Tema vitrini tembel yüklenir: bölüm ekrana yaklaşınca gelir
  await page.locator('#temalar').scrollIntoViewIfNeeded();
  await expect(page.getByRole('radiogroup', { name: 'Tema seçin' })).toBeVisible();
  // Sayaç görünen metni (aria-hidden) ve ekran okuyucu metni (sr-only) ayrı düğümlerdedir: görünen değer okunur
  const facts = await page.locator('.ky-fact-real [data-ks-motion="count"] > [aria-hidden="true"]').allTextContents();
  const modules = await page.locator('#ozellikler .ky-mods > li').count();
  const themes = await page.getByRole('radiogroup', { name: 'Tema seçin' }).getByRole('radio').count();
  const families = await page.locator('#tasarimlar .ky-fam__item').count();
  const roles = await page.locator('ul[aria-label="Rol bazlı yetki rolleri"] > li').count();
  const plans = await page.locator('#paketler .ky-plans > li').count();
  expect(facts).toEqual([String(modules), String(themes), String(families), String(roles), String(plans)]);
  expect([modules, themes, families, roles, plans]).toEqual([11, 15, 18, 5, 3]);
  const text = await page.locator('main').innerText();
  expect(text).not.toMatch(/\b\d{2,}\s*(\+|%)/);
  expect(text).not.toMatch(/referans|yorum|memnuniyet|güvenen|★|müşteri(miz)?\s+sayısı/i);
  // Canlıda olmayan yetenekler anlatılmaz
  expect(text).not.toMatch(/çevrimiçi ödeme|sabah özeti/i);
});

test('KARAY-32: klavye: odak halkası görünür, tema grubu ok tuşlarıyla gezilir, SSS Enter ile açılır', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/karay');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  const ring = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const cs = getComputedStyle(el);
    return { tag: el.tagName, width: parseFloat(cs.outlineWidth), style: cs.outlineStyle };
  });
  expect(ring.tag).toBe('A');
  expect(ring.style).not.toBe('none');
  expect(ring.width).toBeGreaterThanOrEqual(2);
  await page.locator('#temalar').scrollIntoViewIfNeeded();
  const group = page.getByRole('radiogroup', { name: 'Tema seçin' });
  await expect(group).toBeVisible();
  const radios = group.getByRole('radio');
  await radios.first().scrollIntoViewIfNeeded();
  await radios.first().click();
  await expect(radios.first()).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowRight');
  await expect(radios.nth(1)).toHaveAttribute('aria-checked', 'true');
  await expect(radios.nth(1)).toBeFocused();
  await page.keyboard.press('End');
  await expect(radios.last()).toHaveAttribute('aria-checked', 'true');
  expect(await group.locator('[role="radio"][tabindex="0"]').count()).toBe(1);
  const summary = page.locator('details summary').first();
  await summary.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('details').first()).toHaveAttribute('open', '');
  await page.keyboard.press('Enter');
  await expect(page.locator('details').first()).not.toHaveAttribute('open', '');
});

test('KARAY-33: tema önizlemesindeki düğme ve bağlantı metinleri kendi zeminlerinde okunur (>= 4,5:1; karay stilleri önizlemeyi ezmez)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/karay');
  await page.locator('#temalar').scrollIntoViewIfNeeded();
  const group = page.getByRole('radiogroup', { name: 'Tema seçin' });
  await expect(group).toBeVisible();
  for (const name of ['Klasik', 'Grafit', 'Gece']) {
    await group.getByRole('radio', { name: new RegExp(`^${name}`) }).click();
    await expect(page.locator('#temalar [data-site-theme]').first()).toBeVisible();
    // Renk geçişleri (150 ms) bitmeden ölçülürse önceki temanın renkleri okunur: son durumu ölç.
    await page.waitForFunction(() => (document.querySelector('#temalar')?.getAnimations({ subtree: true }) ?? []).every((a) => !('transitionProperty' in a)));
    const low = await page.evaluate(() => {
      const parse = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
      const lum = ([r, g, b]: number[]) => {
        const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const bgOf = (el: Element | null): number[] | null => {
        for (let e = el; e; e = e.parentElement) {
          const cs = getComputedStyle(e);
          if (cs.backgroundImage !== 'none') return null; // fotoğraf/degrade zemin: ölçülemez
          const c = parse(cs.backgroundColor);
          if (c.length >= 3 && (c.length === 3 || c[3] === 1)) return c;
          if (c.length === 4 && c[3] > 0) return null;
        }
        return [255, 255, 255];
      };
      const bad: string[] = [];
      for (const el of Array.from(document.querySelectorAll('#temalar [data-live-preview] :is(button, a)'))) {
        if (!(el.textContent ?? '').trim() || el.getClientRects().length === 0) continue;
        const bg = bgOf(el);
        if (!bg) continue;
        const fg = parse(getComputedStyle(el).color).slice(0, 3);
        const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
        const ratio = (hi + 0.05) / (lo + 0.05);
        if (ratio < 4.5) bad.push(`${(el.textContent ?? '').trim().slice(0, 24)} ${ratio.toFixed(2)}`);
      }
      return bad;
    });
    expect(low, `${name} teması`).toEqual([]);
  }
});

// ---------------------------------------------------------------------------------------------------------------------
// PR #85 incelemesi düzeltmeleri (17.12.2026): O-1 hero kayan kartları, D-4 telefon görünümü, O-2 ayrılmış alan adında sayfa içi kayma
// ---------------------------------------------------------------------------------------------------------------------

test('KARAY-35: hero çiziminde kayan kartlar hiçbir metni/rakamı kapatmaz; KPI etiketleri kesilmez; rakam şeridinde yarım satır yok', async ({ browser }) => {
  for (const width of [1440, 1024, 768, 390]) {
    const ctx = await browser.newContext({ ...test.info().project.use, viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    await prepare(ctx);
    const page = await ctx.newPage();
    await page.goto(`${baseURL}/karay`);
    const result = await page.evaluate(() => {
      const hit = (a: DOMRect, b: DOMRect) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      const floats = [...document.querySelectorAll<HTMLElement>('.ky-mock__float')].filter((f) => f.getClientRects().length > 0);
      const texts = [...document.querySelectorAll<HTMLElement>('.ky-mock__win *')].filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim()) && el.getClientRects().length > 0);
      const covered: string[] = [];
      for (const f of floats) for (const t of texts) if (hit(f.getBoundingClientRect(), t.getBoundingClientRect())) covered.push(`${f.className.split(' ').pop()} → "${(t.textContent ?? '').trim().slice(0, 24)}"`);
      const cut = [...document.querySelectorAll<HTMLElement>('.ky-mock__kpi small')].filter((s) => s.scrollWidth > s.clientWidth + 1 || getComputedStyle(s).textOverflow === 'ellipsis').map((s) => s.textContent);
      const list = document.querySelector('.ky-facts__list')!.getBoundingClientRect();
      const items = [...document.querySelectorAll<HTMLElement>('.ky-facts__list > li')].map((li) => li.getBoundingClientRect());
      const rows = new Map<number, number>();
      for (const r of items) rows.set(Math.round(r.top), (rows.get(Math.round(r.top)) ?? 0) + r.width);
      const partialRows = [...rows.values()].filter((w) => w < list.width - parseFloat(getComputedStyle(document.querySelector('.ky-facts__list')!).paddingLeft) * 2 - 4).length;
      return { floats: floats.length, covered, cut, partialRows };
    });
    expect(result.floats, `${width}px`).toBeGreaterThan(0);
    expect(result.covered, `${width}px: kapatılan metin`).toEqual([]);
    expect(result.cut, `${width}px: kesilen KPI etiketi`).toEqual([]);
    expect(result.partialRows, `${width}px: yarım satır`).toBe(0);
    await ctx.close();
  }
});

test('KARAY-36: karays.com alan adında (yol "/") sayfa içi bağlantılar sayfayı yeniden yüklemeden hedefe kayar', async ({ browser }) => {
  // Ayrılmış alan adında proxy "/" isteğini /karay'a yeniden yazar, tarayıcı adresi "/" kalır. Yerel sunucuda KARAY_HOSTS
  // tanımlı değil; bu yüzden ayrılmış alan adı bir yönlendirme katmanıyla taklit edilir: belge isteği /karay'dan, diğer her
  // istek aynı yoldan yerel sunucudan karşılanır. Sayfadaki betik ve CSS üretimdekiyle aynıdır.
  const ORIGIN = 'http://karays-tanitim.test';
  const ctx = await browser.newContext({ ...test.info().project.use, viewport: { width: 1280, height: 800 }, reducedMotion: 'no-preference' });
  await ctx.addInitScript(() => localStorage.setItem('eg:consent', JSON.stringify({ v: 1, analytics: false, at: new Date().toISOString() })));
  await ctx.route(`${ORIGIN}/**`, async (route) => {
    const u = new URL(route.request().url());
    const path = u.pathname === '/' ? '/karay' : u.pathname;
    const res = await route.fetch({ url: `${baseURL}${path}${u.search}`, headers: { ...route.request().headers(), 'x-forwarded-for': FAKE_IP } });
    await route.fulfill({ response: res });
  });
  const page = await ctx.newPage();
  await page.goto(`${ORIGIN}/`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('.ky-hero__scene')).toHaveAttribute('data-hero-run', '', { timeout: 15_000 });
  await page.evaluate(() => ((window as unknown as { __ayniSayfa: number }).__ayniSayfa = 1));
  // Üst menü bağlantısı /karay#paketler biçiminde: aynı sayfa sayılır
  await page.getByRole('navigation', { name: 'KARAYS menüsü' }).getByRole('link', { name: 'Paketler', exact: true }).click();
  await expect(page.locator('#paketler')).toBeInViewport();
  await expect.poll(() => page.evaluate(() => location.pathname + location.hash)).toBe('/#paketler');
  expect(await page.evaluate(() => (window as unknown as { __ayniSayfa?: number }).__ayniSayfa)).toBe(1);
  await expect(page.locator('#paketler')).toBeFocused();
  // Sayfa içi eylem de yeniden yükleme yapmaz
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole('link', { name: 'Nasıl çalıştığını gör' }).click();
  await expect(page.locator('#yolculuk')).toBeInViewport();
  expect(await page.evaluate(() => location.pathname)).toBe('/');
  expect(await page.evaluate(() => (window as unknown as { __ayniSayfa?: number }).__ayniSayfa)).toBe(1);
  // Yasal sayfa ayrı sayfadır: oradan menü bağlantısı tam gezinmeyle tanıtım sayfasına döner
  await page.goto(`${ORIGIN}/karay/yasal/kvkk`);
  await page.getByRole('navigation', { name: 'KARAYS menüsü' }).getByRole('link', { name: 'SSS', exact: true }).click();
  await expect(page).toHaveURL(/\/karay#sss$/);
  await expect(page.locator('#sss')).toBeAttached();
  // Bütün beklentiler bitti: süren istekler kapanışta hata vermesin diye taklit yönlendirme önce kapatılır
  await ctx.unrouteAll({ behavior: 'ignoreErrors' });
  await ctx.close();
});
