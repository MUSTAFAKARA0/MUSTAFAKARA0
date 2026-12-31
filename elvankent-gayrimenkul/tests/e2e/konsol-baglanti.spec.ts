import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { istanbulDay } from '../../src/modules/billing/istanbul-day';
import { compileManifest } from '../../src/site-factory/manifest';
import { parseSiteConfig } from '../../src/site-config/schema';
import { freshTotp } from '../security/totp.mjs';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * Konsol düğmeleri bağlantı koptuğunda sessiz kalmaz: görünür uyarı çıkar, düğme yeniden kullanılabilir, kayıt değişmez.
 * Geçici ofis, talep ve yönetici sonda silinir; yalnız yerel veritabanı. "Gerçek ofis" düğmesi: real-office-console.spec.ts.
 *
 *   KBE-01  ofis sayfası: durum, kip, plan, uzatma, alan adı, not, davet
 *   KBE-02  ödeme düzeltmesi ve iade
 *   KBE-03  site sayfaları: durum, önizleme, yayın, taslak, marka, menü, tema, özellikler, tasarım izinleri
 *   KBE-04  talepler, planlar, KARAYS ayarları, tasarım kataloğu, yeni ofis, çıkış
 *   KBE-05  yeni site sihirbazı: yanıtı kaybolan oluşturma "yapılmadı" demez, girilenler durur
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const BELIRSIZ = 'Bağlantı kurulamadı; işlem yapılmış olabilir. Sayfayı yenileyip durumu kontrol edin.';
const YENIDEN = 'Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.';

test.describe.configure({ mode: 'serial' });
test.skip(!url || !anonKey || !serviceKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Kbe-${randomBytes(6).toString('hex')}-7d`;
const ADMIN = `kbe-platform-${RUN}@example.test`;
const NAME = `Bağlantı ofisi ${RUN}`;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const service = url && serviceKey ? createClient(url, serviceKey, opts) : null;
const totpState = { secret: '', counter: -1 };
const S = { org: '', admin: '', lead: '' };
function ok<T>(r: { data: T; error: unknown }): NonNullable<T> {
  if (r.error) throw r.error;
  return r.data as NonNullable<T>;
}

async function platformLogin(page: Page) {
  await page.goto('/platform/giris');
  await page.getByLabel('E-posta').fill(ADMIN);
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/admin\/dogrulama/);
  const next = await freshTotp(totpState.secret, totpState.counter);
  totpState.counter = next.counter;
  await page.getByLabel('Doğrulama kodu').fill(next.code);
  await page.getByRole('button', { name: 'Doğrula ve devam et' }).click();
  await expect(page).toHaveURL(/\/platform/);
}

/** Bağlantı kesikken basar: uyarı görünür, düğme yeniden açılır */
async function kopukBas(page: Page, dugme: Locator, uyari = BELIRSIZ) {
  await expect(dugme).toBeEnabled();
  await page.context().setOffline(true);
  await dugme.click();
  await expect(page.getByText(uyari).first(), 'uyarı').toBeVisible();
  await expect(dugme, 'düğme yeniden kullanılabilir').toBeEnabled();
  await page.context().setOffline(false);
}
const pencere = (page: Page) => page.getByRole('alertdialog');

test.beforeAll(async () => {
  test.setTimeout(120_000);
  const db = service!;
  const org = ok(await db.from('organizations').insert({ slug: `kbe-${RUN}`, name: NAME, reference_prefix: await freePrefix(db, 'K'), status: 'active' }).select('id').single());
  S.org = org.id;
  ok(await db.from('organization_settings').insert({ organization_id: S.org, display_name: NAME, address_city: 'Ankara' }).select('organization_id'));
  ok(await db.from('subscriptions').insert({ organization_id: S.org, plan_id: 'kurumsal', status: 'active', renewal_at: new Date(Date.now() + 20 * 86_400_000).toISOString() }).select('id'));
  const design = (designFamily: string) => compileManifest({ siteType: 'real-estate-office', designFamily, variants: {} }, parseSiteConfig({})).design;
  ok(await db.from('site_configs').upsert({ organization_id: S.org, published: design('luxury'), draft: design('architectural'), published_version: 1, has_unpublished_changes: true }).select('organization_id'));
  S.lead = ok(await db.from('platform_leads').insert({ full_name: `Bağlantı talebi ${RUN}`, email: `kbe-${RUN}@example.test`, kvkk_consent: true }).select('id').single()).id;
  const u = await db.auth.admin.createUser({ email: ADMIN, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'Bağlantı Deneme' } });
  if (u.error) throw u.error;
  S.admin = u.data.user.id;
  ok(await db.from('profiles').update({ is_super_admin: true }).eq('id', S.admin).select('id'));
  const client = createClient(url!, anonKey!, opts);
  const signIn = await client.auth.signInWithPassword({ email: ADMIN, password: PASSWORD });
  if (signIn.error) throw signIn.error;
  const enroll = ok(await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: `kbe-${RUN}` }));
  const first = await freshTotp(enroll.totp.secret);
  ok(await client.auth.mfa.challengeAndVerify({ factorId: enroll.id, code: first.code }));
  Object.assign(totpState, { secret: enroll.totp.secret, counter: first.counter });
});

test.afterAll(async () => {
  if (S.lead) await service!.from('platform_leads').delete().eq('id', S.lead);
  if (S.org) await service!.from('organizations').delete().eq('id', S.org);
  if (S.admin) await service!.auth.admin.deleteUser(S.admin);
});

test('KBE-01 ofis sayfasındaki düğmeler', async ({ page }) => {
  test.setTimeout(150_000);
  await platformLogin(page);
  const ofis = `/platform/organizasyonlar/${S.org}`;
  await page.goto(ofis);
  const durum = page.getByLabel('Durum', { exact: true });
  await durum.selectOption('suspended');
  await kopukBas(page, pencere(page).getByRole('button', { name: 'Askıya al' }));
  await pencere(page).getByRole('button', { name: 'Vazgeç' }).click();
  await expect(durum).toHaveValue('active');

  await page.goto(ofis);
  await page.getByRole('button', { name: 'Kipi aç', exact: true }).click();
  await kopukBas(page, pencere(page).getByRole('button', { name: 'Kipi aç' }));

  await page.goto(ofis);
  await page.getByTestId('plan-form').getByLabel('Plan', { exact: true }).selectOption('profesyonel');
  await kopukBas(page, page.getByTestId('plan-form').getByRole('button', { name: 'Uygula' }));

  await page.goto(ofis);
  await page.getByTestId('extension-form').getByRole('radio', { name: /^Ücretsiz/ }).check();
  await kopukBas(page, page.getByTestId('extension-form').getByRole('button', { name: 'Dönemi uzat' }));

  await page.goto(ofis);
  await page.getByLabel('Alan adı ekle').fill(`www.kbe-${RUN}.example.com`);
  await kopukBas(page, page.getByRole('button', { name: 'Ekle', exact: true }));

  await page.goto(ofis);
  const not = page.getByLabel('Yeni not');
  await not.fill('Bağlantı denemesi');
  await kopukBas(page, page.getByRole('button', { name: 'Not ekle' }));
  await expect(not).toHaveValue('Bağlantı denemesi');

  await page.goto(ofis);
  await kopukBas(page, page.getByRole('button', { name: 'Davet gönder' }));

  // Hiçbiri kaydedilmedi
  expect(ok(await service!.from('organizations').select('status').eq('id', S.org).single()).status).toBe('active');
  for (const t of ['platform_org_notes', 'organization_domains', 'subscription_payment_events']) {
    expect(ok(await service!.from(t).select('id').eq('organization_id', S.org)), t).toEqual([]);
  }
});

test('KBE-02 ödeme düzeltmesi ve iade düğmeleri', async ({ page }) => {
  test.setTimeout(120_000);
  const ready = !(await service!.from('subscription_payment_events').select('extension_type').limit(1)).error;
  test.skip(!ready && !process.env.CI, 'extension_type uygulanmamış');
  await platformLogin(page);
  const ofis = `/platform/organizasyonlar/${S.org}`;
  await page.goto(ofis);
  const form = page.getByTestId('extension-form');
  await form.getByRole('radio', { name: /^Havaleyle ödendi/ }).check();
  await form.getByLabel(/KDV dahil toplam tutar/).fill('1.000');
  await form.getByLabel(/Ödeme tarihi/).fill(istanbulDay(new Date()));
  await form.getByRole('button', { name: 'Dönemi uzat' }).click();
  const kayit = page.locator('[data-extension-record]');
  await expect(kayit).toHaveCount(1);

  await kayit.getByRole('button', { name: 'Düzelt', exact: true }).click();
  const fix = kayit.getByTestId('correction-form');
  await fix.getByLabel(/KDV dahil toplam tutar/).fill('1.100');
  await fix.getByLabel(/Düzeltmenin nedeni/).fill('Tutar yanlış yazıldı');
  await kopukBas(page, fix.getByRole('button', { name: 'Düzeltmeyi ekle' }));
  await expect(kayit.getByTestId('extension-current')).toContainText('1.000,00 TL');

  await page.goto(ofis);
  await kayit.getByRole('button', { name: 'İade ekle' }).click();
  const iade = kayit.getByTestId('refund-form');
  await iade.getByLabel(/İade tutarı/).fill('100');
  await iade.getByLabel(/İade tarihi/).fill(istanbulDay(new Date()));
  const kaydet = iade.getByRole('button', { name: 'İadeyi kaydet' });
  await kopukBas(page, kaydet);
  // Aynı formdan yinelenince tek iade kaydı oluşur
  await kaydet.click();
  await expect(kayit.locator('[data-refund]')).toHaveCount(1);
});

test('KBE-03 site sayfalarındaki düğmeler', async ({ page }) => {
  test.setTimeout(180_000);
  await platformLogin(page);
  const site = `/platform/siteler/${S.org}`;
  await page.goto(site);
  await page.locator('#site-status').selectOption('maintenance');
  await kopukBas(page, page.getByRole('button', { name: 'Durumu kaydet' }));
  await page.goto(site);
  await kopukBas(page, page.getByRole('button', { name: 'Önizle', exact: true }), YENIDEN);
  await page.goto(site);
  await page.getByRole('button', { name: 'Değişiklikleri yayınla' }).click();
  await kopukBas(page, pencere(page).getByRole('button', { name: 'Yayınla' }));
  await page.goto(site);
  await page.getByRole('button', { name: 'Taslağı geri al' }).click();
  await kopukBas(page, pencere(page).getByRole('button', { name: 'Geri al' }));

  const taslak = page.getByRole('button', { name: 'Taslağa kaydet' });
  await page.goto(`${site}/marka`);
  await page.locator('main input[type="text"]').first().fill(`Yeni ad ${RUN}`);
  await kopukBas(page, taslak);
  await page.goto(`${site}/footer`);
  await page.locator('main').getByRole('switch').first().click();
  await kopukBas(page, taslak);

  await page.goto(`${site}/tema`);
  await page.getByRole('button', { name: 'Bu aileyi seç' }).first().click();
  await kopukBas(page, page.locator('[data-confirm]'));
  await page.goto(`${site}/tema`);
  await page.locator('section[aria-labelledby="ofis-aileleri"]').getByRole('checkbox').first().click();
  await kopukBas(page, page.getByRole('button', { name: 'İzinleri kaydet' }));

  await page.goto(`${site}/ozellikler`);
  await page.getByRole('radio', { name: 'Kapalı', exact: true }).first().click();
  await kopukBas(page, page.getByRole('button', { name: 'Kaydet', exact: true }));

  const c = ok(await service!.from('site_configs').select('published_version').eq('organization_id', S.org).single());
  expect(c.published_version).toBe(1);
});

test('KBE-04 talepler, planlar, ayarlar, tasarım kataloğu, yeni ofis ve çıkış', async ({ page }) => {
  test.setTimeout(150_000);
  await platformLogin(page);
  await page.goto('/platform/talepler');
  await page.locator(`#nt-${S.lead}`).fill('Arandı');
  await kopukBas(page, page.locator('form').filter({ has: page.locator(`#nt-${S.lead}`) }).getByRole('button', { name: 'Kaydet' }));
  await page.goto('/platform/talepler');
  await page.getByRole('button', { name: 'Talebi sil' }).first().click();
  await kopukBas(page, pencere(page).getByRole('button', { name: 'Kalıcı olarak sil' }));
  expect(ok(await service!.from('platform_leads').select('note').eq('id', S.lead).single()).note).toBeNull();

  await page.goto('/platform/planlar');
  await kopukBas(page, page.locator('main form').first().getByRole('button', { name: 'Kaydet' }));
  await page.goto('/platform/ayarlar');
  await page.getByLabel('Kısa tanım').fill(`Deneme ${RUN}`);
  await kopukBas(page, page.getByRole('button', { name: 'Kaydet', exact: true }));
  await page.goto('/platform/ayarlar');
  await kopukBas(page, page.getByRole('button', { name: 'Test hata bildirimi gönder' }));
  await page.goto('/platform/siteler/tasarim-katalogu');
  await kopukBas(page, page.getByRole('switch', { name: /yeni siteler ve ofisler için açık/ }).first());

  await page.goto('/platform/organizasyonlar/yeni');
  await page.getByLabel('Ofis adı').fill(NAME);
  await page.getByLabel('Kısa ad (alt alan adı)').fill(`kbe-yeni-${RUN}`);
  await page.getByLabel('İlan no öneki').fill(await freePrefix(service!, 'K'));
  await page.getByLabel('Sahip adı soyadı').fill('Deneme Sahip');
  await page.getByLabel('Sahip e-postası').fill(`kbe-sahip-${RUN}@example.test`);
  await kopukBas(page, page.getByRole('button', { name: 'Ofisi oluştur' }));
  await expect(page.getByLabel('Ofis adı')).toHaveValue(NAME);
  expect(ok(await service!.from('organizations').select('id').eq('slug', `kbe-yeni-${RUN}`))).toEqual([]);

  // Çıkış: hata sayfası açılmaz; bağlantı gelince çıkış yapılır
  const cikis = page.getByRole('button', { name: 'Çıkış' });
  await page.goto('/platform/planlar');
  await kopukBas(page, cikis, YENIDEN);
  await cikis.click();
  await expect(page).toHaveURL(/\/platform\/giris/);
});

test('KBE-05 yeni site sihirbazında yanıt kaybolursa girilenler durur', async ({ page }) => {
  test.setTimeout(120_000);
  await platformLogin(page);
  await page.goto('/platform/siteler/yeni');
  await page.getByLabel('Site adı').fill(`Bağlantı sitesi ${RUN}`);
  await page.locator('#w-company').fill('Bağlantı Ltd. Şti.');
  await page.locator('#w-phone').fill('+90 555 000 00 00');
  await page.locator('#w-email').fill(`kbe-ofis-${RUN}@example.test`);
  await page.locator('#w-city').fill('Ankara');
  await page.getByLabel('Sahip adı soyadı').fill('Deneme Sahip');
  await page.getByLabel('Sahip e-postası').fill(`kbe-site-${RUN}@example.test`);
  const devam = page.getByRole('button', { name: 'Devam' });
  await devam.click();
  await page.getByRole('radio').first().click();
  await devam.click();
  await page.getByRole('radio').first().click();
  await devam.click();
  await page.getByRole('button', { name: 'Önizle', exact: true }).click();
  await devam.click();
  await kopukBas(page, page.getByRole('button', { name: 'Siteyi oluştur' }));
  await expect(page.getByText(`Bağlantı sitesi ${RUN}`).first()).toBeVisible();
  expect(ok(await service!.from('organizations').select('id').eq('name', 'Bağlantı Ltd. Şti.'))).toEqual([]);
});
