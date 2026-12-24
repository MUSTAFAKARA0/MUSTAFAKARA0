import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * İngilizce ofis sitesi (/en). Geçici bir ofis kurar, sonunda siler; yalnızca yerel DB.
 *
 *  EN-01  Varsayılan kapalı: /en 404, dil seçici ve hreflang yok
 *  EN-02  Sahip "İngilizce siteyi aç"ı taslağa kaydeder: canlı site değişmez. Yayınlayınca /en açılır
 *  EN-03  Dil seçici aynı sayfada kalır; çevrilmemiş ilan Türkçe metniyle ve noindex, follow ile görünür
 *  EN-04  Panelde yazılan İngilizce ilan metni /en'de görünür, sayfa dizine açılır, site haritasında iki dil bağlanır; silinince geri döner
 *  EN-05  Telefonda (360 px) İngilizce sayfalar yana taşmaz; menünün ilk öğesi dil seçicidir
 *  EN-06  Kapatılıp yayınlanınca /en yeniden 404
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';

test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const PORT = new URL(baseURL).port || '80';
const HOST = `en-${RUN}.e2e.test`;
const SITE = `http://${HOST}:${PORT}`;
const EMAIL = `en-${RUN}@example.test`;
const PASSWORD = `En-${randomBytes(6).toString('hex')}-9q`;
const TR_BASLIK = 'Güneş gören satılık örnek daire';
const EN_BASLIK = 'Sunny sample apartment for sale';
const EN_METIN = 'A fictional two-bedroom apartment written in English for this test.';

test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined, args: [`--host-resolver-rules=MAP ${HOST} 127.0.0.1`, `--unsafely-treat-insecure-origin-as-secure=${SITE}`] } });

const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const S = { org: '', user: '', ilan: '', slug: '', ceviri: false };

test.beforeAll(async () => {
  const org = await service!.from('organizations').insert({ slug: `en-${RUN}`, name: `Dil Ofisi ${RUN}`, reference_prefix: await freePrefix(service!, 'E'), status: 'active' }).select('id').single();
  if (org.error) throw org.error;
  S.org = org.data.id;
  await service!.from('organization_settings').insert({ organization_id: S.org, display_name: `Dil Ofisi ${RUN}`, address_city: 'Ankara', address_district: 'Etimesgut', service_area: 'Etimesgut ve çevresinde', phone: '+903120000000' });
  await service!.from('subscriptions').insert({ organization_id: S.org, plan_id: 'kurumsal', status: 'active' });
  await service!.from('organization_domains').insert({ organization_id: S.org, hostname: HOST, is_primary: true, verified_at: new Date().toISOString(), status: 'active', activated_at: new Date().toISOString() });
  const u = await service!.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'Dil Sahip' } });
  if (u.error) throw u.error;
  S.user = u.data.user.id;
  await service!.from('organization_members').insert({ organization_id: S.org, user_id: S.user, role: 'owner', status: 'active' });
  const tip = (await service!.from('property_types').select('id, category').eq('slug', 'daire').single()).data!;
  const ilce = (await service!.from('districts').select('id, city_id').eq('slug', 'etimesgut').single()).data!;
  const ilan = await service!
    .from('properties')
    .insert({ organization_id: S.org, title: TR_BASLIK, description: 'Bu ilan yalnız test için yazılmış kurgusal bir metindir; gerçek değildir.', property_type_id: tip.id, category: tip.category, listing_type: 'sale', price: 4500000, city_id: ilce.city_id, district_id: ilce.id, gross_m2: 120, room_count: 3, living_room_count: 1, status: 'published', published_at: new Date().toISOString() })
    .select('id, slug')
    .single();
  if (ilan.error) throw ilan.error;
  S.ilan = ilan.data.id;
  S.slug = ilan.data.slug;
  // Çeviri tablosu bekleyen geçişle gelir; uygulanmamış veritabanında EN-04 yalnız "alan görünmez"i denetler
  S.ceviri = !(await service!.from('content_translations').select('id').limit(1)).error;
});

test.afterAll(async () => {
  if (!service) return;
  if (S.org) await service.from('organizations').delete().eq('id', S.org);
  if (S.user) await service.auth.admin.deleteUser(S.user);
});

async function login(page: Page) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(EMAIL);
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).not.toHaveURL(/\/giris/);
}
async function anahtar(page: Page) {
  await page.goto('/admin/site/header');
  await page.getByRole('switch', { name: 'İngilizce siteyi aç' }).click();
  await page.getByRole('button', { name: 'Taslağa kaydet' }).click();
  await expect(page.getByText('Taslağa kaydedildi', { exact: false }).first()).toBeVisible();
}
async function yayinla(page: Page) {
  await page.goto('/admin/site');
  await page.getByRole('button', { name: 'Değişiklikleri yayınla' }).click();
  await page.getByRole('button', { name: 'Yayınla', exact: true }).click();
  await expect(page.getByText(/Yayınlandı \(sürüm \d+\)/)).toBeVisible();
}
/** Yanıt gövdesi: istek yerel sunucuya, ofisin alan adıyla gider */
const al = (request: APIRequestContext, yol: string) => request.get(`${baseURL}${yol}`, { headers: { host: HOST } });
const robots = (html: string) => /<meta name="robots" content="([^"]*)"/.exec(html)?.[1] ?? null;

test('EN-01: varsayılan kapalı', async ({ page, request }) => {
  for (const yol of ['/en', '/en/satilik', `/en/ilan/${S.slug}`]) expect((await al(request, yol)).status(), yol).toBe(404);
  await page.goto(`${SITE}/`);
  await expect(page.getByRole('navigation', { name: 'Dil seçimi' })).toHaveCount(0);
  await expect(page.locator('link[rel=alternate][hreflang]')).toHaveCount(0);
});

test('EN-02: anahtar taslakta kalır, yayınlayınca /en açılır', async ({ page, request }) => {
  test.setTimeout(120_000);
  await login(page);
  await anahtar(page);
  expect((await al(request, '/en')).status()).toBe(404);
  await yayinla(page);
  await expect.poll(async () => (await al(request, '/en')).status()).toBe(200);
  await page.goto(`${SITE}/en`);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('navigation', { name: 'Main menu' }).getByRole('link', { name: 'For sale' })).toBeVisible();
  // Ofisin serbest yazdığı hizmet bölgesi İngilizce cümleye karışmaz
  await expect(page.locator('body')).not.toContainText('çevresinde');
});

test('EN-03: dil seçici aynı sayfada kalır; çevrilmemiş ilan işaretli Türkçe metinle görünür', async ({ page, request }) => {
  await page.goto(`${SITE}/ilan/${S.slug}`, { waitUntil: 'networkidle' });
  await page.getByRole('navigation', { name: 'Dil seçimi' }).filter({ visible: true }).getByRole('link', { name: 'EN' }).click();
  await expect(page).toHaveURL(`${SITE}/en/ilan/${S.slug}`);
  await expect(page.getByRole('heading', { level: 1, name: TR_BASLIK })).toHaveAttribute('lang', 'tr');
  await expect(page.getByText('The description of this listing is in Turkish.')).toBeVisible();
  const html = await (await al(request, `/en/ilan/${S.slug}`)).text();
  expect(html).not.toMatch(/hrefLang="x-default"/i);
  expect(robots(html)).toMatch(/^noindex/);
});

test('EN-04: ilanın İngilizcesi panelde yazılır, sitede görünür, silinince Türkçeye döner', async ({ page, request }) => {
  test.setTimeout(150_000);
  await login(page);
  await page.goto(`/admin/ilanlar/${S.ilan}`);
  const bolum = page.locator('#ingilizce');
  if (!S.ceviri) {
    await expect(bolum).toHaveCount(0);
    return;
  }
  await bolum.getByLabel('İngilizce başlık').fill(EN_BASLIK);
  await bolum.getByRole('button', { name: 'İngilizceyi kaydet' }).click();
  await expect(bolum.getByText('İngilizce açıklama en az 20 karakter olmalıdır.')).toBeVisible();
  await bolum.getByLabel('İngilizce açıklama').fill(EN_METIN);
  await bolum.getByRole('button', { name: 'İngilizceyi kaydet' }).click();
  await expect(page.getByText('İngilizce metin kaydedildi.')).toBeVisible();

  const v = await page.context().newPage();
  await expect.poll(async () => (await (await al(request, `/en/ilan/${S.slug}`)).text()).includes(EN_BASLIK)).toBe(true);
  await v.goto(`${SITE}/en/ilan/${S.slug}`);
  await expect(v.getByRole('heading', { level: 1, name: EN_BASLIK })).not.toHaveAttribute('lang');
  await expect(v.getByText(EN_METIN).first()).toBeVisible();
  await expect(v.getByText('The description of this listing is in Turkish.')).toHaveCount(0);
  await v.goto(`${SITE}/en/satilik`);
  await expect(v.getByRole('link', { name: EN_BASLIK }).first()).toBeVisible();
  // Türkçe sayfa kendi metninde kalır; iki sayfa birbirini gösterir
  const [tr, en, harita] = await Promise.all([`/ilan/${S.slug}`, `/en/ilan/${S.slug}`, '/sitemap.xml'].map(async (y) => (await al(request, y)).text()));
  expect(tr).toContain(TR_BASLIK);
  expect(tr).not.toContain(EN_BASLIK);
  if (!/noindex/.test(robots(await (await al(request, '/')).text()) ?? '')) {
    for (const h of [tr, en]) expect(h).toMatch(/hrefLang="x-default"/i);
    expect(robots(en)).toBeNull();
    expect(harita).toContain(`/en/ilan/${S.slug}</loc>`);
  }

  await page.reload();
  await bolum.getByLabel('İngilizce başlık').fill('');
  await bolum.getByLabel('İngilizce açıklama').fill('');
  await bolum.getByRole('button', { name: 'İngilizceyi kaydet' }).click();
  await expect(page.getByText('İngilizce metin kaldırıldı.')).toBeVisible();
  await expect.poll(async () => (await (await al(request, `/en/ilan/${S.slug}`)).text()).includes(EN_BASLIK)).toBe(false);
});

test('EN-05: 360 px', async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
  const p = await c.newPage();
  for (const yol of ['/en', '/en/satilik', `/en/ilan/${S.slug}`, '/en/iletisim', '/en/degerleme', '/en/hakkimizda']) {
    expect((await p.goto(`${SITE}${yol}`, { waitUntil: 'networkidle' }))!.status(), yol).toBe(200);
    expect(await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), yol).toBeLessThanOrEqual(0);
  }
  await p.getByRole('button', { name: 'Open menu' }).click();
  await expect(p.getByRole('dialog').getByRole('navigation').first()).toHaveAttribute('aria-label', 'Language');
  await c.close();
});

test('EN-06: kapatılıp yayınlanınca /en yeniden 404', async ({ page, request }) => {
  test.setTimeout(120_000);
  await login(page);
  await anahtar(page);
  await yayinla(page);
  await expect.poll(async () => (await al(request, '/en')).status()).toBe(404);
  await page.goto(`${SITE}/`);
  await expect(page.getByRole('navigation', { name: 'Dil seçimi' })).toHaveCount(0);
});
