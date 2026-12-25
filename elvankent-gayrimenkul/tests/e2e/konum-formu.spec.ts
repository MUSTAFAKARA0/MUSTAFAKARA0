import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { devices, expect, test, type Page } from '@playwright/test';
import { konumListesi, konumSec } from '../support/konum-sec';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * İlan formunun konum adımı (eski ve yeni şemada çalışır; geçiş gerektirmez).
 *
 *  KF-01  Listede olmayan mahalle: ilan mahallesiz kaydedilir ve yayınlanır, ortak mahalle listesi değişmez; bildirim tablosu
 *         varsa bildirim düşer, yoksa yalnız "mahallesiz kaydedebilirsiniz" yazar
 *  KF-02  Uzak işaret uyarır ama kaydı engellemez; işaret kaldırılınca uyarı gider
 *  KF-03  Telefonda işaret parmakla sürüklenir ve kaydedilir; yatay taşma yok
 *  KF-04  Mahalleler yüklenemezse "Yükleniyor" kalmaz: hata ve "Yeniden dene"
 *
 * Kendi geçici kiracısını oluşturur ve siler.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';

test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey || !dbUrl, 'Supabase anahtarları ya da DB_URL tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');
test.skip(!!dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl), 'DB_URL yerel değil');

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Kf-${randomBytes(6).toString('hex')}-7c`;
const EMAIL = `kf-${RUN}@example.test`;
const YENI = `Deneme Mahalle ${RUN}`;

const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const psql = (sql: string) => execFileSync('psql', [dbUrl!, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' }).trim();
function ok<T>(r: { data: T; error: unknown }): NonNullable<T> {
  if (r.error) throw r.error;
  return r.data as NonNullable<T>;
}
const S: { org?: string; user?: string; type?: number; place?: { city: number; etimesgut: number; sincan: number }; reports?: boolean } = {};

test.beforeAll(async () => {
  const db = service!;
  S.reports = psql("select to_regclass('public.missing_neighborhood_reports') is not null") === 't';
  const [city, etimesgut, sincan] = psql(
    "select c.id, e.id, s.id from public.cities c join public.districts e on e.city_id = c.id and e.slug = 'etimesgut' join public.districts s on s.city_id = c.id and s.slug = 'sincan' where c.slug = 'ankara'",
  )
    .split('|')
    .map(Number);
  S.place = { city: city!, etimesgut: etimesgut!, sincan: sincan! };
  S.org = ok(await db.from('organizations').insert({ slug: `kf-${RUN}`, name: `Konum Formu ${RUN}`, reference_prefix: await freePrefix(db, 'K'), status: 'active' }).select('id').single()).id as string;
  ok(await db.from('organization_settings').insert({ organization_id: S.org, display_name: `Konum Formu ${RUN}`, address_city: 'Ankara' }).select('organization_id'));
  ok(await db.from('subscriptions').insert({ organization_id: S.org, plan_id: 'profesyonel', status: 'active' }).select('id'));
  const u = await db.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'Konum Deneme' } });
  if (u.error) throw u.error;
  S.user = u.data.user.id;
  ok(await db.from('organization_members').insert({ organization_id: S.org, user_id: S.user, role: 'owner', status: 'active' }).select('organization_id'));
  S.type = ok(await db.from('property_types').select('id').eq('slug', 'daire').single()).id as number;
});

test.afterAll(async () => {
  if (!service) return;
  if (S.org) await service.from('organizations').delete().eq('id', S.org);
  if (S.user) await service.auth.admin.deleteUser(S.user);
});

/** Taslak ilan; `district` verilirse Ankara'daki o ilçede, `pin` verilirse gizli kesin noktasıyla */
async function draft(name: string, district?: number, pin?: { latitude: number; longitude: number }): Promise<string> {
  const id = ok(
    await service!
      .from('properties')
      .insert({
        organization_id: S.org, title: `${name} deneme ilanı ${RUN}`, listing_type: 'sale', property_type_id: S.type, category: 'konut', slug: '', reference_no: '', status: 'draft',
        price: 1500000, currency: 'TRY', gross_m2: 100, net_m2: 85, description: 'Sentetik konum denemesi ilanı açıklaması. '.repeat(4),
        ...(district ? { city_id: S.place!.city, district_id: district } : {}),
      })
      .select('id')
      .single(),
  ).id as string;
  if (pin) ok(await service!.from('property_locations').upsert({ property_id: id, organization_id: S.org, ...pin }).select('property_id'));
  return id;
}

async function open(page: Page, id: string) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(EMAIL);
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/admin\/bugun(\?|$)/);
  await page.goto(`/admin/ilanlar/${id}?adim=konum`);
  await expect(page.getByRole('heading', { name: 'Harita konumu ve adres' })).toBeVisible();
}
const alan = (page: Page, name: 'İl' | 'İlçe' | 'Mahalle') => page.getByRole('combobox', { name: new RegExp(`^${name}(\\s|\\*|$)`) });
const kayitli = (id: string) => psql(`select concat_ws('|', city_id, district_id, coalesce(neighborhood_id::text, '-')) from public.properties where id = '${id}'`);
const nokta = (id: string) => psql(`select concat_ws('|', latitude, longitude) from public.property_locations where property_id = '${id}'`);

test('KF-01 listede olmayan mahalle: mahallesiz kayıt ve yayın, ortak liste değişmez', async ({ page }) => {
  const id = await draft('Listede yok');
  const { city, etimesgut } = S.place!;
  const before = psql('select count(*) from public.neighborhoods');
  await open(page, id);
  await konumSec(alan(page, 'İl'), 'Ankara');
  await konumSec(alan(page, 'İlçe'), 'Etimesgut');
  await konumSec(alan(page, 'Mahalle'), 'Elvankent');
  await page.getByRole('button', { name: 'Mahallem listede yok' }).click();
  await expect(page.getByText(/İlanı mahallesiz kaydedebilirsiniz/)).toBeVisible();
  const ad = page.getByLabel('Mahallenin adı');
  if (S.reports) {
    // Listede olan ad bildirilmez
    await ad.fill('ELVANKENT Mah.');
    await page.getByRole('button', { name: 'Bildir', exact: true }).click();
    await expect(page.getByText(/Bu ad listede var: Elvankent/)).toBeVisible();
    await ad.fill(YENI);
    await page.getByRole('button', { name: 'Bildir', exact: true }).click();
    await expect(page.getByText(`“${YENI}” bildirildi.`)).toBeVisible();
    expect(psql(`select concat_ws('|', district_id, name, property_id) from public.missing_neighborhood_reports where organization_id = '${S.org}'`)).toBe(`${etimesgut}|${YENI}|${id}`);
  } else {
    await expect(ad).toHaveCount(0);
    await page.getByRole('button', { name: /^Seçimi temizle: Elvankent/ }).click();
  }
  await expect(alan(page, 'Mahalle')).toHaveValue('');
  await expect.poll(() => kayitli(id), { timeout: 15_000 }).toBe(`${city}|${etimesgut}|-`);
  expect(psql('select count(*) from public.neighborhoods')).toBe(before);
  // Mahallesiz ilan yayınlanır
  psql(`begin; set local session_replication_role = replica;
    insert into public.media_assets (organization_id, property_id, kind, status, public_base, variant_widths, width, height, sort_order, is_cover)
      values ('${S.org}', '${id}', 'property_photo', 'ready', '/demo/living-room', '{320,640,960,1440,1920}', 1920, 1280, 0, true); commit;`);
  await page.goto(`/admin/ilanlar/${id}?adim=yayin`);
  await page.getByRole('button', { name: 'Yayınla', exact: true }).click();
  await page.getByRole('alertdialog', { name: 'Boş kalan bilgiler' }).getByRole('button', { name: 'Yine de yayınla' }).click();
  await expect(page.getByText('İlan yayınlandı.')).toBeVisible({ timeout: 30_000 });
  expect(psql(`select status from public.properties where id = '${id}'`)).toBe('published');
});

test('KF-02 uzak işaret uyarır, kaydı engellemez', async ({ page }) => {
  // İşaret Bolu'da, seçilen ilçe Etimesgut
  const id = await draft('Uzak işaret', S.place!.etimesgut, { latitude: 40.7392, longitude: 31.6089 });
  await open(page, id);
  const uyari = page.getByRole('status').filter({ hasText: /İşaret seçtiğiniz yere uzak görünüyor \(Etimesgut ilçe merkezi, yaklaşık \d+ km\)/ });
  await expect(uyari).toBeVisible();
  await page.getByLabel(/^Açık adres/).fill(`Deneme adres ${RUN}`);
  await expect.poll(() => psql(`select address from public.property_locations where property_id = '${id}'`), { timeout: 15_000 }).toBe(`Deneme adres ${RUN}`);
  await expect(uyari).toBeVisible();
  await page.getByRole('button', { name: 'Noktayı kaldır' }).click();
  await expect(uyari).toHaveCount(0);
});

test('KF-03 telefonda işaret parmakla sürüklenir', async ({ browser }) => {
  const id = await draft('Dokunmatik', S.place!.etimesgut);
  const ctx = await browser.newContext({ ...devices['Pixel 7'], baseURL, locale: 'tr-TR' });
  try {
    const page = await ctx.newPage();
    await open(page, id);
    const harita = page.getByRole('application', { name: 'İlan konumu seçimi' });
    // Harita ekrana yaklaşınca yüklenir: önce altındaki alana inilir
    await page.getByLabel(/^Açık adres/).scrollIntoViewIfNeeded();
    await expect(harita).toBeVisible();
    const igne = harita.locator('.leaflet-marker-icon');
    await expect(igne).toBeVisible();
    // Seçim listesi haritanın altında kalmasın
    await expect(page.locator('.isolate').filter({ has: page.locator('.leaflet-container') })).toHaveCSS('isolation', 'isolate');
    await igne.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const kutu = (await igne.boundingBox())!;
    const [x, y] = [kutu.x + kutu.width / 2, kutu.y + kutu.height / 2];
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + i * 6, y: y + i * 5 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.getByText(/^Seçilen nokta:/)).toBeVisible();
    await expect.poll(() => nokta(id), { timeout: 15_000 }).toMatch(/^\d/);
    // Sağa ve aşağı sürüklendi: ilçe merkezinin doğusu ve güneyi
    const [lat, lng] = nokta(id).split('|').map(Number);
    const [dLat, dLng] = psql(`select concat_ws('|', latitude, longitude) from public.districts where id = ${S.place!.etimesgut}`).split('|').map(Number);
    expect(lng!).toBeGreaterThan(dLng!);
    expect(lat!).toBeLessThan(dLat!);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  } finally {
    await ctx.close();
  }
});

test('KF-04 mahalleler yüklenemezse hata ve yeniden deneme görünür', async ({ page }) => {
  const id = await draft('Yükleme hatası');
  await open(page, id);
  await konumSec(alan(page, 'İl'), 'Ankara');
  // Yalnız mahalle isteği kesilir (sunucu işlemi, gövde: [ilçe kimliği]); otomatik kayıt sürer
  const mahalleIstegi = `[${S.place!.sincan}]`;
  await page.route('**/admin/ilanlar/**', (route) => (route.request().method() === 'POST' && route.request().postData() === mahalleIstegi ? route.abort() : route.fallback()));
  await konumSec(alan(page, 'İlçe'), 'Sincan');
  await expect(page.getByRole('alert').filter({ hasText: 'Mahalleler yüklenemedi' })).toBeVisible();
  await expect(alan(page, 'Mahalle')).not.toHaveAttribute('aria-busy', 'true');
  await page.unroute('**/admin/ilanlar/**');
  await page.getByRole('button', { name: 'Yeniden dene' }).click();
  expect((await konumListesi(alan(page, 'Mahalle'))).toplam).toBeGreaterThan(0);
  await expect(page.getByText('Mahalleler yüklenemedi')).toHaveCount(0);
});
