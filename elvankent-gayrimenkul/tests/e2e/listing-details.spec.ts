import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { CATALOG } from '../../src/site-factory/catalog';
import { compileManifest } from '../../src/site-factory/manifest';
import { parseSiteConfig } from '../../src/site-config/schema';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * İlan bilgileri: brüt / net alan uyarısı ve ada / parsel. Geçici ofisler test sonunda silinir; yalnız yerel veritabanı.
 *
 *  LD-01  yayınla ve onaya gönder: eksik alanı adıyla söyler; vazgeçilirse durum değişmez, bilerek devam edilebilir
 *  LD-02  toplu yayın ve çöpten geri yükleme: eksik ilanlar listelenir, onaydan önce hiçbiri değişmez
 *  LD-03  ada / parsel panelde yazılınca ilan sayfasında görünür, silinince satır çıkmaz; panel uyarıyı gösterir
 *  LD-04  her tasarım ailesinde brüt, net, ada ve parsel görünür; boş alanın satırı çıkmaz; açık adres ve gerçek nokta sayfada yok
 *  LD-05  ada / parsel liste, ana sayfa, harita, karşılaştırma, arama motoru verisi, önizleme ve yayından kalkan ilanda yok
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const PORT = new URL(baseURL).port || '80';
test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Ld-${randomBytes(6).toString('hex')}-7d`;
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };
const BLOCK = `ADA${RUN}`;
const PARCEL = `PRS${RUN}`;
const ADDRESS = `Gizli Sokak ${RUN}`;
const POINT = { latitude: 39.951234, longitude: 32.654321 };
interface Office { org: string; host: string; email: string; props: Record<string, { id: string; slug: string }> }
const O: Record<string, Office> = {};
const users: string[] = [];

test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined, args: [`--host-resolver-rules=MAP *-${RUN}.e2e.test 127.0.0.1`] } });
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
function ok<T>(r: { data: T; error: unknown }): NonNullable<T> {
  if (r.error) throw r.error;
  return r.data as NonNullable<T>;
}

async function listing(key: string, name: string, row: Record<string, unknown>) {
  const db = service!;
  const type = ok(await db.from('property_types').select('id').eq('slug', 'daire').single());
  const district = ok(await db.from('districts').select('id, city_id').limit(1).single());
  const { status, ...rest } = row;
  const p = ok(
    await db.from('properties').insert({
      organization_id: O[key].org, title: `${name} deneme ilanı ${RUN}`, listing_type: 'sale', property_type_id: type.id, category: 'konut', city_id: district.city_id, district_id: district.id, slug: '', reference_no: '',
      status: 'draft', price: 1500000, currency: 'TRY', is_demo: true, description: 'İlan bilgisi testi için sentetik açıklama; gerçek kayıt değildir, yalnız yerelde durur.', ...rest,
    }).select('id').single(),
  );
  ok(await db.from('media_assets').insert({ organization_id: O[key].org, property_id: p.id, kind: 'property_photo', status: 'ready', public_base: '/demo/living-room', variant_widths: [320, 640, 960, 1440, 1920], width: 1920, height: 1280, sort_order: 0, is_cover: true }).select('id'));
  ok(await db.from('property_locations').upsert({ property_id: p.id, organization_id: O[key].org, address: ADDRESS, precision: 'approximate', ...POINT }).select('property_id'));
  if (status) ok(await db.from('properties').update({ status }).eq('id', p.id).select('id'));
  const saved = ok(await db.from('properties').select('slug').eq('id', p.id).single());
  O[key].props[name] = { id: p.id, slug: saved.slug };
}

async function office(key: string, family?: string) {
  const db = service!;
  const now = new Date().toISOString();
  const org = ok(await db.from('organizations').insert({ slug: `ld-${key}-${RUN}`, name: `İlan ${key} ${RUN}`, reference_prefix: await freePrefix(db, 'L'), status: 'active' }).select('id').single()).id as string;
  O[key] = { org, host: `ld-${key}-${RUN}.e2e.test`, email: `ld-${key}-${RUN}@example.test`, props: {} };
  ok(await db.from('organization_settings').insert({ organization_id: org, display_name: `İlan ${key} Gayrimenkul`, phone: '+903120000000', whatsapp: '+903120000000', address_city: 'Ankara', address_district: 'Çankaya' }).select('organization_id'));
  ok(await db.from('subscriptions').insert({ organization_id: org, plan_id: 'kurumsal', status: 'active' }).select('id'));
  ok(await db.from('organization_domains').insert({ organization_id: org, hostname: O[key].host, is_primary: true, verified_at: now, status: 'active', activated_at: now }).select('id'));
  if (family) {
    const design = compileManifest({ siteType: 'real-estate-office', designFamily: family, variants: {} }, parseSiteConfig({})).design;
    ok(await db.from('site_configs').upsert({ organization_id: org, published: design, draft: design, published_version: 1 }).select('organization_id'));
  }
}
const site = (key: string, path = '/') => `http://${O[key].host}:${PORT}${path}`;
const status = async (key: string, name: string) => ok(await service!.from('properties').select('status, deleted_at').eq('id', O[key].props[name].id).single());
const noOverflow = async (page: Page, where: string) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `yatay taşma ${where}`).toBeLessThanOrEqual(0);
/** Sayfadaki künye satırının değeri (dt → dd); satır yoksa null */
const fact = (page: Page, label: string) =>
  page.evaluate((l) => [...document.querySelectorAll('main dt')].filter((x) => x.textContent?.trim() === l).map((x) => x.parentElement?.querySelector('dd')?.textContent?.trim() ?? '').at(-1) ?? null, label);
/** Sayfa parça parça geldiği için dört satır tek seferde okunur ve sayfa tamamlanana kadar yinelenir */
const facts = async (page: Page) => Promise.all(['Brüt alan', 'Net alan', 'Ada', 'Parsel'].map((l) => fact(page, l)));
async function login(page: Page) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(O.panel.email);
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/admin(\/bugun)?(\?|$)/);
}

test.beforeAll(async () => {
  test.setTimeout(180_000);
  await office('panel');
  const u = await service!.auth.admin.createUser({ email: O.panel.email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'İlan Deneme' } });
  if (u.error) throw u.error;
  users.push(u.data.user.id);
  ok(await service!.from('organization_members').insert({ organization_id: O.panel.org, user_id: u.data.user.id, role: 'owner', status: 'active' }).select('organization_id'));
  await listing('panel', 'Netsiz', { gross_m2: 120 });
  await listing('panel', 'Alansiz', {});
  await listing('panel', 'Brutsuz', { net_m2: 90 });
  await listing('panel', 'Tam', { gross_m2: 130, net_m2: 110 });
  await listing('panel', 'Yayinda', { gross_m2: 140, net_m2: 115, status: 'published' });
  for (const [i, f] of CATALOG.entries()) {
    await office(`aile${i}`, f.id);
    await listing(`aile${i}`, 'Dolu', { gross_m2: 145, net_m2: 118, block_no: BLOCK, parcel_no: PARCEL, status: 'published' });
    await listing(`aile${i}`, 'Bos', { gross_m2: 99, status: 'published' });
  }
});
test.afterAll(async () => {
  for (const o of Object.values(O)) await service!.from('organizations').delete().eq('id', o.org);
  for (const id of users) await service!.auth.admin.deleteUser(id);
});

test('LD-01 yayınla ve onaya gönder eksik alanı sorar; bilerek devam edilebilir', async ({ page }) => {
  test.setTimeout(120_000);
  await login(page);
  const dialog = page.getByRole('alertdialog', { name: 'Alan bilgisi eksik' });
  await page.goto(`/admin/ilanlar/${O.panel.props.Netsiz.id}?adim=yayin`);
  await expect(page.locator('[data-area-warning]')).toContainText('Net alan yazılmamış.');
  await page.getByRole('button', { name: 'Yayınla', exact: true }).click();
  await expect(dialog).toContainText('Net alan yazılmamış.');
  await expect(dialog).not.toContainText(/brüt alan ve net alan yazılmamış/i);
  await dialog.getByRole('button', { name: 'Vazgeç' }).click();
  await expect(dialog).toHaveCount(0);
  expect((await status('panel', 'Netsiz')).status).toBe('draft');
  // Alanı yazmaya götürür; yazılınca uyarı kalkar ve soru sorulmaz
  await page.getByRole('button', { name: 'Yayınla', exact: true }).click();
  await dialog.getByRole('button', { name: 'Alanı şimdi yaz' }).click();
  await expect(page.locator('[data-area-warning]')).toContainText('Net alan yazılmamış.');
  await page.getByLabel('Net alan').fill('100');
  await expect(page.locator('[data-area-warning]')).toBeEmpty();
  await page.getByRole('button', { name: /Yayınlama/ }).first().click();
  await page.getByRole('button', { name: 'Yayınla', exact: true }).click();
  await expect(page.getByText('İlan yayınlandı.')).toBeVisible({ timeout: 30_000 });
  await expect(dialog).toHaveCount(0);

  // Onaya gönderirken iki alan da eksik; sonra bilerek yayın
  await page.goto(`/admin/ilanlar/${O.panel.props.Alansiz.id}?adim=yayin`);
  await page.getByRole('button', { name: 'Onaya gönder', exact: true }).click();
  await expect(dialog).toContainText('Brüt alan ve net alan yazılmamış.');
  await dialog.getByRole('button', { name: 'Yine de onaya gönder' }).click();
  await expect(page.getByText('İlan onaya gönderildi.')).toBeVisible({ timeout: 30_000 });
  expect((await status('panel', 'Alansiz')).status).toBe('pending');
  await page.getByRole('button', { name: 'Yayınla', exact: true }).click();
  await dialog.getByRole('button', { name: 'Yine de yayınla' }).click();
  await expect(page.getByText('İlan yayınlandı.')).toBeVisible({ timeout: 30_000 });
  expect((await status('panel', 'Alansiz')).status).toBe('published');
});

test('LD-02 toplu yayın ve geri yükleme eksik ilanları sayar', async ({ page }) => {
  test.setTimeout(120_000);
  await login(page);
  await page.goto('/admin/ilanlar');
  const pick = (name: string) => page.getByRole('checkbox', { name: `${name} deneme ilanı ${RUN} seç` }).filter({ visible: true }).check();
  await pick('Brutsuz');
  await pick('Tam');
  const bar = page.getByRole('region', { name: 'Toplu işlemler' });
  await bar.getByRole('button', { name: 'Yayınla', exact: true }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Alan bilgisi eksik' });
  await expect(dialog).toContainText('1 konut ilanında');
  await expect(dialog.getByRole('listitem')).toHaveCount(1);
  await expect(dialog.getByRole('listitem')).toContainText('Brutsuz');
  await expect(dialog.getByRole('listitem')).toContainText('Brüt alan yazılmamış.');
  for (const name of ['Brutsuz', 'Tam']) expect((await status('panel', name)).status, name).toBe('draft');
  await dialog.getByRole('button', { name: 'Yine de yayınla' }).click();
  await expect(page.getByText('2 ilan yayınlandı.')).toBeVisible({ timeout: 30_000 });
  for (const name of ['Brutsuz', 'Tam']) expect((await status('panel', name)).status, name).toBe('published');

  // Çöpten dönen ilan yayındaki hâline döner: aynı uyarı
  ok(await service!.from('properties').update({ deleted_at: new Date().toISOString() }).eq('id', O.panel.props.Brutsuz.id).select('id'));
  await page.goto('/admin/ilanlar?durum=cop');
  await pick('Brutsuz');
  await bar.getByRole('button', { name: 'Geri yükle' }).click();
  await expect(dialog).toContainText('Brüt alan yazılmamış.');
  await dialog.getByRole('button', { name: 'Vazgeç' }).click();
  expect((await status('panel', 'Brutsuz')).deleted_at).not.toBeNull();
});

test('LD-03 panelde yazılan ada / parsel ilan sayfasında görünür, silinince çıkmaz', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const { id, slug } = O.panel.props.Yayinda;
  const visitor = await (await browser.newContext()).newPage();
  const shown = async () => {
    await visitor.goto(site('panel', `/ilan/${slug}`));
    await expect.poll(() => fact(visitor, 'Net alan')).toBe('115 m²');
    return (await facts(visitor)).slice(2);
  };
  expect(await shown()).toEqual([null, null]);
  await login(page);
  await page.goto(`/admin/ilanlar/${id}?adim=ozellikler`);
  await expect(page.getByText('Doldurursanız ilan sayfasında görünür; taşınmazın yeri bulunabilir.')).toBeVisible();
  const warning = page.locator('[data-parcel-warning]');
  await expect(warning).toBeEmpty();
  await page.getByLabel('Ada no').fill('1234');
  await expect(warning).toContainText('Yaklaşık konum');
  await page.getByLabel('Parsel no').fill('56');
  await expect.poll(shown, { timeout: 30_000 }).toEqual(['1234', '56']);
  await page.getByLabel('Ada no').fill('');
  await expect.poll(shown, { timeout: 30_000 }).toEqual([null, '56']);
  await page.getByLabel('Parsel no').fill('');
  await expect.poll(shown, { timeout: 30_000 }).toEqual([null, null]);
  await visitor.context().close();
});

test('LD-04 her tasarım ailesinde brüt, net, ada ve parsel', async ({ page }) => {
  test.setTimeout(400_000);
  for (const [i, f] of CATALOG.entries()) {
    const key = `aile${i}`;
    for (const size of [DESKTOP, PHONE]) {
      await page.setViewportSize(size);
      const where = `${f.id} ${size.width}`;
      const res = await page.goto(site(key, `/ilan/${O[key].props.Dolu.slug}`));
      expect(res?.status(), where).toBe(200);
      await expect.poll(() => facts(page), { message: where }).toEqual(['145 m²', '118 m²', BLOCK, PARCEL]);
      for (const label of ['Brüt alan', 'Net alan', 'Ada', 'Parsel']) await expect(page.locator('main dt', { hasText: new RegExp(`^${label}$`) }).last(), `${where} ${label}`).toBeVisible();
      const html = await res!.text();
      for (const secret of [ADDRESS, String(POINT.latitude), String(POINT.longitude)]) expect(html.includes(secret), `${where}: ${secret}`).toBe(false);
      await noOverflow(page, where);
    }
    await page.goto(site(key, `/ilan/${O[key].props.Bos.slug}`));
    await expect.poll(() => facts(page), { message: f.id }).toEqual(['99 m²', null, null, null]);
  }
});

test('LD-05 ada / parsel yalnız yayındaki ilanın sayfasında', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const clean = (text: string, where: string) => {
    for (const v of [BLOCK, PARCEL]) expect(text.includes(v), `${where}: ${v}`).toBe(false);
  };
  const { slug, id } = O.aile0.props.Dolu;
  for (const [i, f] of CATALOG.entries()) {
    for (const path of ['/', '/satilik']) {
      const res = await page.goto(site(`aile${i}`, path));
      expect(res?.status(), `${f.id} ${path}`).toBe(200);
      clean(await res!.text(), `${f.id} ${path}`);
      if (path === '/satilik') {
        await expect(page.locator('main')).toContainText('145 m²');
        await expect(page.locator('main'), `${f.id}: kartta net alan`).toContainText('118 m²');
        await noOverflow(page, `${f.id} ${path}`);
      }
    }
  }
  await page.goto(site('aile0', `/ilan/${slug}`));
  const sitemap = await page.evaluate(async () => (await fetch('/sitemap.xml')).text());
  expect(sitemap).toContain('<urlset');
  clean(sitemap, 'site haritası');
  for (const text of await page.locator('script[type="application/ld+json"], head title, head meta').evaluateAll((els) => els.map((e) => e.outerHTML))) clean(text, 'baş bilgisi');
  // Karşılaştırma: sunucu eyleminin yanıtı
  await page.evaluate((x) => localStorage.setItem('eg:compare', JSON.stringify([x])), id);
  const answer = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().includes('/karsilastir'));
  await page.goto(site('aile0', '/karsilastir'));
  const compare = await (await answer).text();
  expect(compare).toContain(slug);
  clean(compare, 'karşılaştırma');
  // Yayından kalkan (satılan) ilanın sayfası açıktır ama ada / parsel göstermez
  ok(await service!.from('properties').update({ status: 'sold' }).eq('id', O.aile1.props.Dolu.id).select('id'));
  ok(await service!.from('properties').update({ block_no: '777', parcel_no: '888' }).eq('id', O.panel.props.Tam.id).select('id'));
  ok(await service!.from('properties').update({ status: 'sold' }).eq('id', O.panel.props.Tam.id).select('id'));
  const sold = await (await browser.newContext()).newPage();
  expect((await sold.goto(site('panel', `/ilan/${O.panel.props.Tam.slug}`)))?.status()).toBe(200);
  await expect.poll(() => facts(sold)).toEqual(['130 m²', '110 m²', null, null]);
  await sold.context().close();
  // Yayında olmayan ilanın panel önizlemesi (oturumla) alanı gösterir, ada / parseli göstermez
  await listing('panel', 'Taslak', { gross_m2: 150, net_m2: 125, block_no: BLOCK, parcel_no: PARCEL });
  await login(page);
  // Oturum çerezi Secure'dur; http deneme alan adı onu saklamaz. Aynı oturum ofisin alan adına elle taşınır
  await page.context().addCookies((await page.context().cookies(baseURL)).map((c) => ({ name: c.name, value: c.value, domain: O.panel.host, path: '/', secure: false })));
  expect((await page.goto(site('panel', `/onizleme/ilan/${O.panel.props.Taslak.id}`)))?.status()).toBe(200);
  await expect.poll(() => facts(page)).toEqual(['150 m²', '125 m²', null, null]);
  clean(await page.content(), 'panel önizlemesi');
});
