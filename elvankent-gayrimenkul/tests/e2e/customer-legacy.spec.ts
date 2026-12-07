import { createClient } from '@supabase/supabase-js';
import { expect, test } from '@playwright/test';

/**
 * P2-A · Eski şema uyumluluğu (CM bekleyen migration'ı UYGULANMAMIŞ veritabanı; CI "database-legacy-schema" ayağı).
 *
 *  CML-01  Müşteri listesi, müşteri detayı, talepler, randevular, kullanıcılar ve ayarlar sayfaları CM tabloları yokken açılır;
 *          profil / etiket / görünürlük / devir bölümleri gösterilmez, filtre parametreleri yok sayılır.
 *
 * CM uygulanmış veritabanında atlanır (orada customer-management.spec.ts çalışır).
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;

test.skip(!url || !serviceKey || !email || !password, 'Supabase anahtarları ya da E2E_ADMIN_* tanımlı değil');

test('CML-01 CM yokken müşteri ekranları eski görünümle açılır', async ({ page }) => {
  const service = createClient(url!, serviceKey!, { auth: { persistSession: false, autoRefreshToken: false } });
  const probe = await service.from('crm_settings').select('organization_id').limit(1);
  test.skip(!probe.error, 'CM uygulanmış: eski şema testi değil');
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).not.toHaveURL(/\/giris/);

  const list = await page.goto('/admin/musteriler?asama=client&arsiv=1&sorumlu=none');
  expect(list?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Müşteriler', level: 1 })).toBeVisible();
  await expect(page.getByText(/arşivlenmiş müşteri/)).toHaveCount(0);
  await expect(page.getByLabel('Yaşam döngüsü')).toHaveCount(0);
  const first = page.locator('a[href^="/admin/musteriler/"]').first();
  if (await first.count()) {
    await first.click();
    await expect(page.getByRole('navigation', { name: 'Müşteri bölümleri' })).toBeVisible();
    await page.getByRole('navigation', { name: 'Müşteri bölümleri' }).getByRole('link', { name: 'Profil' }).click();
    await expect(page.getByRole('heading', { name: 'Bilgiler' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Profil' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Etiketler' })).toHaveCount(0);
  }
  for (const path of ['/admin/talepler', '/admin/randevular', '/admin/kullanicilar', '/admin/ayarlar']) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    await expect(page.locator('#admin-icerik')).toBeVisible();
  }
  await expect(page.getByText('Danışman görünürlüğü')).toHaveCount(0);
  // P2-D uygulanmamış şema: ziyaretçi iletişim sayfasında arama talebi seçeneği görünmez, eski mesaj formu aynen çalışır
  await page.goto('/iletisim');
  await expect(page.getByRole('button', { name: 'Mesajı gönder' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Gayrimenkul arıyorum' })).toHaveCount(0);
});
