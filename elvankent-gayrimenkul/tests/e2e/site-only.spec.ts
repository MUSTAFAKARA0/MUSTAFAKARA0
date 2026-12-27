import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { CATALOG } from '../../src/site-factory/catalog';
import { compileManifest } from '../../src/site-factory/manifest';
import { parseSiteConfig } from '../../src/site-config/schema';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * "Yalnız site ve ilan" kipi (ofis bazında; varsayılan kapalı). Geçici ofisler test sonunda silinir; yalnız yerel veritabanı.
 *
 *  SOE-01  konsol: kayıtlı ofiste açılmaz (sayılar görünür, kayıt durur); boş ofiste açılır
 *  SOE-02  açılmadan önce yüklenmiş form gönderilirse kayıt oluşmaz, ziyaretçi telefona yönlendirilir
 *  SOE-03  panel: menüde müşteri bölümü ve zil yok; doğrudan adresler ve dışa aktarma kapalı; ilanda adres notu yok, uyarı var
 *  SOE-04  site, masaüstü ve telefon: form yerine telefon ve WhatsApp; sunum adresi ve ucu kapalı; favori çalışır
 *  SOE-05  her tasarım ailesinde ilan ve iletişim sayfasında form yok, telefon ve WhatsApp var, sayfa taşmaz
 *  SOE-06  numarası olmayan ofiste bozuk ya da boş düğme yok
 *  SOE-07  işaretsiz ofiste panel ve site eskisi gibi
 *  SOE-08  görüntülenme: kipli ofiste ziyaret olay ve QR kaydı yazmaz, panel açıklama gösterir; işaretsiz ofiste sayılır ve grafik görünür
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const adminEmail = process.env.E2E_ADMIN_EMAIL;
const adminPassword = process.env.E2E_ADMIN_PASSWORD;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const PORT = new URL(baseURL).port || '80';
test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey || !adminEmail || !adminPassword, 'Supabase anahtarları ya da E2E_ADMIN_* tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Soe-${randomBytes(6).toString('hex')}-7d`;
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };
interface Office { org: string; host: string; prop: string; slug: string; email: string }
const O: Record<string, Office> = {};
const users: string[] = [];
let available = false;

test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined, args: [`--host-resolver-rules=MAP *-${RUN}.e2e.test 127.0.0.1`] } });
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
function ok<T>(r: { data: T; error: unknown }): NonNullable<T> {
  if (r.error) throw r.error;
  return r.data as NonNullable<T>;
}

async function office(key: string, opts: { phone?: string | null; family?: string; marked?: boolean; member?: boolean } = {}) {
  const db = service!;
  const now = new Date().toISOString();
  const org = ok(await db.from('organizations').insert({ slug: `soe-${key}-${RUN}`, name: `Kip ${key} ${RUN}`, reference_prefix: await freePrefix(db, 'S'), status: 'active' }).select('id').single()).id as string;
  const o: Office = { org, host: `soe-${key}-${RUN}.e2e.test`, prop: '', slug: '', email: `soe-${key}-${RUN}@example.test` };
  O[key] = o;
  const phone = opts.phone === undefined ? '+903120000000' : opts.phone;
  ok(await db.from('organization_settings').insert({ organization_id: org, display_name: `Kip ${key} Gayrimenkul`, phone, whatsapp: phone, address_city: 'Ankara', address_district: 'Çankaya', service_area: 'Ankara' }).select('organization_id'));
  ok(await db.from('subscriptions').insert({ organization_id: org, plan_id: 'kurumsal', status: 'active' }).select('id'));
  ok(await db.from('organization_domains').insert({ organization_id: org, hostname: o.host, is_primary: true, verified_at: now, status: 'active', activated_at: now }).select('id'));
  if (opts.family) {
    const design = compileManifest({ siteType: 'real-estate-office', designFamily: opts.family, variants: {} }, parseSiteConfig({})).design;
    ok(await db.from('site_configs').upsert({ organization_id: org, published: design, draft: design, published_version: 1 }).select('organization_id'));
  }
  const type = ok(await db.from('property_types').select('id').eq('slug', 'daire').single());
  const district = ok(await db.from('districts').select('id, city_id').limit(1).single());
  const p = ok(
    await db.from('properties').insert({ organization_id: org, title: `Kip ilanı ${key} satılık daire`, listing_type: 'sale', property_type_id: type.id, category: 'konut', city_id: district.city_id, district_id: district.id, slug: '', reference_no: '', status: 'draft', price: 1500000, currency: 'TRY', is_demo: true, description: 'Kip testi için sentetik ilan açıklaması; gerçek kayıt değildir, yalnız yerelde.' }).select('id').single(),
  );
  o.prop = p.id;
  ok(await db.from('media_assets').insert({ organization_id: org, property_id: p.id, kind: 'property_photo', status: 'ready', public_base: '/demo/living-room', variant_widths: [320, 640, 960, 1440, 1920], width: 1920, height: 1280, sort_order: 0, is_cover: true }).select('id'));
  o.slug = ok(await db.from('properties').update({ status: 'published' }).eq('id', p.id).select('slug').single()).slug;
  if (opts.marked) ok(await db.from('org_feature_grants').insert({ organization_id: org, feature_key: 'org.site_only', enabled: true, reason: 'Kip testi' }).select('organization_id'));
  if (opts.member) {
    const u = await db.auth.admin.createUser({ email: o.email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'Kip Deneme' } });
    if (u.error) throw u.error;
    users.push(u.data.user.id);
    ok(await db.from('organization_members').insert({ organization_id: org, user_id: u.data.user.id, role: 'owner', status: 'active' }).select('organization_id'));
  }
}
const site = (key: string, path = '/') => `http://${O[key].host}:${PORT}${path}`;
const count = async (table: string, key: string) => {
  const r = await service!.from(table).select('*', { count: 'exact', head: true }).eq('organization_id', O[key].org);
  if (r.error) throw r.error;
  return r.count;
};
async function login(page: Page, path: string, email: string, password: string) {
  await page.goto(path);
  await page.getByLabel('E-posta').fill(email);
  await page.getByLabel('Şifre', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
}
/** Sayfada ziyaretçi formu yok (site araması ve bülten dışı): ad, telefon, onay kutusu alanı bulunmaz */
async function expectNoVisitorForm(page: Page, where: string) {
  await expect(page.locator('main input[name="fullName"], main input[name="phone"], main input[name="kvkk"], main textarea'), where).toHaveCount(0);
  await expect(page.locator('main a[href=""], main a[href="tel:"], main a[href$="wa.me/"]'), `${where}: bozuk düğme`).toHaveCount(0);
}
const noOverflow = async (page: Page, where: string) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `yatay taşma ${where}`).toBeLessThanOrEqual(0);

test.beforeAll(async () => {
  test.setTimeout(180_000);
  available = !(await service!.rpc('public_site_only', { p_org: '00000000-0000-0000-0000-000000000000' })).error;
  if (!available && process.env.CI) throw new Error('CI: bekleyen migration (site_only) uygulanmamış');
  if (!available) return;
  await office('kip', { member: true });
  await office('dolu');
  await office('acik', { member: true });
  await office('numarasiz', { phone: null, marked: true });
  for (const [i, f] of CATALOG.entries()) await office(`aile${i}`, { family: f.id, marked: true });
  ok(await service!.from('customers').insert({ organization_id: O.dolu.org, full_name: 'Test Kişi', phone: '0555 000 00 01' }).select('id'));
});
test.beforeEach(() => test.skip(!available, 'Bekleyen migration (site_only) uygulanmamış'));
test.afterAll(async () => {
  for (const o of Object.values(O)) await service!.from('organizations').delete().eq('id', o.org);
  for (const id of users) await service!.auth.admin.deleteUser(id);
});

test('SOE-01 ve SOE-02 konsol açar; önceden yüklenmiş form kayıt oluşturmaz', async ({ page, browser }) => {
  test.setTimeout(120_000);
  // Ziyaretçi formu kip açılmadan önce açmış
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(site('kip', '/iletisim'));
  const send = visitor.getByRole('button', { name: 'Mesajı gönder' });
  const form = visitor.locator('main form').filter({ has: send });
  await form.locator('[name="fullName"]').fill('Test Ziyaretçi');
  await form.locator('[name="phone"]').fill('0555 111 22 33');
  await form.locator('[name="message"]').fill('Bilgi almak istiyorum, teşekkürler.');
  await form.locator('[name="kvkk"]').check();

  await login(page, '/platform/giris', adminEmail!, adminPassword!);
  await expect(page).toHaveURL(/\/platform$/);
  const card = page.getByTestId('site-only');
  await page.goto(`/platform/organizasyonlar/${O.dolu.org}`);
  await expect(card).toHaveAttribute('data-state', 'off');
  await card.getByRole('button', { name: 'Kipi aç' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Kipi aç' }).click();
  await expect(page.getByText('Kip açılmadı: ofiste kayıt var (1 müşteri). Hiçbir kayıt silinmedi ya da değiştirilmedi.').first()).toBeVisible();
  await page.reload();
  await expect(card).toHaveAttribute('data-state', 'off');
  expect(await count('customers', 'dolu')).toBe(1);

  await page.goto(`/platform/organizasyonlar/${O.kip.org}`);
  await card.getByRole('button', { name: 'Kipi aç' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Kipi aç' }).click();
  await expect(card).toHaveAttribute('data-state', 'on');
  await expect(page.getByText('Ofisi yalnız site ve ilan kipine aldı').first()).toBeVisible();

  await send.click();
  await expect(visitor.getByText('Bu ofis form ile talep almıyor. Lütfen telefon veya WhatsApp ile ulaşın.').first()).toBeVisible();
  expect(await count('customers', 'kip')).toBe(0);
  expect(await count('leads', 'kip')).toBe(0);
  await visitor.context().close();
});

test('SOE-03 panel: müşteri bölümleri menüde, adreste ve uçta kapalı; ilan işleri açık', async ({ page }) => {
  test.setTimeout(180_000);
  await login(page, '/admin/giris', O.kip.email, PASSWORD);
  await expect(page).toHaveURL(/\/admin$/);
  const nav = page.getByRole('navigation', { name: 'Yönetim menüsü' }).first();
  await expect(nav.getByRole('link', { name: 'İlanlar', exact: true })).toBeVisible();
  for (const name of ['Bugün', 'Müşteriler', 'Talepler', 'Görevler', 'Eşleşmeler', 'Satış panosu', 'Takvim', 'Randevular', 'Koleksiyonlar']) {
    await expect(nav.getByRole('link', { name, exact: true }), name).toHaveCount(0);
  }
  await expect(nav).not.toContainText(/müşteri/i);
  await expect(page.getByRole('button', { name: /Bildirim/ })).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText(/talep|müşteri|randevu/i);

  const any = '00000000-0000-4000-8000-000000000001';
  for (const path of ['musteriler', `musteriler/${any}`, 'talepler', `talepler/${any}`, 'gorevler', 'eslesmeler', 'satis', 'satis/asamalar', 'takvim', 'randevular', 'koleksiyonlar', 'koleksiyonlar/yeni', `koleksiyonlar/${any}`, 'analitik?sekme=satis', 'analitik?sekme=ekip', 'analitik?sekme=talep']) {
    await page.goto(`/admin/${path}`);
    await expect(page, path).toHaveURL(/\/admin\/yetkisiz\?kip=site-ilan$/);
    await expect(page.getByRole('heading', { name: 'Bu bölüm ofisinizde kapalı' }), path).toBeVisible();
  }
  await page.goto('/admin/bugun');
  await expect(page).toHaveURL(/\/admin$/);
  for (const [path, status] of [['export/musteriler', 403], ['export/talepler', 403], [`musteriler/${any}/kisisel-veri`, 403], ['analitik/talep', 403], ['analitik/ekip', 403], ['gorev-hedef?tur=musteri&q=test', 403], ['export/ilanlar', 200]] as const) {
    expect((await page.request.get(`/api/admin/${path}`)).status(), path).toBe(status);
  }
  expect(await (await page.request.get('/api/admin/bildirimler?tam=1')).json()).toEqual({ ok: true, unread: 0, items: [] });

  await page.goto('/admin/ayarlar');
  await expect(page.getByRole('heading', { name: 'Veri dışa aktarma' })).toBeVisible();
  await expect(page.locator('#bildirimler')).toHaveCount(0);
  await page.goto('/admin/kullanicilar');
  await expect(page.getByRole('heading', { name: 'Kullanıcılar' }).first()).toBeVisible();
  // Rol açıklamaları kapalı işleri saymaz (liste, açılan yetkiler, yeni kullanıcı penceresi, Hesabım)
  await expect(page.getByText('İlan ekler ve yayınlar.', { exact: true })).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/müşteri|talep|randevu/i);
  await page.getByRole('button', { name: 'Yeni kullanıcı' }).click();
  await expect(page.getByRole('dialog')).toContainText('İlan ekler ve yayınlar.');
  await page.goto('/admin/hesap');
  await expect(page.getByText('Tüm yetkiler, abonelik ve sahiplik işlemleri.')).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/müşteri|talep|randevu/i);

  await page.goto(`/admin/ilanlar/${O.kip.prop}?adim=konum`);
  await expect(page.getByRole('heading', { name: 'Harita konumu', exact: true })).toBeVisible();
  await expect(page.locator('#loc-address')).toHaveCount(0);
  await page.goto(`/admin/ilanlar/${O.kip.prop}?adim=aciklama`);
  await expect(page.getByRole('note').filter({ hasText: 'Mal sahibinin adını' })).toBeVisible();
  const text = `Kipte düzenlenen sentetik ilan açıklaması ${RUN}; gerçek kayıt değildir.`;
  await page.getByLabel('İlan açıklaması').fill(text);
  await expect.poll(async () => ok(await service!.from('properties').select('description').eq('id', O.kip.prop).single()).description, { timeout: 20_000 }).toBe(text);
});

test('SOE-04 site: form yerine telefon ve WhatsApp (masaüstü ve telefon)', async ({ page }) => {
  test.setTimeout(120_000);
  for (const size of [DESKTOP, PHONE]) {
    await page.setViewportSize(size);
    for (const path of ['/iletisim', '/degerleme']) {
      expect((await page.goto(site('kip', path)))?.status(), path).toBe(200);
      await expectNoVisitorForm(page, `${path} ${size.width}`);
      const box = page.getByTestId('direct-contact');
      await expect(box.getByRole('link', { name: /Arayın/ })).toHaveAttribute('href', 'tel:+903120000000');
      await expect(box.getByRole('link', { name: /WhatsApp/ })).toHaveAttribute('href', /^https:\/\/wa\.me\/903120000000/);
      await noOverflow(page, `${path} ${size.width}`);
    }
    // Değerleme sayfası da alt bilgideki adla anılır: sekme başlığı, gezinti satırı ve arama motoru verisi
    await expect(page).toHaveTitle(/^Gayrimenkul değerleme(?! talebi)/);
    await expect(page.locator('main nav').getByText('Değerleme', { exact: true })).toBeVisible();
    expect(await page.locator('head, main').evaluateAll((els) => els.map((e) => e.innerHTML).join('\n').match(/değerleme talebi/gi))).toBeNull();
    await page.goto(site('kip', `/ilan/${O.kip.slug}`));
    await expectNoVisitorForm(page, `ilan ${size.width}`);
    const panel = page.locator('#iletisim-kutusu');
    await expect(panel.getByRole('link', { name: /Arayın/ })).toHaveAttribute('href', 'tel:+903120000000');
    await expect(panel.getByRole('link', { name: /WhatsApp/ })).toBeVisible();
    // Yapışkan çubukta "Bilgi al" yok, arama ve WhatsApp var
    if (size === DESKTOP) await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2));
    await expect(page.locator('a[href="#bilgi-talep"]')).toHaveCount(0);
    await noOverflow(page, `ilan ${size.width}`);
    await page.goto(site('kip'));
    await expect(page.getByRole('link', { name: 'İletişim formu' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Değerleme talebi oluştur' })).toHaveCount(0);
    await expect(page.locator('footer a[href="/degerleme"]')).toHaveText('Değerleme');
  }
  // Çubuk telefonda: Ara ve WhatsApp
  await page.goto(site('kip', `/ilan/${O.kip.slug}`));
  await expect(page.locator('.su-mbar').getByRole('link', { name: 'Ara', exact: true })).toBeVisible();
  await expect(page.locator('.su-mbar').getByRole('link', { name: 'WhatsApp' })).toBeVisible();
  // Sunum: sayfa ve uç kapalı
  expect((await page.goto(site('kip', '/s')))?.status()).toBe(404);
  expect((await page.goto(site('kip', `/koleksiyon/${'a'.repeat(43)}`)))?.status()).toBe(404);
  await page.goto(site('kip'));
  expect(await page.evaluate(async () => (await fetch('/api/sunum', { method: 'POST', body: JSON.stringify({ action: 'get', token: 'a'.repeat(43) }) })).json())).toEqual({ status: 'not_found' });
  // Favoriler tarayıcıda kalır, çalışmaya devam eder
  expect((await page.goto(site('kip', '/favoriler')))?.status()).toBe(200);
});

test('SOE-05 her tasarım ailesinde form yok, telefon ve WhatsApp var', async ({ page }) => {
  test.setTimeout(400_000);
  for (const [i, f] of CATALOG.entries()) {
    for (const size of [DESKTOP, PHONE]) {
      await page.setViewportSize(size);
      for (const path of [`/ilan/${O[`aile${i}`].slug}`, '/iletisim']) {
        const where = `${f.id} ${path.split('/')[1]} ${size.width}`;
        expect((await page.goto(site(`aile${i}`, path)))?.status(), where).toBe(200);
        await expectNoVisitorForm(page, where);
        await expect(page.locator('a[href="#bilgi-talep"]'), where).toHaveCount(0);
        const scope = page.locator(path === '/iletisim' ? '[data-testid="direct-contact"]' : '#iletisim-kutusu');
        await expect(scope.locator('a[href="tel:+903120000000"]'), where).toBeVisible();
        await expect(scope.locator('a[href^="https://wa.me/903120000000"]'), where).toBeVisible();
        await noOverflow(page, where);
      }
      await page.goto(site(`aile${i}`));
      await expect(page.getByText('İletişim formu', { exact: true }), `${f.id} ana sayfa`).toHaveCount(0);
      await expect(page.locator('footer'), `${f.id} alt bilgi`).not.toContainText('Değerleme talebi');
    }
  }
});

test('SOE-06 numarasız ofiste boş ya da bozuk düğme yok', async ({ page }) => {
  for (const size of [DESKTOP, PHONE]) {
    await page.setViewportSize(size);
    for (const path of ['/iletisim', '/degerleme', `/ilan/${O.numarasiz.slug}`]) {
      expect((await page.goto(site('numarasiz', path)))?.status(), path).toBe(200);
      await expectNoVisitorForm(page, `numarasız ${path}`);
      await expect(page.getByTestId('direct-contact')).toHaveCount(0);
      await expect(page.locator('main a[href^="tel:"], main a[href*="wa.me"], .su-mbar, .su-stickybar')).toHaveCount(0);
      await noOverflow(page, `numarasız ${path}`);
    }
  }
});

test('SOE-07 işaretsiz ofiste panel ve site eskisi gibi', async ({ page }) => {
  test.setTimeout(120_000);
  for (const size of [DESKTOP, PHONE]) {
    await page.setViewportSize(size);
    await page.goto(site('acik', '/iletisim'));
    await expect(page.getByRole('heading', { name: 'Bize yazın' })).toBeVisible();
    await expect(page.locator('main input[name="kvkk"], main [role="checkbox"]').first()).toBeVisible();
    await expect(page.getByTestId('direct-contact')).toHaveCount(0);
    await page.goto(site('acik', '/degerleme'));
    await expect(page.locator('main form').filter({ has: page.locator('[name="valuationLocation"]') })).toBeVisible();
    await expect(page).toHaveTitle(/^Gayrimenkul değerleme talebi/);
    await expect(page.locator('main nav').getByText('Değerleme talebi', { exact: true })).toBeVisible();
    await page.goto(site('acik', `/ilan/${O.acik.slug}`));
    await expect(page.locator('#bilgi-talep form')).toBeVisible();
    await expect(page.locator('#iletisim-kutusu a[href="tel:+903120000000"]')).toBeVisible();
    await expect(page.locator('footer a[href="/degerleme"]')).toHaveText('Değerleme talebi');
  }
  await page.setViewportSize(DESKTOP);
  await login(page, '/admin/giris', O.acik.email, PASSWORD);
  await expect(page).toHaveURL(/\/admin\/bugun$/);
  const nav = page.getByRole('navigation', { name: 'Yönetim menüsü' }).first();
  for (const name of ['Bugün', 'Müşteriler', 'Talepler', 'Randevular', 'Koleksiyonlar']) await expect(nav.getByRole('link', { name, exact: true }), name).toBeVisible();
  for (const [path, title] of [['musteriler', 'Müşteriler'], ['talepler', 'Talepler'], ['randevular', 'Randevular']] as const) {
    await page.goto(`/admin/${path}`);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  }
  expect((await page.request.get('/api/admin/export/musteriler')).status()).toBe(200);
  await page.goto('/admin/kullanicilar');
  await expect(page.getByText('İlan ekler, yayınlar; müşteri, talep ve randevuları yönetir.', { exact: true })).toBeVisible();
  await page.goto(`/admin/ilanlar/${O.acik.prop}?adim=konum`);
  await expect(page.locator('#loc-address')).toBeVisible();
  await expect(page.getByText('Mal sahibinin adını')).toHaveCount(0);
});

test('SOE-08 görüntülenme sayacı kipte yazılmaz; işaretsiz ofiste sayılır', async ({ browser }) => {
  test.setTimeout(180_000);
  const agent = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
  const context = await browser.newContext({ userAgent: agent, viewport: DESKTOP });
  const visitor = await context.newPage();
  // QR kodla açılan sayfanın sekme kaydı formda kullanılır: kipte form da kayıt da yoktur
  const qrMark = () => visitor.evaluate(() => window.sessionStorage.getItem('eg:qr-source'));
  const visit = async (key: string) => {
    const sent = visitor.waitForResponse((r) => r.url().endsWith('/api/track') && r.request().method() === 'POST');
    await visitor.goto(site(key, `/ilan/${O[key].slug}?kaynak=qr`));
    expect((await sent).status(), key).toBe(204);
  };
  await visit('acik');
  expect(await qrMark()).toBe('1');
  await expect.poll(() => count('property_events', 'acik')).toBeGreaterThan(0);
  const before = await count('property_events', 'kip');
  await visit('kip');
  expect(await qrMark(), 'kipte tarayıcıya QR kaydı yazılmaz').toBeNull();
  // İstek gövdesi doğrudan da gönderilir: yanıt 204 döndüğünde yazma bitmiştir
  for (const event of ['view', 'phone_click', 'whatsapp_click', 'share']) {
    expect(await visitor.evaluate(async (b) => (await fetch('/api/track', { method: 'POST', body: JSON.stringify(b) })).status, { propertyId: O.kip.prop, event })).toBe(204);
  }
  expect(await count('property_events', 'kip')).toBe(before);
  expect(before).toBe(0);
  expect(await count('property_stats', 'kip')).toBe(0);
  await context.close();

  for (const size of [DESKTOP, PHONE]) {
    const panel = await (await browser.newContext({ viewport: size })).newPage();
    await login(panel, '/admin/giris', O.kip.email, PASSWORD);
    await expect(panel).toHaveURL(/\/admin$/);
    const note = panel.getByTestId('site-only-counter');
    for (const path of ['', '/analitik', `/ilanlar/${O.kip.prop}?adim=yayin`]) {
      await panel.goto(`/admin${path}`);
      await expect(note, path).toBeVisible();
      await expect(note).toContainText('Görüntülenme sayılmıyor');
      await expect(panel.locator('main'), path).not.toContainText(/tekil ziyaretçi|WhatsApp tıklaması|En çok görüntülenen/i);
      await noOverflow(panel, `kip ${path} ${size.width}`);
    }
    await panel.goto('/admin/ilanlar');
    await expect(panel.getByText(`Kip ilanı kip satılık daire`).filter({ visible: true }).first()).toBeVisible();
    await expect(panel.getByRole('columnheader', { name: 'Etkileşim' })).toHaveCount(0);
    await panel.context().close();
  }
  const open = await (await browser.newContext({ viewport: DESKTOP })).newPage();
  await login(open, '/admin/giris', O.acik.email, PASSWORD);
  await expect(open).toHaveURL(/\/admin\/bugun$/);
  await open.goto('/admin/analitik');
  await expect(open.getByTestId('site-only-counter')).toHaveCount(0);
  await expect(open.getByRole('heading', { name: 'Günlük görüntülenme' })).toBeVisible();
  await open.goto('/admin/ilanlar');
  await expect(open.getByRole('columnheader', { name: 'Etkileşim' })).toBeVisible();
  await open.context().close();
});
