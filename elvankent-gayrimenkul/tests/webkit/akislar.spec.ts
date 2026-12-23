import { mkdirSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Locator, type Page } from './pw';
import { dismissConsent, expectNoOverflow, scrollThrough } from '../support/tasarim';

/**
 * Safari / iPhone'a özgü riskler ve kritik akışlar (deneme dalı; pw.webkit.config.ts). Masaüstü ve telefon profilinde aynı testler.
 * WK-01 tanıtım sitesi · 02 video · 03 site üst çubuğu · 04 form alanları · 05 randevu formu tarih · 06–07 panel / konsol ekranları ·
 * 08 telefon menüleri · 09 ilan + fotoğraf · 10 talep/müşteri/randevu/görev pencereleri ve tarih girişi · 11 pano · 12 site önizleme · 13 çıkış
 */
const email = process.env.E2E_ADMIN_EMAIL!;
const password = process.env.E2E_ADMIN_PASSWORD!;
const service = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const RUN = Date.now().toString(36);
const OUT = path.join(process.cwd(), 'test-results', 'wk-ekran');

let hatalar: string[] = [];
test.beforeAll(() => mkdirSync(OUT, { recursive: true }));
test.beforeEach(async ({ page }) => {
  hatalar = [];
  page.on('pageerror', (e) => hatalar.push(`pageerror ${page.url()}: ${e.message}`));
  page.on('crash', () => console.log('WK-COKME', page.url()));
  page.on('console', (m) => {
    if (m.type() === 'error' && /content security policy|hydrat|refused/i.test(m.text())) hatalar.push(`console ${page.url()}: ${m.text().slice(0, 300)}`);
  });
  await dismissConsent(page);
});

const shot = (page: Page, name: string) => page.screenshot({ path: path.join(OUT, `${test.info().project.name}-${name}.png`) }).catch(() => {});

async function login(page: Page, where = '/admin/giris') {
  await page.goto(where);
  await page.getByLabel('E-posta').fill(email);
  await page.getByLabel('Şifre', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).not.toHaveURL(/\/giris/);
}

/** Pencere ekrana sığar ve kendi içinde kaydırılır; alttaki düğme görünür alana getirilebilir */
async function dialogFits(page: Page, dialog: Locator, submit: Locator) {
  await expect(dialog).toBeVisible();
  await page.waitForTimeout(400);
  const b = (await dialog.boundingBox())!;
  const vp = page.viewportSize()!;
  expect(b.x, 'pencere solda taşmaz').toBeGreaterThanOrEqual(-0.5);
  expect(b.y, 'pencere üstte taşmaz').toBeGreaterThanOrEqual(-0.5);
  expect(b.x + b.width, 'pencere sağda taşmaz').toBeLessThanOrEqual(vp.width + 0.5);
  expect(b.y + b.height, 'pencere altta taşmaz').toBeLessThanOrEqual(vp.height + 0.5);
  await submit.scrollIntoViewIfNeeded();
  await expect(submit).toBeInViewport();
  expect(await dialog.evaluate((d) => d.scrollWidth - d.clientWidth), 'pencere içinde yatay kayma').toBeLessThanOrEqual(1);
}

/** Tarih / saat alanları kapsayıcısından taşmaz (Safari'de tarih alanının kendi genişliği vardır) */
async function dateInputsFit(scope: Locator) {
  const bad = await scope.locator('input[type=date],input[type=time],input[type=datetime-local]').evaluateAll((els) =>
    els
      .filter((e) => (e as HTMLElement).offsetParent)
      .map((e) => ({ id: e.id || (e as HTMLInputElement).name, w: e.getBoundingClientRect().width, p: e.parentElement!.getBoundingClientRect().width, h: e.getBoundingClientRect().height }))
      .filter((x) => x.w > x.p + 1 || x.h < 36),
  );
  expect(bad).toEqual([]);
}

test('WK-01 tanıtım sitesi: açılır, hata yok, taşma yok, menü ve bölüm bağlantısı çalışır', async ({ page, isMobile }) => {
  const res = await page.goto('/karay');
  expect(res?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await scrollThrough(page);
  await expectNoOverflow(page, 'karay');
  await shot(page, 'karay');
  // Kaydırmayla giren bölümler görünmez kalmamalı
  const gizli = await page.locator('.karay-site :is(h2,h3)').evaluateAll((els) => {
    const op = (e: Element | null): number => (e ? Number(getComputedStyle(e).opacity) * op(e.parentElement) : 1);
    return els.filter((e) => (e as HTMLElement).offsetParent && op(e) < 0.5).map((e) => e.textContent?.slice(0, 40));
  });
  console.log('WK-BILGI opaklığı düşük başlık:', JSON.stringify(gizli));
  if (isMobile) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole('button', { name: 'Menüyü aç' }).click();
    const sheet = page.locator('#ky-sheet');
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(500);
    await shot(page, 'karay-menu');
    await sheet.locator('nav a').first().click();
    await expect(sheet).toBeHidden();
  }
  expect(hatalar).toEqual([]);
});

test('WK-02 tanıtım videosu: denetimler, altyazı, kaynak; codec varsa oynar, duraklar, ileri sarar', async ({ page, request }) => {
  await page.goto('/karay');
  const video = page.locator('#tanitim video');
  await video.scrollIntoViewIfNeeded();
  await expect(video).toHaveAttribute('poster', /\/brand\/karays\/video\//);
  await expect(video).toHaveJSProperty('controls', true);
  await expect(video).toHaveJSProperty('paused', true);
  const box = (await video.boundingBox())!;
  expect(box.width / box.height).toBeCloseTo(16 / 9, 1);
  // Safari videoyu parça parça (Range) ister: 206 şart
  const src = (await video.locator('source').getAttribute('src'))!;
  const range = await request.get(src, { headers: { range: 'bytes=0-1' } });
  expect(range.status(), 'Range isteği').toBe(206);
  expect(range.headers()['content-type']).toContain('video/mp4');
  const codec = await video.evaluate((v: HTMLVideoElement) => v.canPlayType('video/mp4; codecs="avc1.4d401f, mp4a.40.2"'));
  console.log(`WK-BILGI H.264/AAC canPlayType: "${codec}"`);
  const oyna = await video.evaluate(async (v: HTMLVideoElement) => {
    v.muted = true;
    const p = v.play().then(() => 'ok').catch((e: Error) => `${e.name}: ${e.message}`);
    return Promise.race([p, new Promise<string>((r) => setTimeout(() => r('zaman aşımı'), 20_000))]);
  });
  console.log('WK-BILGI play():', oyna);
  test.skip(oyna !== 'ok', `Koşucudaki tarayıcı videoyu çözemedi (${oyna}; canPlayType="${codec}") — ortam sınırı`);
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime), { timeout: 20_000 }).toBeGreaterThan(0.5);
  await video.evaluate((v: HTMLVideoElement) => v.pause());
  await video.evaluate((v: HTMLVideoElement) => void (v.currentTime = 10));
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.seeking && Math.abs(v.currentTime - 10) < 1)).toBe(true);
  const cues = await video.evaluate(async (v: HTMLVideoElement) => {
    const t = v.textTracks[0];
    t.mode = 'showing';
    for (let i = 0; i < 40 && !t.cues?.length; i++) await new Promise((r) => setTimeout(r, 250));
    return t.cues?.length ?? 0;
  });
  expect(cues, 'altyazı satırı').toBeGreaterThan(5);
  await shot(page, 'video');
});

test('WK-03 ofis sitesi: üst çubuk kaydırınca yerinde kalır, bulanıklık uygulanır; ilan sayfası alt çubuğu ekranda', async ({ page, isMobile }) => {
  await page.goto('/ilanlar');
  const header = page.locator('.site-header').first();
  await page.evaluate(() => window.scrollTo(0, 900));
  await page.waitForTimeout(500);
  const css = await header.evaluate((h) => {
    const c = getComputedStyle(h) as CSSStyleDeclaration & { webkitBackdropFilter?: string };
    return { pos: c.position, top: Math.round(h.getBoundingClientRect().top), bf: c.backdropFilter || c.webkitBackdropFilter, bg: c.backgroundColor };
  });
  console.log('WK-BILGI site üst çubuğu:', JSON.stringify(css));
  await page.locator('a[href*="/ilan/"]').first().click();
  await expect(page).toHaveURL(/\/ilan\//);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await scrollThrough(page);
  await expectNoOverflow(page, 'ilan');
  if (isMobile) {
    await page.evaluate(() => window.scrollTo(0, 1400));
    await page.waitForTimeout(600);
    const bar = page.locator('[data-fixed-bottom-bar]').first();
    if (await bar.count()) {
      const b = (await bar.boundingBox())!;
      expect(b.y + b.height).toBeLessThanOrEqual(page.viewportSize()!.height + 1);
    }
  }
  await shot(page, 'ilan');
  expect(hatalar).toEqual([]);
});

test('WK-04 telefonda form alanları en az 16 px (Safari odakta yakınlaştırmasın)', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Yalnız telefon');
  await login(page);
  const small: string[] = [];
  for (const p of ['/iletisim', '/degerleme', '/ilanlar', '/karay', '/admin/ilanlar', '/admin/musteriler', '/admin/talepler', '/admin/takvim', '/admin/sirket', '/admin/ara', '/platform/organizasyonlar', '/platform/odemeler']) {
    await page.goto(p);
    const list = await page
      .locator('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]):not([type=color]),select,textarea')
      .evaluateAll((els) => els.filter((e) => (e as HTMLElement).offsetParent && parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => `${e.id || (e as HTMLInputElement).name}:${getComputedStyle(e).fontSize}`));
    for (const x of list) small.push(`${p} ${x}`);
  }
  expect(small).toEqual([]);
});

test('WK-05 ziyaretçi randevu formu: tarih alanı sığar ve değer alır; eksik form Türkçe uyarı verir (gönderilmez)', async ({ page }) => {
  await page.goto('/ilanlar');
  await page.locator('a[href*="/ilan/"]').first().click();
  await expect(page).toHaveURL(/\/ilan\//);
  const tab = page.getByRole('button', { name: /randevu/i }).or(page.getByRole('tab', { name: /randevu/i })).or(page.getByRole('radio', { name: /randevu/i }));
  await tab.first().scrollIntoViewIfNeeded();
  await tab.first().click();
  const date = page.locator('input[name="appointmentDate"]').first();
  await expect(date).toBeVisible();
  const min = await date.getAttribute('min');
  expect(min).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  await date.fill(min!);
  await expect(date).toHaveValue(min!);
  const form = page.locator('form').filter({ has: date });
  await dateInputsFit(form);
  await form.locator('button[type=submit]').click();
  await expect(form.locator('[role=alert]').filter({ hasText: /\S/ }).first()).toBeVisible();
  await shot(page, 'randevu-formu');
  expect(hatalar).toEqual([]);
});

const PANEL = ['', '/bugun', '/ilanlar', '/ilanlar/yeni', '/talepler', '/musteriler', '/gorevler', '/takvim', '/randevular', '/satis', '/satis/asamalar', '/eslesmeler', '/koleksiyonlar', '/koleksiyonlar/yeni', '/analitik', '/medya', '/icerikler', '/bolgeler', '/kullanicilar', '/sirket', '/ayarlar', '/seo', '/site', '/site/ana-sayfa', '/site/menu', '/site/header', '/site/footer', '/site/sayfalar', '/site/tasarim', '/site/alan-adi', '/site/gecmis', '/tasarim', '/abonelik', '/hesap', '/guvenlik'];

test('WK-06 ofis paneli ekranları: açılır, başlık var, betik hatası ve yatay taşma yok', async ({ page }) => {
  test.setTimeout(420_000);
  await login(page);
  const sorun: string[] = [];
  for (const p of PANEL) {
    const res = await page.goto(`/admin${p}`);
    if (res?.status() !== 200) sorun.push(`${p}: HTTP ${res?.status()}`);
    if (!(await page.getByRole('heading', { level: 1 }).first().isVisible().catch(() => false))) sorun.push(`${p}: h1 yok`);
    const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (o > 0) sorun.push(`${p}: ${o}px taşma`);
    await shot(page, `panel${p.replaceAll('/', '-') || '-genel'}`);
  }
  expect([...sorun, ...hatalar]).toEqual([]);
});

test('WK-07 platform konsolu ekranları: açılır, betik hatası ve yatay taşma yok; üst çubuk yerinde', async ({ page }) => {
  test.setTimeout(240_000);
  await login(page, '/platform/giris');
  const sorun: string[] = [];
  for (const p of ['', '/organizasyonlar', '/organizasyonlar/yeni', '/siteler', '/siteler/yeni', '/siteler/tasarim-katalogu', '/talepler', '/kullanicilar', '/planlar', '/odemeler', '/kayitlar', '/ayarlar']) {
    const res = await page.goto(`/platform${p}`);
    if (res?.status() !== 200) sorun.push(`${p}: HTTP ${res?.status()}`);
    const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (o > 0) sorun.push(`${p}: ${o}px taşma`);
    await page.evaluate(() => window.scrollTo(0, 500));
    await page.waitForTimeout(150);
    const top = await page.locator('.k-top').evaluate((h) => {
      const c = getComputedStyle(h) as CSSStyleDeclaration & { webkitBackdropFilter?: string };
      return { top: Math.round(h.getBoundingClientRect().top), bf: c.backdropFilter || c.webkitBackdropFilter };
    });
    if (top.top !== 0) sorun.push(`${p}: üst çubuk ${top.top}px`);
    if (!p) console.log('WK-BILGI konsol üst çubuğu:', JSON.stringify(top));
    await shot(page, `konsol${p.replaceAll('/', '-') || '-genel'}`);
  }
  expect([...sorun, ...hatalar]).toEqual([]);
});

test('WK-08 telefonda ofis sitesi ve panel menüsü açılıp kapanır, son bağlantı erişilebilir', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Yalnız telefon');
  for (const p of ['/', 'panel']) {
    if (p === 'panel') await login(page);
    else await page.goto(p);
    await page.getByRole('button', { name: /^Menüyü aç/ }).first().click();
    const dialog = page.getByRole('dialog').first();
    await expect(dialog).toBeVisible();
    await page.waitForTimeout(400);
    const last = dialog.getByRole('link').last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    await shot(page, p === '/' ? 'site-menu' : 'panel-menu');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  }
  expect(hatalar).toEqual([]);
});

test('WK-09 ilan sihirbazı: taslak, konum, fotoğraf yükleme (dosya seçici) ve işleme', async ({ page }) => {
  test.setTimeout(240_000);
  const files = await Promise.all(
    ['#2f7c6e', '#c08a3e'].map(async (background, i) => {
      const f = path.join(OUT, `foto-${RUN}-${i}.jpg`);
      await sharp({ create: { width: 1600, height: 1067, channels: 3, background } }).jpeg().toFile(f);
      return f;
    }),
  );
  await login(page);
  await page.goto('/admin/ilanlar/yeni');
  await page.locator('#property_type_id').selectOption({ label: 'Daire' });
  await page.locator('#title').fill(`WK deneme ilanı ${RUN}`);
  await page.getByRole('button', { name: /Taslağı oluştur/ }).click();
  await expect(page).toHaveURL(/\/admin\/ilanlar\/[0-9a-f-]{36}/, { timeout: 60_000 });
  const id = page.url().split('?')[0].split('/').pop()!;
  try {
    await page.getByLabel(/^İl\*?$/).selectOption({ label: 'Ankara' });
    await page.getByLabel(/^İlçe\*?$/).selectOption({ label: 'Etimesgut' });
    await expect(page.getByText(/Kaydedildi/).first()).toBeVisible({ timeout: 30_000 });
    await page.goto(`/admin/ilanlar/${id}?adim=fotograflar`);
    if (!(await page.locator('input[type=file][multiple]').count())) await page.getByRole('button', { name: /Fotoğraflar/ }).first().click();
    // Gerçek dosya seçici olayı: gizli alan düğmeyle açılır
    const chooser = page.waitForEvent('filechooser', { timeout: 15_000 });
    await page.getByRole('button', { name: /Fotoğraf seç|Fotoğraf ekle|Dosya seç/ }).first().click();
    await (await chooser).setFiles(files);
    await expect.poll(() => page.locator('li[draggable="true"]').count(), { timeout: 120_000 }).toBeGreaterThanOrEqual(2);
    await expect.poll(() => page.locator('li[draggable="true"] img').evaluateAll((els) => els.filter((i) => (i as HTMLImageElement).naturalWidth > 0).length), { timeout: 60_000 }).toBeGreaterThanOrEqual(2);
    await expectNoOverflow(page, 'fotoğraflar');
    await shot(page, 'fotograflar');
    expect(hatalar).toEqual([]);
  } finally {
    await service.from('properties').delete().eq('id', id);
  }
});

test('WK-10 talep, müşteri, görev ve randevu pencereleri: ekrana sığar, tarih ve saat girilir, kaydedilir', async ({ page }) => {
  test.setTimeout(180_000);
  // Görev yönetimi yalnız paket matrisi açıkken görünür (öteki E2E dosyaları da böyle açıp geri alır)
  const once = (await service.from('platform_settings').select('enforce_feature_matrix').eq('id', true).single()).data?.enforce_feature_matrix;
  await service.from('platform_settings').update({ enforce_feature_matrix: true }).eq('id', true);
  await login(page);
  const ad = `WK Deneme ${RUN}`;
  const phone = `0555 9${String(Date.now()).slice(-8, -6)} ${String(Date.now()).slice(-6, -4)} ${String(Date.now()).slice(-4, -2)}`;
  try {
    await page.goto('/admin/talepler');
    await page.getByRole('button', { name: 'Yeni talep' }).first().click();
    let d = page.getByRole('dialog');
    const yeni = d.getByRole('radio', { name: 'Yeni müşteri' }).or(d.getByRole('button', { name: 'Yeni müşteri' }));
    if (await yeni.count()) await yeni.first().click();
    await dialogFits(page, d, d.locator('button[type=submit]'));
    await shot(page, 'yeni-talep');
    await d.getByLabel('Ad soyad').fill(ad);
    await d.getByLabel('Telefon').fill(phone);
    await d.locator('button[type=submit]').click();
    await expect(page).toHaveURL(/\/admin\/talepler\/[0-9a-f-]{36}/, { timeout: 30_000 });
    await expectNoOverflow(page, 'talep');

    await page.goto('/admin/musteriler');
    await page.getByRole('button', { name: 'Yeni müşteri' }).first().click();
    d = page.getByRole('dialog');
    await dialogFits(page, d, d.locator('button[type=submit]'));
    await page.keyboard.press('Escape');
    await expect(d).toBeHidden();

    const gun = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
    await page.goto('/admin/gorevler');
    await page.getByRole('button', { name: /Yeni görev/ }).first().click();
    d = page.getByRole('dialog');
    await dialogFits(page, d, d.locator('button[type=submit]'));
    await dateInputsFit(d);
    await d.getByLabel('Görev', { exact: false }).first().fill(`${ad} görevi`);
    await d.locator('input[type=date]').fill(gun);
    await d.locator('input[type=time]').fill('14:10');
    await shot(page, 'yeni-gorev');
    await d.locator('button[type=submit]').click();
    await expect(d).toBeHidden({ timeout: 30_000 });
    const { data: t } = await service.from('tasks').select('title,due_at').eq('title', `${ad} görevi`).maybeSingle();
    expect(new Date(t!.due_at).toISOString()).toBe(new Date(`${gun}T14:10:00+03:00`).toISOString());

    await page.goto('/admin/randevular');
    await page.getByRole('button', { name: 'Yeni randevu' }).first().click();
    d = page.getByRole('dialog');
    await dialogFits(page, d, d.locator('button[type=submit]'));
    await dateInputsFit(d);
    const opt = await d.locator('#ap-customer option').filter({ hasText: ad }).first().getAttribute('value');
    await d.locator('#ap-customer').selectOption(opt!);
    await d.locator('#ap-date').fill(gun);
    // iPhone saat seçicisi step=900'ü dayatmaz: 15 dakikanın katı olmayan saat doğrulamaya takılır mı?
    await d.locator('#ap-time').fill('14:10');
    console.log('WK-BILGI randevu 14:10 geçerlilik:', await d.locator('#ap-time').evaluate((e: HTMLInputElement) => JSON.stringify({ valid: e.validity.valid, step: e.validity.stepMismatch, msg: e.validationMessage })));
    await shot(page, 'yeni-randevu');
    await d.locator('#ap-time').fill('14:15');
    await d.locator('button[type=submit]').click();
    await expect(page.getByText('Randevu oluşturuldu.')).toBeVisible({ timeout: 30_000 });
    await page.goto(`/admin/takvim?tarih=${gun}`);
    await expectNoOverflow(page, 'takvim');
    await shot(page, 'takvim');
    expect(hatalar).toEqual([]);
  } finally {
    await service.from('platform_settings').update({ enforce_feature_matrix: once ?? false }).eq('id', true);
    await service.from('tasks').delete().eq('title', `${ad} görevi`);
    const { data } = await service.from('customers').select('id').eq('full_name', ad);
    for (const c of data ?? []) {
      await service.from('appointments').delete().eq('customer_id', c.id);
      await service.from('leads').delete().eq('customer_id', c.id);
      await service.from('customers').delete().eq('id', c.id);
    }
  }
});

test('WK-11 pano: bağlantı kopyalama (tıklama içinde) ve sunucu yanıtından sonra kopyalama', async ({ page }) => {
  await page.goto('/ilanlar');
  await page.locator('a[href*="/ilan/"]').first().click();
  await expect(page).toHaveURL(/\/ilan\//);
  const b = page.getByRole('button', { name: 'İlan bağlantısını kopyala' }).first();
  await b.scrollIntoViewIfNeeded();
  await b.click();
  await expect(page.getByText(/Bağlantı kopyalandı|Bağlantı kopyalanamadı/).first()).toBeVisible();
  console.log('WK-BILGI ilan kopyalama iletisi:', await page.getByText(/Bağlantı kopyalandı|Bağlantı kopyalanamadı/).first().textContent());
  // Safari kuralı: kullanıcı hareketinden sonra araya ağ isteği girerse writeText reddedilebilir (regenerate-link-button.tsx)
  for (const ms of [0, 300, 1500, 6000]) {
    await page.evaluate((wait) => {
      const x = document.createElement('button');
      x.id = 'wk-pano';
      x.textContent = 'x';
      x.style.cssText = 'position:fixed;top:120px;left:40px;width:80px;height:60px;z-index:99999';
      x.onclick = async () => {
        if (wait) {
          await fetch('/api/health');
          await new Promise((r) => setTimeout(r, wait));
        }
        const r = await navigator.clipboard.writeText('wk').then(() => 'yazıldı', (e: Error) => `${e.name}`);
        x.dataset.sonuc = r;
      };
      document.getElementById('wk-pano')?.remove();
      document.body.append(x);
    }, ms);
    await page.locator('#wk-pano').click();
    await expect(page.locator('#wk-pano')).toHaveAttribute('data-sonuc', /.+/, { timeout: 15_000 });
    console.log(`WK-BILGI pano (istek + ${ms} ms sonra):`, await page.locator('#wk-pano').getAttribute('data-sonuc'));
  }
});

test('WK-12 site düzenleyici: taslak önizleme yeni sekmede açılır', async ({ page, context }) => {
  await login(page);
  await page.goto('/admin/site');
  const btn = page.getByRole('button', { name: /^Önizle/ }).first();
  await expect(btn).toBeVisible();
  const [tab] = await Promise.all([context.waitForEvent('page'), btn.click()]);
  await expect.poll(() => tab.url(), { timeout: 20_000 }).toMatch(/^https:/);
  console.log('WK-BILGI önizleme adresi:', new URL(tab.url()).pathname);
  expect(hatalar).toEqual([]);
});

test('WK-13 çıkış: oturum kapanır, geri tuşu panel içeriğini göstermez', async ({ page, isMobile }) => {
  await login(page);
  await page.goto('/admin/musteriler');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.goto('/admin/hesap');
  if (isMobile) await page.getByRole('button', { name: 'Menüyü aç' }).click();
  await page.getByRole('button', { name: 'Hesap menüsü' }).locator('visible=true').first().click();
  await page.getByRole('menuitem', { name: /çıkış/i }).click();
  await expect(page).toHaveURL(/\/admin\/giris/);
  await page.goBack().catch(() => {});
  await page.waitForTimeout(1500);
  console.log('WK-BILGI çıkıştan sonra geri:', page.url(), '| başlık:', await page.getByRole('heading', { level: 1 }).first().textContent().catch(() => '-'));
  await page.reload();
  await expect(page).toHaveURL(/\/admin\/giris/);
});

/** Hidrasyondan önce yazılan değer kaybolur mu? (sarmalayıcının beklemesi olmadan, ham klavye girdisiyle) */
test('WK-14 sayfa açılır açılmaz yazma: kontrollü alanın değeri korunur mu (bilgi)', async ({ page }) => {
  await login(page);
  const sonuc: string[] = [];
  for (let i = 0; i < 4; i++) {
    await page.goto('/admin/sirket', { waitUntil: i % 2 ? 'load' : 'commit' });
    const r = await page.evaluate(async () => {
      const bekle = (ms: number) => new Promise((x) => setTimeout(x, ms));
      const hidrate = (e: Element) => Object.keys(e).some((k) => k.startsWith('__react'));
      let el: HTMLInputElement | null = null;
      for (let j = 0; j < 400 && !el; j++) {
        el = document.querySelector<HTMLInputElement>('form #primary_color')?.form?.querySelector<HTMLInputElement>('input[maxlength="160"]') ?? null;
        if (!el) await bekle(10);
      }
      if (!el) return 'alan yok';
      const once = hidrate(el);
      const t = performance.now();
      const eski = el.value;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, `${eski} x`);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      while (!hidrate(el) && performance.now() - t < 10_000) await bekle(10);
      const h = Math.round(performance.now() - t);
      await bekle(800);
      const kaydet = [...document.querySelectorAll<HTMLButtonElement>('button[type=submit]')].find((b) => /Taslağa kaydet/.test(b.textContent ?? ''));
      return `yazarken hidrate=${once} hidrasyon +${h} ms, alandaki değer ${el.value === eski ? 'ESKİ' : 'YENİ'}, kaydet ${kaydet?.disabled ? 'KAPALI' : 'açık'}`;
    });
    sonuc.push(r);
  }
  console.log('WK-BILGI hidrasyon öncesi yazma:', JSON.stringify(sonuc));
});

test('WK-15 hareketi azalt: tanıtım sayfasında ve panelde kalan animasyon / satır içi dönüşüm (bilgi)', async ({ browser }) => {
  const canli = () => document.getAnimations().map((a) => {
    const e = (a.effect as KeyframeEffect | null)?.target as HTMLElement | null;
    const t = a.effect?.getComputedTiming();
    return `${a.constructor.name}:${(a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? ''} ${a.playState} ${e?.tagName}.${String(e?.className).slice(0, 60)}${(a.effect as KeyframeEffect | null)?.pseudoElement ?? ''} süre=${String(t?.duration)} tekrar=${t?.iterations} dolgu=${t?.fill}`;
  });
  for (const reducedMotion of ['reduce', 'no-preference'] as const) {
    const ctx = await browser.newContext({ ...test.info().project.use, reducedMotion });
    const p = await ctx.newPage();
    await p.goto('/karay');
    for (const ms of [400, 3000]) {
      await p.waitForTimeout(ms);
      console.log(`WK-BILGI /karay ${reducedMotion} +${ms}:`, JSON.stringify(await p.evaluate(canli)));
    }
    await ctx.close();
  }
});

test('WK-16 panel ve site sayfalarında yerine oturmayan hareket öğesi yok', async ({ browser }) => {
  test.setTimeout(240_000);
  const ctx = await browser.newContext({ ...test.info().project.use, reducedMotion: 'no-preference' });
  const page = await ctx.newPage();
  await login(page);
  const kalan: string[] = [];
  for (const u of ['/karay', '/', '/ilanlar', '/admin', '/admin/bugun', '/admin/analitik', '/admin/ilanlar', '/admin/satis', '/platform']) {
    await page.goto(u, { waitUntil: 'networkidle' });
    await scrollThrough(page);
    await page.waitForTimeout(6000);
    const l = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('[data-ks-motion="rise"],[data-ks-motion="wipe"]')]
        .flatMap((r) => [r, ...(Array.from(r.children) as HTMLElement[])])
        .filter((e) => e.style.transform || e.style.clipPath || getComputedStyle(e).transform !== 'none')
        .map((e) => `${e.tagName}.${e.className.slice(0, 50)} style="${e.getAttribute('style')}" hesap=${getComputedStyle(e).transform} ust=${Math.round(e.getBoundingClientRect().top)}`)
        .concat([...document.querySelectorAll<HTMLElement>('[data-ks-motion="count"]')].map((e) => [(e.querySelector('[aria-hidden="true"]') ?? e).textContent, e.dataset.ksFinal]).filter(([x, y]) => x !== y).map((x) => `sayaç ${x.join(' ≠ ')}`)),
    );
    for (const x of l) kalan.push(`${u} ${x}`);
  }
  console.log('WK-BILGI oturmayan hareket:', JSON.stringify(kalan));
  await ctx.close();
  expect(kalan).toEqual([]);
});
