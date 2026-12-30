import { expect, test, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

/**
 * Konum gizliliği, gerçek panelle (supabase/pending/20270615000001_location_privacy.sql):
 *   - yalnız "Sitede gösterim" değiştirilince ziyaretçinin gördüğü nokta da değişir (haritaya dokunmadan)
 *   - ada / parsel panelde kaydedilir, yenilenince görünür, silinebilir; ziyaretçi okuyamaz
 *   - ada / parsel panelde yazılır, silinir ve kopyaya geçer (yalnız panelden bakılır: paketten önceki şemada da geçmelidir)
 * Veritabanı kurallarının ayrıntısı: tests/security/location-privacy.test.mjs
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;
test.skip(!url || !serviceKey || !anonKey || !email || !password, 'Supabase anahtarları ya da E2E yöneticisi tanımlı değil');

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const service = url && serviceKey ? createClient(url, serviceKey, opts) : null;
const anon = url && anonKey ? createClient(url, anonKey, opts) : null;
const POINT = { lat: 39.945, lng: 32.625 };
let id = '';

test.beforeAll(async () => {
  const db = service!;
  const org = await db.from('organizations').select('id').eq('is_default', true).single();
  const type = await db.from('property_types').select('id').eq('slug', 'arsa').limit(1).maybeSingle();
  const anyLand = type.data ?? (await db.from('property_types').select('id').eq('category', 'arsa').limit(1).single()).data;
  // Sabit mahalle (POINT'in ilçesi): sırasız "ilk mahalle" tam Türkiye listesinde başka ile düşer. Mahallenin kendi noktası aranmaz: ilan POINT'i taşır, gizli gösterim mahalle ya da ilçe merkezidir
  const hood = await db.from('neighborhoods').select('id, district:districts!inner(id, city_id, city:cities!inner(slug))').eq('slug', 'eryaman').eq('district.slug', 'etimesgut').eq('district.city.slug', 'ankara').single();
  const district = hood.data!.district as unknown as { id: number; city_id: number };
  const p = await db
    .from('properties')
    .insert({
      organization_id: org.data!.id, title: `Konum gizliliği sınaması ${Date.now().toString(36)}`, description: 'Konum gizliliğini sınamak için oluşturulan sentetik arsa ilanıdır; gerçek değildir.',
      listing_type: 'sale', property_type_id: anyLand!.id, category: 'arsa', slug: '', reference_no: '', status: 'published', price: 1_000_000,
      city_id: district.city_id, district_id: district.id, neighborhood_id: hood.data!.id, location_precision: 'exact',
    })
    .select('id')
    .single();
  expect(p.error).toBeNull();
  id = p.data!.id;
  expect((await db.from('property_locations').insert({ property_id: id, organization_id: org.data!.id, latitude: POINT.lat, longitude: POINT.lng, precision: 'exact' })).error).toBeNull();
});

test.afterAll(async () => {
  if (id) await service!.from('properties').delete().eq('id', id);
});

const visible = async () => {
  const r = await anon!.from('properties').select('public_latitude, location_precision, block_no, parcel_no').eq('id', id).single();
  return `${r.data?.location_precision} ${Number(r.data?.public_latitude) === POINT.lat ? 'kesin' : 'gizli'} ${r.data?.block_no ?? '-'}/${r.data?.parcel_no ?? '-'}`;
};
const parcel = async () => {
  const r = await service!.from('property_parcels').select('block_no, parcel_no').eq('property_id', id).maybeSingle();
  return `${r.data?.block_no ?? '-'}/${r.data?.parcel_no ?? '-'}`;
};

async function login(page: Page) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/admin\/bugun(\?|$)/);
}

test('Gösterim değişince yayındaki nokta değişir; ada / parsel ziyaretçiye kapalı, panelde çalışır', async ({ page }) => {
  await login(page);
  expect(await visible()).toBe('exact kesin -/-');
  await page.goto(`/admin/ilanlar/${id}?adim=konum`);
  await page.getByRole('button', { name: /^Sadece mahalle/ }).click();
  await expect.poll(visible, { timeout: 15_000 }).toBe('neighborhood gizli -/-');
  await page.getByRole('button', { name: /^Yaklaşık konum/ }).click();
  await expect.poll(visible, { timeout: 15_000 }).toBe('approximate gizli -/-');

  await page.goto(`/admin/ilanlar/${id}?adim=ozellikler`);
  await page.getByLabel('Ada no').fill('1234');
  await page.getByLabel('Parsel no').fill('56');
  await expect.poll(parcel, { timeout: 15_000 }).toBe('1234/56');
  expect(await visible()).toBe('approximate gizli -/-');
  await page.reload();
  await expect(page.getByLabel('Ada no')).toHaveValue('1234');
  await expect(page.getByLabel('Parsel no')).toHaveValue('56');
  await page.getByLabel('Ada no').fill('');
  await expect.poll(parcel, { timeout: 15_000 }).toBe('-/56');
  await page.reload();
  await expect(page.getByLabel('Ada no')).toHaveValue('');
});

test('Ada / parsel yalnız panelden: yaz, yenile, sil, kopyala', async ({ page }) => {
  await login(page);
  const editor = (x: string) => page.goto(`/admin/ilanlar/${x}?adim=ozellikler`);
  const fill = async (label: string, value: string) => {
    await page.getByLabel(label).fill(value);
    // Kayıt yazmadan 1,5 sn sonra başlar: ekran "Kaydedildi" demeden yenilenirse değer kesilir. Yenilenen sayfa kaydı ayrıca kanıtlar
    await expect(page.getByRole('status').filter({ hasText: 'Kaydedildi' })).toBeVisible({ timeout: 15_000 });
    await page.reload();
    await expect(page.getByLabel(label)).toHaveValue(value);
  };
  await editor(id);
  await fill('Ada no', '908');
  await fill('Parsel no', '17');
  await fill('Ada no', '');
  await expect(page.getByLabel('Parsel no')).toHaveValue('17');
  await fill('Ada no', '909');

  const title = await service!.from('properties').select('title').eq('id', id).single();
  await page.goto('/admin/ilanlar');
  await page.getByRole('button', { name: `${title.data!.title} için işlemler` }).first().click();
  await page.getByRole('menuitem', { name: 'Kopyasını oluştur' }).click();
  await expect(page).toHaveURL(/\/admin\/ilanlar\/[0-9a-f-]{36}/, { timeout: 20_000 });
  const copy = page.url().match(/ilanlar\/([0-9a-f-]{36})/)![1];
  expect(copy).not.toBe(id);
  try {
    await editor(copy);
    await expect(page.getByLabel('Ada no')).toHaveValue('909');
    await expect(page.getByLabel('Parsel no')).toHaveValue('17');
  } finally {
    await service!.from('properties').delete().eq('id', copy);
  }
});
