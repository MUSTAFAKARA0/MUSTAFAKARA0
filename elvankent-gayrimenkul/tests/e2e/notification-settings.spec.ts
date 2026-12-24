import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * Ayarlar › Bildirimler: kayıtlı ayar sonradan değiştirilebilir (adres, kapatma, açma, ikisi birlikte, aynı değer).
 * Gönderim yapılmaz; geçici ofis sonda silinir. Yalnızca yerel DB.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
test.skip(!url || !serviceKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const EMAIL = `bne-${RUN}@example.test`;
const PASSWORD = `Bne-${randomBytes(6).toString('hex')}-7d`;
const db = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
let org = '';
let user = '';
function ok<T>(r: { data: T; error: unknown }): NonNullable<T> {
  if (r.error) throw r.error;
  return r.data as NonNullable<T>;
}

test.beforeAll(async () => {
  org = ok(await db!.from('organizations').insert({ slug: `bne-${RUN}`, name: `Bildirim ${RUN}`, reference_prefix: await freePrefix(db!, 'B'), status: 'active' }).select('id').single()).id;
  ok(await db!.from('organization_settings').insert({ organization_id: org, display_name: `Bildirim ${RUN}` }).select('organization_id'));
  ok(await db!.from('subscriptions').insert({ organization_id: org, plan_id: 'kurumsal', status: 'active' }).select('id'));
  const u = await db!.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'Bildirim Deneme' } });
  if (u.error) throw u.error;
  user = u.data.user.id;
  ok(await db!.from('organization_members').insert({ organization_id: org, user_id: user, role: 'owner', status: 'active' }).select('organization_id'));
});
test.afterAll(async () => {
  if (org) await db!.from('organizations').delete().eq('id', org);
  if (user) await db!.auth.admin.deleteUser(user);
});

test('BNE-01 kayıtlı bildirim ayarı panelden değiştirilir ve sayfa yenilenince yeni değer görünür', async ({ page }) => {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(EMAIL);
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/admin\/bugun(\?|$)/);

  const alan = (p: Page) => p.getByLabel('Bildirim e-postası 1');
  const anahtar = (p: Page) => p.getByLabel('Yeni talepte e-posta gönder');
  const adimlar = [
    { ad: 'ilk kayıt', adres: `bir-${RUN}@example.test`, acik: true },
    { ad: 'adres değişikliği', adres: `iki-${RUN}@example.test`, acik: true },
    { ad: 'kapatma', adres: `iki-${RUN}@example.test`, acik: false },
    { ad: 'açma', adres: `iki-${RUN}@example.test`, acik: true },
    { ad: 'ikisi birlikte', adres: `uc-${RUN}@example.test`, acik: false },
    { ad: 'aynı değer', adres: `uc-${RUN}@example.test`, acik: false },
  ];
  for (const { ad, adres, acik } of adimlar) {
    await page.goto('/admin/ayarlar');
    await alan(page).fill(adres);
    if ((await anahtar(page).isChecked()) !== acik) await anahtar(page).click();
    await expect(anahtar(page)).toBeChecked({ checked: acik });
    await page.getByRole('button', { name: 'Bildirimleri kaydet' }).click();
    await expect(page.getByText('Bildirim ayarları kaydedildi.'), ad).toBeVisible();
    await page.reload();
    await expect(alan(page), ad).toHaveValue(adres);
    await expect(anahtar(page), ad).toBeChecked({ checked: acik });
    expect(ok(await db!.from('organization_notification_settings').select('notify_new_lead, emails').eq('organization_id', org).single()), ad).toEqual({ notify_new_lead: acik, emails: [adres] });
  }
});
