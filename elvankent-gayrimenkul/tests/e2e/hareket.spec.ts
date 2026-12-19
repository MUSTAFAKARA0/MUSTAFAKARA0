import { expect, test, type Browser } from '@playwright/test';
import { dismissConsent, expectMotionSettled, expectNoOverflow, gsapInlineCount, motionAttr, motionState, scrollThrough } from '../support/tasarim';

/**
 * Ortak hareket sözleşmesi, gerçek tarayıcıda (APEX + SIGNATURE, 2027). Yüzeyler yenilendikçe aynı ölçütler geçerlidir:
 *  HRK-1  "hareketi azalt": her yüzeyde <html data-motion="off">; GSAP izi (satır içi dönüşüm) yok; ortak giriş öğeleri ve
 *         sayaçlar baştan son halinde; kaydırınca da değişmez
 *  HRK-2  hareket serbest: düzey cihazdan türer (masaüstü 2-3, telefon en çok 2); "Hareket" seçicisi hiçbir yüzeyde yok
 *  HRK-3  ortak ilkel bileşenler (data-ks-motion) kullanılan sayfalarda yerine oturur: birim dönüşüm, satır içi stil
 *         temizlenmiş, ön-durumda kalan yok, sayaçlar sunucudaki değerde
 *  HRK-4  herkese açık ana ekranlarda 390 ve 1440 px'te yatay taşma yok
 * Oturum gerektiren yüzeyler (panel, konsol) E2E_ADMIN_* tanımlıysa eklenir.
 */
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;
const PUBLIC = [
  ['karays.com', '/karay'],
  ['ofis girişi', '/admin/giris'],
  ['platform girişi', '/platform/giris'],
  ['ofis sitesi', '/'],
  ['ofis sitesi ilanlar', '/ilanlar'],
] as const;
/** data-motion yazan kökler (ofis ziyaretçi sitesi kendi tema hareketini kullanır, bu özniteliği taşımaz) */
const WITH_LEVEL = ['/karay', '/admin/giris', '/platform/giris'];

/** Panel ekranları (oturum gerekir): açılışta KPI/grafik girişi ve sayaçlar burada */
const PANEL = ['/admin', '/admin/bugun', '/admin/ilanlar', '/admin/talepler', '/admin/analitik', '/admin/ayarlar'];

async function panelLogin(page: import('@playwright/test').Page) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).not.toHaveURL(/\/giris/);
}

async function context(browser: Browser, opts: { reduce?: boolean; width?: number; touch?: boolean } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: opts.width ?? 1440, height: 900 },
    reducedMotion: opts.reduce ? 'reduce' : 'no-preference',
    hasTouch: opts.touch ?? false,
    isMobile: opts.touch ?? false,
  });
  const page = await ctx.newPage();
  await dismissConsent(page);
  return { ctx, page };
}

test('HRK-1: "hareketi azalt": data-motion="off", GSAP izi yok, ortak öğeler son halinde', async ({ browser }) => {
  const { ctx, page } = await context(browser, { reduce: true });
  for (const [name, url] of PUBLIC) {
    await page.goto(url, { waitUntil: 'networkidle' });
    if (WITH_LEVEL.includes(url)) expect(await motionAttr(page), name).toBe('off');
    await scrollThrough(page);
    await page.waitForTimeout(400);
    expect(await gsapInlineCount(page), `${name}: satır içi dönüşüm`).toBe(0);
    const s = await motionState(page);
    expect(s.moving + s.inline, `${name}: ortak giriş öğeleri`).toBe(0);
    for (const c of s.counters) expect(c.text, `${name}: sayaç`).toBe(c.final);
  }
  if (email && password) {
    await panelLogin(page);
    for (const url of PANEL) {
      await page.goto(url, { waitUntil: 'networkidle' });
      expect(await motionAttr(page), url).toBe('off');
      expect(await gsapInlineCount(page), `${url}: satır içi dönüşüm`).toBe(0);
      const s = await motionState(page);
      expect(s.moving + s.inline, `${url}: ortak giriş öğeleri`).toBe(0);
      for (const c of s.counters) expect(c.text, `${url}: sayaç`).toBe(c.final);
    }
  }
  await ctx.close();
});

test('HRK-2: düzey cihazdan türer; "Hareket" seçicisi yok', async ({ browser }) => {
  const desktop = await context(browser);
  for (const url of WITH_LEVEL) {
    await desktop.page.goto(url, { waitUntil: 'networkidle' });
    expect(['2', '3'], url).toContain(await motionAttr(desktop.page));
    await expect(desktop.page.getByRole('group', { name: /Hareket/ })).toHaveCount(0);
    await expect(desktop.page.getByRole('button', { name: /^Hareket/ })).toHaveCount(0);
    // Eski seçicinin sakladığı tercih okunmaz: 0 seçmiş biri hareketsiz kalmaz
    await desktop.page.evaluate(() => ['ky:motion', 'ky:admin-motion', 'ky:platform-motion'].forEach((k) => localStorage.setItem(k, 'off')));
    await desktop.page.reload({ waitUntil: 'networkidle' });
    expect(['2', '3'], `${url} (eski tercih)`).toContain(await motionAttr(desktop.page));
  }
  if (email && password) {
    // Panel: kaydırmaya bağlı efekt yok, açılış hareketi düzeyi yine cihazdan türer
    await panelLogin(desktop.page);
    await desktop.page.goto('/admin', { waitUntil: 'networkidle' });
    expect(['2', '3'], '/admin').toContain(await motionAttr(desktop.page));
    await expect(desktop.page.getByRole('button', { name: /^Hareket/ })).toHaveCount(0);
  }
  await desktop.ctx.close();
  const phone = await context(browser, { width: 390, touch: true });
  await phone.page.goto('/karay', { waitUntil: 'networkidle' });
  expect(await motionAttr(phone.page)).toBe('2');
  await phone.ctx.close();
});

test('HRK-3: ortak hareket ilkel bileşenleri yerine oturur (kullanılan sayfalarda)', async ({ browser }) => {
  const { ctx, page } = await context(browser);
  const pages: string[] = PUBLIC.map(([, url]) => url);
  if (email && password) {
    await page.goto('/admin/giris');
    await page.getByLabel('E-posta').fill(email);
    await page.getByLabel('Şifre', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Giriş yap' }).click();
    await expect(page).not.toHaveURL(/\/giris/);
    pages.push(...PANEL);
  }
  let used = 0;
  for (const url of pages) {
    await page.goto(url, { waitUntil: 'networkidle' });
    await scrollThrough(page);
    const s = await motionState(page);
    used += s.total + s.counters.length;
    await expectMotionSettled(page);
  }
  test.info().annotations.push({ type: 'ortak hareket öğesi', description: String(used) });
  await ctx.close();
});

test('HRK-4: herkese açık ana ekranlarda 390 ve 1440 px: yatay taşma yok', async ({ browser }) => {
  for (const width of [390, 1440]) {
    const { ctx, page } = await context(browser, { width, touch: width < 600 });
    for (const [name, url] of PUBLIC) {
      await page.goto(url, { waitUntil: 'networkidle' });
      await scrollThrough(page);
      await expectNoOverflow(page, `${name} ${width} px`);
    }
    await ctx.close();
  }
});

/** Platform konsolu (oturum gerekir; konsol PR'ı): açılışta KPI kartları, ofis kartları ve sayaçlar; kaydırmaya bağlı efekt yok */
const KONSOL = ['/platform', '/platform/organizasyonlar', '/platform/siteler', '/platform/kayitlar'];

test('HRK-5: platform konsolu ve girişler: "hareketi azalt"ta iz yok, serbestken her şey yerine oturur, giriş formu hemen kullanılır', async ({ browser }) => {
  test.skip(!email || !password, 'E2E_ADMIN_* tanımlı değil');
  for (const reduce of [true, false]) {
    const { ctx, page } = await context(browser, { reduce });
    // Giriş: form alanları sayfa açılır açılmaz görünür ve odaklanabilir (hareket formu bekletmez)
    for (const url of ['/platform/giris', '/admin/giris']) {
      await page.goto(url);
      await expect(page.getByLabel('E-posta')).toBeVisible();
      await expect(page.getByLabel('E-posta')).toBeEditable();
      const t = await page.getByRole('button', { name: 'Giriş yap' }).evaluate((el) => getComputedStyle(el).transform);
      expect(t === 'none' || t === 'matrix(1, 0, 0, 1, 0, 0)', `${url}: giriş düğmesi hareketsiz`).toBe(true);
    }
    await page.goto('/platform/giris');
    await page.getByLabel('E-posta').fill(email!);
    await page.getByLabel('Şifre', { exact: true }).fill(password!);
    await page.getByRole('button', { name: 'Giriş yap' }).click();
    await expect(page).toHaveURL(/\/platform$/);
    for (const url of KONSOL) {
      await page.goto(url, { waitUntil: 'networkidle' });
      if (reduce) {
        expect(await motionAttr(page), url).toBe('off');
        expect(await gsapInlineCount(page), `${url}: satır içi dönüşüm`).toBe(0);
        const s = await motionState(page);
        expect(s.moving + s.inline, `${url}: ortak giriş öğeleri`).toBe(0);
        for (const c of s.counters) expect(c.text, `${url}: sayaç`).toBe(c.final);
      } else {
        expect(['2', '3'], url).toContain(await motionAttr(page));
        await expectMotionSettled(page);
        await expect(page.getByRole('button', { name: /^Hareket/ })).toHaveCount(0);
      }
      await expectNoOverflow(page, `${url} ${reduce ? 'azalt' : 'serbest'}`);
    }
    await ctx.close();
  }
});
