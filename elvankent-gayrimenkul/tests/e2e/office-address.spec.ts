import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import QRCode from 'qrcode';
import { expect, test, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * Kendi adresi olmayan ofis: panel, QR, broşür, sunum bağlantısı ve ziyaretçi sayfası BAŞKA ofisin (varsayılan sitenin,
 * NEXT_PUBLIC_SITE_URL) adresini üretmez.
 *   OAD-01  adressiz ama açılan ofis (birincil olmayan etkin alan adı): panel yüzeyleri
 *   OAD-02  hiç alan adı olmayan ofis: aynı denetim
 *   OAD-03  adresli ofis: QR, broşür, sunum ve panel bağlantıları kendi alan adını taşır
 *   OAD-05  site ayarı yetkisi olmayan danışman: açıklama ofis yöneticisine yönlendirir
 *   OAD-04  adressiz ofisin ziyaretçi sayfaları: canonical / og:url / og:image yok, varsayılan sitenin adresi hiç geçmez
 * Panel varsayılan sitenin adresinde (localhost) açılır: bağlantı panelin adresinden de türetilmemeli.
 * Geçici ofisler ve kullanıcılar sonda silinir. Yalnızca yerel DB.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const DEFAULT_SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/+$/, '');

test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');
// Kök alan adı tanımlıyken her ofis adres alır; adressiz durum üretilemez. CI'da bu sessizce atlanmasın.
if (process.env.CI && process.env.PLATFORM_ROOT_DOMAIN) throw new Error('OAD: CI ortamında PLATFORM_ROOT_DOMAIN tanımlı; adressiz ofis testi koşamaz');
test.skip(Boolean(process.env.PLATFORM_ROOT_DOMAIN), 'Kök alan adı tanımlıyken adressiz durum üretilemez');

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Oad-${randomBytes(6).toString('hex')}-7d`;
const PORT = new URL(baseURL).port || '80';
const HOSTS = { adresli: `oad-a-${RUN}.e2e.test`, acilan: `oad-b-${RUN}.e2e.test` };
type Office = { org: string; user?: string; email: string; prop: string; slug: string; post: string; region: string };
const O: Record<string, Office> = {};
let agentId: string | undefined;
const NOTE = 'birincil alan adı henüz ayarlı değil';

test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined, args: [`--host-resolver-rules=${Object.values(HOSTS).map((h) => `MAP ${h} 127.0.0.1`).join(',')}`] } });

const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
function ok<T>(r: { data: T; error: unknown }): NonNullable<T> {
  if (r.error) throw r.error;
  return r.data as NonNullable<T>;
}

async function createOffice(key: string, domain: { hostname: string; primary: boolean } | null) {
  const now = new Date().toISOString();
  const db = service!;
  const org = ok(await db.from('organizations').insert({ slug: `oad-${key}-${RUN}`, name: `Adres ${key} ${RUN}`, reference_prefix: await freePrefix(db, 'O'), status: 'active' }).select('id').single()).id as string;
  const o: Office = { org, email: `oad-${key}-${RUN}@example.test`, prop: '', slug: '', post: '', region: '' };
  O[key] = o; // hata olursa da temizlensin
  ok(await db.from('organization_settings').insert({ organization_id: org, display_name: `Adres ${key} ${RUN}`, address_city: 'Ankara', phone: '05321112233' }).select('organization_id'));
  ok(await db.from('subscriptions').insert({ organization_id: org, plan_id: 'kurumsal', status: 'active' }).select('id'));
  if (domain) ok(await db.from('organization_domains').insert({ organization_id: org, hostname: domain.hostname, is_primary: domain.primary, verified_at: now, status: 'active', activated_at: now }).select('id'));
  const type = ok(await db.from('property_types').select('id').eq('slug', 'daire').single());
  const district = ok(await db.from('districts').select('id, city_id').limit(1).single());
  o.prop = ok(
    await db
      .from('properties')
      .insert({ organization_id: org, title: `Adres ilanı ${key} ${RUN}`, listing_type: 'sale', property_type_id: type.id, category: 'konut', city_id: district.city_id, district_id: district.id, slug: '', reference_no: '', status: 'draft', price: 1500000, currency: 'TRY', description: 'Ofis adresi testi için sentetik ilan açıklaması; gerçek kayıt değildir.' })
      .select('id')
      .single(),
  ).id;
  ok(await db.from('media_assets').insert({ organization_id: org, property_id: o.prop, kind: 'property_photo', status: 'ready', public_base: '/demo/living-room', variant_widths: [320, 640, 960, 1440, 1920], width: 1920, height: 1280, sort_order: 0, is_cover: true }).select('id'));
  o.slug = ok(await db.from('properties').update({ status: 'published' }).eq('id', o.prop).select('slug').single()).slug;
  o.post = ok(await db.from('posts').insert({ organization_id: org, slug: 'adres-yazisi', title: 'Adres yazısı', body: 'Sentetik deneme yazısı gövdesi. '.repeat(12), status: 'published', published_at: now }).select('id').single()).id;
  o.region = ok(await db.from('region_pages').insert({ organization_id: org, slug: 'adres-bolgesi', name: 'Adres bölgesi', city_id: district.city_id, district_id: district.id, body: 'Sentetik bölge rehberi metni. '.repeat(20), status: 'published' }).select('id').single()).id;
  const u = await db.auth.admin.createUser({ email: o.email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'Adres Deneme' } });
  if (u.error) throw u.error;
  o.user = u.data.user.id;
  ok(await db.from('organization_members').insert({ organization_id: org, user_id: o.user, role: 'owner', status: 'active' }).select('organization_id'));
}

test.beforeAll(async () => {
  await createOffice('adresli', { hostname: HOSTS.adresli, primary: true });
  await createOffice('acilan', { hostname: HOSTS.acilan, primary: false });
  await createOffice('alansiz', null);
  // Ön koşul: birincil alan adı gerçekten yok (tetikleyici otomatik birincil yapmadı)
  const prim = await service!.from('organization_domains').select('id').in('organization_id', [O.acilan.org, O.alansiz.org]).eq('is_primary', true);
  expect(prim.data ?? []).toHaveLength(0);
});

test('OAD-05 danışman (site ayarı yetkisi yok): açıklama ofis yöneticisine yönlendirir', async ({ page }) => {
  const o = O.alansiz;
  const email = `oad-danisman-${RUN}@example.test`;
  const u = await service!.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'Adres Danışman' } });
  if (u.error) throw u.error;
  agentId = u.data.user.id;
  ok(await service!.from('organization_members').insert({ organization_id: o.org, user_id: agentId, role: 'agent', status: 'active' }).select('organization_id'));
  await login(page, email);
  const qr = await page.request.get(`/api/admin/properties/${o.prop}/qr?format=png`);
  expect(qr.status()).toBe(409);
  const text = await qr.text();
  expect(text).toContain('ofis yöneticinize iletin');
  expect(text).not.toContain('Site yönetimi');
});

test.afterAll(async () => {
  if (agentId) await service!.auth.admin.deleteUser(agentId);
  for (const o of Object.values(O)) {
    await service!.from('organizations').delete().eq('id', o.org);
    if (o.user) await service!.auth.admin.deleteUser(o.user);
  }
});

async function login(page: Page, email: string) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(email);
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/admin\/bugun(\?|$)/);
}

const panelPages = (o: Office) => [
  '/admin/ilanlar',
  `/admin/ilanlar/${o.prop}`,
  '/admin/icerikler',
  '/admin/icerikler?sekme=sayfalar',
  `/admin/icerikler/${o.post}`,
  '/admin/icerikler/sayfa/about',
  '/admin/bolgeler',
  `/admin/bolgeler/${o.region}`,
  '/admin/seo',
  '/admin/koleksiyonlar',
];

/** Sunucunun gönderdiği tüm çıktı (istemci bileşenlerine verilen değerler dahil) */
async function serverHtml(page: Page, path: string): Promise<string> {
  const res = await page.request.get(path);
  expect(res.status(), path).toBe(200);
  return res.text();
}

async function createCollection(page: Page, key: string) {
  await page.goto('/admin/koleksiyonlar/yeni');
  await page.getByLabel('İlan ara').fill(`Adres ilanı ${key}`);
  await page.getByRole('button', { name: new RegExp(`Adres ilanı ${key} ${RUN}`) }).click();
  await page.getByLabel('Başlık').fill(`Adres seçkisi ${RUN}`);
  await page.getByRole('button', { name: 'Seçkiyi oluştur' }).click();
}

for (const [id, key, label] of [
  ['OAD-01', 'acilan', 'adressiz ama açılan ofis'],
  ['OAD-02', 'alansiz', 'hiç alan adı olmayan ofis'],
] as const) {
  test(`${id} ${label}: QR, broşür, sunum ve panel bağlantıları varsayılan sitenin adresini taşımaz`, async ({ page }) => {
    const o = O[key];
    await login(page, o.email);

    for (const format of ['png', 'svg']) {
      const qr = await page.request.get(`/api/admin/properties/${o.prop}/qr?format=${format}`);
      expect(qr.status()).toBe(409);
      expect(qr.headers()['content-type']).toContain('text/plain');
      expect(await qr.text()).toContain(NOTE);
    }

    await page.goto(`/admin/ilanlar/${o.prop}?adim=yayin`);
    await expect(page.getByRole('button', { name: 'QR kod' })).toBeDisabled();
    await expect(page.locator('a[href*="/qr?format="]')).toHaveCount(0);
    await expect(page.getByText(NOTE).first()).toBeVisible();

    await page.goto(`/admin/ilanlar/${o.prop}/brosur`);
    await expect(page.getByRole('note').filter({ hasText: NOTE })).toContainText('Broşürü QR kodsuz yazdırabilirsiniz');
    await expect(page.getByLabel('İlan sayfasının QR kodu')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(`Adres ilanı ${key}`);

    await createCollection(page, key);
    const box = page.getByRole('status').filter({ hasText: 'Seçki kaydedildi' });
    await expect(box).toContainText(NOTE);
    await expect(box).not.toContainText('/s#');
    await page.goto('/admin/koleksiyonlar');
    await expect(page.getByText(`Adres seçkisi ${RUN}`)).toBeVisible();
    await expect(page.getByRole('note').filter({ hasText: NOTE })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Yeni bağlantı üret' })).toHaveCount(0);
    await page.getByRole('link', { name: `Adres seçkisi ${RUN}` }).click();
    await expect(page).toHaveURL(/\/admin\/koleksiyonlar\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('note').filter({ hasText: NOTE })).toBeVisible();

    // Kapalı bağlantıların nedeni görünür yazıdır (ipucuna bağlı değil); menüde klavyeyle de odaklanır
    await page.goto('/admin/bolgeler');
    await expect(page.getByText('Site adresi ayarlı değil')).toBeVisible();
    await page.goto('/admin/ilanlar');
    await page.getByRole('button', { name: `Adres ilanı ${key} ${RUN} için işlemler` }).filter({ visible: true }).first().click();
    const item = page.getByRole('menuitem', { name: /QR kodu indir/ });
    await expect(item).toContainText('Site adresi ayarlı değil');
    await expect(item).toHaveAttribute('aria-disabled', 'true');
    // Menü odağı ok tuşundan sonra zamanlayıcıyla taşır: her basışta sıradaki öğenin odaklanması beklenir, sonra yeniden basılır
    const menu = page.getByRole('menu');
    await expect(menu).toBeFocused();
    const rows = menu.getByRole('menuitem');
    const target = await rows.evaluateAll((els) => els.findIndex((el) => el.textContent?.includes('QR kodu indir')));
    for (let i = 0; i <= target; i++) {
      await page.keyboard.press('ArrowDown');
      await expect(rows.nth(i)).toBeFocused();
    }
    await expect(item).toBeFocused();

    for (const path of panelPages(o)) expect(await serverHtml(page, path), path).not.toContain(DEFAULT_SITE);
  });
}

test('OAD-03 adresli ofis: QR, broşür, sunum ve panel bağlantıları kendi alan adını taşır', async ({ page }) => {
  const o = O.adresli;
  const own = `https://${HOSTS.adresli}`;
  await login(page, o.email);

  const target = `${own}/ilan/${o.slug}?kaynak=qr`;
  const qr = await page.request.get(`/api/admin/properties/${o.prop}/qr?format=svg`);
  expect(qr.status()).toBe(200);
  expect(await qr.text()).toBe(await QRCode.toString(target, { type: 'svg', errorCorrectionLevel: 'M', margin: 2, color: { dark: '#0b1f1c', light: '#ffffff' } }));

  await page.goto(`/admin/ilanlar/${o.prop}/brosur`);
  await expect(page.getByRole('note').filter({ hasText: NOTE })).toHaveCount(0);
  const expected = await QRCode.toString(target, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#0b1f1c', light: '#ffffff' } });
  const paths = [...expected.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);
  expect(await page.getByLabel('İlan sayfasının QR kodu').locator('path').evaluateAll((els) => els.map((e) => e.getAttribute('d')))).toEqual(paths);

  await createCollection(page, 'adresli');
  await expect(page.getByRole('status').filter({ hasText: 'Paylaşım bağlantısı hazır' })).toContainText(`${own}/s#`);

  await page.goto(`/admin/ilanlar/${o.prop}`);
  await expect(page.getByRole('link', { name: 'Sitede gör' })).toHaveAttribute('href', `${own}/ilan/${o.slug}`);
  for (const path of panelPages(o)) {
    const html = await serverHtml(page, path);
    expect(html, path).toContain(own);
    expect(html, path).not.toContain(DEFAULT_SITE);
  }
});

test('OAD-04 adressiz ofisin ziyaretçi sayfaları: canonical / og:url / og:image yok; varsayılan sitenin adresi geçmez', async ({ page }) => {
  const site = `http://${HOSTS.acilan}:${PORT}`;
  for (const path of ['/', `/ilan/${O.acilan.slug}`, '/satilik', '/blog/adres-yazisi', '/bolgeler/adres-bolgesi', '/iletisim']) {
    const res = await page.goto(`${site}${path}`);
    expect(res?.status(), path).toBe(200);
    expect(await res!.text(), path).not.toContain(new URL(DEFAULT_SITE).host);
    await expect(page.locator('link[rel="canonical"], meta[property="og:url"], meta[property="og:image"]'), path).toHaveCount(0);
    await expect(page.locator('meta[name="robots"]').first(), path).toHaveAttribute('content', /noindex/);
  }
});
