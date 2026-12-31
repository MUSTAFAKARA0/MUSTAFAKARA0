import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

/**
 * Küçük bakım işleri, masaüstü ve telefon genişliğinde (production build, yerel Supabase).
 *  KB-01  Sistem kayıtları son 30 günle açılır, aralık ekranda yazar; tüm zamanlar seçilebilir
 *  KB-02  KARAYS talebi iki adımla silinir; vazgeçince durur, işlem kaydında kişisel bilgi yoktur
 *  KB-03  İki SEO ekranı ayrı adla görünür ve birbirine bağlanır
 */
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
test.skip(!email || !password || !url || !serviceKey, 'E2E_ADMIN_* ve Supabase anahtarları tanımlı değil');
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;

const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];
const AD = `Silinecek Aday ${Date.now().toString(36)}`;
test.afterAll(async () => {
  await service!.from('platform_leads').delete().like('full_name', `${AD}%`);
});

async function login(page: Page, area: 'admin' | 'platform') {
  await page.goto(`/${area}/giris`);
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await page.waitForURL((u) => !u.pathname.endsWith('/giris'), { timeout: 30_000 });
}
const tasmaYok = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test('KB-01 sistem kayıtları son 30 günle açılır; tüm zamanlar seçilince eski kayıt gelir', async ({ page }) => {
  const eski = `eski-kayit-${Date.now().toString(36)}`;
  const kayit = await service!.from('audit_logs').insert({ action: 'platform.settings_updated', target_type: 'platform', target_label: eski, created_at: new Date(Date.now() - 45 * 86_400_000).toISOString() }).select('id').single();
  if (kayit.error) throw kayit.error;
  await login(page, 'platform');
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await page.goto(`/platform/kayitlar?q=${eski}`);
    await expect(page.getByLabel('Tarih')).toHaveValue('30');
    await expect(page.getByText('Kayıt bulunamadı')).toBeVisible();
    await expect(page.getByText('Aralık: Son 30 gün')).toBeVisible();
    await page.getByLabel('Tarih').selectOption({ label: 'Tüm zamanlar' });
    await page.getByRole('button', { name: 'Filtrele' }).click();
    await expect(page).toHaveURL(/tarih=tumu/);
    await expect(page.getByText('1 kayıt · Tüm zamanlar')).toBeVisible();
    expect(await tasmaYok(page), `@${size.width}`).toBe(true);
  }
});

test('KB-02 KARAYS talebi iki adımla silinir', async ({ page }) => {
  await login(page, 'platform');
  for (const size of SIZES) {
    const ad = `${AD} ${size.width}`;
    const t = await service!.from('platform_leads').insert({ kind: 'demo', full_name: ad, email: `aday-${size.width}@example.test`, message: 'Kurgusal mesaj', kvkk_consent: true }).select('id').single();
    if (t.error) throw t.error;
    const var_ = async () => (await service!.from('platform_leads').select('id').eq('id', t.data.id)).data?.length;
    await page.setViewportSize(size);
    await page.goto('/platform/talepler');
    const satir = page.getByRole('listitem').filter({ hasText: ad }).first();
    await satir.getByRole('button', { name: 'Talebi sil' }).click();
    const pencere = page.getByRole('alertdialog', { name: 'Talep silinsin mi?' });
    await pencere.getByRole('button', { name: 'Vazgeç' }).click();
    await expect(pencere).toHaveCount(0);
    expect(await var_(), 'vazgeçince durur').toBe(1);
    expect(await tasmaYok(page), `@${size.width}`).toBe(true);
    await satir.getByRole('button', { name: 'Talebi sil' }).click();
    await pencere.getByRole('button', { name: 'Kalıcı olarak sil' }).click();
    await expect(page.getByText('Talep silindi.').first()).toBeVisible();
    await expect(page.getByText(ad)).toHaveCount(0);
    expect(await var_()).toBe(0);
    const kayit = await service!.from('audit_logs').select('*').eq('action', 'platform.lead_deleted').eq('target_id', t.data.id).single();
    if (kayit.error) throw kayit.error;
    expect(JSON.stringify(kayit.data)).not.toMatch(/Silinecek Aday|aday-|Kurgusal mesaj/);
  }
});

test('KB-03 iki SEO ekranı ayrı adla görünür ve birbirine bağlanır', async ({ page }) => {
  await login(page, 'admin');
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await page.goto('/admin/seo');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('SEO ve yönlendirmeler');
    await page.getByRole('main').getByRole('link', { name: 'SEO görünürlüğü' }).click();
    await expect(page).toHaveURL(/\/admin\/site\/seo$/);
    await expect(page.getByLabel('Arama motorları')).toBeVisible();
    expect(await tasmaYok(page), `@${size.width}`).toBe(true);
    await page.getByRole('main').getByRole('link', { name: 'SEO ve yönlendirmeler' }).click();
    await expect(page).toHaveURL(/\/admin\/seo$/);
  }
});
