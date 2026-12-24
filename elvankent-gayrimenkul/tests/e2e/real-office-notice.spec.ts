import { randomBytes } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * Demo şeridi ofise göredir: varsayılan AÇIK, yalnız "gerçek ofis" diye açıkça işaretlenen ofiste kapanır.
 *   ROE-01  işaretsiz (yayında / çok yakında), demo işaretli ve işaretinin süresi dolmuş ofis: şerit sayfanın en üstünde, metni aynı
 *   ROE-02  gerçek ofis: şerit sitenin hiçbir sayfasında yazılmaz; noindex ve ilan üstündeki DEMO etiketi değişmez
 *   ROE-03  panel: şerit yalnız gerçek ofiste gizlenir (giriş sayfası, panel, yazdırma sayfası); yenilemeden giriş ve çıkışta da doğru
 *   ROE-04  iki ofisli kullanıcı ofis değiştirince şerit ofise göre görünür / gizlenir
 * Geçici ofisler sonda silinir. Yalnızca yerel DB.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const PORT = new URL(baseURL).port || '80';
const SERIT = 'DEMO ORTAMI · Bu sitedeki ilanlar, kişiler ve bilgiler örnektir; gerçek değildir.';

test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Roe-${randomBytes(6).toString('hex')}-7d`;
const KEYS = ['isaretsiz', 'yakinda', 'demo', 'suresi', 'gercek'] as const;
type Key = (typeof KEYS)[number];
const host = (k: Key) => `roe-${k}-${RUN}.e2e.test`;
const O = {} as Record<Key, { org: string; prop: string; slug: string }>;
const users: Record<string, string> = {};
let available = false;

test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined, args: [`--host-resolver-rules=MAP *.e2e.test 127.0.0.1`] } });
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
function ok<T>(r: { data: T; error: unknown }): NonNullable<T> {
  if (r.error) throw r.error;
  return r.data as NonNullable<T>;
}

async function office(key: Key) {
  const db = service!;
  const now = new Date().toISOString();
  const org = ok(await db.from('organizations').insert({ slug: `roe-${key}-${RUN}`, name: `Şerit ${key} ${RUN}`, reference_prefix: await freePrefix(db, 'R'), status: 'active' }).select('id').single()).id as string;
  O[key] = { org, prop: '', slug: '' };
  ok(await db.from('organization_settings').insert({ organization_id: org, display_name: `Şerit ${key} ${RUN}`, address_city: 'Ankara' }).select('organization_id'));
  ok(await db.from('subscriptions').insert({ organization_id: org, plan_id: 'kurumsal', status: 'active' }).select('id'));
  ok(await db.from('organization_domains').insert({ organization_id: org, hostname: host(key), is_primary: true, verified_at: now, status: 'active', activated_at: now }).select('id'));
  const type = ok(await db.from('property_types').select('id').eq('slug', 'daire').single());
  const district = ok(await db.from('districts').select('id, city_id').limit(1).single());
  const p = ok(
    await db
      .from('properties')
      .insert({ organization_id: org, title: `Şerit ilanı ${key} ${RUN}`, listing_type: 'sale', property_type_id: type.id, category: 'konut', city_id: district.city_id, district_id: district.id, slug: '', reference_no: '', status: 'draft', price: 1500000, currency: 'TRY', is_demo: true, description: 'Demo şeridi testi için sentetik ilan açıklaması; gerçek kayıt değildir.' })
      .select('id')
      .single(),
  );
  O[key].prop = p.id;
  ok(await db.from('media_assets').insert({ organization_id: org, property_id: p.id, kind: 'property_photo', status: 'ready', public_base: '/demo/living-room', variant_widths: [320, 640, 960, 1440, 1920], width: 1920, height: 1280, sort_order: 0, is_cover: true }).select('id'));
  O[key].slug = ok(await db.from('properties').update({ status: 'published' }).eq('id', p.id).select('slug').single()).slug;
  if (key === 'yakinda') ok(await db.from('site_configs').update({ site_status: 'draft' }).eq('organization_id', org).select('organization_id'));
  const grant = { demo: { enabled: true }, suresi: { enabled: false, expires_at: '2026-01-01T00:00:00Z' }, gercek: { enabled: false } }[key as 'demo' | 'suresi' | 'gercek'];
  if (grant) ok(await db.from('org_feature_grants').insert({ organization_id: org, feature_key: 'org.demo', reason: 'Şerit testi', ...grant }).select('organization_id'));
}

async function user(label: string, keys: Key[]) {
  const email = `roe-${label}-${RUN}@example.test`;
  const u = await service!.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'Şerit Deneme' } });
  if (u.error) throw u.error;
  users[label] = u.data.user.id;
  for (const k of keys) ok(await service!.from('organization_members').insert({ organization_id: O[k].org, user_id: u.data.user.id, role: 'owner', status: 'active' }).select('organization_id'));
}

function get(h: string, path: string): Promise<{ status: number; body: string; robots: string }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port: Number(PORT), path, headers: { Host: `${h}:${PORT}` } }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => (body += c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body, robots: String(res.headers['x-robots-tag'] ?? '') }));
    });
    req.on('error', reject);
    req.end();
  });
}

const strip = (page: Page) => page.locator('.demo-notice');

async function login(page: Page, label: string) {
  await page.goto('/admin/giris');
  // Panelin ortak adresi (varsayılan ofis işaretsiz): şerit görünür
  await expect(strip(page)).toBeVisible();
  await page.getByLabel('E-posta').fill(`roe-${label}-${RUN}@example.test`);
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/admin\/bugun(\?|$)/);
}

test.beforeAll(async () => {
  // Ofis hakları tablosu bekleyen pakettedir: yoksa işaret de yoktur, şerit her yerde açıktır
  available = !(await service!.from('org_feature_grants').select('feature_key').limit(1)).error;
  if (!available) return;
  for (const k of KEYS) await office(k);
  for (const k of KEYS) await user(k, [k]);
  await user('iki', ['isaretsiz', 'gercek']);
});

test.afterAll(async () => {
  for (const o of Object.values(O)) await service!.from('organizations').delete().eq('id', o.org);
  for (const id of Object.values(users)) await service!.auth.admin.deleteUser(id);
});

test('ROE-01 işaretsiz, demo işaretli ve süresi dolmuş ofislerin sitesinde şerit aynen görünür', async ({ page }) => {
  test.skip(!available, 'Ofis hakları tablosu uygulanmamış');
  for (const k of ['isaretsiz', 'yakinda', 'demo', 'suresi'] as const) {
    for (const path of ['/', '/satilik', '/iletisim', `/ilan/${O[k].slug}`]) {
      await page.goto(`http://${host(k)}:${PORT}${path}`);
      await expect(strip(page), `${k} ${path}`).toHaveCount(1);
      await expect(strip(page)).toBeVisible();
      await expect(strip(page)).toHaveText(SERIT);
      // Sayfanın ilk görünen öğesi, gövdenin doğrudan çocuğu
      expect(await page.evaluate(() => [...document.body.children].find((e) => e.tagName !== 'SCRIPT' && e.getClientRects().length)?.className), `${k} ${path}`).toContain('demo-notice');
      expect((await strip(page).boundingBox())?.y).toBe(0);
    }
    const ana = await get(host(k), '/');
    expect(ana.robots, k).toContain('noindex');
    expect(ana.body.includes('Sitemiz çok yakında yayında'), `${k}: çok yakında sayfası`).toBe(k === 'yakinda');
  }
  const yok = await get(`roe-yok-${RUN}.e2e.test`, '/');
  expect(yok.status).toBe(404);
  expect(yok.body, 'kayıtsız adres').toContain(SERIT);
});

test('ROE-02 gerçek ofisin sitesinde şerit yazılmaz; noindex ve ilan DEMO etiketi değişmez', async ({ page }) => {
  test.skip(!available, 'Ofis hakları tablosu uygulanmamış');
  for (const path of ['/', '/satilik', '/iletisim', '/hakkimizda', '/kvkk', '/olmayan-sayfa', `/ilan/${O.gercek.slug}`]) {
    const res = await get(host('gercek'), path);
    expect(res.status, path).toBe(path === '/olmayan-sayfa' ? 404 : 200);
    // Betikler dışındaki sayfa: Next, kayıtsız adresin (şeritli) yedek görünümünü ekrana basmadan sayfa verisine yazar
    expect(res.body.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, ''), path).not.toContain('DEMO ORTAMI');
    await page.goto(`http://${host('gercek')}:${PORT}${path}`);
    await expect(page.locator('main')).toBeVisible();
    await expect(strip(page), path).toHaveCount(0);
    expect(res.robots, path).toContain('noindex');
  }
  for (const k of ['isaretsiz', 'gercek'] as const) {
    await page.goto(`http://${host(k)}:${PORT}/ilan/${O[k].slug}`);
    await expect(page.getByText('DEMO', { exact: true }).first(), k).toBeVisible();
    await expect(page.locator('meta[name="robots"]'), k).toHaveAttribute('content', 'noindex, nofollow');
  }
});

test('ROE-03 panelde şerit yalnız gerçek ofiste gizlenir', async ({ browser }) => {
  test.skip(!available, 'Ofis hakları tablosu uygulanmamış');
  test.setTimeout(180_000);
  for (const k of KEYS) {
    const ctx = await browser.newContext({ baseURL });
    const page = await ctx.newPage();
    const kontrol = async (where: string) => (k === 'gercek' ? expect(strip(page), `${k} ${where}`).toBeHidden() : expect(strip(page), `${k} ${where}`).toBeVisible());
    await login(page, k);
    await kontrol('girişten sonra (yenilemeden)');
    for (const path of ['/admin/bugun', '/admin/ilanlar', '/admin/hesap', '/admin/yetkisiz', `/admin/ilanlar/${O[k].prop}/brosur`]) {
      expect((await page.goto(path))?.status(), `${k} ${path}`).toBe(200);
      // Şerit gizli de olsa kök düzendedir: çöken sayfa "şerit yok" diye geçmesin
      await expect(strip(page), `${k} ${path}`).toHaveCount(1);
      await kontrol(path);
    }
    await page.goto(`http://${host(k)}:${PORT}/admin/giris`);
    await kontrol('ofisin kendi adresindeki giriş');
    if (k === 'gercek') {
      await page.goto('/admin/bugun');
      await page.getByRole('button', { name: 'Hesap menüsü' }).first().click();
      await page.getByRole('menuitem', { name: /Çıkış yap/ }).click();
      await expect(page).toHaveURL(/\/admin\/giris/);
      await expect(strip(page), 'çıkıştan sonra (yenilemeden) ortak giriş').toBeVisible();
    }
    await ctx.close();
  }
});

test('ROE-04 ofis değiştirince şerit ofise göre değişir', async ({ page }) => {
  test.skip(!available, 'Ofis hakları tablosu uygulanmamış');
  await login(page, 'iki');
  const gec = async (k: Key) => {
    const sec = page.getByRole('button', { name: 'Ofis değiştir' });
    if ((await sec.innerText()).includes(`Şerit ${k} ${RUN}`)) return;
    await sec.click();
    await page.getByRole('menuitem', { name: new RegExp(`Şerit ${k} ${RUN}`) }).or(page.getByRole('menuitemradio', { name: new RegExp(`Şerit ${k} ${RUN}`) })).click();
    await expect(sec).toContainText(`Şerit ${k} ${RUN}`);
  };
  for (const k of ['gercek', 'isaretsiz', 'gercek', 'isaretsiz'] as const) {
    await gec(k);
    await (k === 'gercek' ? expect(strip(page)).toBeHidden() : expect(strip(page)).toBeVisible());
  }
});
