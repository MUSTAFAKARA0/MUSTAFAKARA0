import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { freshTotp, totp } from '../security/totp.mjs';

/**
 * P1-A (K): platform yöneticisi MFA zorunluluğu uçtan uca. Bu dosya bayrağı (platform_settings.require_platform_admin_mfa)
 * kendi süresince AÇAR ve bitişte eski değerine döndürür; diğer E2E akışları bayrak kapalı veritabanında koşar (CI "E2E hazırlık").
 *
 *   PMF-1  faktörsüz süper admin şifreyle girince konsol yerine kurulum ekranına gider; kurulumu bitirince konsol açılır
 *   PMF-2  aynı hesap yeniden girince kod ekranı gelir; kod girmeden /platform açılmaz; kodla açılır
 *   PMF-3  ofis kullanıcısı (süper admin değil, MFA'sız) bayrak açıkken ofis paneline kod istenmeden girer
 *
 * Gerekli: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, DB_URL (yerel)
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;
const localDb = !!dbUrl && /@(127\.0\.0\.1|localhost):/.test(dbUrl);
if (process.env.CI && (!url || !serviceKey || !localDb)) {
  throw new Error('CI: PMF testleri için Supabase anahtarları ve yerel DB_URL gerekli (sessizce atlanmaz)');
}
test.skip(!url || !serviceKey || !localDb, 'Supabase anahtarları ve yerel DB_URL tanımlı değil');
test.describe.configure({ mode: 'serial' });

const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = url && serviceKey ? createClient(url, serviceKey, opts) : null;
const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Pmf-${randomBytes(8).toString('hex')}-7a`;
const adminEmail = `pmf-${RUN}-admin@example.test`;
const agentEmail = `pmf-${RUN}-agent@example.test`;
const created: string[] = [];
let previousFlag = 'false';
let secret = '';
let lastCounter = -1;

const psql = (sql: string) => spawnSync('psql', [dbUrl!, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-c', sql], { encoding: 'utf8' });

async function makeUser(email: string) {
  const { data, error } = await service!.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'MFA testi' } });
  if (error) throw error;
  created.push(data.user.id);
  return data.user.id;
}

async function passwordLogin(page: Page, path: '/platform/giris' | '/admin/giris', email: string) {
  await page.goto(path);
  await page.getByLabel('E-posta').fill(email);
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
}

test.beforeAll(async () => {
  const prev = psql('select require_platform_admin_mfa from public.platform_settings where id');
  if (prev.status !== 0) throw new Error(`bayrak okunamadı (K uygulanmamış mı?): ${prev.stderr}`);
  previousFlag = prev.stdout.trim() === 't' ? 'true' : 'false';
  const on = psql('update public.platform_settings set require_platform_admin_mfa = true where id');
  if (on.status !== 0) throw new Error(on.stderr);
  const adminId = await makeUser(adminEmail);
  const { error } = await service!.from('profiles').update({ is_super_admin: true }).eq('id', adminId);
  if (error) throw error;
  const agentId = await makeUser(agentEmail);
  const elv = await service!.from('organizations').select('id').eq('slug', 'elvankent').single();
  if (elv.error) throw elv.error;
  const m = await service!.from('organization_members').insert({ organization_id: elv.data.id, user_id: agentId, role: 'agent', status: 'active' });
  if (m.error) throw m.error;
});

test.afterAll(async () => {
  for (const id of created) await service?.auth.admin.deleteUser(id);
  // Geri yükleme başarısızsa sessiz kalmaz: sonraki süper admin akışları kod ekranına düşerdi
  const restore = psql(`update public.platform_settings set require_platform_admin_mfa = ${previousFlag} where id`);
  if (restore.status !== 0) throw new Error(`MFA bayrağı geri yüklenemedi (${previousFlag}): ${restore.stderr}`);
});

test('PMF-1 faktörsüz süper admin konsol yerine kurulum ekranına gider; kurulumla konsol açılır', async ({ page }) => {
  await passwordLogin(page, '/platform/giris', adminEmail);
  await expect(page).toHaveURL(/\/admin\/dogrulama/);
  await expect(page.getByText('KARAYS platform politikası gereği')).toBeVisible();
  // Kod girmeden konsol adresi açılmaz
  await page.goto('/platform');
  await expect(page).toHaveURL(/\/admin\/dogrulama/);
  await page.getByRole('button', { name: 'Kuruluma başla' }).click();
  await page.getByText('QR kodunu tarayamıyorum').click();
  secret = (await page.locator('details code').innerText()).replace(/\s+/g, '');
  expect(secret).toMatch(/^[A-Z2-7]{16,}$/);
  const first = totp(secret);
  lastCounter = first.counter;
  await page.getByLabel('Uygulamadaki kod').fill(first.code);
  await page.getByRole('button', { name: 'Kurulumu tamamla' }).click();
  await expect(page).toHaveURL(/\/platform$/);
  await expect(page.getByRole('navigation', { name: 'Platform menüsü' })).toBeVisible();
});

test('PMF-2 yeniden girişte kod istenir; kodsuz konsol açılmaz, kodla açılır', async ({ page }) => {
  test.skip(!secret, 'PMF-1 kurulumu yapılmadı');
  // Aynı 30 sn'lik dilimde kullanılmış kod tekrar kabul edilmez; freshTotp sonraki dilimi bekleyebilir (≤30 sn)
  test.setTimeout(120_000);
  await passwordLogin(page, '/platform/giris', adminEmail);
  await expect(page).toHaveURL(/\/admin\/dogrulama/);
  await page.goto('/platform/organizasyonlar');
  await expect(page).toHaveURL(/\/admin\/dogrulama/);
  const next = await freshTotp(secret, lastCounter);
  lastCounter = next.counter;
  await page.getByLabel('Doğrulama kodu').fill(next.code);
  await page.getByRole('button', { name: 'Doğrula ve devam et' }).click();
  await expect(page).toHaveURL(/\/platform/);
  await expect(page.getByRole('navigation', { name: 'Platform menüsü' })).toBeVisible();
});

test('PMF-3 ofis kullanıcısı bayrak açıkken ofis paneline kod istenmeden girer', async ({ page }) => {
  await passwordLogin(page, '/admin/giris', agentEmail);
  await expect(page).toHaveURL(/\/admin(\/|$)(?!dogrulama|giris)/);
  await expect(page).not.toHaveURL(/dogrulama/);
});
