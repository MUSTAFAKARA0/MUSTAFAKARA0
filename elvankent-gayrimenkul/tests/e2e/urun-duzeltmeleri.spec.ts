import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * Küçük ürün düzeltmeleri (kendi geçici ofisiyle; test sonunda silinir).
 *
 *  UD-01  WhatsApp düğmesi "Ara" düğmesini örtmez; kaydırınca geri gelir (390 ve 1280 px)
 *  UD-02  Karşılaştırma çubuğu ve WhatsApp düğmesi odaktaki form alanını (KVKK kutusu ve gönder düğmesi dahil) örtmez; odak çıkınca çubuk geri gelir (390 ve 1280 px)
 *  UD-03  Karşılaştırma: para birimi farklıysa fiyat vurgulanmaz; enerji ve iskân satırı doluysa görünür
 *  UD-04  Fiyat sıralaması: iki yönde de önce ₺, sonra $
 *  UD-05  Panel araması mahalle adıyla bulur, yeri de yazar
 *  UD-06  Hassas bilgi uyarısı kutuya bağlı: randevu notu, ilan açıklaması, konsol ofis notu
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const PORT = new URL(baseURL).port || '80';

test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(url ?? ''), 'Yalnızca yerel Supabase ile çalışır');

const RUN = randomBytes(3).toString('hex');
const HOST = `ud-${RUN}.e2e.test`;
const EMAIL = `ud-${RUN}@example.test`;
const PASSWORD = `Ud-${randomBytes(6).toString('hex')}-7c`;
test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined, args: [`--host-resolver-rules=MAP ${HOST} 127.0.0.1`] } });

const db = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
function ok<T>(r: { data: T; error: unknown }): NonNullable<T> {
  if (r.error) throw r.error;
  return r.data as NonNullable<T>;
}
const S: { org?: string; user?: string; listings: { id: string; slug: string; title: string }[] } = { listings: [] };
const site = (path: string) => `http://${HOST}:${PORT}${path}`;

test.beforeAll(async () => {
  const now = new Date().toISOString();
  const org = ok(await db!.from('organizations').insert({ slug: `ud-${RUN}`, name: `Deneme Ofisi ${RUN}`, reference_prefix: await freePrefix(db!, 'U'), status: 'active' }).select('id').single()).id as string;
  S.org = org;
  ok(await db!.from('organization_settings').insert({ organization_id: org, display_name: 'Deneme Ofisi', phone: '0312 000 00 00', whatsapp: '0312 000 00 00' }).select('organization_id'));
  ok(await db!.from('subscriptions').insert({ organization_id: org, plan_id: 'kurumsal', status: 'active' }).select('id'));
  ok(await db!.from('organization_domains').insert({ organization_id: org, hostname: HOST, is_primary: true, verified_at: now, status: 'active', activated_at: now }).select('id'));
  const type = ok(await db!.from('property_types').select('id').eq('slug', 'daire').single()).id;
  const district = ok(await db!.from('districts').select('id, city_id').eq('slug', 'etimesgut').single());
  const hood = ok(await db!.from('neighborhoods').select('id').eq('district_id', district.id).eq('slug', 'eryaman').single()).id;
  for (const [title, price, currency, extra] of [
    ['Liralı ucuz', 2_000_000, 'TRY', { neighborhood_id: hood }],
    ['Dolarlı', 100_000, 'USD', {}],
    ['Liralı pahalı', 9_000_000, 'TRY', {}],
  ] as const) {
    const row = ok(
      await db!.from('properties').insert({
        organization_id: org, title: `${title} ${RUN}`, description: 'Yalnız otomatik test için oluşturulan sentetik ilandır; gerçek bir taşınmazı anlatmaz, test sonunda silinir.', listing_type: 'sale', category: 'konut',
        property_type_id: type, city_id: district.city_id, district_id: district.id, price, currency, gross_m2: 100, net_m2: 85, status: 'draft', slug: '', reference_no: '', ...extra,
      }).select('id').single(),
    );
    ok(await db!.from('media_assets').insert({ organization_id: org, property_id: row.id, kind: 'property_photo', status: 'ready', public_base: '/demo/living-room', variant_widths: [320, 640, 960], width: 960, height: 640, sort_order: 0, is_cover: true }).select('id'));
    ok(await db!.from('properties').update({ status: 'published' }).eq('id', row.id).select('id'));
    S.listings.push({ id: row.id, title: `${title} ${RUN}`, slug: ok(await db!.from('properties').select('slug').eq('id', row.id).single()).slug });
  }
  const u = await db!.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'Deneme Sahip' } });
  if (u.error) throw u.error;
  S.user = u.data.user.id;
  ok(await db!.from('organization_members').insert({ organization_id: org, user_id: S.user, role: 'owner', status: 'active' }).select('organization_id'));
});

test.afterAll(async () => {
  if (S.org) await db!.from('organizations').delete().eq('id', S.org);
  if (S.user) await db!.auth.admin.deleteUser(S.user);
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('eg:consent', JSON.stringify({ v: 1, analytics: false, at: new Date().toISOString() })));
});

/** İki kutu ekranda üst üste biniyor mu (görünmeyen öğe örtmez) */
async function covers(over: Locator, target: Locator): Promise<boolean> {
  if (!(await over.isVisible())) return false;
  const [a, b] = [(await over.boundingBox())!, (await target.boundingBox())!];
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}
/** Öğenin alt kenarını görünümün altına yakın bir yere getirir: sabit öğelerin durduğu yer */
const toBottom = (l: Locator) => l.evaluate((e) => window.scrollBy({ top: e.getBoundingClientRect().bottom - window.innerHeight + 24, behavior: 'instant' }));
const whatsapp = (page: Page) => page.locator('a[aria-label="WhatsApp ile yazın"]');

for (const width of [390, 1280]) {
  test(`UD-01 ${width} px: WhatsApp düğmesi "Ara" düğmesini örtmez`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.goto(site('/'));
    const submit = page.getByRole('search', { name: 'Gayrimenkul ara' }).getByRole('button', { name: 'Ara' });
    await expect(submit).toBeVisible();
    // Aynı hizaya getirilir: dar ekranda düğme tam genişliktedir
    await toBottom(submit);
    await expect.poll(() => covers(whatsapp(page), submit)).toBe(false);
    if (width === 390) await expect(whatsapp(page)).toBeHidden();
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
    await expect(whatsapp(page)).toBeVisible();
  });

  test(`UD-02 ${width} px: karşılaştırma çubuğu odaktaki form alanını ve gönder düğmesini örtmez`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await page.goto(site('/ilanlar'));
    await page.getByRole('button', { name: 'Karşılaştır' }).first().click();
    const bar = page.locator('div.fixed').filter({ hasText: 'ilan karşılaştırmada' });
    await expect(bar).toBeVisible();
    // WhatsApp düğmesi ilan sayfasında yoktur; geniş ekranda çubuk yalnız ilan sayfasındaki formla aynı hizadadır
    for (const path of ['/iletisim', `/ilan/${S.listings[0]!.slug}`]) {
      await page.goto(site(path));
      await expect(bar).toBeVisible();
      const form = page.locator('main form').filter({ has: page.locator('[name="kvkk"]') }).first();
      await expect(form.locator('textarea')).toBeVisible();
      const met: string[] = [];
      for (const field of await form.locator('input:not([type="hidden"], [tabindex="-1"]), textarea, select, button[type="submit"]').all()) {
        const name = (await field.getAttribute('name')) ?? (await field.getAttribute('type'))!;
        await field.evaluate((e: HTMLElement) => e.focus({ preventScroll: true }));
        await toBottom(field);
        // Kaydırma karesi bitsin: ölçüm bir sonraki karede yapılır
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        await expect.poll(() => covers(bar, field), `${path}: çubuk "${name}" alanını örtüyor`).toBe(false);
        await expect.poll(() => covers(whatsapp(page), field), `${path}: WhatsApp düğmesi "${name}" alanını örtüyor`).toBe(false);
        if (await bar.isHidden()) met.push(name);
      }
      if (width === 390 || path !== '/iletisim') expect(met, `${path}: çubuğun yerine gelmesi gereken alanlar`).toEqual(expect.arrayContaining(['phone', 'kvkk', 'submit']));
      await page.evaluate(() => (document.activeElement as HTMLElement).blur());
      await expect(bar).toBeVisible();
    }
  });
}

test('UD-03 karşılaştırma: farklı para biriminde fiyat vurgulanmaz; enerji ve iskân görünür', async ({ page }) => {
  const [cheap, dollar, dear] = S.listings;
  const extras = await db!.from('properties').update({ energy_class: 'B', occupancy_permit: 'var' }).eq('id', cheap!.id).select('id');
  await page.goto(site('/karsilastir'));
  const open = async (ids: string[]) => {
    await page.evaluate((list) => localStorage.setItem('eg:compare', JSON.stringify(list)), ids);
    await page.reload();
    await expect(page.getByRole('table', { name: 'İlan karşılaştırma tablosu' })).toBeVisible();
  };
  const row = (name: string) => page.getByRole('row', { name: new RegExp(`^${name}`) });
  await open([cheap!.id, dear!.id]);
  await expect(row('Fiyat')).toContainText('En uygun');
  await open([cheap!.id, dollar!.id]);
  await expect(row('Fiyat')).toContainText('$');
  await expect(page.getByText('En uygun')).toHaveCount(0);
  // İsteğe bağlı bilgi sütunları olmayan veritabanında satırlar da yoktur
  if (extras.error) return;
  await expect(row('Enerji kimlik sınıfı')).toContainText('B');
  await expect(row('İskân')).toBeVisible();
  await expect(row('Hisse durumu')).toHaveCount(0);
});

test('UD-04 fiyat sıralaması: iki yönde de önce ₺, sonra $', async ({ page }) => {
  const [cheap, dollar, dear] = S.listings.map((l) => l.title);
  const titles = page.getByRole('region', { name: 'Arama sonuçları' }).getByRole('heading', { level: 3 });
  await page.goto(site('/ilanlar?sirala=fiyat-artan'));
  await expect(titles).toHaveText([cheap!, dear!, dollar!]);
  await page.goto(site('/ilanlar?sirala=fiyat-azalan'));
  await expect(titles).toHaveText([dear!, cheap!, dollar!]);
});

async function login(page: Page, email: string, password: string, door: 'admin' | 'platform' = 'admin') {
  await page.goto(`/${door}/giris`);
  await page.getByLabel('E-posta').fill(email);
  await page.getByLabel('Şifre', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(door === 'platform' ? /\/platform$/ : /\/admin\/bugun(\?|$)/);
}

test('UD-05 panel araması mahalle adıyla bulur', async ({ page }) => {
  await login(page, EMAIL, PASSWORD);
  await page.goto('/admin/ara?q=eryaman');
  await expect(page.getByRole('link', { name: new RegExp(S.listings[0]!.title) })).toContainText('Eryaman, Etimesgut');
  await expect(page.getByRole('heading', { name: 'İlanlar (1)' })).toBeVisible();
});

test('UD-06 hassas bilgi uyarısı kutunun yanında ve kutuya bağlı', async ({ page, browser }) => {
  await login(page, EMAIL, PASSWORD);
  await page.goto('/admin/randevular');
  await page.getByRole('button', { name: 'Yeni randevu' }).first().click();
  const note = page.getByRole('dialog').getByRole('textbox', { name: /^Not/ });
  await expect(note).toHaveAccessibleDescription(/özel nitelikli kişisel veri/);
  await page.goto(`/admin/ilanlar/${S.listings[0]!.id}?adim=aciklama`);
  await expect(page.getByLabel('İlan açıklaması')).toHaveAccessibleDescription(/kişisel bilgilerini yazmayın/);

  test.skip(!process.env.E2E_ADMIN_EMAIL || !process.env.E2E_ADMIN_PASSWORD, 'Süper admin bilgileri tanımlı değil');
  const admin = await browser.newPage({ baseURL });
  await login(admin, process.env.E2E_ADMIN_EMAIL!, process.env.E2E_ADMIN_PASSWORD!, 'platform');
  await admin.goto(`/platform/organizasyonlar/${S.org}`);
  await expect(admin.getByLabel('Yeni not')).toHaveAccessibleDescription(/özel nitelikli kişisel veri/);
  await admin.close();
});
