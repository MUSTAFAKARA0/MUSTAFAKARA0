import { createHash, randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';
import { actionAnswer } from './action-answer';

/**
 * Satılan ilanın siteden kalkması. Geçici ofis test sonunda silinir; yalnız yerel veritabanı. Saat sınırı (23.59 / 00.00) ve önbelleğin gün
 * anahtarı: tests/unit/listing-closed.test.mjs; okuma kuralı: tests/security/listing-fields.test.mjs.
 *
 *  LX-01  "Satıldı" yapılan ilan sitede "satıldı" yazısıyla durur; panel kalkma gününü gösterir; tarih 3 günden eskiye düzeltilince ilan sayfası,
 *         paylaşım görseli, favori, karşılaştırma ve sunum onu vermez; panelde durur; yeniden yayınlanınca geri gelir
 *  LX-02  geçersiz tarih yazılamaz; telefonda taşma yok
 *  LX-03  geçiş uygulanmamışken bugünkü davranış: tarih bölümü yok, satılmış ilan sitede kalır
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const PORT = new URL(baseURL).port || '80';
test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Lx-${randomBytes(6).toString('hex')}-7d`;
const HOST = `lx-${RUN}.e2e.test`;
const EMAIL = `lx-${RUN}@example.test`;
const TITLE = `Kalkacak deneme ilanı ${RUN}`;
const PRICE = '7.654.321';
const TOKEN = randomBytes(32).toString('base64url');
const S: { ready: boolean; org: string; user: string; id: string; slug: string; collection: string } = { ready: false, org: '', user: '', id: '', slug: '', collection: '' };
test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined, args: [`--host-resolver-rules=MAP *-${RUN}.e2e.test 127.0.0.1`] } });
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
function ok<T>(r: { data: T; error: unknown }): NonNullable<T> {
  if (r.error) throw r.error;
  return r.data as NonNullable<T>;
}
const dayAgo = (n: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date(Date.now() - n * 86_400_000));
const long = (day: string) => new Intl.DateTimeFormat('tr-TR', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' }).format(new Date(`${day}T12:00:00Z`));
const site = (path: string) => `http://${HOST}:${PORT}${path}`;
const noOverflow = async (page: Page, where: string) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `yatay taşma ${where}`).toBeLessThanOrEqual(0);

async function login(page: Page) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(EMAIL);
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/admin(\/bugun)?(\?|$)/);
}
/** Ziyaretçinin gördüğü: sayfa, görsel, favori, karşılaştırma ve sunumdaki kart */
async function visitorView(page: Page) {
  const res = await page.goto(site(`/ilan/${S.slug}`));
  const html = await res!.text();
  const og = await page.evaluate(async (p) => (await fetch(p)).status, `/ilan/${S.slug}/og`);
  const list = async (path: string, key: string) => {
    await page.evaluate(([k, id]) => localStorage.setItem(k, JSON.stringify([id])), [key, S.id]);
    return (await actionAnswer(page, site(path))).includes(S.slug);
  };
  const [favorite, compare] = [await list('/favoriler', 'eg:favorites'), await list('/karsilastir', 'eg:compare')];
  const sunum = await page.evaluate(async (token) => (await fetch('/api/sunum', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'get', token }) })).json(), TOKEN);
  return { status: res!.status(), leaks: html.includes(TITLE) || html.includes(PRICE), og, favorite, compare, sunum: sunum.items?.map((i: { state: string; note: string | null; card: unknown }) => [i.state, i.note, Boolean(i.card)]) };
}

test.beforeAll(async () => {
  const db = service!;
  S.ready = !(await db.from('properties').select('closed_on').limit(1)).error;
  if (!S.ready && process.env.CI) throw new Error('CI: listing_fields geçişi uygulanmamış');
  const now = new Date().toISOString();
  S.org = ok(await db.from('organizations').insert({ slug: `lx-${RUN}`, name: `Kalkma ${RUN}`, reference_prefix: await freePrefix(db, 'L'), status: 'active' }).select('id').single()).id;
  ok(await db.from('organization_settings').insert({ organization_id: S.org, display_name: 'Kalkma Gayrimenkul', phone: '+903120000000', whatsapp: '+903120000000', address_city: 'Ankara', address_district: 'Çankaya' }).select('organization_id'));
  ok(await db.from('subscriptions').insert({ organization_id: S.org, plan_id: 'kurumsal', status: 'active' }).select('id'));
  ok(await db.from('organization_domains').insert({ organization_id: S.org, hostname: HOST, is_primary: true, verified_at: now, status: 'active', activated_at: now }).select('id'));
  const u = await db.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'Kalkma Deneme' } });
  if (u.error) throw u.error;
  S.user = u.data.user.id;
  ok(await db.from('organization_members').insert({ organization_id: S.org, user_id: S.user, role: 'owner', status: 'active' }).select('organization_id'));
  const type = ok(await db.from('property_types').select('id').eq('slug', 'daire').single());
  const district = ok(await db.from('districts').select('id, city_id').limit(1).single());
  const p = ok(await db.from('properties').insert({
    organization_id: S.org, title: TITLE, listing_type: 'sale', property_type_id: type.id, category: 'konut', city_id: district.city_id, district_id: district.id, slug: '', reference_no: '', status: 'draft', price: 7654321, currency: 'TRY',
    gross_m2: 120, net_m2: 100, description: 'Siteden kalkma testi için sentetik açıklama; gerçek kayıt değildir, yalnız yerelde durur.', created_at: new Date(Date.now() - 30 * 86_400_000).toISOString(),
  }).select('id').single());
  ok(await db.from('media_assets').insert({ organization_id: S.org, property_id: p.id, kind: 'property_photo', status: 'ready', public_base: '/demo/living-room', variant_widths: [320, 640, 960, 1440, 1920], width: 1920, height: 1280, sort_order: 0, is_cover: true }).select('id'));
  ok(await db.from('properties').update({ status: 'published' }).eq('id', p.id).select('id'));
  S.id = p.id;
  S.slug = ok(await db.from('properties').select('slug').eq('id', p.id).single()).slug;
  const col = ok(await db.from('collections').insert({ organization_id: S.org, title: `Kalkma seçkisi ${RUN}`, token_hash: `\\x${createHash('sha256').update(TOKEN).digest('hex')}`, expires_at: new Date(Date.now() + 86_400_000).toISOString() }).select('id').single());
  S.collection = col.id;
  ok(await db.from('collection_items').insert({ organization_id: S.org, collection_id: col.id, property_id: p.id, note: 'Özel not', sort_order: 0 }).select('property_id'));
});
test.afterAll(async () => {
  if (S.org) await service!.from('organizations').delete().eq('id', S.org);
  if (S.user) await service!.auth.admin.deleteUser(S.user);
});

test('LX-01 satılan ilan 3. günün sonuna kadar sitede; tarih düzeltilince her yerden kalkar, panelde durur, yeniden yayınlanır', async ({ page, browser }) => {
  test.skip(!S.ready, 'listing_fields (bekleyen migration) uygulanmamış');
  test.setTimeout(180_000);
  const visitor = await (await browser.newContext()).newPage();
  const ON = { status: 200, leaks: true, og: 200, favorite: true, compare: true };
  expect(await visitorView(visitor)).toEqual({ ...ON, sunum: [['active', 'Özel not', true]] });
  await login(page);
  await page.goto(`/admin/ilanlar/${S.id}?adim=yayin`);
  await expect(page.getByText('3. günün sonunda (23.59) siteden kalkar; panelde durur.')).toBeVisible();
  await page.getByRole('button', { name: 'Satıldı olarak işaretle' }).click();
  const note = page.getByTestId('closed-status');
  await expect(note).toHaveText(`Siteden kalkma günü: ${long(dayAgo(-3))}, 23.59`, { timeout: 30_000 });
  expect(await visitorView(visitor)).toEqual({ ...ON, sunum: [['sold', 'Özel not', true]] });
  await visitor.goto(site(`/ilan/${S.slug}`));
  await expect(visitor.getByText('Bu gayrimenkul satıldı.').first()).toBeVisible();

  // Yanlış girilen gün düzeltilir: 3 gün önce → bugün son gün, hâlâ görünür
  const input = page.getByLabel('Satış tarihi');
  const save = page.getByRole('button', { name: 'Tarihi düzelt' });
  await expect(input).toHaveValue(dayAgo(0));
  await input.fill(dayAgo(3));
  await save.click();
  await expect(note).toHaveText(`Siteden kalkma günü: ${long(dayAgo(0))}, 23.59`);
  expect((await visitorView(visitor)).status).toBe(200);
  // 4 gün önce → siteden kalkmış; başlık ve fiyat hiçbir yanıtta yok, sunumda not da gizlenir
  await input.fill(dayAgo(4));
  await save.click();
  await expect(note).toHaveText(`Siteden kalktı: ${long(dayAgo(1))}, 23.59`);
  expect(await visitorView(visitor)).toEqual({ status: 404, leaks: false, og: 404, favorite: false, compare: false, sunum: [['unavailable', null, false]] });
  // Sunum sayfası: hepsi kalkınca düzgün boş durum, not ve başlık yok (masaüstü ve telefon)
  for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await visitor.setViewportSize(size);
    await visitor.goto('about:blank');
    await visitor.goto(site(`/s#${TOKEN}`));
    await expect(visitor.getByRole('heading', { name: 'Bu sunumdaki ilanlar artık yayında değil' })).toBeVisible();
    await expect(visitor.locator('main')).not.toContainText(new RegExp(`Özel not|${TITLE}`));
    await noOverflow(visitor, `boş sunum ${size.width}`);
  }
  // Danışman kendi sunumunu tam görür
  await page.goto(`/admin/koleksiyonlar/${S.collection}`);
  await expect(page.getByText(TITLE).filter({ visible: true }).first()).toBeVisible();
  // Panel: liste notu, önizleme bağlantısı, işlem kaydı
  await page.goto('/admin/ilanlar?durum=sold');
  await expect(page.getByText(/^Siteden kalktı: /).filter({ visible: true })).toBeVisible();
  await page.goto(`/admin/ilanlar/${S.id}?adim=yayin`);
  await expect(page.getByText('Satış / kiralama tarihi düzeltildi').first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Önizle' }).first()).toHaveAttribute('href', new RegExp(`/onizleme/ilan/${S.id}$`));

  await page.getByRole('button', { name: 'Yayınla', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Yine de yayınla' }).click();
  await expect(page.getByText('İlan yayınlandı.')).toBeVisible({ timeout: 30_000 });
  await expect(note).toHaveCount(0);
  expect(await visitorView(visitor)).toEqual({ ...ON, sunum: [['active', 'Özel not', true]] });
  await visitor.context().close();
});

test('LX-02 gelecek ve ilandan eski tarih reddedilir; telefonda taşma yok', async ({ page }) => {
  test.skip(!S.ready, 'listing_fields (bekleyen migration) uygulanmamış');
  test.setTimeout(90_000);
  ok(await service!.from('properties').update({ status: 'sold' }).eq('id', S.id).select('id'));
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.goto(`/admin/ilanlar/${S.id}?adim=yayin`);
  for (const [day, text] of [[dayAgo(-1), 'gelecekte olamaz'], [dayAgo(31), 'önce olamaz']]) {
    await page.getByLabel('Satış tarihi').fill(day);
    await page.getByRole('button', { name: 'Tarihi düzelt' }).click();
    await expect(page.getByText(text)).toBeVisible();
  }
  expect(ok(await service!.from('properties').select('closed_on').eq('id', S.id).single()).closed_on).toBe(dayAgo(0));
  await noOverflow(page, 'yayınlama adımı');
  await page.goto('/admin/ilanlar?durum=sold');
  await expect(page.getByText(/^Siteden kalkar: /).filter({ visible: true })).toBeVisible();
  await noOverflow(page, 'ilan listesi');
});

test('LX-03 geçiş yokken satılmış ilan bugünkü gibi sitede kalır', async ({ page }) => {
  test.skip(S.ready, 'listing_fields uygulanmış');
  test.setTimeout(90_000);
  ok(await service!.from('properties').update({ status: 'sold' }).eq('id', S.id).select('id'));
  await login(page);
  await page.goto(`/admin/ilanlar/${S.id}?adim=yayin`);
  await expect(page.getByRole('button', { name: 'Yayınla', exact: true })).toBeVisible();
  await expect(page.getByTestId('closed-status')).toHaveCount(0);
  await expect(page.getByText(/siteden kalkar/)).toHaveCount(0);
  expect((await visitorView(page)).status).toBe(200);
});
