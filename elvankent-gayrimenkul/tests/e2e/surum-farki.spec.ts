import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * Site sürümleri arasındaki fark (Site yönetimi › Geçmiş).
 *
 *  SFE-01  Ofis sahibi: "Farkı gör" ve iki sürüm seçimi; sayfa, bölüm, eski ve yeni metin; HTML metin olarak görünür;
 *          teknik ad yok; karşılaştırma hiçbir kaydı değiştirmez
 *  SFE-02  Taslak ile yayındaki; aynı sürüm, olmayan sürüm ve bozuk adres değeri
 *  SFE-03  Başka ofisin sahibi yalnız kendi sürümlerini karşılaştırır; danışman ve editör sayfayı açamaz
 *  SFE-04  Telefon genişliğinde boşluksuz uzun metinle de yatay taşma yok
 *  SFE-05  KARAYS konsolunda seçilen sitenin aynı karşılaştırması
 *  SFE-06  Karşılaştırmadan sonra geri yükleme eskisi gibi çalışır
 *  SFE-07  Telefonda uzun metnin birbirinden uzak iki değişikliği de görünür; aynı adlı bölümler sırasıyla ayrılır
 *
 * Geçici iki ofis ve kullanıcıları test sonunda silinir. Yalnızca yerel veritabanı.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const adminEmail = process.env.E2E_ADMIN_EMAIL;
const adminPassword = process.env.E2E_ADMIN_PASSWORD;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';

test.describe.configure({ mode: 'serial' });
test.skip(!url || !anonKey || !serviceKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Surum-${randomBytes(6).toString('hex')}-9q`;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const service = url && serviceKey ? createClient(url, serviceKey, opts) : null;
const S: { a?: string; b?: string; users: string[] } = { users: [] };
const HISTORY = '/admin/site/gecmis';
const HTML = '<img src=x onerror="window.__calisti=1">';
const LONG = 'u'.repeat(110);

const email = (org: 'a' | 'b', role: string) => `sf-${RUN}-${org}-${role}@example.test`;

async function makeOrg(key: 'a' | 'b') {
  const org = await service!.from('organizations').insert({ slug: `sf-${key}-${RUN}`, name: `Sürüm ${key.toUpperCase()} ${RUN}`, reference_prefix: await freePrefix(service!, 'F'), status: 'active' }).select('id').single();
  if (org.error) throw org.error;
  S[key] = org.data.id;
  for (const q of [
    service!.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Sürüm ${key.toUpperCase()} ${RUN}`, phone: '+903120000001' }),
    service!.from('subscriptions').insert({ organization_id: org.data.id, plan_id: 'kurumsal', status: 'active' }),
  ]) {
    const { error } = await q;
    if (error) throw error;
  }
}

async function makeMember(org: 'a' | 'b', role: 'owner' | 'agent' | 'editor') {
  const { data, error } = await service!.auth.admin.createUser({ email: email(org, role), password: PASSWORD, email_confirm: true, user_metadata: { full_name: `Sürüm ${role}` } });
  if (error) throw error;
  S.users.push(data.user.id);
  const m = await service!.from('organization_members').insert({ organization_id: S[org]!, user_id: data.user.id, role, status: 'active' });
  if (m.error) throw m.error;
}

/** Sürümler ofis sahibinin kendi oturumuyla, sitenin gerçek taslak ve yayın işlemleriyle oluşturulur */
async function asOwner(org: 'a' | 'b') {
  const client = createClient(url!, anonKey!, opts);
  const { error } = await client.auth.signInWithPassword({ email: email(org, 'owner'), password: PASSWORD });
  if (error) throw error;
  const rpc = async (name: string, args: Record<string, unknown>) => {
    const res = await client.rpc(name, { p_org: S[org]!, ...args });
    if (res.error) throw res.error;
  };
  return { draft: (section: string, value: unknown) => rpc('site_save_draft', { p_section: section, p_value: value }), publish: (note: string) => rpc('site_publish', { p_note: note }) };
}

const item = (id: string, label: string, href: string) => ({ id, label, href, visible: true, children: [] });
const MENU = [item('satilik', 'Satılık', '/satilik'), item('kiralik', 'Kiralık', '/kiralik'), item('iletisim', 'İletişim', '/iletisim')];

test.beforeAll(async () => {
  for (const key of ['a', 'b'] as const) {
    await makeOrg(key);
    await makeMember(key, 'owner');
  }
  await makeMember('a', 'agent');
  await makeMember('a', 'editor');
  const a = await asOwner('a');
  await a.draft('navigation', MENU);
  await a.draft('home', { sections: [{ id: 'hero', type: 'hero', enabled: true, title: 'Eski karşılama' }] });
  await a.publish('İlk sürüm');
  await a.draft('navigation', [MENU[2], MENU[0], MENU[1]]);
  await a.draft('home', { sections: [{ id: 'hero', type: 'hero', enabled: true, title: 'Yeni karşılama' }, { id: 'metin', type: 'text', enabled: true, title: 'Tanıtım', body: HTML }] });
  await a.draft('brand', { phone: '+903120000002' });
  await a.publish('İkinci sürüm');
  await a.draft('footer', { copyright: `Taslak ${LONG}` });
  const b = await asOwner('b');
  await b.draft('footer', { about: 'B ofisinin yazısı' });
  await b.publish('B ilk');
});

test.afterAll(async () => {
  if (!service) return;
  for (const id of [S.a, S.b]) if (id) await service.from('organizations').delete().eq('id', id);
  for (const id of S.users) await service.auth.admin.deleteUser(id);
});

async function login(page: Page, org: 'a' | 'b', role: string) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(email(org, role));
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).not.toHaveURL(/\/giris/);
}

const result = (page: Page) => page.getByTestId('surum-farki');
const changes = (page: Page, what: string) => result(page).getByRole('listitem').filter({ hasText: what });

/** Ofisin site kaydı ve sürümleri (karşılaştırma öncesi ve sonrası aynı olmalı) */
async function stored(org: string) {
  const [site, revisions, logs] = await Promise.all([
    service!.from('site_configs').select('*').eq('organization_id', org).single(),
    service!.from('site_config_revisions').select('*').eq('organization_id', org).order('version'),
    service!.from('audit_logs').select('id', { count: 'exact', head: true }).eq('organization_id', org).like('action', 'site.%'),
  ]);
  return { site: site.data, revisions: revisions.data, logs: logs.count };
}

/** Birinci ve ikinci sürüm arasında beklenen fark */
async function expectFirstToSecond(page: Page) {
  const box = result(page);
  await expect(box.getByRole('heading', { level: 3 })).toContainText('Sürüm 1 → ');
  const title = changes(page, 'Başlık');
  await expect(title).toContainText('Değişti');
  await expect(title.getByRole('definition')).toHaveText(['Eski karşılama', 'Yeni karşılama']);
  await expect(box.getByRole('heading', { name: 'Karşılama alanı (arama)' })).toBeVisible();
  await expect(changes(page, '“İletişim” menü öğesi')).toContainText(/Taşındı[^]*3\. sıra[^]*1\. sıra/);
  await expect(changes(page, 'Telefon').getByRole('definition')).toHaveText(['+903120000001', '+903120000002']);
  // Yazılan HTML çalışmaz, metin olarak okunur
  const added = box.locator('li').filter({ hasText: HTML });
  await expect(added).toContainText('Eklendi');
  await expect(box.locator('img')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __calisti?: number }).__calisti)).toBeUndefined();
  await expect(box).not.toContainText(/navigation|sections|enabled|owner_cta|[{}]|undefined|null/);
  await expect(box).toContainText('4 değişiklik');
}

test('SFE-01: ofis sahibi iki sürümün farkını görür; kayıtlar değişmez', async ({ page }) => {
  await login(page, 'a', 'owner');
  const before = await stored(S.a!);
  await page.goto(HISTORY);
  await expect(result(page)).toHaveCount(0);
  const revisions = page.getByTestId('site-revisions').getByRole('listitem');
  // İlk sürümün öncesi yoktur
  await expect(revisions.filter({ hasText: 'İlk sürüm' }).getByRole('link')).toHaveCount(0);
  await revisions.filter({ hasText: 'İkinci sürüm' }).getByRole('link', { name: 'Farkı gör' }).click();
  await expectFirstToSecond(page);
  await expect(page.getByLabel('Eski', { exact: true })).toHaveValue('1');
  await expect(page.getByLabel('Yeni', { exact: true })).toHaveValue('yayin');

  // Yön ters çevrilince eklenen bölüm silinmiş görünür
  await page.getByLabel('Eski', { exact: true }).selectOption('yayin');
  await page.getByLabel('Yeni', { exact: true }).selectOption('1');
  await page.getByRole('button', { name: 'Farkı göster' }).click();
  await expect(result(page).locator('li').filter({ hasText: HTML })).toContainText('Silindi');
  expect(await stored(S.a!)).toEqual(before);
});

test('SFE-02: taslak ile yayındaki; aynı, olmayan ve bozuk sürüm', async ({ page }) => {
  await login(page, 'a', 'owner');
  await page.goto(HISTORY);
  // Bekleyen değişiklik varken öneri: yayındaki → taslak
  await page.getByRole('button', { name: 'Farkı göster' }).click();
  await expect(result(page).getByRole('heading', { level: 3 })).toHaveText('Yayındaki site (Sürüm 2) → Taslak');
  await expect(changes(page, 'Telif yazısı')).toContainText('Eklendi');
  await expect(result(page)).toContainText('1 değişiklik');
  await page.goto(`${HISTORY}?onceki=2&sonraki=yayin`);
  await expect(result(page)).toContainText('Aynı sürümü seçtiniz');
  for (const q of ['onceki=99&sonraki=yayin', 'onceki=1', 'onceki=%3Cb%3E&sonraki=1', 'onceki=1&onceki=2&sonraki=taslak']) {
    await page.goto(`${HISTORY}?${q}`);
    await expect(result(page), q).toContainText('Seçilen sürüm bulunamadı');
  }
});

test('SFE-03: başka ofis kendi sürümlerini görür; yetkisiz roller açamaz', async ({ browser }) => {
  const other = await (await browser.newContext()).newPage();
  await login(other, 'b', 'owner');
  // A'da 2. sürüm vardır, B'de yoktur
  await other.goto(`${HISTORY}?onceki=2&sonraki=yayin&org=${S.a}`);
  await expect(result(other)).toContainText('Seçilen sürüm bulunamadı');
  await other.goto(`${HISTORY}?onceki=1&sonraki=taslak`);
  await expect(other.locator('main')).not.toContainText('karşılama');
  await other.context().close();
  for (const role of ['agent', 'editor']) {
    const page = await (await browser.newContext()).newPage();
    await login(page, 'a', role);
    await page.goto(`${HISTORY}?onceki=1&sonraki=yayin`);
    await expect(page, role).toHaveURL(/\/admin\/yetkisiz\?izin=settings\.manage/);
    await expect(page.locator('body')).not.toContainText('Eski karşılama');
    await page.context().close();
  }
});

test('SFE-04: telefon genişliğinde fark listesi yatay taşmaz', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await login(page, 'a', 'owner');
  for (const q of ['onceki=1&sonraki=yayin', 'onceki=1&sonraki=taslak']) {
    await page.goto(`${HISTORY}?${q}`);
    await expect(result(page).getByRole('heading', { level: 3 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), q).toBeLessThanOrEqual(1);
  }
  await expect(changes(page, 'Telif yazısı')).toContainText(LONG);
  // Düğmeye basınca sayfa başına değil sonuca gelinir
  await page.getByRole('button', { name: 'Farkı göster' }).click();
  await expect(page).toHaveURL(/#surum-karsilastirma$/);
  await expect(result(page).getByRole('heading', { level: 3 })).toBeInViewport();
  // Satırdaki düğmeler sürüm notunu ve "Yayında" rozetini kesmez
  const live = page.getByTestId('site-revisions').getByText('Yayında', { exact: true });
  await live.scrollIntoViewIfNeeded();
  await expect(live).toBeInViewport({ ratio: 1 });
  if (process.env.SURUM_FARKI_SHOT) await page.screenshot({ path: process.env.SURUM_FARKI_SHOT, fullPage: true });
  await ctx.close();
});

test('SFE-05: KARAYS konsolunda aynı karşılaştırma', async ({ page }) => {
  test.skip(!adminEmail || !adminPassword, 'E2E_ADMIN_* tanımlı değil');
  await page.goto('/platform/giris');
  await page.getByLabel('E-posta').fill(adminEmail!);
  await page.getByLabel('Şifre', { exact: true }).fill(adminPassword!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/platform$/);
  await page.goto(`/platform/siteler/${S.a}/gecmis`);
  await page.getByTestId('site-revisions').getByRole('link', { name: 'Farkı gör' }).click();
  await expectFirstToSecond(page);
  if (process.env.SURUM_FARKI_SHOT) await page.screenshot({ path: `${process.env.SURUM_FARKI_SHOT}.konsol.png`, fullPage: true });
});

test('SFE-06: karşılaştırmadan sonra geri yükleme eskisi gibi', async ({ page }) => {
  await login(page, 'a', 'owner');
  await page.goto(`${HISTORY}?onceki=1&sonraki=yayin`);
  await page.getByTestId('site-revisions').getByRole('listitem').filter({ hasText: 'İlk sürüm' }).getByRole('button', { name: 'Geri yükle' }).click();
  await page.getByRole('dialog').or(page.getByRole('alertdialog')).getByRole('button', { name: 'Geri yükle' }).click();
  await expect(page.getByTestId('site-revisions').getByText('Sürüm 1 geri yüklendi')).toBeVisible();
  const { site } = await stored(S.a!);
  expect(site.published_version).toBe(3);
  expect(site.published.home.sections[0].title).toBe('Eski karşılama');
  // Geri yüklenen sürüm ilk sürümle aynıdır
  await page.goto(`${HISTORY}?onceki=1&sonraki=3`);
  await expect(result(page)).toContainText('arasında fark yok');
});

test('SFE-07: uzun metnin uzak değişiklikleri ve aynı adlı bölümler', async ({ browser }) => {
  const b = await asOwner('b');
  const text = (tel: string, adr: string) => `Telefon ${tel}. ${'Orta kısım cümlesi. '.repeat(60)}Adres ${adr}.`;
  const home = (first: string, second: string) => ({ sections: [{ id: 'm1', type: 'text', enabled: true, title: 'Biz', body: first }, { id: 'm2', type: 'text', enabled: true, title: 'Biz', body: second }] });
  await b.draft('home', home(text('111', 'ESKIYER'), 'Kısa eski'));
  await b.publish('Uzun metin');
  await b.draft('home', home(text('222', 'YENIYER'), 'Kısa yeni'));
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await login(page, 'b', 'owner');
  await page.goto(`${HISTORY}?onceki=yayin&sonraki=taslak`);
  const box = result(page);
  await expect(box).toContainText('2 değişiklik');
  await expect(box.getByRole('heading', { level: 5 })).toHaveText(['Metin bölümü: Biz (1. sırada)', 'Metin bölümü: Biz (2. sırada)']);
  await expect(box.getByRole('listitem').first().getByRole('definition')).toHaveText([/Telefon 111\.[^]*…[^]*Adres ESKIYER\./, /Telefon 222\.[^]*…[^]*Adres YENIYER\./]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  await ctx.close();
});
