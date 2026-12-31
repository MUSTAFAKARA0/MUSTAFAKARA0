import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { CATALOG } from '../../src/site-factory/catalog';
import { compileManifest } from '../../src/site-factory/manifest';
import { parseSiteConfig } from '../../src/site-config/schema';
import { freePrefix } from '../support/org-prefix.mjs';
import { actionAnswer } from './action-answer';

/**
 * İlan bilgileri: yayından önceki eksik listesi, isteğe bağlı bilgiler ve ada / parsel. Geçici ofisler test sonunda silinir; yalnız yerel veritabanı.
 * İsteğe bağlı bilgilerin sütunları bekleyen geçişle gelir (listing_fields); yoksa alanların HİÇ çıkmadığı sınanır.
 *
 *  LD-01  yayınla ve onaya gönder: boş kalan bütün bilgiler tek pencerede; vazgeçilirse durum değişmez, bilerek devam edilebilir
 *  LD-02  toplu yayın ve çöpten geri yükleme: ilan başına eksik listesi, onaydan önce hiçbiri değişmez
 *  LD-03  ada / parsel panelde yazılınca ilan sayfasında görünür, silinince satır çıkmaz; panel uyarıyı gösterir
 *  LD-04  her tasarım ailesinde brüt, net, ada ve parsel görünür; boş alanın satırı çıkmaz; açık adres ve gerçek nokta sayfada yok
 *  LD-06  isteğe bağlı bilgiler: türe göre alanlar, sitede ve broşürde satır, kopyada değer; geçiş yokken alan çıkmaz ve kayıt çalışır
 *  LD-05  ada / parsel liste, ana sayfa, harita, karşılaştırma, arama motoru verisi, önizleme ve yayından kalkan ilanda yok
 *  LD-07  ilan listesi süzgeci: art arda yapılan değişiklikler birbirini silmez, boş alandan çıkmak ikinci kez gezinmez, alanlar adresle uyumlu
 *  LD-08  broşür telefonda okunur; masaüstünde ve baskıda üç sütun ve yanında QR
 *  LD-09  çok uzun tek sözcüklü başlık 360 px'te hiçbir tasarım ailesinde taşmaz
 *  LD-10  aynı başlık "benzer ilanlar" kartında da taşmaz; beş kart düzeninin hepsi denenir
 *  LD-13  bütün alanları dolu ilan sayfası 320, 360 ve 390 px'te hiçbir tasarım ailesinde ve detay düzeninde yana taşmaz
 *  LD-11  fiyat süzgeci yalnız ₺ ilanları gösterir; dışarıda dövizli ilan kaldıysa site ve panel aynı notu yazar
 *  LD-12  aidat ve depozitonun para birimi fiyattan ayrı seçilir; site, karşılaştırma, broşür ve kopya aynı işareti taşır; geçiş yokken ₺ kalır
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
const LONG = `Satılık${'çokuzunbaşlık'.repeat(5)}`;
const BLOCK = `ADA${RUN}`;
const PARCEL = `PRS${RUN}`;
const ADDRESS = `Gizli Sokak ${RUN}`;
const POINT = { latitude: 39.951234, longitude: 32.654321 };
interface Office { org: string; host: string; email: string; props: Record<string, { id: string; slug: string }> }
const EXTRAS = { energy_class: 'C', occupancy_permit: 'var', has_encumbrance: false, toilet_count: 2, transit_distance_m: 350 };
const EXTRA_ROWS = { 'Enerji kimlik sınıfı': 'C', 'İskân (yapı kullanma izni)': 'Var', Tuvalet: '2', 'İpotek ya da haciz': 'Yok', 'Durağa mesafe': 'Yaklaşık 350 m' };
/** listing_fields geçişi uygulanmış mı (CI'da uygulanmış olmalı) */
let ready = false;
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

  const district = ok(await db.from('districts').select('id, city_id').limit(1).single());
  const { status, type: typeSlug = 'daire', ...rest } = row;
  const type = ok(await db.from('property_types').select('id').eq('slug', typeSlug as string).single());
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
  ok(await db.from('organization_settings').insert({ organization_id: org, display_name: `İlan ${key} Gayrimenkul`, phone: '+903120000000', whatsapp: '+903120000000', address_city: 'Ankara', address_district: 'Çankaya', license_no: key === 'panel' ? '0600001' : null }).select('organization_id'));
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
  ready = !(await service!.from('properties').select('closed_on').limit(1)).error;
  if (!ready && process.env.CI) throw new Error('CI: listing_fields geçişi uygulanmamış');
  const filled = { block_no: '1', parcel_no: '2', ...(ready ? EXTRAS : {}) };
  await office('panel');
  const u = await service!.auth.admin.createUser({ email: O.panel.email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'İlan Deneme' } });
  if (u.error) throw u.error;
  users.push(u.data.user.id);
  ok(await service!.from('organization_members').insert({ organization_id: O.panel.org, user_id: u.data.user.id, role: 'owner', status: 'active' }).select('organization_id'));
  await listing('panel', 'Netsiz', { ...filled, gross_m2: 120 });
  await listing('panel', 'Alansiz', {});
  await listing('panel', 'Brutsuz', { ...filled, net_m2: 90 });
  await listing('panel', 'Tam', { ...filled, gross_m2: 130, net_m2: 110 });
  await listing('panel', 'Yayinda', { gross_m2: 140, net_m2: 115, status: 'published' });
  await listing('panel', 'Tarla', { type: 'tarla', category: 'arsa', gross_m2: 5200, status: 'published' });
  for (const [i, f] of CATALOG.entries()) {
    await office(`aile${i}`, f.id);
    await listing(`aile${i}`, 'Dolu', { gross_m2: 145, net_m2: 118, block_no: BLOCK, parcel_no: PARCEL, ...(ready ? EXTRAS : {}), status: 'published' });
    await listing(`aile${i}`, 'Bos', { gross_m2: 99, status: 'published' });
  }
});
test.afterAll(async () => {
  for (const o of Object.values(O)) await service!.from('organizations').delete().eq('id', o.org);
  for (const id of users) await service!.auth.admin.deleteUser(id);
});

test('LD-01 yayınla ve onaya gönder boş kalan bilgileri tek pencerede sorar; bilerek devam edilebilir', async ({ page }) => {
  test.setTimeout(120_000);
  await login(page);
  const dialog = page.getByRole('alertdialog', { name: 'Boş kalan bilgiler' });
  const note = page.locator('[data-missing-info]');
  await page.goto(`/admin/ilanlar/${O.panel.props.Netsiz.id}?adim=yayin`);
  await expect(note).toContainText('Boş kalan bilgiler: Net alan.');
  await page.getByRole('button', { name: 'Yayınla', exact: true }).click();
  await expect(dialog.getByRole('listitem')).toHaveText(['net alan']);
  await expect(dialog).not.toContainText(/zorunlu|gösterilmelidir|yasa/i);
  await dialog.getByRole('button', { name: 'Vazgeç' }).click();
  await expect(dialog).toHaveCount(0);
  expect((await status('panel', 'Netsiz')).status).toBe('draft');
  // Alanı yazmaya götürür; yazılınca uyarı kalkar ve soru sorulmaz
  await page.getByRole('button', { name: 'Yayınla', exact: true }).click();
  await dialog.getByRole('button', { name: 'Eksikleri şimdi yaz' }).click();
  await expect(page.locator('[data-area-warning]')).toContainText('Net alan yazılmamış.');
  await page.getByLabel('Net alan').fill('100');
  await expect(page.locator('[data-area-warning]')).toBeEmpty();
  await page.getByRole('button', { name: /Yayınlama/ }).first().click();
  await expect(note).toBeEmpty();
  await page.getByRole('button', { name: 'Yayınla', exact: true }).click();
  await expect(page.getByText('İlan yayınlandı.')).toBeVisible({ timeout: 30_000 });
  await expect(dialog).toHaveCount(0);

  // Onaya gönderirken hiçbir bilgi yok: hepsi aynı pencerede; sonra bilerek yayın
  await page.goto(`/admin/ilanlar/${O.panel.props.Alansiz.id}?adim=yayin`);
  await page.getByRole('button', { name: 'Onaya gönder', exact: true }).click();
  await expect(dialog.getByRole('listitem')).toHaveText([
    'brüt alan', 'net alan', 'ada no', 'parsel no', ...(ready ? ['enerji kimlik sınıfı', 'iskân durumu', 'tuvalet sayısı', 'ipotek ya da haciz (var / yok)', 'durağa mesafe'] : []),
  ]);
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
  const dialog = page.getByRole('alertdialog', { name: 'Boş kalan bilgiler' });
  await expect(dialog).toContainText('1 ilanda');
  await expect(dialog.getByRole('listitem')).toHaveCount(1);
  await expect(dialog.getByRole('listitem')).toContainText('Brutsuz');
  await expect(dialog.getByRole('listitem')).toContainText('Brüt alan');
  for (const name of ['Brutsuz', 'Tam']) expect((await status('panel', name)).status, name).toBe('draft');
  await dialog.getByRole('button', { name: 'Yine de yayınla' }).click();
  await expect(page.getByText('2 ilan yayınlandı.')).toBeVisible({ timeout: 30_000 });
  for (const name of ['Brutsuz', 'Tam']) expect((await status('panel', name)).status, name).toBe('published');

  // Çöpten dönen ilan yayındaki hâline döner: aynı uyarı
  ok(await service!.from('properties').update({ deleted_at: new Date().toISOString() }).eq('id', O.panel.props.Brutsuz.id).select('id'));
  await page.goto('/admin/ilanlar?durum=cop');
  await pick('Brutsuz');
  await bar.getByRole('button', { name: 'Geri yükle' }).click();
  await expect(dialog.getByRole('listitem')).toContainText('Brüt alan');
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
      for (const [label, value] of Object.entries(EXTRA_ROWS)) expect(await fact(page, label), `${where} ${label}`).toBe(ready ? value : null);
      const html = await res!.text();
      for (const secret of [ADDRESS, String(POINT.latitude), String(POINT.longitude)]) expect(html.includes(secret), `${where}: ${secret}`).toBe(false);
      await noOverflow(page, where);
    }
    await page.goto(site(key, `/ilan/${O[key].props.Bos.slug}`));
    await expect.poll(() => facts(page), { message: f.id }).toEqual(['99 m²', null, null, null]);
    for (const label of Object.keys(EXTRA_ROWS)) expect(await fact(page, label), `${f.id} boş ${label}`).toBeNull();
  }
});

test('LD-06 isteğe bağlı bilgiler türe göre çıkar; site, broşür ve kopya aynı değeri taşır', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const { id, slug } = O.panel.props.Tarla;
  await login(page);
  await page.goto(`/admin/ilanlar/${id}?adim=ozellikler`);
  await expect(page.getByRole('heading', { name: 'Tapu ve işlem' })).toBeVisible();
  const visitor = await (await browser.newContext()).newPage();
  const rows = async () => {
    await visitor.goto(site('panel', `/ilan/${slug}`));
    await expect.poll(() => fact(visitor, 'Alan')).toBe('5.200 m²');
    return Promise.all(['Hisse durumu', 'Ekili / dikili ürün', 'İpotek ya da haciz', 'Durağa mesafe', 'Enerji kimlik sınıfı'].map((l) => fact(visitor, l)));
  };
  if (!ready) {
    // Geçiş uygulanmamış: alan yok, kayıt çalışır
    await expect(page.getByRole('heading', { name: 'Ek bilgiler' })).toHaveCount(0);
    await page.getByLabel('Gabari').fill('Serbest');
    await expect(page.getByText(/Kaydedildi/)).toBeVisible({ timeout: 30_000 });
    expect(await rows()).toEqual([null, null, null, null, null]);
    await visitor.context().close();
    return;
  }
  // Arazide enerji, iskân ve tuvalet sorulmaz
  for (const label of ['Enerji kimlik sınıfı', 'İskân (yapı kullanma izni)', 'Tuvalet sayısı']) await expect(page.getByLabel(label)).toHaveCount(0);
  await expect(page.getByLabel('Payda', { exact: true })).toHaveCount(0);
  await page.getByLabel('Hisse durumu').selectOption('hisseli');
  await page.getByLabel('Pay', { exact: true }).fill('3000');
  await page.getByLabel('Payda', { exact: true }).fill('240');
  await expect(page.getByText('Pay, paydadan büyük olamaz')).toBeVisible();
  await page.getByLabel('Pay', { exact: true }).fill('120');
  await page.getByLabel('Payda', { exact: true }).fill('2400');
  await page.getByLabel('Ekili / dikili ürün').fill('Buğday');
  await page.getByRole('group', { name: 'İpotek ya da haciz' }).getByRole('button', { name: 'Var', exact: true }).click();
  await page.getByLabel('Durağa mesafe').fill('800');
  await expect.poll(rows, { timeout: 30_000 }).toEqual(['Hisseli (120/2.400)', 'Buğday', 'Var', 'Yaklaşık 800 m', null]);
  await noOverflow(page, 'özellikler adımı');
  // Broşür aynı satırları basar
  await page.goto(`/admin/ilanlar/${id}/brosur`);
  for (const text of ['Hisseli (120/2.400)', 'Buğday', 'Yaklaşık 800 m']) await expect(page.locator('main dd', { hasText: text })).toBeVisible();
  // Kopya: değerler gelir
  await page.goto('/admin/ilanlar');
  await page.getByRole('button', { name: `Tarla deneme ilanı ${RUN} için işlemler` }).filter({ visible: true }).click();
  await page.getByRole('menuitem', { name: 'Kopyasını oluştur' }).click();
  await expect(page).not.toHaveURL(/\/admin\/ilanlar(\?|$)/, { timeout: 30_000 });
  const copy = ok(await service!.from('properties').select('status, share_status, share_numerator, share_denominator, crop_info, has_encumbrance, transit_distance_m, closed_on').eq('organization_id', O.panel.org).like('title', 'Tarla%(kopya)').single());
  expect(copy).toEqual({ status: 'draft', share_status: 'hisseli', share_numerator: 120, share_denominator: 2400, crop_info: 'Buğday', has_encumbrance: true, transit_distance_m: 800, closed_on: null });
  // Boşaltılan bilginin satırı kalkar
  await page.goto(`/admin/ilanlar/${id}?adim=ozellikler`);
  await page.getByLabel('Ekili / dikili ürün').fill('');
  await expect.poll(async () => (await rows())[1], { timeout: 30_000 }).toBeNull();
  await visitor.context().close();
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
  const compare = await actionAnswer(page, site('aile0', '/karsilastir'));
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

test('LD-07 ilan listesi süzgecinde art arda yapılan değişikliklerin hepsi kalır', async ({ page }) => {
  test.setTimeout(150_000);
  // Süzgecin kendi gezinmeleri `gate` açılana kadar yanıtsız bekler: ikinci değişiklik kesin olarak ilki sürerken yapılır
  let gate = Promise.resolve();
  let open = () => {};
  const asked: string[] = [];
  const hold = () => {
    asked.length = 0;
    gate = new Promise<void>((resolve) => (open = resolve));
  };
  await page.clock.install();
  await login(page);
  await page.route((u) => u.pathname === '/admin/ilanlar', async (route) => {
    const h = route.request().headers();
    if (h.rsc && !h['next-router-prefetch']) {
      asked.push(new URL(route.request().url()).search);
      await gate;
    }
    await route.continue().catch(() => {}); // yerini yeni gezinmeye bırakan istek iptal edilmiştir
  });
  const [q, min, max] = [page.locator('#listing-search'), page.getByLabel('En düşük fiyat'), page.getByLabel('En yüksek fiyat')];
  const [type, date, category] = ['İlan türü', 'Eklenme tarihi', 'Kategori'].map((l) => page.getByLabel(l, { exact: true }));
  const visit = async (path: string) => {
    await page.goto(path);
    await expect(min).toBeVisible();
    await page.waitForFunction(() => Object.keys(document.querySelector('#listing-search') ?? {}).some((k) => k.startsWith('__reactProps')));
  };
  const query = () => Object.fromEntries([...new URL(page.url()).searchParams].filter(([k]) => k !== '_rsc'));

  for (const size of [DESKTOP, PHONE]) {
    await page.setViewportSize(size);
    const at = `${size.width}`;
    // En düşük ve en yüksek art arda
    await visit('/admin/ilanlar');
    hold();
    await min.fill('1000000');
    await min.press('Tab');
    await expect(max).toBeFocused();
    await max.fill('2000000');
    await max.press('Tab');
    open();
    await expect.poll(query, { message: at }).toEqual({ fiyat_min: '1000000', fiyat_max: '2000000' });
    await expect(min).toHaveValue('1.000.000');
    await expect(max).toHaveValue('2.000.000');

    // Tek fiyat, iki kez Tab: uygulanır ve boş alandan çıkmak yeniden gezinmez
    await visit('/admin/ilanlar');
    hold();
    await min.fill('1500000');
    await min.press('Tab');
    await max.press('Tab');
    open();
    await expect.poll(query, { message: at }).toEqual({ fiyat_min: '1500000' });
    await expect(min).toHaveValue('1.500.000');
    expect(asked.filter((s) => s.includes('fiyat_')), `${at}: tek gezinme`).toHaveLength(1);

    // Fiyat, seçim kutuları ve arama birbirini silmez
    await visit('/admin/ilanlar');
    hold();
    await min.fill('1200000');
    await min.press('Tab');
    await type.selectOption('sale');
    await category.selectOption('konut');
    await q.fill('deneme');
    await page.clock.fastForward(1000);
    await date.selectOption('30');
    open();
    await expect.poll(query, { message: at }).toEqual({ fiyat_min: '1200000', tip: 'sale', kategori: 'konut', q: 'deneme', tarih: '30' });

    // Temizle: bekleyen gezinme ve bekleyen arama geri gelmez; durum sekmesi kalır
    await visit('/admin/ilanlar?durum=published&tip=sale');
    hold();
    await category.selectOption('konut');
    await q.fill('geri gelmesin');
    await page.getByRole('button', { name: 'Filtreleri temizle' }).click();
    await page.clock.fastForward(1000);
    open();
    await expect.poll(query, { message: at }).toEqual({ durum: 'published' });
    await expect(q).toHaveValue('');
    expect(asked.some((s) => s.includes('q=')), `${at}: temizlenen arama gönderilmez`).toBe(false);

    // Adres dışarıdan değişirse (bağlantı, geri tuşu) alanlar ona uyar
    await visit('/admin/ilanlar?fiyat_min=1100000&q=deneme');
    hold();
    open();
    await page.evaluate(() => {
      const a = [...document.querySelectorAll<HTMLAnchorElement>('main a[href*="durum=draft"]')][0];
      a.click();
    });
    await expect.poll(query, { message: at }).toEqual({ durum: 'draft' });
    await expect(min).toHaveValue('');
    await expect(q).toHaveValue('');
    await min.fill('1300000');
    await min.press('Tab');
    await expect.poll(() => query().fiyat_min, { message: at }).toBe('1300000');
    await page.goBack();
    await expect.poll(query, { message: at }).toEqual({ fiyat_min: '1100000', q: 'deneme' });
    await expect(min).toHaveValue('1.100.000');
    await expect(q).toHaveValue('deneme');
    await expect(max).toHaveValue('');
  }
});

test('LD-08 broşür telefonda okunur; masaüstü ve baskı üç sütun', async ({ page }) => {
  await login(page);
  await page.goto(`/admin/ilanlar/${O.panel.props.Netsiz.id}/brosur`);
  const facts = page.locator('main dl');
  const qr = page.getByRole('img', { name: 'İlan sayfasının QR kodu' });
  const shape = async () => {
    const [box, code] = [(await facts.boundingBox())!, (await qr.boundingBox())!];
    return { columns: await facts.evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length), width: box.width, beside: code.x >= box.x + box.width };
  };
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 844 });
    const s = await shape();
    expect(s.columns, `${width}`).toBe(2);
    expect(s.beside, `${width}: QR altta`).toBe(false);
    expect(s.width, `${width}: kutu genişliği`).toBeGreaterThan(width * 0.65);
    await noOverflow(page, `broşür ${width}`);
  }
  // Baskı, ekran telefon genişliğindeyken de aynı kalır
  await page.emulateMedia({ media: 'print' });
  expect(await shape()).toMatchObject({ columns: 3, beside: true });
  await page.emulateMedia({ media: 'screen' });
  await page.setViewportSize(DESKTOP);
  expect(await shape()).toMatchObject({ columns: 3, beside: true });
});

test('LD-09 çok uzun tek sözcüklü başlık 360 px ekranda taşmaz', async ({ page }) => {
  test.setTimeout(200_000);
  await page.setViewportSize({ width: 360, height: 780 });
  const bad: string[] = [];
  for (const [i, f] of CATALOG.entries()) {
    await listing(`aile${i}`, 'Uzun', { title: LONG, gross_m2: 99, status: 'published' });
    expect((await page.goto(site(`aile${i}`, `/ilan/${O[`aile${i}`].props.Uzun.slug}`)))?.status(), f.id).toBe(200);
    const h1 = page.getByRole('heading', { level: 1 });
    await expect(h1).toHaveText(LONG);
    const over = await h1.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return Math.max(range.getBoundingClientRect().right - document.documentElement.clientWidth, el.scrollWidth - el.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth);
    });
    if (over > 0) bad.push(`${f.id}: ${Math.round(over)} px`);
  }
  expect(bad).toEqual([]);
});

test('LD-10 çok uzun tek sözcüklü başlık benzer ilan kartında 360 px ekranda taşmaz', async ({ page }) => {
  test.setTimeout(200_000);
  await page.setViewportSize({ width: 360, height: 780 });
  const title = `Kiralık${'çokuzunbaşlık'.repeat(5)}`;
  const bad: string[] = [];
  const layouts = new Set<string>();
  for (const [i, f] of CATALOG.entries()) {
    await listing(`aile${i}`, 'UzunKart', { title, gross_m2: 99, status: 'published' });
    // Sayfası daha önce açılmamış ilan: önbellekteki sayfada yeni kart görünmez
    await listing(`aile${i}`, 'KartAna', { gross_m2: 99, status: 'published' });
    expect((await page.goto(site(`aile${i}`, `/ilan/${O[`aile${i}`].props.KartAna.slug}`)))?.status(), f.id).toBe(200);
    const heading = page.locator('section[aria-labelledby="benzer"] .property-card h3').filter({ hasText: title });
    await expect(heading, f.id).toHaveCount(1);
    layouts.add((await page.locator('[data-site-card-layout]').first().getAttribute('data-site-card-layout')) ?? 'yok');
    const over = await heading.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el.querySelector('a')!.firstChild!);
      const card = el.closest('.property-card')!.getBoundingClientRect();
      return Math.max(range.getBoundingClientRect().right - card.right, card.right - document.documentElement.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth);
    });
    if (over > 0) bad.push(`${f.id}: ${Math.round(over)} px`);
  }
  expect([...layouts].sort()).toEqual(['compact', 'editorial', 'horizontal', 'overlay', 'standard']);
  expect(bad).toEqual([]);
});

test('LD-13 bütün alanları dolu ilan sayfası dar telefonda yana taşmaz', async ({ page }) => {
  test.setTimeout(240_000);
  const db = service!;
  const features = ok(await db.from('features').select('id'));
  const embedsReady = !(await db.from('properties').select('video_ref').limit(1)).error;
  if (!embedsReady && process.env.CI) throw new Error('CI: listing_embeds geçişi uygulanmamış');
  const embeds = embedsReady ? { video_ref: 'youtube:AbCdEf12345', tour_ref: 'matterport:AbCdEf12345' } : {};
  const common = { price: 128750000, price_negotiable: true, block_no: BLOCK, parcel_no: PARCEL, deed_status: 'kat-irtifaki', usage_status: 'mulk-sahibi', credit_eligible: true, investment_suitable: true, swap_available: true, ...(ready ? EXTRAS : {}), ...embeds, status: 'published' };
  const home = { ...common, gross_m2: 1450, net_m2: 1180, room_count: 10, living_room_count: 2, floor: 'yuksek-giris', total_floors: 24, building_age: 12, heating: 'merkezi-pay-olcer', parking: 'acik-kapali', in_complex: true, complex_name: 'Deneme Bahçeli Konutları Sitesi', dues: 24500, deposit: 350000, facades: ['kuzey', 'guney', 'dogu', 'bati'], views: ['sehir', 'doga', 'park', 'gol', 'dag'] };
  const land = { ...common, type: 'tarla', category: 'arsa', gross_m2: 5250000, zoning_status: 'konut-ticari', floor_area_ratio: 1.25, height_limit: 'Serbest' };
  const bad: string[] = [];
  const layouts = new Set<string>();
  for (const [i, f] of CATALOG.entries()) {
    const key = `aile${i}`;
    layouts.add(f.style.slots?.listingDetail ?? 'standard');
    await listing(key, 'Genis', home);
    await listing(key, 'GenisArsa', land);
    for (const name of ['Genis', 'GenisArsa']) {
      const { id, slug } = O[key].props[name];
      ok(await db.from('property_features').insert(features.map((x) => ({ property_id: id, feature_id: x.id, organization_id: O[key].org }))).select('feature_id'));
      await page.setViewportSize({ width: 320, height: 780 });
      expect((await page.goto(site(key, `/ilan/${slug}`)))?.status(), f.id).toBe(200);
      await expect(page.locator('#benzer')).toBeAttached();
      await page.evaluate(() => document.fonts.ready);
      for (const width of [320, 360, 390]) {
        await page.setViewportSize({ width, height: 780 });
        const over = await page.evaluate(() => {
          const view = document.documentElement.clientWidth;
          const px = document.documentElement.scrollWidth - view;
          if (px <= 0) return null;
          const wide = [...document.querySelectorAll('main *')].filter((e) => e.getBoundingClientRect().right > view + 0.5 && !e.closest('[aria-hidden]')).at(-1);
          return `${px} px (${wide?.tagName.toLowerCase()} "${wide?.textContent?.trim().slice(0, 30)}")`;
        });
        if (over) bad.push(`${f.id} ${name} ${width}: ${over}`);
      }
    }
  }
  expect([...layouts].sort()).toEqual(['immersive', 'information-first', 'map-first', 'standard']);
  expect(bad).toEqual([]);
});

test('LD-11 fiyat süzgeci yalnız ₺ ilanlar; dövizli ilan dışarıda kaldıysa sitede ve panelde aynı not', async ({ page }) => {
  await listing('panel', 'Dolarlı', { price: 1200000, currency: 'USD', gross_m2: 88, status: 'published' });
  await listing('panel', 'Euro taslak', { price: 300, currency: 'EUR', gross_m2: 88 });
  const note = page.getByTestId('currency-note');
  const text = (n: number) => `Fiyat filtresi yalnız ₺ ilanları gösterir. Dövizli ${n} ilan sonuçlara girmedi.`;
  const card = (name: string) => page.locator('main').getByRole('link', { name: new RegExp(`${name} deneme ilanı`) }).first();
  await login(page);
  for (const size of [DESKTOP, { width: 360, height: 800 }]) {
    await page.setViewportSize(size);
    // Site: tutarı aralıkta olan dolarlı ilan da ₺ aralığına girmez
    await page.goto(site('panel', '/ilanlar?fiyat_min=1000000&fiyat_max=2000000'));
    await expect(card('Yayinda')).toBeVisible();
    await expect(note).toHaveText(text(1));
    await expect(card('Dolarlı')).toHaveCount(0);
    await noOverflow(page, `site fiyat ${size.width}`);
    // Sonuç yokken de yazar; öteki süzgece uymayan dövizli ilan ve fiyatsız arama not çıkarmaz
    await page.goto(site('panel', '/ilanlar?fiyat_min=999999999999'));
    await expect(page.getByRole('heading', { name: 'Hiç ilan bulunamadı' })).toBeVisible();
    await expect(note).toHaveText(text(1));
    await page.goto(site('panel', '/arsa?fiyat_min=1000000'));
    await expect(card('Tarla')).toBeVisible();
    await expect(note).toHaveCount(0);
    await page.goto(site('panel', '/ilanlar?m2_min=80&m2_max=90'));
    await expect(card('Dolarlı')).toBeVisible();
    await expect(note).toHaveCount(0);

    // Panel: durum sekmesi sayımda da geçerli
    await page.goto('/admin/ilanlar?fiyat_min=100&fiyat_max=2000000');
    await expect(note).toHaveText(text(2));
    await expect(card('Yayinda')).toBeVisible();
    await expect(card('Dolarlı')).toHaveCount(0);
    await noOverflow(page, `panel fiyat ${size.width}`);
    // 0 süzgeç değildir: dövizli ilan listede kalır, not çıkmaz
    for (const path of [site('panel', '/ilanlar?fiyat_min=0'), '/admin/ilanlar?fiyat_min=0']) {
      await page.goto(path);
      await expect(card('Dolarlı')).toBeVisible();
      await expect(note).toHaveCount(0);
    }
    await page.goto('/admin/ilanlar?durum=published&fiyat_min=100');
    await expect(note).toHaveText(text(1));
    await page.goto('/admin/ilanlar?durum=published');
    await expect(card('Dolarlı')).toBeVisible();
    await expect(note).toHaveCount(0);
  }
});

test('LD-12 aidat ve depozito kendi para birimiyle görünür', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const feeReady = !(await service!.from('properties').select('deposit_currency').limit(1)).error;
  if (!feeReady && process.env.CI) throw new Error('CI: fee_currency geçişi uygulanmamış');
  await listing('panel', 'Kira', { listing_type: 'rent', price: 1500, currency: 'USD', dues: 2000, deposit: 3000, gross_m2: 100, net_m2: 90, status: 'published' });
  const { id, slug } = O.panel.props.Kira;
  const visitor = await (await browser.newContext()).newPage();
  const fees = async () => {
    await visitor.goto(site('panel', `/ilan/${slug}`));
    await expect.poll(() => fact(visitor, 'Net alan')).toBe('90 m²');
    return Promise.all(['Aidat', 'Depozito'].map((l) => fact(visitor, l)));
  };
  // Seçilmemişse ₺: fiyatın dolar olması iki tutarı değiştirmez
  expect(await fees()).toEqual(['2.000 ₺ / ay', '3.000 ₺']);
  await login(page);
  await page.goto(`/admin/ilanlar/${id}?adim=temel`);
  await expect(page.getByLabel('Depozito', { exact: true })).toHaveValue('3.000');
  if (!feeReady) {
    // Geçiş uygulanmamış: seçim çıkmaz, tutar kaydedilir
    await expect(page.getByLabel(/para birimi$/i)).toHaveCount(1);
    await page.getByLabel('Depozito', { exact: true }).fill('3500');
    await expect.poll(fees, { timeout: 30_000 }).toEqual(['2.000 ₺ / ay', '3.500 ₺']);
    await visitor.context().close();
    return;
  }
  await expect(page.getByLabel('Para birimi', { exact: true })).toHaveValue('USD');
  await expect(page.getByLabel('Aidatın para birimi')).toHaveValue('TRY');
  await page.getByLabel('Depozitonun para birimi').selectOption('USD');
  await expect.poll(fees, { timeout: 30_000 }).toEqual(['2.000 ₺ / ay', '3.000 $']);
  await page.getByLabel('Aidatın para birimi').selectOption('EUR');
  await expect.poll(fees, { timeout: 30_000 }).toEqual(['2.000 € / ay', '3.000 $']);
  for (const size of [PHONE, DESKTOP]) {
    await page.setViewportSize(size);
    await noOverflow(page, `temel bilgiler ${size.width}`);
  }
  await visitor.evaluate((x) => localStorage.setItem('eg:compare', JSON.stringify([x])), id);
  await visitor.goto(site('panel', '/karsilastir'));
  await expect(visitor.getByRole('row', { name: /^Aidat/ })).toContainText('2.000 €');
  await page.goto(`/admin/ilanlar/${id}/brosur`);
  await expect(page.locator('main dd', { hasText: '2.000 €' })).toBeVisible();
  await page.goto('/admin/ilanlar');
  await page.getByRole('button', { name: `Kira deneme ilanı ${RUN} için işlemler` }).filter({ visible: true }).click();
  await page.getByRole('menuitem', { name: 'Kopyasını oluştur' }).click();
  await expect(page).not.toHaveURL(/\/admin\/ilanlar(\?|$)/, { timeout: 30_000 });
  const copy = ok(await service!.from('properties').select('currency, dues_currency, deposit_currency').eq('organization_id', O.panel.org).like('title', 'Kira%(kopya)').single());
  expect(copy).toEqual({ currency: 'USD', dues_currency: 'EUR', deposit_currency: 'USD' });
  await visitor.context().close();
});
