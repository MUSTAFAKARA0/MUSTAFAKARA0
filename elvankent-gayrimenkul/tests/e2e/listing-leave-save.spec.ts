import { expect, test, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

/**
 * İlan formundan panel menüsüyle çıkış (tarayıcının ayrılma uyarısı bu geçişte çalışmaz):
 *   - LS-01 yazıp hemen çıkınca değer kaydedilir
 *   - LS-02 önceki kayıt sürerken yazılıp çıkılınca son değer kaydedilir
 *   - LS-03 kayıt gönderilemezse açık ileti çıkar; geçersiz değer sessizce kaybolmaz
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;
test.skip(!url || !serviceKey || !email || !password, 'Supabase anahtarları ya da E2E yöneticisi tanımlı değil');

const db = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
let id = '';

test.beforeAll(async () => {
  const org = await db!.from('organizations').select('id').eq('is_default', true).single();
  const type = await db!.from('property_types').select('id').eq('category', 'konut').limit(1).single();
  const p = await db!
    .from('properties')
    .insert({ organization_id: org.data!.id, title: 'Çıkışta kayıt sınaması', listing_type: 'sale', property_type_id: type.data!.id, category: 'konut', slug: '', reference_no: '', status: 'draft' })
    .select('id')
    .single();
  expect(p.error).toBeNull();
  id = p.data!.id;
});

test.afterAll(async () => {
  if (id) await db!.from('properties').delete().eq('id', id);
});

const savedTitle = async () => (await db!.from('properties').select('title').eq('id', id).single()).data?.title;
const title = (page: Page) => page.getByLabel(/^İlan başlığı/);
const leave = async (page: Page) => {
  await page.locator('nav a[href="/admin/ilanlar"]:visible').first().click();
  await expect(page).toHaveURL(/\/admin\/ilanlar$/);
};

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/admin\/bugun(\?|$)/);
  await page.goto(`/admin/ilanlar/${id}`);
});

test('LS-01 yazıp hemen menüden çıkınca değer kaydedilir', async ({ page }) => {
  await title(page).fill('Hemen çıkışta yazılan başlık');
  await expect(page.getByText('Değişiklikler kaydedilecek')).toBeVisible();
  await leave(page);
  await expect.poll(savedTitle, { timeout: 15_000 }).toBe('Hemen çıkışta yazılan başlık');
  await page.goto(`/admin/ilanlar/${id}`);
  await expect(title(page)).toHaveValue('Hemen çıkışta yazılan başlık');
});

test('LS-02 önceki kayıt sürerken yazılıp çıkılınca son değer kaydedilir', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  let first = true;
  await page.route(`**/admin/ilanlar/${id}*`, async (route) => {
    if (route.request().method() === 'POST' && first) {
      first = false;
      await held;
    }
    await route.continue();
  });
  await title(page).fill('Süren kaydın başlığı');
  await expect(page.getByText('Kaydediliyor…')).toBeVisible();
  await title(page).fill('Kayıt sürerken yazılan başlık');
  await leave(page);
  release();
  await expect.poll(savedTitle, { timeout: 15_000 }).toBe('Kayıt sürerken yazılan başlık');
});

test('LS-03 çıkışta gönderilemeyen ya da geçersiz değer için açık ileti çıkar', async ({ page }) => {
  const message = page.getByText('İlandaki son değişiklik kaydedilemedi.', { exact: false });
  await title(page).fill('');
  await leave(page);
  await expect(message).toBeVisible();
  await page.goto(`/admin/ilanlar/${id}`);
  await page.route('**/admin/ilanlar*/**', (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()));
  await page.route('**/admin/ilanlar', (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()));
  await title(page).fill('Bağlantı yokken yazılan başlık');
  await leave(page);
  await expect(message).toBeVisible();
});
