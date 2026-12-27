import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * UI-09 — giriş ekranları (ofis ve platform aileleri), gerçek tarayıcıda.
 *  AUTH-1  ofis girişi: ofisin adı ve rengi baskın (düğme/işaret ofis renginde), KARAYS logosu/mavisi yok, "KARAYS altyapısıyla çalışır" küçük metin
 *  AUTH-2  platform girişi: gerçek KARAYS logosu (PlatformWordmark), "Yalnız KARAYS ekibi" damgası, ofis markası yok
 *  AUTH-3  bölünmüş yerleşim ≥ 960 px (pafta aria-hidden), altında tek sütun, yatay taşma yok, hedefler ≥ 44 px
 *  AUTH-4  hata durumu duyurulur: role=alert yalnız hata varken; alan aria-invalid + aria-describedby
 *  AUTH-5  klavye yolu: E-posta → Şifre → göster/gizle → Şifremi unuttum → Giriş yap; görünür odak halkası; göster/gizle etiketi değişir (aria-pressed yok)
 *  AUTH-6  hareketi azalt: çalışan animasyon yok; diğer ofis ekranları (şifremi unuttum/davet/şifre yenile) aynı çerçevede
 *  AUTH-7  KARO yalnız geniş ekranda (KARAY-21): 1280 px aside içinde var, 390 px hiç indirilmez
 *  AUTH-8  ofisi kapatılmış üye "erişim yok" ekranında ofisin kapalı olduğunu görür; üyeliği kapalı kişi genel açıklamayı görür
 *  AUTH-9  aynı kişiler yeniden giriş yaparken aynı ayrımı görür; yanlış şifrede yalnız genel hata; oturum açılmaz
 * Geçici ofis (alan adı au-<run>.e2e.test) test sonunda silinir. Yalnızca yerel/demo veritabanı.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';

test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const HOST = `au-${RUN}.e2e.test`;
const PORT = Number(new URL(baseURL).port || '80');
const SITE = `http://${HOST}:${PORT}`;
const NAME = `Bordo Emlak ${RUN}`;
const PRIMARY = '#a33523';

test.use({
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
    args: [`--host-resolver-rules=MAP ${HOST} 127.0.0.1`, `--unsafely-treat-insecure-origin-as-secure=${SITE}`],
  },
});

const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
let orgId: string | undefined;

test.beforeAll(async () => {
  if (!service) return;
  const org = await service
    .from('organizations')
    .insert({ slug: `e2eau-${RUN}`, name: NAME, reference_prefix: await freePrefix(service!, 'U'), status: 'active' })
    .select('id')
    .single();
  if (org.error) throw org.error;
  orgId = org.data.id;
  await service.from('organization_settings').insert({ organization_id: orgId, display_name: NAME, primary_color: PRIMARY, accent_color: '#c9962b' });
  await service.from('subscriptions').insert({ organization_id: orgId, plan_id: 'baslangic', status: 'active' });
  const dom = await service.from('organization_domains').insert({ organization_id: orgId, hostname: HOST, is_primary: true, verified_at: new Date().toISOString(), status: 'active', activated_at: new Date().toISOString() });
  if (dom.error) throw dom.error;
});

test.afterAll(async () => {
  if (service && orgId) await service.from('organizations').delete().eq('id', orgId);
});

async function prepare(context: BrowserContext) {
  await context.addInitScript(() => localStorage.setItem('eg:consent', JSON.stringify({ v: 1, analytics: false, at: new Date().toISOString() })));
  await context.route(new RegExp(`^https://${HOST.replace(/\./g, '\\.')}/`), (route) =>
    route.fulfill({ status: 302, headers: { location: route.request().url().replace(`https://${HOST}/`, `${SITE}/`) } }),
  );
}
test.beforeEach(async ({ context }) => prepare(context));

/** Sayfanın kendi uyarısı (Next'in yol duyurucusu hariç) */
const formAlert = (page: Page) => page.locator('[role="alert"]:not(#__next-route-announcer__)');
const KARAYS_BLUE = 'rgb(0, 76, 250)';
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const bg = (page: Page, sel: string) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).backgroundColor);
const hexToRgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;

test('AUTH-1: ofis girişi ofisin adı ve renginde; KARAYS logosu/mavisi yok', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${SITE}/admin/giris`);
  const shell = page.locator('[data-auth-surface="office"]');
  await expect(shell).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 1, name: 'Yönetim paneli' })).toBeVisible();
  // Ofis adı: marka bağlantısında (erişilebilir) ve paftadaki ofis plakasında (dekoratif)
  await expect(page.getByRole('link', { name: new RegExp(NAME.split(' ')[0]) }).first()).toBeVisible();
  await expect(shell.locator('aside')).toContainText(NAME);
  await expect(shell.locator('aside')).toContainText('Sizin ofisiniz');
  // Renk: ofis renginden türetilen --pn-brand; birincil düğme ve odak bu renkte, ham ofis rengi ya da koyulaştırılmış tonu
  const brand = await shell.evaluate((el) => getComputedStyle(el).getPropertyValue('--pn-brand').trim());
  expect(brand).toMatch(/^#[0-9a-f]{6}$/);
  expect(brand).not.toBe('#004cfa');
  expect(await bg(page, 'button[type="submit"]')).toBe(hexToRgb(brand));
  expect(await bg(page, 'button[type="submit"]')).not.toBe(KARAYS_BLUE);
  // KARAYS marka varlıkları ve mavisi yok; küçük altyapı notu var
  await expect(page.locator('[data-platform-brand]')).toHaveCount(0);
  await expect(page.locator('img[src*="karays"], img[alt="KARAYS"]')).toHaveCount(0);
  const blue = await page.evaluate((c) => [...document.querySelectorAll('body *')].filter((el) => { const s = getComputedStyle(el); return `${s.color}|${s.backgroundColor}|${s.borderTopColor}|${s.outlineColor}`.includes(c); }).length, KARAYS_BLUE);
  expect(blue).toBe(0);
  await expect(page.getByText('KARAYS altyapısıyla çalışır')).toBeVisible();
  await expect(page.getByText('← Siteye dön')).toBeVisible();
  // Font yüzeyi: ofis paneli yazı tipleri (Poppins yok)
  const fam = await page.locator('h1').evaluate((el) => getComputedStyle(el).fontFamily);
  expect(fam).not.toMatch(/Poppins/i);
});

test('AUTH-2: platform girişi gerçek KARAYS logosu ve ekip damgasıyla; ofis markası yok', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/platform/giris');
  const shell = page.locator('[data-auth-surface="platform"]');
  await expect(shell).toHaveCount(1);
  const logo = page.locator('[data-platform-brand="logo"]');
  await expect(logo).toBeVisible();
  await expect(logo).toHaveAttribute('alt', 'KARAYS');
  expect(await logo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  // logo oranı bozulmaz (2093 × 681)
  const box = (await logo.boundingBox())!;
  expect(box.width / box.height).toBeGreaterThan(3);
  expect(box.width / box.height).toBeLessThan(3.2);
  await expect(page.getByRole('heading', { level: 1, name: 'Platform yönetimi' })).toBeVisible();
  await expect(shell.locator('aside')).toContainText('Yalnız KARAYS ekibi');
  await expect(shell.locator('aside')).toContainText('Organizasyonlar');
  await expect(shell.locator('aside')).toHaveAttribute('aria-hidden', 'true');
  expect(await bg(page, 'button[type="submit"]')).toBe(KARAYS_BLUE);
  // yazı tipi yüzeyi: Poppins; ofis markası görünmez
  expect(await page.locator('h1').evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/Poppins/i);
  await expect(page.getByText(NAME)).toHaveCount(0);
});

test('AUTH-3: ≥ 960 px bölünmüş, altında tek sütun; taşma yok; dokunma hedefleri ≥ 44 px', async ({ page }) => {
  for (const path of [`${SITE}/admin/giris`, '/platform/giris']) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(path);
    const aside = page.locator('aside[aria-hidden="true"]');
    await expect(aside).toBeVisible();
    expect(await overflow(page), path).toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 800, height: 900 });
    await expect(aside).toBeHidden();
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await overflow(page), path).toBeLessThanOrEqual(0);
    await expect(page.getByLabel('E-posta')).toBeVisible();
    for (const target of [page.getByRole('button', { name: 'Şifreyi göster' }), page.getByRole('link', { name: 'Şifremi unuttum' }), page.getByRole('button', { name: 'Giriş yap' })]) {
      const b = (await target.boundingBox())!;
      expect(b.width, path).toBeGreaterThanOrEqual(43.5);
      expect(b.height, path).toBeGreaterThanOrEqual(43.5);
    }
  }
});

test('AUTH-7: KARO (KARAY-21) platform girişinde yalnız geniş ekranda; dar ekranda KARO görseli hiç indirilmez', async ({ page, browser }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/platform/giris');
  await expect(page.locator('aside[aria-hidden="true"] img[src*="KARO" i]').first()).toBeAttached();
  const narrow = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const karo: string[] = [];
  narrow.on('request', (r) => { if (/karo/i.test(r.url())) karo.push(r.url()); });
  await narrow.goto(`${baseURL}/platform/giris`);
  await narrow.waitForLoadState('networkidle');
  expect(karo).toEqual([]);
  await narrow.close();
});

test('AUTH-4: hata duyurulur — role=alert yalnız hata varken, alan işaretlenir', async ({ page }) => {
  await page.goto(`${SITE}/admin/giris`);
  await expect(formAlert(page)).toHaveCount(0);
  await page.getByLabel('E-posta').fill(`yok-${RUN}@example.test`);
  await page.getByLabel('Şifre', { exact: true }).fill('YanlisSifre-123');
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  const alert = formAlert(page);
  await expect(alert).toHaveText('E-posta veya şifre hatalı.');
  await expect(page.getByLabel('E-posta')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel('Şifre', { exact: true })).toHaveAttribute('aria-describedby', 'login-error');
  await expect(page.getByLabel('E-posta')).toHaveValue(`yok-${RUN}@example.test`);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test('AUTH-5: klavye yolu ve görünür odak; göster/gizle etiketi değişir', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${SITE}/admin/giris`);
  await expect(page.getByLabel('E-posta')).toBeFocused();
  const ring = () => page.evaluate(() => { const s = getComputedStyle(document.activeElement!); return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) }; });
  const order: string[] = [];
  for (let i = 0; i < 5; i++) {
    const label = await page.evaluate(() => { const e = document.activeElement as HTMLElement; return e.getAttribute('aria-label') || (e as HTMLInputElement).id || e.textContent?.trim() || e.tagName; });
    order.push(label);
    const r = await ring();
    expect(r.style, label).not.toBe('none');
    expect(r.width, label).toBeGreaterThanOrEqual(2);
    await page.keyboard.press('Tab');
  }
  expect(order.slice(0, 5)).toEqual(['email', 'password', 'Şifreyi göster', 'Şifremi unuttum', 'Giriş yap']);
  const eye = page.getByRole('button', { name: /Şifreyi (göster|gizle)/ });
  await eye.click();
  await expect(page.getByRole('button', { name: 'Şifreyi gizle' })).toBeVisible();
  await expect(page.getByLabel('Şifre', { exact: true })).toHaveAttribute('type', 'text');
  expect(await eye.getAttribute('aria-pressed')).toBeNull();
  await page.getByRole('button', { name: 'Şifreyi gizle' }).click();
  await expect(page.getByLabel('Şifre', { exact: true })).toHaveAttribute('type', 'password');
});

test('AUTH-6: hareketi azalt — çalışan animasyon yok; ofis şifre ekranları aynı çerçevede', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const path of [`${SITE}/admin/giris`, `${SITE}/admin/sifremi-unuttum`, `${SITE}/admin/sifre-yenile`, `${SITE}/admin/davet`, '/platform/giris', '/platform/sifremi-unuttum']) {
    await page.goto(path);
    await expect(page.locator('[data-auth-surface]')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length), path).toBe(0);
    expect(await overflow(page), path).toBeLessThanOrEqual(0);
  }
  await page.goto(`${SITE}/admin/sifremi-unuttum?hata=gecersiz`);
  await expect(formAlert(page)).toContainText('Bağlantının süresi dolmuş veya daha önce kullanılmış.');
  await page.goto(`${SITE}/admin/davet`);
  await expect(page.getByTestId('invitation-invalid')).toBeVisible();
});

test('AUTH-8: kapatılmış ofisin üyesi ofisin kapalı olduğunu görür; ofis adı yazılmaz', async ({ browser }) => {
  test.setTimeout(120_000);
  const password = `Au-${randomBytes(6).toString('hex')}-7d`;
  const made: { users: string[]; org?: string } = { users: [] };
  try {
    const org = await service!.from('organizations').insert({ slug: `e2eaukapali-${RUN}`, name: `Kapalı Emlak ${RUN}`, reference_prefix: await freePrefix(service!, 'U'), status: 'active' }).select('id').single();
    if (org.error) throw org.error;
    made.org = org.data.id;
    const settings = await service!.from('organization_settings').insert({ organization_id: made.org, display_name: `Kapalı Emlak ${RUN}` });
    if (settings.error) throw settings.error;
    const create = async (key: string) => {
      const email = `au-${key}-${RUN}@example.test`;
      const u = await service!.auth.admin.createUser({ email, password, email_confirm: true });
      if (u.error) throw u.error;
      made.users.push(u.data.user.id);
      return { email, id: u.data.user.id };
    };
    const member = await create('uye');
    const loose = await create('ayrilan');
    const m = await service!.from('organization_members').insert({ organization_id: made.org, user_id: member.id, role: 'agent', status: 'active' });
    if (m.error) throw m.error;
    const l = await service!.from('organization_members').insert({ organization_id: made.org, user_id: loose.id, role: 'agent', status: 'active' });
    if (l.error) throw l.error;
    for (const state of ['suspended', 'cancelled'] as const) {
      const set = async (status: string, access: string) => {
        const r = await service!.from('organizations').update({ status }).eq('id', made.org);
        const l = await service!.from('organization_members').update({ status: access }).eq('organization_id', made.org).eq('user_id', loose.id);
        if (r.error || l.error) throw r.error ?? l.error;
      };
      await set('active', 'active');
      const open = [];
      for (const who of [member, loose]) {
        const context = await browser.newContext({ viewport: state === 'suspended' ? { width: 1280, height: 800 } : { width: 390, height: 844 } });
        const page = await context.newPage();
        await page.goto(`${baseURL}/admin/giris`);
        await page.getByLabel('E-posta').fill(who.email);
        await page.getByLabel('Şifre', { exact: true }).fill(password);
        await page.getByRole('button', { name: 'Giriş yap' }).click();
        await expect(page).toHaveURL(/\/admin\/bugun$/);
        open.push(page);
      }
      // Oturum açıkken ofis kapanır; ikinci kişinin üyeliği de devre dışıdır
      await set(state, 'disabled');
      for (const [page, title, text] of [
        [open[0], 'Ofisinizin hesabı kapalı', 'bağlı olduğunuz ofisin hesabı şu anda kapalı'],
        [open[1], 'Aktif ofis üyeliğiniz yok', 'ofis kapatılmış olabilir'],
      ] as const) {
        await page.goto(`${baseURL}/admin/ilanlar`);
        await expect(page).toHaveURL(/\/admin\/erisim-yok$/);
        await expect(page.getByRole('heading', { level: 1, name: title }), state).toBeVisible();
        await expect(page.getByText(text, { exact: false })).toBeVisible();
        await expect(page.locator('body')).not.toContainText(`Kapalı Emlak ${RUN}`);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        await page.context().close();
      }
    }
  } finally {
    if (made.org) await service!.from('organizations').delete().eq('id', made.org);
    for (const id of made.users) await service!.auth.admin.deleteUser(id);
  }
});

test('AUTH-9: kapatılmış ofisin üyesi yeniden girişte ofisin kapalı olduğunu görür; yanlış şifre bunu söylemez', async ({ browser }) => {
  test.setTimeout(120_000);
  const password = `Au-${randomBytes(6).toString('hex')}-7d`;
  const name = `Kapanan Emlak ${RUN}`;
  const made: { users: string[]; org?: string } = { users: [] };
  const CLOSED = 'Bağlı olduğunuz ofisin hesabı şu anda kapalı; bu yüzden panel açılmıyor. Bilgi için ofis yöneticinizle görüşün.';
  const UNKNOWN = 'Hesabınız bir ofise bağlı değil, üyeliğiniz devre dışı bırakılmış ya da ofis kapatılmış olabilir. Ofis yöneticinizle görüşün.';
  const WRONG = 'E-posta veya şifre hatalı.';
  try {
    const org = await service!.from('organizations').insert({ slug: `e2eaugiris-${RUN}`, name, reference_prefix: await freePrefix(service!, 'U'), status: 'active' }).select('id').single();
    if (org.error) throw org.error;
    made.org = org.data.id;
    const settings = await service!.from('organization_settings').insert({ organization_id: made.org, display_name: name });
    if (settings.error) throw settings.error;
    const create = async (key: string, access: 'active' | 'disabled' | null) => {
      const email = `au-giris-${key}-${RUN}@example.test`;
      const u = await service!.auth.admin.createUser({ email, password, email_confirm: true });
      if (u.error) throw u.error;
      made.users.push(u.data.user.id);
      if (access) {
        const m = await service!.from('organization_members').insert({ organization_id: made.org, user_id: u.data.user.id, role: 'agent', status: access });
        if (m.error) throw m.error;
      }
      return email;
    };
    const member = await create('uye', 'active');
    const disabled = await create('kapali-uye', 'disabled');
    const loose = await create('uyesiz', null);
    for (const [state, viewport] of [['suspended', { width: 1280, height: 800 }], ['cancelled', { width: 390, height: 844 }]] as const) {
      const r = await service!.from('organizations').update({ status: state }).eq('id', made.org);
      if (r.error) throw r.error;
      const context = await browser.newContext({ viewport });
      const page = await context.newPage();
      for (const [email, pass, text] of [
        [member, password, CLOSED],
        [disabled, password, UNKNOWN],
        [loose, password, UNKNOWN],
        [member, `${password}x`, WRONG],
        [`au-giris-yok-${RUN}@example.test`, password, WRONG],
      ] as const) {
        await page.goto(`${baseURL}/admin/giris`);
        await page.getByLabel('E-posta').fill(email);
        await page.getByLabel('Şifre', { exact: true }).fill(pass);
        await page.getByRole('button', { name: 'Giriş yap' }).click();
        await expect(formAlert(page), `${state} ${email}`).toHaveText(text);
        await expect(page.locator('body')).not.toContainText(name);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
        // Oturum açılmadı
        await page.goto(`${baseURL}/admin/ilanlar`);
        await expect(page).toHaveURL(/\/admin\/giris/);
      }
      await context.close();
    }
  } finally {
    if (made.org) await service!.from('organizations').delete().eq('id', made.org);
    for (const id of made.users) await service!.auth.admin.deleteUser(id);
  }
});
