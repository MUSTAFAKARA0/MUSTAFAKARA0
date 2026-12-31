import { randomBytes } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { freshTotp } from '../security/totp.mjs';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * Konsol › ofis › "Gerçek ofis" düğmesi. Geçici ofisler sonda silinir; yalnız yerel veritabanı. Şeridin ofise göre görünmesi:
 * real-office-notice.spec.ts; veritabanı kuralı: tests/security/real-office-console.test.mjs.
 *
 *   GOE-01  kod girilmemiş oturumda düğme yok, nedeni yazar; ofis sahibi konsolu göremez; kurgusal ofiste düğme yok
 *   GOE-02  masaüstü: yanlış kısa adla işlem olmaz; doğru adla şerit yalnız o ofiste kapanır; noindex ve DEMO etiketi durur; kayıt düşer
 *   GOE-03  telefon: işaret geri alınır, şerit yeniden görünür; kart ve pencere ekrana sığar
 *   GOE-04  telefon: bağlantı koparsa pencere bunu yazar; yanıtı kaybolan işlem yinelenince ikinci kayıt oluşmaz
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const adminEmail = process.env.E2E_ADMIN_EMAIL;
const adminPassword = process.env.E2E_ADMIN_PASSWORD;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const PORT = new URL(baseURL).port || '80';
const SERIT = 'DEMO ORTAMI · Bu sitedeki ilanlar, kişiler ve bilgiler örnektir; gerçek değildir.';

test.describe.configure({ mode: 'serial' });
test.skip(!url || !anonKey || !serviceKey || !adminEmail || !adminPassword, 'Supabase anahtarları ya da E2E_ADMIN_* tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Goe-${randomBytes(6).toString('hex')}-7d`;
const KEYS = ['ofis', 'komsu', 'kurgu'] as const;
type Key = (typeof KEYS)[number];
const slugOf = (k: Key) => `goe-${k}-${RUN}`;
const host = (k: Key) => `${slugOf(k)}.e2e.test`;
const email = (k: string) => `goe-${k}-${RUN}@example.test`;
const O = {} as Record<Key, { org: string; ilan: string }>;
const users: string[] = [];
const totpState = { secret: '', counter: -1 };

test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined, args: ['--host-resolver-rules=MAP *.e2e.test 127.0.0.1'] } });
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const service = url && serviceKey ? createClient(url, serviceKey, opts) : null;
function ok<T>(r: { data: T; error: unknown }): NonNullable<T> {
  if (r.error) throw r.error;
  return r.data as NonNullable<T>;
}

async function office(key: Key) {
  const db = service!;
  const now = new Date().toISOString();
  const org = ok(await db.from('organizations').insert({ slug: slugOf(key), name: `Düğme ${key} ${RUN}`, reference_prefix: await freePrefix(db, 'D'), status: 'active' }).select('id').single()).id as string;
  O[key] = { org, ilan: '' };
  ok(await db.from('organization_settings').insert({ organization_id: org, display_name: `Düğme ${key} ${RUN}`, address_city: 'Ankara' }).select('organization_id'));
  ok(await db.from('subscriptions').insert({ organization_id: org, plan_id: 'kurumsal', status: 'active' }).select('id'));
  ok(await db.from('organization_domains').insert({ organization_id: org, hostname: host(key), is_primary: true, verified_at: now, status: 'active', activated_at: now }).select('id'));
  if (key === 'kurgu') {
    ok(await db.from('org_feature_grants').insert({ organization_id: org, feature_key: 'org.demo', enabled: true, reason: 'Düğme testi' }).select('organization_id'));
    return;
  }
  const type = ok(await db.from('property_types').select('id').eq('slug', 'daire').single());
  const district = ok(await db.from('districts').select('id, city_id').limit(1).single());
  const p = ok(
    await db
      .from('properties')
      .insert({ organization_id: org, title: `Düğme ilanı ${key} ${RUN}`, listing_type: 'sale', property_type_id: type.id, category: 'konut', city_id: district.city_id, district_id: district.id, slug: '', reference_no: '', status: 'draft', price: 1500000, currency: 'TRY', is_demo: true, description: 'Gerçek ofis düğmesi testi için sentetik ilan açıklaması; gerçek kayıt değildir.' })
      .select('id')
      .single(),
  );
  ok(await db.from('media_assets').insert({ organization_id: org, property_id: p.id, kind: 'property_photo', status: 'ready', public_base: '/demo/living-room', variant_widths: [320, 640, 960, 1440, 1920], width: 1920, height: 1280, sort_order: 0, is_cover: true }).select('id'));
  O[key].ilan = ok(await db.from('properties').update({ status: 'published' }).eq('id', p.id).select('slug').single()).slug;
}

async function user(label: string) {
  const u = await service!.auth.admin.createUser({ email: email(label), password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'Düğme Deneme' } });
  if (u.error) throw u.error;
  users.push(u.data.user.id);
  return u.data.user.id;
}

const strip = (page: Page) => page.locator('.demo-notice');
const card = (page: Page) => page.getByTestId('real-office');
const dialog = (page: Page) => page.getByRole('alertdialog');
const orgPage = (k: Key) => `/platform/organizasyonlar/${O[k].org}`;
const mark = async (k: Key) => ok(await service!.from('org_feature_grants').select('enabled').eq('organization_id', O[k].org).eq('feature_key', 'org.demo')).map((g) => g.enabled);

function get(h: string, path: string): Promise<{ body: string; robots: string }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port: Number(PORT), path, headers: { Host: `${h}:${PORT}` } }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => (body += c));
      res.on('end', () => resolve({ body: body.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, ''), robots: String(res.headers['x-robots-tag'] ?? '') }));
    });
    req.on('error', reject);
    req.end();
  });
}

async function login(page: Page, path: string, mail: string, password: string) {
  await page.goto(path);
  await page.getByLabel('E-posta').fill(mail);
  await page.getByLabel('Şifre', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
}

async function platformLogin(page: Page) {
  await login(page, '/platform/giris', email('platform'), PASSWORD);
  await expect(page).toHaveURL(/\/admin\/dogrulama/);
  const next = await freshTotp(totpState.secret, totpState.counter);
  totpState.counter = next.counter;
  await page.getByLabel('Doğrulama kodu').fill(next.code);
  await page.getByRole('button', { name: 'Doğrula ve devam et' }).click();
  await expect(page).toHaveURL(/\/platform/);
}

test.beforeAll(async () => {
  test.setTimeout(120_000);
  const probe = await service!.rpc('platform_set_real_office', { p_org: '00000000-0000-0000-0000-000000000000', p_slug: '-', p_real: false });
  if (probe.error?.code === 'PGRST202') {
    if (process.env.CI) throw new Error('CI: real_office_console geçişi uygulanmamış');
    test.skip(true, 'real_office_console geçişi uygulanmamış');
  }
  for (const k of KEYS) await office(k);
  const owner = await user('sahip');
  ok(await service!.from('organization_members').insert({ organization_id: O.ofis.org, user_id: owner, role: 'owner', status: 'active' }).select('organization_id'));
  const admin = await user('platform');
  ok(await service!.from('profiles').update({ is_super_admin: true }).eq('id', admin).select('id'));
  // İki adımlı doğrulama önceden kurulur; tarayıcıda yalnız kod girilir
  const client = createClient(url!, anonKey!, opts);
  const signIn = await client.auth.signInWithPassword({ email: email('platform'), password: PASSWORD });
  if (signIn.error) throw signIn.error;
  const enroll = ok(await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: `goe-${RUN}` }));
  const first = await freshTotp(enroll.totp.secret);
  ok(await client.auth.mfa.challengeAndVerify({ factorId: enroll.id, code: first.code }));
  Object.assign(totpState, { secret: enroll.totp.secret, counter: first.counter });
});

test.afterAll(async () => {
  for (const o of Object.values(O)) await service!.from('organizations').delete().eq('id', o.org);
  for (const id of users) await service!.auth.admin.deleteUser(id);
});

test('GOE-01 düğme yalnız iki adımlı doğrulanmış platform yöneticisine açılır', async ({ browser }) => {
  const kodsuz = await (await browser.newContext({ baseURL })).newPage();
  await login(kodsuz, '/platform/giris', adminEmail!, adminPassword!);
  await expect(kodsuz).toHaveURL(/\/platform$/);
  await kodsuz.goto(orgPage('ofis'));
  await expect(card(kodsuz)).toHaveAttribute('data-state', 'off');
  await expect(kodsuz.getByTestId('real-office-aal2')).toContainText('iki adımlı doğrulama gerekir');
  await expect(card(kodsuz).getByRole('button')).toHaveCount(0);
  await kodsuz.goto(orgPage('kurgu'));
  await expect(card(kodsuz)).toContainText('Gerçek ofis diye işaretlenemez');
  await expect(card(kodsuz).getByRole('button')).toHaveCount(0);
  await kodsuz.context().close();

  const sahip = await (await browser.newContext({ baseURL })).newPage();
  await login(sahip, '/admin/giris', email('sahip'), PASSWORD);
  await expect(sahip).toHaveURL(/\/admin\/bugun(\?|$)/);
  expect((await sahip.goto(orgPage('ofis')))?.status()).toBe(404);
  await expect(card(sahip)).toHaveCount(0);
  await sahip.context().close();
  expect(await mark('ofis')).toEqual([]);
});

test('GOE-02 kısa ad yazılınca şerit yalnız o ofiste kapanır', async ({ page, browser }) => {
  test.setTimeout(150_000);
  // Sayfalar işaretten önce önbelleğe girer: düğme önbelleği de yenilemeli
  for (const k of ['ofis', 'komsu'] as const) expect((await get(host(k), '/')).body, k).toContain(SERIT);
  await platformLogin(page);
  await page.goto(orgPage('ofis'));
  await expect(card(page)).toHaveAttribute('data-state', 'off');
  await expect(card(page)).toContainText('Değişmez: ilanların üstündeki DEMO etiketi ve sitenin arama motorlarına kapalı olması (noindex).');
  await card(page).getByRole('button', { name: 'Gerçek ofis olarak işaretle' }).click();
  await expect(dialog(page)).toContainText('İlan üstündeki DEMO etiketi ve arama motoru engeli (noindex) değişmez.');
  const field = dialog(page).getByLabel('Ofisin kısa adı');
  for (const wrong of ['', slugOf('komsu')]) {
    await field.fill(wrong);
    await dialog(page).getByRole('button', { name: 'İşaretle' }).click();
    await expect(dialog(page).getByRole('alert')).toHaveText('Kısa ad eşleşmiyor. Hiçbir şey değişmedi.');
    await expect(field).toBeFocused();
  }
  expect(await mark('ofis')).toEqual([]);
  await field.fill(slugOf('ofis'));
  await dialog(page).getByRole('button', { name: 'İşaretle' }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(card(page)).toHaveAttribute('data-state', 'on');
  await expect(page.getByText('Ofisi gerçek ofis olarak işaretledi').first()).toBeVisible();
  expect(await mark('ofis')).toEqual([false]);

  await expect.poll(async () => (await get(host('ofis'), '/')).body.includes('DEMO ORTAMI'), { message: 'site önbelleği yenilendi' }).toBe(false);
  expect((await get(host('komsu'), '/')).body, 'komşu ofis').toContain(SERIT);
  const ilan = await get(host('ofis'), `/ilan/${O.ofis.ilan}`);
  expect(ilan.robots).toContain('noindex');
  expect(ilan.body).not.toContain('DEMO ORTAMI');
  const visitor = await (await browser.newContext({ baseURL })).newPage();
  await visitor.goto(`http://${host('ofis')}:${PORT}/ilan/${O.ofis.ilan}`);
  await expect(visitor.getByText('DEMO', { exact: true }).first()).toBeVisible();
  await login(visitor, '/admin/giris', email('sahip'), PASSWORD);
  await expect(visitor).toHaveURL(/\/admin\/bugun(\?|$)/);
  await expect(strip(visitor)).toBeHidden();
  await visitor.context().close();
});

test('GOE-03 telefonda geri alınır; şerit yeniden görünür', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 360, height: 740 });
  await platformLogin(page);
  await page.goto(orgPage('ofis'));
  await expect(card(page)).toHaveAttribute('data-state', 'on');
  const fits = async (where: string) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), where).toBeLessThanOrEqual(0);
  await fits('kart');
  await card(page).getByRole('button', { name: 'İşareti geri al' }).click();
  await expect(dialog(page)).toBeVisible();
  await fits('pencere');
  const box = (await dialog(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  const confirm = dialog(page).getByRole('button', { name: 'İşareti geri al' });
  await expect(confirm).toBeInViewport();
  if (process.env.GERCEK_OFIS_SHOT) await page.screenshot({ path: process.env.GERCEK_OFIS_SHOT });
  // Vazgeçince işaret durur ve pencere yeniden boş açılır
  await dialog(page).getByLabel('Ofisin kısa adı').fill(slugOf('ofis'));
  await dialog(page).getByRole('button', { name: 'Vazgeç' }).click();
  await expect(dialog(page)).toBeHidden();
  expect(await mark('ofis')).toEqual([false]);
  await card(page).getByRole('button', { name: 'İşareti geri al' }).click();
  await expect(dialog(page).getByLabel('Ofisin kısa adı')).toHaveValue('');
  await dialog(page).getByLabel('Ofisin kısa adı').fill(slugOf('ofis'));
  await confirm.click();
  await expect(card(page)).toHaveAttribute('data-state', 'off');
  await expect(page.getByText('Gerçek ofis işaretini kaldırdı').first()).toBeVisible();
  expect(await mark('ofis')).toEqual([]);
  await expect.poll(async () => (await get(host('ofis'), '/')).body.includes('DEMO ORTAMI')).toBe(true);
});

test('GOE-04 bağlantı koparsa pencere açık kalır ve ne yapılacağını yazar', async ({ page, context }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 360, height: 740 });
  await platformLogin(page);
  await page.goto(orgPage('komsu'));
  await card(page).getByRole('button', { name: 'Gerçek ofis olarak işaretle' }).click();
  const confirm = dialog(page).getByRole('button', { name: 'İşaretle' });
  const alert = dialog(page).getByRole('alert');
  const uyari = 'Bağlantı kurulamadı; işlem yapılmış olabilir. Sayfayı yenileyip durumu kontrol edin.';
  await dialog(page).getByLabel('Ofisin kısa adı').fill(slugOf('komsu'));

  // İstek hiç gitmedi
  await context.setOffline(true);
  await confirm.click();
  await expect(alert).toHaveText(uyari);
  await expect(confirm).toBeEnabled();
  await expect(confirm).toBeInViewport();
  expect(await mark('komsu')).toEqual([]);
  await context.setOffline(false);

  // İstek gitti, yanıt kayboldu: işlem yapılmıştır; ekran "yapılmadı" demez
  const orgUrl = (u: URL) => u.pathname === orgPage('komsu');
  await page.route(orgUrl, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    await route.fetch();
    await route.abort('connectionreset');
  });
  await dialog(page).getByLabel('Ofisin kısa adı').fill('');
  await expect(alert).toHaveCount(0);
  await dialog(page).getByLabel('Ofisin kısa adı').fill(slugOf('komsu'));
  await confirm.click();
  await expect(alert).toHaveText(uyari);
  expect(await mark('komsu')).toEqual([false]);
  await page.unroute(orgUrl);

  // Aynı pencereden yineleme sorunsuz biter, tek kayıt kalır
  await confirm.click();
  await expect(dialog(page)).toBeHidden();
  await expect(card(page)).toHaveAttribute('data-state', 'on');
  const kayit = ok(await service!.from('audit_logs').select('id').eq('organization_id', O.komsu.org).eq('action', 'organization.real_office_marked'));
  expect(kayit).toHaveLength(1);
});
