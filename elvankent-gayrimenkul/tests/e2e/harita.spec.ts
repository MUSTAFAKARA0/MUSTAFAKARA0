import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { compileManifest } from '../../src/site-factory/manifest';
import { parseSiteConfig } from '../../src/site-config/schema';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * Harita ekranları. Döşemeler testte üretilir (dış ağ gerekmez); döşeme hatası da aynı yolla denenir.
 *
 *  HR-01  Noktası hiç girilmemiş ilanda konum bölümü: ilçe merkezi, dürüst yazı, künye, ilçedeki ilanlar; dış bağlantıda koordinat yok
 *  HR-02  Döşeme gelmezse: açık uyarı, bölge adı ve daire kalır; uyarı düğmelerin altında kalmaz (telefon ve masaüstü)
 *  HR-03  Tam ekran harita klavyeyle: açılır, odak içeride döner, Esc kapatır, odak düğmeye döner
 *  HR-04  Öteki ilanlar: soluk fiyat iğnesi, aç / kapa, küçük kart; Esc yalnız kartı kapatır
 *  HR-05  Sonuç haritası: aynı noktadaki üç ilan tek küme, tıklayınca liste, oklarla gezilir; listede üstüne gelinen ilanın kümesi vurgulanır
 *  HR-06  Panel önizlemesi seçime göre anında değişir; "Sadece mahalle"de gerçek nokta önizlemeye girmez; ilçe merkezine dönmek noktayı değiştirmez
 *  HR-08  Sonuç haritasında hiçbir ölçekte iki işaret üst üste binmez (ekrandaki gerçek genişlikle)
 *  HR-09  İlan sayfasında öteki ilan etiketleri bölge adının, kendi iğnenin, kutunun ve düğmelerin altında kalmaz; uzak ilanlar "Bu çevrede"
 *  HR-10  Harita kodu inmezse sayfa ayakta kalır: uyarı ve çalışan "yeniden dene"; başka yoldan toparlanınca da uyarı kalmaz
 *  HR-12  Etikete yer yoksa ilan kaybolmaz: basılabilir, adı okunan küçük nokta kalır
 *  HR-11  Salt okunur panelde noktasız ilan iğne göstermez
 *  HR-07  Gizlilik: gerçek nokta ziyaretçiye giden hiçbir yanıtta (HTML, veri, döşeme adresi) yok
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const PORT = new URL(baseURL).port || '80';

test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey || !dbUrl, 'Supabase anahtarları ya da DB_URL tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');
test.skip(!!dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl), 'DB_URL yerel değil');

const RUN = randomBytes(3).toString('hex');
const HOST = { std: `hr-${RUN}.e2e.test`, map: `hrm-${RUN}.e2e.test`, sik: `hrs-${RUN}.e2e.test`, dar: `hrd-${RUN}.e2e.test` };
const PASSWORD = `Hr-${randomBytes(6).toString('hex')}-7c`;
const EMAIL = `hr-${RUN}@example.test`;
const VIEWER = `hrv-${RUN}@example.test`;
test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined, args: [`--host-resolver-rules=MAP *-${RUN}.e2e.test 127.0.0.1`] } });

const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const psql = (sql: string) => execFileSync('psql', [dbUrl!, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' }).trim();
function ok<T>(r: { data: T; error: unknown }): NonNullable<T> {
  if (r.error) throw r.error;
  return r.data as NonNullable<T>;
}
/** Gerçek nokta: yalnız panelde görülebilir. Ondalıkları başka hiçbir yerde geçmez */
const SECRET = { latitude: 39.953719, longitude: 32.617283 };
const SECRET_RE = /39\.95371|32\.61728/;
const S: { orgs: string[]; user?: string; district?: { id: number; city: number; lat: number; lng: number }; slug: Record<string, string>; id: Record<string, string>; viewer?: string } = { orgs: [], slug: {}, id: {} };

/** 1×1 açık gri PNG: harita görüntüsünün yerine geçer */
const TILE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN89ez/fwAJZAPkYrG4pQAAAABJRU5ErkJggg==', 'base64');
const tiles = (page: Page, works: boolean) => page.route('**/api/tiles/**', (r) => (works ? r.fulfill({ contentType: 'image/png', body: TILE }) : r.fulfill({ status: 504 })));

async function office(key: keyof typeof HOST, family?: string): Promise<string> {
  const db = service!;
  const now = new Date().toISOString();
  const org = ok(await db.from('organizations').insert({ slug: `hr${key}-${RUN}`, name: `Harita ${key} ${RUN}`, reference_prefix: await freePrefix(db, 'H'), status: 'active' }).select('id').single()).id as string;
  S.orgs.push(org);
  ok(await db.from('organization_settings').insert({ organization_id: org, display_name: `Harita Ofisi ${key}`, address_city: 'Ankara', service_area: 'Ankara' }).select('organization_id'));
  ok(await db.from('subscriptions').insert({ organization_id: org, plan_id: 'kurumsal', status: 'active' }).select('id'));
  ok(await db.from('organization_domains').insert({ organization_id: org, hostname: HOST[key], is_primary: true, verified_at: now, status: 'active', activated_at: now }).select('id'));
  if (family) {
    const design = compileManifest({ siteType: 'real-estate-office', designFamily: family, variants: {} }, parseSiteConfig({})).design;
    ok(await db.from('site_configs').upsert({ organization_id: org, published: design, draft: design, published_version: 1 }).select('organization_id'));
  }
  return org;
}

async function listing(org: string, key: string, price: number, at?: { latitude: number; longitude: number; precision: 'exact' | 'approximate' | 'neighborhood' }) {
  const db = service!;
  const type = ok(await db.from('property_types').select('id').eq('slug', 'daire').single()).id as number;
  const p = ok(
    await db
      .from('properties')
      .insert({
        organization_id: org, title: `Harita ilanı ${key} ${RUN}`, description: 'Yalnız otomatik harita testi için oluşturulan sentetik ilandır; test sonunda silinir.', listing_type: 'sale', category: 'konut',
        property_type_id: type, city_id: S.district!.city, district_id: S.district!.id, price, currency: 'TRY', gross_m2: 100, net_m2: 85, status: 'draft', slug: '', reference_no: '', views: ['park'],
      })
      .select('id')
      .single(),
  );
  ok(await db.from('media_assets').insert({ organization_id: org, property_id: p.id, kind: 'property_photo', status: 'ready', public_base: '/demo/living-room', variant_widths: [320, 640, 960, 1440, 1920], width: 1920, height: 1280, sort_order: 0, is_cover: true }).select('id'));
  if (at) ok(await db.from('property_locations').upsert({ property_id: p.id, organization_id: org, ...at }).select('property_id'));
  ok(await db.from('properties').update({ status: 'published' }).eq('id', p.id).select('id'));
  S.id[key] = p.id as string;
  S.slug[key] = ok(await db.from('properties').select('slug').eq('id', p.id).single()).slug as string;
}

test.beforeAll(async () => {
  test.setTimeout(120_000);
  const [id, city, lat, lng] = psql("select d.id, d.city_id, d.latitude, d.longitude from public.districts d join public.cities c on c.id = d.city_id where c.slug = 'ankara' and d.slug = 'etimesgut'").split('|').map(Number);
  S.district = { id: id!, city: city!, lat: lat!, lng: lng! };
  const std = await office('std');
  await listing(std, 'noktasiz', 3_000_000);
  await listing(std, 'yaklasik', 4_000_000, { ...SECRET, precision: 'approximate' });
  await listing(std, 'kesin', 5_000_000, { latitude: 39.9601, longitude: 32.6402, precision: 'exact' });
  const map = await office('map', 'map-first');
  const same = { latitude: 39.9471, longitude: 32.6312, precision: 'exact' } as const;
  await listing(map, 'ayni1', 5_150_000, same);
  await listing(map, 'ayni2', 4_200_000, same);
  await listing(map, 'ayni3', 7_900_000, same);
  await listing(map, 'uzak', 6_000_000, { latitude: 39.9791, longitude: 32.5852, precision: 'exact' });
  await listing(map, 'gizli', 8_000_000, { ...SECRET, precision: 'neighborhood' });
  // Birbirine yakın, fiyat yazısı uzun ilanlar
  const sik = await office('sik', 'map-first');
  for (let i = 0; i < 11; i++) await listing(sik, `sik${i}`, 18_500_000 + i * 100_000, { latitude: 39.94 + (i % 3) * 0.0042, longitude: 32.6 + i * 0.0047, precision: 'exact' });
  await listing(sik, 'yani', 9_000_000, { latitude: 39.94, longitude: 32.6, precision: 'exact' });
  // Birbirine değmeyen ama küçük haritada hepsine yer olmayan ilanlar: 3 sütun, 4 satır; ortadaki kendi ilan
  const dar = await office('dar', 'map-first');
  for (let i = 0; i < 12; i++) await listing(dar, `dar${i}`, 18_500_000 + i * 100_000, { latitude: 39.95 + (Math.floor(i / 3) - 1) * 0.0013, longitude: 32.64 + ((i % 3) - 1) * 0.0036, precision: 'exact' });
  const v = await service!.auth.admin.createUser({ email: VIEWER, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'Harita İzleyen' } });
  if (v.error) throw v.error;
  S.viewer = v.data.user.id;
  ok(await service!.from('organization_members').insert({ organization_id: std, user_id: S.viewer, role: 'viewer', status: 'active' }).select('organization_id'));
  const u = await service!.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'Harita Deneme' } });
  if (u.error) throw u.error;
  S.user = u.data.user.id;
  ok(await service!.from('organization_members').insert({ organization_id: std, user_id: S.user, role: 'owner', status: 'active' }).select('organization_id'));
});

test.afterAll(async () => {
  if (!service) return;
  for (const id of S.orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of [S.user, S.viewer]) if (id) await service.auth.admin.deleteUser(id);
});

const site = (key: keyof typeof HOST, path: string) => `http://${HOST[key]}:${PORT}${path}`;
async function openMap(page: Page, listingKey: string, key: keyof typeof HOST = 'std') {
  await page.goto(site(key, `/ilan/${S.slug[listingKey]}`));
  await page.locator('#konum').scrollIntoViewIfNeeded();
  const map = page.getByRole('application', { name: /konumu$/ });
  await expect(map).toBeVisible();
  return map;
}
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

async function login(page: Page, email: string) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(email);
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/admin\/bugun(\?|$)/);
}
/** Haritada ekranda görünen işaret yazılarının ve verilen engellerin üst üste binen çiftleri */
const overlaps = (page: Page, labels: string, obstacles = '') =>
  page.evaluate(
    ([l, o]) => {
      const seen = (sel: string) => (sel ? [...document.querySelectorAll<HTMLElement>(sel)] : []).filter((e) => getComputedStyle(e.closest('.leaflet-marker-icon') ?? e).opacity !== '0').map((e) => ({ t: e.textContent?.trim() || e.className.toString().slice(0, 30), r: e.getBoundingClientRect() }));
      const a = seen(l!);
      const all = [...a, ...seen(o!)];
      return a.flatMap((x, i) => all.slice(i + 1).filter((y) => Math.min(x.r.right, y.r.right) - Math.max(x.r.left, y.r.left) > 0.5 && Math.min(x.r.bottom, y.r.bottom) - Math.max(x.r.top, y.r.top) > 0.5).map((y) => `${x.t} ~ ${y.t}`));
    },
    [labels, obstacles],
  );

test('HR-01 noktası girilmemiş ilanda konum bölümü dolu ve dürüst', async ({ page }) => {
  await tiles(page, true);
  const map = await openMap(page, 'noktasiz');
  const section = page.locator('section', { has: page.locator('h2#konum') });
  await expect(map.locator('path.km-area')).toHaveCount(1);
  await expect(map.locator('.km-pin')).toHaveCount(0);
  await expect(map.locator('.km-label')).toHaveText('Etimesgut ilçe merkezi');
  await expect(section.getByRole('heading', { name: 'Bu konum hakkında' })).toBeVisible();
  await expect(section.getByText('Yaklaşık: ilçe merkezi')).toBeVisible();
  await expect(section.getByText(/ilanın yeri değildir/)).toBeVisible();
  await expect(section.getByRole('heading', { name: 'Manzara' })).toBeVisible();
  for (const link of await section.getByRole('link').filter({ hasNotText: /Leaflet|OpenStreetMap/ }).all()) {
    const size = (await link.boundingBox())!;
    expect(Math.min(size.width, size.height), await link.innerText()).toBeGreaterThanOrEqual(44);
  }
  // Girilmemiş bilgi satır üretmez
  await expect(section.getByRole('heading', { name: 'Ulaşım' })).toHaveCount(0);
  await expect(section.getByText('Durağa mesafe')).toHaveCount(0);
  await expect(section.getByRole('link', { name: 'Bu ilçedeki 3 ilan' })).toHaveAttribute('href', '/ankara-etimesgut');
  const external = section.getByRole('link', { name: /Google Haritalar'da ilçeyi ara/ });
  await expect(external).toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=Etimesgut%2C%20Ankara');
  await expect(external).toHaveAttribute('target', '_blank');
  await expect(external).toHaveAttribute('rel', /noopener/);
  // Arama motoru verisine yedek nokta yazılmaz
  expect(await page.locator('script[type="application/ld+json"]').allTextContents()).not.toEqual(expect.arrayContaining([expect.stringContaining('GeoCoordinates')]));
});

for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  test(`HR-02 döşeme gelmezse açık uyarı, daire ve bölge adı; düğmelerle çakışmaz (${w} px)`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await tiles(page, false);
    const map = await openMap(page, 'noktasiz');
    const note = page.getByRole('status').filter({ hasText: 'Harita görüntüsü yüklenemedi' });
    await expect(note).toBeVisible();
    await expect(map.locator('path.km-area')).toHaveCount(1);
    await expect(map.locator('.km-label')).toBeVisible();
    const a = (await note.boundingBox())!;
    const buttons = page.getByRole('group', { name: 'Harita düğmeleri' });
    const b = (await buttons.boundingBox())!;
    expect(a.x + a.width <= b.x || a.y >= b.y + b.height || a.y + a.height <= b.y, 'uyarı düğmelerin altında').toBe(true);
    for (const button of await buttons.getByRole('button').all()) {
      const box = (await button.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    }
    await noOverflow(page);
    // Döşemeler geri gelince uyarı kalkar
    await page.unroute('**/api/tiles/**');
    await tiles(page, true);
    await page.getByRole('button', { name: 'Haritayı yeniden yükle' }).click();
    await expect(note).toHaveCount(0);
  });
}

test('HR-03 tam ekran harita klavyeyle açılır ve kapanır', async ({ page }) => {
  await tiles(page, true);
  await openMap(page, 'yaklasik');
  const open = page.getByRole('button', { name: 'Büyük haritayı aç' });
  await open.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('application', { name: /büyük harita$/ })).toBeVisible();
  await expect(dialog.getByText(/^Yaklaşık konum\. /)).toBeVisible();
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press('Tab');
    expect(await dialog.evaluate((d) => d.contains(document.activeElement)), `${i + 1}. Tab`).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
});

test('HR-04 öteki ilanlar: soluk iğne, aç / kapa, küçük kart', async ({ page }) => {
  await tiles(page, true);
  const map = await openMap(page, 'yaklasik');
  const pins = map.locator('.km-near');
  await expect(pins).toHaveCount(1);
  const toggle = page.getByRole('button', { name: /^Öteki ilanlar \(\d\)$/ });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await toggle.click();
  await expect(pins).toHaveCount(0);
  await toggle.click();
  const pin = map.getByRole('button', { name: /^Harita ilanı kesin/ });
  await pin.focus();
  await page.keyboard.press('Enter');
  const card = page.getByRole('dialog', { name: 'Seçilen ilan' });
  await expect(card.getByRole('link')).toBeFocused();
  await expect(card).toContainText('₺5.000.000');
  await expect(card.getByRole('link')).toHaveAttribute('href', `/ilan/${S.slug.kesin}`);
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await expect(pin).toBeFocused();
});

test('HR-05 sonuç haritası: aynı noktadaki üç ilan tek kümede', async ({ page }) => {
  await tiles(page, true);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(site('map', '/ilanlar'));
  const map = page.getByRole('application', { name: 'İlanların haritası' });
  const cluster = map.getByRole('button', { name: "3 ilan · 4,2 M ₺'den" });
  await expect(cluster).toBeVisible();
  // Toplu etiket noktanın üstünde boşluk bırakır: haritanın kendi yer adı altından okunur; tek ilanın etiketi noktasındadır
  const gap = (name: RegExp | string) => map.getByRole('button', { name }).evaluate((e: HTMLElement) => {
    const point = new DOMMatrix(getComputedStyle(e).transform).f + e.offsetParent!.getBoundingClientRect().top;
    return Math.round(point - e.getBoundingClientRect().bottom);
  });
  expect(await gap("3 ilan · 4,2 M ₺'den")).toBe(8);
  expect(await gap(/^Harita ilanı uzak/)).toBe(0);
  // Nokta girilmemiş ya da gizli ilan da haritadadır; "haritada yok" yazmaz
  await expect(page.getByText('· haritada yok')).toHaveCount(0);
  const list = page.getByRole('list', { name: 'Sonuçlar' });
  await list.getByRole('heading', { name: `Harita ilanı ayni2 ${RUN}` }).hover();
  await expect(map.locator('.km-cluster-active')).toHaveCount(1);
  await list.getByRole('heading', { name: `Harita ilanı uzak ${RUN}` }).hover();
  await expect(map.locator('.km-cluster-active')).toHaveCount(0);
  await expect(map.locator('.kp-pin-active')).toHaveCount(1);
  await cluster.focus();
  await page.keyboard.press('Enter');
  const picker = page.getByRole('dialog', { name: 'Bu noktada 3 ilan' });
  const links = picker.getByRole('link');
  await expect(links).toHaveCount(3);
  await expect(links.nth(0)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(links.nth(1)).toBeFocused();
  await expect(picker).toContainText('₺4.200.000');
  await page.keyboard.press('Escape');
  await expect(picker).toHaveCount(0);
  await expect(cluster).toBeFocused();
});

test('HR-06 panel: "Ziyaretçi böyle görecek" seçime göre anında değişir', async ({ page }) => {
  await tiles(page, true);
  await login(page, EMAIL);
  await page.goto(`/admin/ilanlar/${S.id.yaklasik}?adim=konum`);
  const preview = page.getByRole('region', { name: 'Ziyaretçi böyle görecek' });
  await preview.scrollIntoViewIfNeeded();
  await expect(preview).toContainText('Yaklaşık konum');
  await expect(preview.locator('path.km-area')).toHaveCount(1);
  await page.getByRole('button', { name: /^Tam konum/ }).click();
  await expect(preview).toContainText('Kesin konum');
  await expect(preview.locator('.km-pin')).toHaveCount(1);
  await expect(preview.locator('path.km-area')).toHaveCount(0);
  const requests: string[] = [];
  await page.getByRole('button', { name: /^Sadece mahalle/ }).click();
  await expect(preview).toContainText('Yaklaşık: ilçe merkezi');
  await expect(preview.getByRole('img', { name: /Etimesgut ilçe merkezi/ })).toBeVisible();
  // İlçe merkezine dönmek yalnız görünümü kaydırır; kayıtlı nokta aynıdır
  const saved = () => psql(`select concat_ws('|', latitude, longitude) from public.property_locations where property_id = '${S.id.yaklasik}'`);
  const before = saved();
  page.on('request', (r) => r.method() === 'POST' && requests.push(r.url()));
  await page.waitForTimeout(2500);
  requests.length = 0;
  await page.getByRole('button', { name: 'İlçe merkezine dön' }).click();
  await page.waitForTimeout(2500);
  expect(requests.filter((u) => u.includes('/admin/ilanlar/'))).toEqual([]);
  expect(saved()).toBe(before);
  await page.getByRole('button', { name: /^Yaklaşık konum/ }).click();
  await expect.poll(() => psql(`select location_precision from public.properties where id = '${S.id.yaklasik}'`), { timeout: 15_000 }).toBe('approximate');
  await page.getByRole('button', { name: 'Noktayı kaldır' }).click();
  await expect(page.getByText(/^Henüz nokta seçilmedi\. Sitede Etimesgut ilçe merkezi/)).toBeVisible();
  await expect(preview).toContainText('Yaklaşık: ilçe merkezi');
});

/** Öteki ilanların görünümdeki noktaları: `lost` ekranda izi olmayan ya da başka bir şeyin örttüğü işaretler */
const nearbyInView = (page: Page) =>
  page.evaluate(() => {
    const box = document.querySelector('[role="application"]')!.getBoundingClientRect();
    const pane = document.querySelector('.leaflet-map-pane')!.getBoundingClientRect();
    const lost: string[] = [];
    let count = 0;
    let dots = 0;
    for (const icon of document.querySelectorAll<HTMLElement>('.km-near-icon')) {
      const at = new DOMMatrix(icon.style.transform);
      const [x, y] = [pane.left + at.m41, pane.top + at.m42];
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) continue;
      count += 1;
      const mark = icon.querySelector('.km-near')!.getBoundingClientRect();
      if (icon.classList.contains('km-near-dot')) dots += 1;
      const top = document.elementFromPoint(mark.left + mark.width / 2, mark.top + mark.height / 2);
      if (getComputedStyle(icon).opacity !== '1' || mark.width < 8 || !top || !icon.contains(top)) lost.push(icon.getAttribute('aria-label') ?? '?');
    }
    return { count, dots, lost };
  });

test('HR-08 sonuç haritasında hiçbir ölçekte iki işaret üst üste binmez', async ({ page }) => {
  await tiles(page, true);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(site('sik', '/ilanlar'));
    if (width < 1024) await page.getByRole('radio', { name: /Harita/ }).click();
    const map = page.getByRole('application', { name: 'İlanların haritası' });
    await expect(map.locator('.km-price').first()).toBeVisible();
    let clusters = 0;
    for (const step of ['', 'Uzaklaştır', 'Uzaklaştır', 'Yakınlaştır', 'Yakınlaştır', 'Yakınlaştır']) {
      if (step) await page.getByRole('button', { name: step }).click();
      await page.waitForTimeout(450);
      clusters += await map.locator('.km-cluster').count();
      expect(await overlaps(page, '.km-price'), `${width} px, ${step || 'ilk ölçek'}`).toEqual([]);
    }
    expect(clusters).toBeGreaterThan(0);
  }
});

test('HR-09 öteki ilan etiketleri hiçbir şeyin altında kalmaz; uzak ilanlar için "Bu çevrede"', async ({ page }) => {
  await tiles(page, true);
  const ui = '.km-label, .km-pin, [data-map-ui]';
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    // sik0 ile "yani" aynı noktada: öteki ilan kendi iğnenin altında kalmaz
    const map = await openMap(page, 'sik0', 'sik');
    const own = map.getByRole('button', { name: /^Harita ilanı yani/ });
    await expect(own).toBeVisible();
    await map.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const first = await nearbyInView(page);
    expect(first.count).toBeGreaterThan(1);
    expect(first.lost, `${width} px: görünümde olup görünmeyen öteki ilan`).toEqual([]);
    for (const step of ['', 'Uzaklaştır', 'Uzaklaştır', 'Uzaklaştır', 'Yakınlaştır', 'Konuma dön']) {
      if (step) await page.getByRole('button', { name: step }).click();
      await page.waitForTimeout(450);
      expect(await overlaps(page, '.km-near-icon', ui), `${width} px, ${step || 'ilk ölçek'}`).toEqual([]);
    }
    await expect(own).toHaveCSS('opacity', '1');
    // Kaydırınca da
    await map.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(700);
    expect(await overlaps(page, '.km-near-icon', ui), `${width} px, kaydırınca`).toEqual([]);
  }
  // Görünüm dışındaki ilan klavyeyle gelince harita ona kayar; etiketi görünür ve örtülmez
  const away = page.locator('.km-near-off').last();
  const name = (await away.getAttribute('aria-label'))!;
  await away.evaluate((e: HTMLElement) => e.focus());
  await page.waitForTimeout(700);
  await expect(page.getByRole('button', { name })).toHaveCSS('opacity', '1');
  expect((await nearbyInView(page)).lost).toEqual([]);
  expect(await overlaps(page, '.km-near-icon', ui)).toEqual([]);
  for (let i = 0; i < 3; i++) {
    await page.getByRole('button', { name: 'Uzaklaştır' }).click();
    await page.waitForTimeout(450);
  }
  await page.getByRole('button', { name: /^Öteki \d+ ilan$/ }).first().click();
  await expect(page.getByRole('dialog', { name: /^Bu çevrede \d+ ilan$/ })).toBeVisible();
});

test('HR-12 etikete yer yoksa ilan basılabilir noktaya döner, kaybolmaz', async ({ page }) => {
  await tiles(page, false);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(site('dar', `/ilan/${S.slug.dar4}`));
  // Alçak harita: düğmeler ve uyarı yerin çoğunu tutar
  await page.locator('.kp-detail-mapbox').evaluate((e: HTMLElement) => e.style.setProperty('height', '300px', 'important'));
  const map = page.getByRole('application', { name: /konumu$/ });
  await expect(map).toBeVisible();
  await map.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
  let dots = 0;
  for (const step of ['', 'Uzaklaştır', 'Uzaklaştır']) {
    if (step) await page.getByRole('button', { name: step }).click();
    await page.waitForTimeout(450);
    const seen = await nearbyInView(page);
    expect(seen.lost, step).toEqual([]);
    expect(await overlaps(page, '.km-near-icon', '.km-label, .km-pin, [data-map-ui]'), step).toEqual([]);
    if (!seen.dots || dots) continue;
    dots = seen.dots;
    const dot = page.locator('.km-near-dot').first();
    await expect(dot).toHaveAttribute('aria-label', /ilan/);
    const size = (await dot.boundingBox())!;
    expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(24);
    // Yaklaşık konum noktada da kesikli çizgiyle ayrılır
    const ring = (approximate: boolean) => dot.locator('.km-near').evaluate((e, on) => {
      const had = e.classList.toggle('km-near-approx', on);
      const style = getComputedStyle(e, '::after').borderTopStyle;
      if (had) e.classList.remove('km-near-approx');
      return style;
    }, approximate);
    expect([await ring(false), await ring(true)]).toEqual(['solid', 'dashed']);
    await dot.click();
    await expect(page.locator('[data-map-peek]')).toBeVisible();
    await page.keyboard.press('Escape');
  }
  expect(dots, 'dar haritada nokta oluşmadı: test bir şey sınamıyor').toBeGreaterThan(0);
});

for (const part of ['harita bileşeni', 'Leaflet'] as const) {
  test(`HR-10 ${part} inmezse sayfa ayakta, uyarı var, yeniden dene çalışır`, async ({ page }) => {
    await tiles(page, true);
    const chunks = '**/_next/static/chunks/**';
    const block = () =>
      page.route(chunks, async (r) => {
        if (part !== 'Leaflet') return r.abort();
        const res = await fetch(r.request().url().replace(/\/\/[^/]+/, `//127.0.0.1:${PORT}`));
        const body = await res.text();
        return body.includes('_leaflet_id') ? r.abort() : r.fulfill({ body, contentType: res.headers.get('content-type') ?? undefined });
      });
    for (const [open, name] of [
      [() => page.locator('#konum').scrollIntoViewIfNeeded(), /konumu$/],
      [() => page.getByRole('radio', { name: /Harita/ }).click(), 'İlanların haritası'],
    ] as const) {
      const results = typeof name === 'string';
      await page.setViewportSize({ width: 390, height: 600 });
      await page.goto(results ? site('map', '/ilanlar') : site('std', `/ilan/${S.slug.kesin}`), { waitUntil: 'networkidle' });
      const title = await page.getByRole('heading', { level: 1 }).innerText();
      await block();
      await open();
      const note = page.getByRole('status').filter({ hasText: 'Harita yüklenemedi' });
      await expect(note).toBeVisible();
      await expect(note).not.toContainText('doğrudur');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
      const map = page.getByRole('application', { name });
      const drawn = map.locator('.km-pin, .km-price').first();
      // Yeniden de inmezse düğme ve odak yerinde kalır
      const retry = note.getByRole('button');
      await retry.focus();
      await page.keyboard.press('Enter');
      await expect(retry).toHaveText('Yeniden dene');
      await expect(retry).toBeFocused();
      await page.unroute(chunks);
      await page.keyboard.press('Enter');
      await expect(drawn).toBeVisible();
      await expect(note).toHaveCount(0);
      // Odak sayfa başına düşmez, haritaya geçer
      await expect(map).toBeFocused();
      // Odak gelir gelmez ok tuşu haritayı kaydırır
      const pane = () => map.locator('.leaflet-map-pane').evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).e);
      const before = await pane();
      await page.keyboard.press('ArrowRight');
      await expect.poll(pane).toBeLessThan(before - 40);
      if (!results) continue;

      // Liste → Harita ile toparlanınca uyarı kalmaz
      await page.goto(site('map', '/ilanlar'), { waitUntil: 'networkidle' });
      await block();
      await open();
      await expect(note).toBeVisible();
      await page.unroute(chunks);
      await page.getByRole('radio', { name: 'Liste' }).click();
      await open();
      await expect(drawn).toBeVisible();
      await expect(note).toHaveCount(0);

      // Süzgeç değişince harita yerinde kalır ve kitaplığı yeniden ister; toparlanınca uyarı kalmaz, düğmeler gelir
      if (part !== 'Leaflet') continue;
      await page.goto(site('map', '/ilanlar'), { waitUntil: 'networkidle' });
      await block();
      await page.setViewportSize({ width: 1440, height: 900 });
      await expect(note).toBeVisible();
      await page.unroute(chunks);
      await page.getByRole('radiogroup', { name: 'İlan türü' }).getByRole('radio', { name: 'Satılık' }).click();
      await expect(drawn).toBeVisible();
      await expect(note).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Yakınlaştır' })).toBeVisible();
    }
  });
}

test('HR-11 salt okunur panelde noktasız ilan iğne göstermez', async ({ page }) => {
  await tiles(page, true);
  await login(page, VIEWER);
  await page.goto(`/admin/ilanlar/${S.id.noktasiz}?adim=konum`);
  const map = page.getByRole('application', { name: 'İlan konumu seçimi' });
  await map.scrollIntoViewIfNeeded();
  await expect(map.locator('.leaflet-tile-loaded').first()).toBeAttached();
  await expect(page.getByText(/^Henüz nokta seçilmedi/)).toBeVisible();
  await expect(map.locator('.km-pin')).toHaveCount(0);
});

test('HR-07 gerçek nokta ziyaretçiye giden hiçbir yanıtta yok', async ({ page }) => {
  // Önceki test noktayı kaldırmış olabilir: gerçek nokta geri yazılır
  ok(await service!.from('property_locations').upsert({ property_id: S.id.yaklasik, organization_id: S.orgs[0], ...SECRET, precision: 'approximate' }).select('property_id'));
  const seen: string[] = [];
  const bodies: Promise<string>[] = [];
  page.on('response', (r) => {
    seen.push(r.url());
    if (/json|html|javascript|text/.test(r.headers()['content-type'] ?? '')) bodies.push(r.text().catch(() => ''));
  });
  await tiles(page, true);
  for (const key of ['yaklasik', 'kesin', 'noktasiz']) {
    await openMap(page, key);
    await page.getByRole('button', { name: 'Büyük haritayı aç' }).click();
    await expect(page.getByRole('dialog').getByRole('application')).toBeVisible();
    await page.keyboard.press('Escape');
    // Yarım kalan yanıtın gövdesi okunamaz: her sayfada istekler bitmeden ötekine geçilmez
    await page.waitForLoadState('networkidle');
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(site('map', '/ilanlar'));
  await expect(page.getByRole('application', { name: 'İlanların haritası' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.goto(site('map', `/ilan/${S.slug.gizli}`));
  await expect(page.getByRole('application', { name: /konumu$/ })).toBeVisible();
  await page.waitForLoadState('networkidle');
  const all = [...(await Promise.all(bodies)), await page.content()];
  expect(all.length).toBeGreaterThan(10);
  expect(all.filter((b) => SECRET_RE.test(b)).length, 'yanıt gövdesinde gerçek nokta').toBe(0);
  expect(seen.filter((u) => SECRET_RE.test(decodeURIComponent(u)))).toEqual([]);
});
