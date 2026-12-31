import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { CATALOG } from '../../src/site-factory/catalog';
import { compileManifest } from '../../src/site-factory/manifest';
import { parseSiteConfig } from '../../src/site-config/schema';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * İlanın videosu ve sanal turu. Gerçek dış siteye gidilmez: gömme adreslerine giden istek yakalanır ve yerinde yanıtlanır. Geçici
 * ofisler test sonunda silinir; yalnız yerel veritabanı. Sütunlar bekleyen geçişle gelir (listing_embeds); yoksa alanın HİÇ çıkmadığı sınanır.
 *
 *  VT-01  panel: izinsiz bağlantı reddedilir, izinli bağlantı kimlik olarak kaydedilir; taslakta sitede yok, önizlemede var; yayınlanınca sitede; kopyada yok; kaldırınca bölüm kalkar
 *  VT-02  ziyaretçi tıklamadan dış siteye hiçbir istek gitmez; düğmede site adı yazar; tıklanan tek çerçeve açılır, CSP başka siteyi engeller
 *  VT-03  her tasarım ailesinde bölüm telefon ve masaüstünde görünür, taşma yok; bağlantısı olmayan ilanda bölüm yok
 *  VT-04  "yalnız site ve ilan" kipindeki ofiste de çalışır; düzenleme yetkisi olmayan kullanıcı bağlantıyı görür, değiştiremez
 *  VT-05  geçiş uygulanmamışsa panelde alan, sitede bölüm çıkmaz; ilan açılır ve kaydedilir
 *  VT-06  kabul edilmeyen bağlantı yazıp Ekle'ye basmadan başka adıma geçen kullanıcı uyarılır, ilan videosuz yayınlanmaz; düzeltince her şey kaydedilir
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const PORT = new URL(baseURL).port || '80';
test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Vt-${randomBytes(6).toString('hex')}-7d`;
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };
const VIDEO = 'youtube:aB3_-xYz012';
const TOUR = 'matterport:SxQL3iGyoDo';
const VIDEO_SRC = 'https://www.youtube-nocookie.com/embed/aB3_-xYz012?autoplay=1&rel=0';
const TOUR_SRC = 'https://my.matterport.com/show/?m=SxQL3iGyoDo&play=1';
interface Office { org: string; host: string; props: Record<string, { id: string; slug: string }> }
const O: Record<string, Office> = {};
const users: string[] = [];
/** listing_embeds geçişi uygulanmış mı (CI'da uygulanmış olmalı) */
let ready = false;

// Tarayıcının ön bağlantısı bile dışarı çıkmaz: vekil sunucu kapalı, dış alan adları çözülmez
test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined, args: ['--no-proxy-server', `--host-resolver-rules=MAP *-${RUN}.e2e.test 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1`] } });
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
function ok<T>(r: { data: T; error: unknown }): NonNullable<T> {
  if (r.error) throw r.error;
  return r.data as NonNullable<T>;
}
const site = (key: string, path = '/') => `http://${O[key].host}:${PORT}${path}`;
const email = (key: string, role: string) => `vt-${key}-${role}-${RUN}@example.test`;
const noOverflow = async (page: Page, where: string) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `yatay taşma ${where}`).toBeLessThanOrEqual(0);
const refs = async (id: string) => ok(await service!.from('properties').select('video_ref, tour_ref').eq('id', id).single());

async function office(key: string, o: { family?: string; siteOnly?: boolean; roles?: string[] } = {}) {
  const db = service!;
  const now = new Date().toISOString();
  const org = ok(await db.from('organizations').insert({ slug: `vt-${key}-${RUN}`, name: `Video ${key} ${RUN}`, reference_prefix: await freePrefix(db, 'V'), status: 'active' }).select('id').single()).id as string;
  O[key] = { org, host: `vt-${key}-${RUN}.e2e.test`, props: {} };
  ok(await db.from('organization_settings').insert({ organization_id: org, display_name: `Video ${key} Gayrimenkul`, phone: '+903120000000', license_no: '0600001' }).select('organization_id'));
  ok(await db.from('subscriptions').insert({ organization_id: org, plan_id: 'kurumsal', status: 'active' }).select('id'));
  ok(await db.from('organization_domains').insert({ organization_id: org, hostname: O[key].host, is_primary: true, verified_at: now, status: 'active', activated_at: now }).select('id'));
  if (o.siteOnly) ok(await db.from('org_feature_grants').insert({ organization_id: org, feature_key: 'org.site_only', enabled: true, reason: 'Kip testi' }).select('organization_id'));
  if (o.family) {
    const design = compileManifest({ siteType: 'real-estate-office', designFamily: o.family, variants: {} }, parseSiteConfig({})).design;
    ok(await db.from('site_configs').upsert({ organization_id: org, published: design, draft: design, published_version: 1 }).select('organization_id'));
  }
  for (const role of o.roles ?? []) {
    const u = await db.auth.admin.createUser({ email: email(key, role), password: PASSWORD, email_confirm: true, user_metadata: { full_name: `Video ${role}` } });
    if (u.error) throw u.error;
    users.push(u.data.user.id);
    ok(await db.from('organization_members').insert({ organization_id: org, user_id: u.data.user.id, role, status: 'active' }).select('organization_id'));
  }
}

async function listing(key: string, name: string, row: Record<string, unknown> = {}) {
  const db = service!;
  const { status, ...rest } = row;
  const district = ok(await db.from('districts').select('id, city_id').limit(1).single());
  const type = ok(await db.from('property_types').select('id').eq('slug', 'daire').single());
  const p = ok(await db.from('properties').insert({
    organization_id: O[key].org, title: `${name} video deneme ilanı ${RUN}`, listing_type: 'sale', property_type_id: type.id, category: 'konut', city_id: district.city_id, district_id: district.id, slug: '', reference_no: '',
    status: 'draft', price: 1500000, currency: 'TRY', gross_m2: 120, is_demo: true, description: 'Video testi için sentetik açıklama; gerçek kayıt değildir, yalnız yerelde durur.', ...rest,
  }).select('id').single());
  ok(await db.from('media_assets').insert({ organization_id: O[key].org, property_id: p.id, kind: 'property_photo', status: 'ready', public_base: '/demo/living-room', variant_widths: [320, 640, 960, 1440, 1920], width: 1920, height: 1280, sort_order: 0, is_cover: true }).select('id'));
  if (status) ok(await db.from('properties').update({ status }).eq('id', p.id).select('id'));
  O[key].props[name] = { id: p.id, slug: ok(await db.from('properties').select('slug').eq('id', p.id).single()).slug };
}

async function login(page: Page, key: string, role: string) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(email(key, role));
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/admin(\/bugun)?(\?|$)/);
}

/** Yerel olmayan her isteği yakalar, yerinde yanıtlar ve adresini döndürür */
async function outside(page: Page): Promise<string[]> {
  const seen: string[] = [];
  await page.route((u) => /^https?:$/.test(u.protocol) && !['localhost', '127.0.0.1'].includes(u.hostname) && !u.hostname.endsWith(`-${RUN}.e2e.test`), async (route) => {
    seen.push(route.request().url());
    await route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>Yakalandı</title><p>yakalanan oynatıcı</p>' });
  });
  return seen;
}

test.beforeAll(async () => {
  test.setTimeout(180_000);
  ready = !(await service!.from('properties').select('tour_ref').limit(1)).error;
  if (!ready && process.env.CI) throw new Error('CI: listing_embeds geçişi uygulanmamış');
  await office('panel', { roles: ['owner'] });
  await listing('panel', 'Taslak');
  await listing('panel', 'Telefon');
  await listing('panel', 'Masa');
  await listing('panel', 'Bos', { status: 'published' });
  if (!ready) return;
  await office('kip', { siteOnly: true, roles: ['owner', 'viewer'] });
  await listing('kip', 'Kip', { status: 'published', tour_ref: TOUR });
  for (const [i, f] of CATALOG.entries()) {
    await office(`aile${i}`, { family: f.id });
    await listing(`aile${i}`, 'Dolu', { status: 'published', video_ref: VIDEO, tour_ref: TOUR });
  }
});
test.afterAll(async () => {
  for (const o of Object.values(O)) await service!.from('organizations').delete().eq('id', o.org);
  for (const id of users) await service!.auth.admin.deleteUser(id);
});

test('VT-01 panelde eklenir, taslakta sitede görünmez, yayınlanınca görünür, kopyalanmaz, kaldırılır', async ({ page, browser }) => {
  test.skip(!ready, 'listing_embeds uygulanmamış');
  test.setTimeout(150_000);
  const { id, slug } = O.panel.props.Taslak;
  const seen = await outside(page);
  await login(page, 'panel', 'owner');
  await page.goto(`/admin/ilanlar/${id}?adim=fotograflar`);
  const video = page.getByLabel(/^Video bağlantısı/).and(page.locator('input'));
  const tour = page.getByLabel(/^Sanal tur bağlantısı/).and(page.locator('input'));
  await video.fill('https://example.com/watch?v=aB3_-xYz012');
  await page.getByRole('button', { name: 'Video bağlantısı ekle' }).click();
  await expect(page.getByText('YouTube ya da Vimeo’daki bir videonun bağlantısını yapıştırın.')).toBeVisible();
  await expect(video).toHaveAttribute('aria-invalid', 'true');
  expect(await refs(id)).toEqual({ video_ref: null, tour_ref: null });
  await video.fill('https://youtu.be/aB3_-xYz012?si=izleme');
  await video.press('Enter');
  await expect(page.getByRole('button', { name: 'Videoyu kaldır' })).toBeVisible();
  // Yapıştırıp başka adıma geçen de eklemiş sayılır
  await tour.fill('https://my.matterport.com/show/?m=SxQL3iGyoDo&brand=0');
  await page.getByRole('button', { name: /^Sonraki/ }).click();
  await expect.poll(() => refs(id)).toEqual({ video_ref: VIDEO, tour_ref: TOUR });
  await page.goto(`/admin/ilanlar/${id}?adim=fotograflar`);
  await expect(page.getByRole('link', { name: 'https://www.youtube.com/watch?v=aB3_-xYz012' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sanal turu kaldır' })).toBeVisible();
  for (const size of [PHONE, DESKTOP]) {
    await page.setViewportSize(size);
    await noOverflow(page, `fotoğraflar adımı ${size.width}`);
  }

  // Taslak: ziyaretçiye 404; ofisin önizlemesinde bölüm var
  const visitor = await (await browser.newContext()).newPage();
  expect((await visitor.goto(site('panel', `/ilan/${slug}`)))!.status()).toBe(404);
  // Oturum çerezi Secure'dur; http deneme alan adı onu saklamaz. Aynı oturum ofisin alan adına elle taşınır
  await page.context().addCookies((await page.context().cookies(baseURL)).map((c) => ({ name: c.name, value: c.value, domain: O.panel.host, path: '/', secure: false })));
  await page.goto(site('panel', `/onizleme/ilan/${id}`));
  await expect(page.locator('[data-embed="video"]')).toContainText('YouTube');
  await expect(page.locator('[data-embed="tour"]')).toContainText('Matterport');
  await page.goto(`/admin/ilanlar/${id}?adim=yayin`);
  await page.getByRole('button', { name: 'Yayınla', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Yine de yayınla' }).click();
  await expect(page.getByText('İlan yayınlandı.')).toBeVisible();
  await expect.poll(async () => {
    await visitor.goto(site('panel', `/ilan/${slug}`));
    return visitor.locator('[data-embed]').count();
  }, { timeout: 30_000 }).toBe(2);

  // Kopya: fotoğraf gibi video ve tur da taşınmaz
  await page.goto('/admin/ilanlar');
  await page.getByRole('button', { name: `Taslak video deneme ilanı ${RUN} için işlemler` }).filter({ visible: true }).click();
  await page.getByRole('menuitem', { name: 'Kopyasını oluştur' }).click();
  await expect(page).not.toHaveURL(/\/admin\/ilanlar(\?|$)/, { timeout: 30_000 });
  expect(ok(await service!.from('properties').select('gross_m2, video_ref, tour_ref').eq('organization_id', O.panel.org).like('title', 'Taslak%(kopya)').single())).toEqual({ gross_m2: 120, video_ref: null, tour_ref: null });

  await page.goto(`/admin/ilanlar/${id}?adim=fotograflar`);
  await page.getByRole('button', { name: 'Videoyu kaldır' }).click();
  await expect(video).toBeFocused();
  await expect.poll(() => refs(id)).toEqual({ video_ref: null, tour_ref: TOUR });
  await expect.poll(async () => {
    await visitor.goto(site('panel', `/ilan/${slug}`));
    return visitor.getByRole('heading', { level: 2, name: /video|sanal tur/i }).allTextContents();
  }, { timeout: 30_000 }).toEqual(['Sanal tur']);
  expect(seen, 'panel dış siteye istek göndermez').toEqual([]);
  await visitor.context().close();
});

test('VT-02 tıklamadan dış istek yok; tıklanan açılır, CSP başka siteyi engeller', async ({ page }) => {
  test.skip(!ready, 'listing_embeds uygulanmamış');
  const seen = await outside(page);
  await page.setViewportSize(PHONE);
  await page.goto(site('aile0', `/ilan/${O.aile0.props.Dolu.slug}`), { waitUntil: 'networkidle' });
  const play = page.getByRole('button', { name: /^Videoyu oynat/ });
  await expect(play).toContainText('YouTube');
  await expect(play).toContainText('www.youtube-nocookie.com');
  await expect(page.getByRole('button', { name: /^Sanal turu aç/ })).toContainText('Matterport sitesine (my.matterport.com)');
  await play.scrollIntoViewIfNeeded();
  await play.hover();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.waitForLoadState('networkidle');
  expect(seen, 'tıklamadan önce').toEqual([]);
  expect(await page.locator('iframe').count()).toBe(0);
  expect(await page.content(), 'sayfada dış kapak görseli ya da ön bağlantı yok').not.toMatch(/ytimg|vimeocdn|preconnect|dns-prefetch/);

  await play.focus();
  await page.keyboard.press('Enter');
  const frame = page.locator('iframe');
  await expect(frame).toHaveAttribute('src', VIDEO_SRC);
  await expect(frame).toHaveAttribute('title', /^Video: Dolu/);
  await expect(frame).toBeFocused();
  await expect(page.frameLocator('iframe').getByText('yakalanan oynatıcı')).toBeVisible();
  expect(seen, 'yalnız tıklanan').toEqual([VIDEO_SRC]);
  await page.getByRole('button', { name: /^Sanal turu aç/ }).click();
  await expect(page.locator(`iframe[src="${TOUR_SRC}"]`)).toBeVisible();
  await expect.poll(() => seen).toEqual([VIDEO_SRC, TOUR_SRC]);
  await noOverflow(page, 'açık oynatıcı');

  const blocked = await page.evaluate(() => new Promise<string>((done) => {
    document.addEventListener('securitypolicyviolation', (e) => done(`${e.effectiveDirective} ${new URL(e.blockedURI).host}`), { once: true });
    const f = document.createElement('iframe');
    f.src = 'https://www.youtube.com/embed/aB3_-xYz012';
    document.body.append(f);
  }));
  expect(blocked).toBe('frame-src www.youtube.com');
  expect(seen).toHaveLength(2);
});

test('VT-03 her tasarım ailesinde bölüm görünür ve taşmaz; bağlantısız ilanda bölüm yok', async ({ page }) => {
  test.skip(!ready, 'listing_embeds uygulanmamış');
  test.setTimeout(180_000);
  const seen = await outside(page);
  for (const [i, f] of CATALOG.entries()) {
    await page.goto(site(`aile${i}`, `/ilan/${O[`aile${i}`].props.Dolu.slug}`));
    for (const size of [{ width: 360, height: 640 }, PHONE, DESKTOP]) {
      await page.setViewportSize(size);
      await expect(page.locator('section', { has: page.locator('#video-tur') }).or(page.locator('section#video-tur')).first(), f.id).toBeVisible();
      for (const b of [page.getByRole('button', { name: /^Videoyu oynat/ }), page.getByRole('button', { name: /^Sanal turu aç/ })]) {
        await expect(b, `${f.id} ${size.width}`).toBeVisible();
        expect(await b.evaluate((x) => x.scrollHeight - x.clientHeight), `düğme metni sığar ${f.id} ${size.width}`).toBeLessThanOrEqual(0);
      }
      await noOverflow(page, `${f.id} ${size.width}`);
    }
  }
  await page.goto(site('panel', `/ilan/${O.panel.props.Bos.slug}`));
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Bos');
  await expect(page.locator('[data-embed]')).toHaveCount(0);
  expect(seen).toEqual([]);
});

test('VT-04 "yalnız site ve ilan" kipinde çalışır; düzenleme yetkisi olmayan değiştiremez', async ({ page, browser }) => {
  test.skip(!ready, 'listing_embeds uygulanmamış');
  test.setTimeout(120_000);
  const { id, slug } = O.kip.props.Kip;
  await login(page, 'kip', 'owner');
  await page.goto(`/admin/ilanlar/${id}?adim=fotograflar`);
  await page.getByLabel(/^Video bağlantısı/).and(page.locator('input')).fill('https://vimeo.com/76979871/8272103f6e');
  await page.getByRole('button', { name: 'Video bağlantısı ekle' }).click();
  await expect(page.getByRole('button', { name: 'Videoyu kaldır' })).toBeFocused();
  await expect.poll(() => refs(id)).toEqual({ video_ref: 'vimeo:76979871:8272103f6e', tour_ref: TOUR });
  await expect.poll(async () => {
    await page.goto(site('kip', `/ilan/${slug}`));
    return page.locator('[data-embed]').count();
  }, { timeout: 30_000 }).toBe(2);

  const viewer = await (await browser.newContext({ baseURL })).newPage();
  await login(viewer, 'kip', 'viewer');
  await viewer.goto(`/admin/ilanlar/${id}?adim=fotograflar`);
  await expect(viewer.getByRole('link', { name: 'https://vimeo.com/76979871/8272103f6e' })).toBeVisible();
  await expect(viewer.getByRole('button', { name: /kaldır|bağlantısı ekle/ })).toHaveCount(0);
  await viewer.context().close();
});

test('VT-05 geçiş uygulanmamışsa alan ve bölüm çıkmaz, ilan kaydedilir', async ({ page }) => {
  test.skip(ready, 'listing_embeds uygulanmış');
  const { id } = O.panel.props.Bos;
  await login(page, 'panel', 'owner');
  await page.goto(`/admin/ilanlar/${id}?adim=fotograflar`);
  await expect(page.getByRole('heading', { name: 'Fotoğraflar' }).first()).toBeVisible();
  await expect(page.getByText('Video ve sanal tur')).toHaveCount(0);
  await page.goto(`/admin/ilanlar/${id}?adim=temel`);
  await page.getByLabel('Aidat (aylık)').fill('750');
  await expect.poll(async () => Number(ok(await service!.from('properties').select('dues').eq('id', id).single()).dues)).toBe(750);
  await page.goto(site('panel', `/ilan/${O.panel.props.Bos.slug}`));
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Bos');
  await expect(page.locator('[data-embed]')).toHaveCount(0);
});

for (const [name, size] of [['Telefon', PHONE], ['Masa', DESKTOP]] as const) {
  test(`VT-06 kabul edilmeyen bağlantı adım değişince sessizce kaybolmaz (${size.width} px)`, async ({ page }) => {
    test.skip(!ready, 'listing_embeds uygulanmamış');
    test.setTimeout(90_000);
    const { id } = O.panel.props[name];
    const saved = async () => ok(await service!.from('properties').select('status, video_ref, tour_ref, description').eq('id', id).single());
    const before = await saved();
    await page.setViewportSize(size);
    await login(page, 'panel', 'owner');
    await page.goto(`/admin/ilanlar/${id}?adim=fotograflar`);
    const video = page.getByLabel(/^Video bağlantısı/).and(page.locator('input'));
    await video.fill('https://www.dailymotion.com/video/x8abc');
    await page.getByRole('button', { name: /^Sonraki/ }).click();
    const warning = page.getByRole('alert').filter({ hasText: 'Fotoğraflar adımındaki video bağlantısı kabul edilmedi' });
    await expect(warning).toBeVisible();
    await expect(warning).toBeInViewport();
    await expect(page.getByText('Hatalı alanlar düzeltilince kaydedilecek')).toBeVisible();
    await noOverflow(page, `uyarı ${size.width}`);

    // Uyarı sonraki adımlarda da durur; bu hâliyle yayınlanmaz
    const text = 'Uyarıdan sonra yazılan sentetik açıklama; bağlantı düzeltilince bununla birlikte kaydedilir.';
    await page.getByLabel(/^İlan açıklaması/).and(page.locator('textarea')).fill(text);
    await page.getByRole('navigation', { name: 'İlan adımları' }).getByRole('button', { name: /Yayınlama/ }).click();
    await expect(warning).toBeVisible();
    await page.getByRole('button', { name: 'Yayınla', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Yine de yayınla' }).click();
    await expect(page.getByText('Önce kaydedilmemiş değişiklikleri düzeltin.')).toBeVisible();
    expect(await saved()).toEqual(before);

    // Yazı ve hata yerindedir; düzeltilince bekleyen açıklama da kaydedilir, uyarı kalkar
    await page.getByRole('navigation', { name: 'İlan adımları' }).getByRole('button', { name: /Fotoğraflar/ }).click();
    await expect(warning).toHaveCount(0);
    await expect(video).toHaveValue('https://www.dailymotion.com/video/x8abc');
    await expect(page.getByText('YouTube ya da Vimeo’daki bir videonun bağlantısını yapıştırın.')).toBeVisible();
    await video.fill(name === 'Masa' ? '' : 'https://youtu.be/aB3_-xYz012');
    await page.getByRole('button', { name: /^Sonraki/ }).click();
    await expect.poll(saved).toEqual({ ...before, description: text, video_ref: name === 'Masa' ? null : VIDEO });
    await expect(warning).toHaveCount(0);
  });
}
