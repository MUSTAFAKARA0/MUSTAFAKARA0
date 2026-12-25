import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { devices, expect, test, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import { EARLY_INPUT_SCRIPT } from '../../src/lib/early-input';
import { expectBlocked, HalfLoadedServer, reactBundle } from './half-loaded';

/**
 * Yavaş açılış: sayfanın betikleri bekletilir, alanlara sayfa etkinleşmeden yazılır, sonra betikler bırakılır
 * (src/lib/early-input.ts). Ekranda görünen her değer kaydedilmiş ya da forma geçmiş olmalıdır.
 *   ERK-01 ilan formu (metin, sayı, liste): kendiliğinden kaydedilir, yenilenince de görünür
 *   ERK-02 talep notu ve türü · ERK-03 müşteri formu etkinleşmeden gönderilirse yazılanlar silinmez, adrese yazılmaz
 *   ERK-04 ayarlar (metin, seçenek) · ERK-05 yazmaya devam edilirken imleç ve metin bozulmaz
 *   ERK-07 seçenek grubunda fikir değiştirilirse yalnız son seçim geçer · ERK-08 hiçbir alan değiştirilmeden erken gönderim
 *   ERK-09 tarayıcının geri dönüşte koyduğu eski değer ekranda kalmaz · ERK-10 KARAYS sayfası (ayrı kök belge; formu kapalı, alan elle eklenir)
 *   ERK-11 işleyicisi geç bağlanan form saniyede en çok 20 kez denenir, bağlanınca durur
 *   ERK-12 işleyicisi gönderimi hiç durdurmayan form sürekli yeniden gönderilmez
 *   ERK-13 beklerken yeniden gönderilen form bir kez işlenir
 *   ERK-14…21 yarı yüklü sayfa (half-loaded.ts): React alanı çizmiş ama sayfayı devralamamıştır, olayları durdurur. Telefonda ayrıca
 *   yavaş bağlantı ve yavaş işlemci: ERK-14 ayar (metin, liste, seçenek) · ERK-15 marka görseli · ERK-16 giriş · ERK-17 SEO
 *   ERK-18 ilan fotoğrafı · ERK-19 değerleme formu (ziyaretçi) · ERK-20 sürüklenen dosya · ERK-21 iç içe Suspense sınırı
 *   ERK-06 betikler dakikalarca gelmezse de yazılan ve gönderilen form korunur (saat ilerletilir, gerçek bekleme yok)
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;
test.skip(!url || !serviceKey || !email || !password, 'Supabase anahtarları ya da E2E yöneticisi tanımlı değil');

const db = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null!;
const RUN = Date.now().toString(36);
const X = { org: '', listing: '', customer: '', lead: '' };
const half = new HalfLoadedServer(process.env.E2E_BASE_URL || 'http://localhost:3000');
type Draft = { draft: unknown; has_unpublished_changes: boolean };
let siteDraft: Draft | null = null;
let precisionBefore: string | null = null;
const readPrecision = async () => (await db.from('organization_settings').select('default_location_precision').eq('organization_id', X.org).single()).data!.default_location_precision as string;
const readDraft = async () => (await db.from('site_configs').select('draft, has_unpublished_changes').eq('organization_id', X.org).single()).data as Draft;

test.use({ actionTimeout: 10_000 });

test.beforeAll(async () => {
  X.org = (await db.from('organizations').select('id').eq('is_default', true).single()).data!.id;
  const type = (await db.from('property_types').select('id').eq('category', 'konut').limit(1).single()).data!;
  const p = await db
    .from('properties')
    .insert({ organization_id: X.org, title: `Erken yazma ${RUN}`, description: 'Sentetik deneme ilanı; gerçek değildir.', listing_type: 'sale', property_type_id: type.id, category: 'konut', slug: '', reference_no: '', status: 'draft', price: 1_000_000, in_complex: true })
    .select('id')
    .single();
  expect(p.error).toBeNull();
  X.listing = p.data!.id;
  const c = await db.from('customers').insert({ organization_id: X.org, full_name: `Erken Yazma ${RUN}`, phone: '05320004455' }).select('id').single();
  expect(c.error).toBeNull();
  X.customer = c.data!.id;
  const l = await db.from('leads').insert({ organization_id: X.org, customer_id: X.customer, status: 'new', source: 'manual' }).select('id').single();
  expect(l.error).toBeNull();
  X.lead = l.data!.id;
  siteDraft = await readDraft();
  precisionBefore = await readPrecision();
  await half.start();
});

test.afterAll(async () => {
  await half.stop();
  if (siteDraft) await db.from('site_configs').update({ draft: siteDraft.draft, has_unpublished_changes: siteDraft.has_unpublished_changes }).eq('organization_id', X.org);
  if (precisionBefore) await db.from('organization_settings').update({ default_location_precision: precisionBefore }).eq('organization_id', X.org);
  await db.from('customers').delete().eq('organization_id', X.org).like('full_name', `Yarım Yükleme % ${RUN}`);
  if (X.lead) await db.from('leads').delete().eq('id', X.lead);
  if (X.customer) await db.from('customers').delete().eq('id', X.customer);
  if (X.listing) await db.from('properties').delete().eq('id', X.listing);
});

async function login(page: Page) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/admin\/bugun(\?|$)/);
}

/** Sayfayı betikleri bekleterek açar; dönen işlev betikleri bırakır. Bırakılana kadar hiçbir alan etkin değildir */
async function openSlowly(page: Page, path: string): Promise<() => Promise<void>> {
  let release = () => {};
  const gate = new Promise<void>((r) => (release = r));
  const pattern = /\/_next\/static\/.*\.js/;
  await page.route(pattern, async (route) => {
    await gate;
    await route.continue().catch(() => {});
  });
  await page.goto(path, { waitUntil: 'commit' });
  return async () => {
    expect(await page.evaluate(() => [...document.querySelectorAll('input,textarea,select')].some((el) => Object.keys(el).some((k) => k.startsWith('__react')))), 'alanlar henüz etkin olmamalı').toBe(false);
    release();
    await page.unroute(pattern);
  };
}

/**
 * Sayfayı yarı yüklü açar: önce betikler, sonra yanıtın sonu bekletilir. `scripts` betikleri bırakır (alanlar çizilir ama sayfa
 * devralınamaz), `rest` yanıtın sonunu gönderir (sayfa olağan biçimde hazır olur).
 */
async function openHalf(page: Page, path: string, slow: boolean): Promise<{ scripts: () => Promise<void>; rest: () => Promise<void> }> {
  if (slow) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 90_000 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  }
  await page.clock.install();
  const rest = half.hold(path);
  return { scripts: await openSlowly(page, half.url + path), rest };
}
const photo = () => sharp({ create: { width: 1600, height: 900, channels: 3, background: '#7a8c6e' } }).jpeg().toBuffer();
/** Betiğin olası bütün denemeleri için süre geçirilir (saat ilerletilir, gerçek bekleme yok) */
const letRetry = (page: Page) => page.clock.runFor(3_000);

const { viewport, isMobile, hasTouch, deviceScaleFactor } = devices['Pixel 7'];
for (const [name, use] of [
  ['masaüstü', {}],
  ['telefon', { viewport, isMobile, hasTouch, deviceScaleFactor }],
] as const) {
  test.describe(name, () => {
    test.use(use);

    test('ERK-01 ilan formu: erken yazılan metin, sayı ve liste kaydedilir', async ({ page }) => {
      await db.from('properties').update({ complex_name: null, gross_m2: null, heating: null }).eq('id', X.listing);
      await login(page);
      const activate = await openSlowly(page, `/admin/ilanlar/${X.listing}?adim=ozellikler`);
      await page.getByLabel('Site adı').fill(`Deneme Sitesi ${name}`);
      await page.getByLabel('Brüt alan').fill('1450');
      const heating = page.getByLabel('Isıtma');
      const choice = (await heating.locator('option').nth(1).getAttribute('value'))!;
      await heating.selectOption(choice);
      await activate();
      await expect
        .poll(async () => (await db.from('properties').select('complex_name, gross_m2, heating').eq('id', X.listing).single()).data, { timeout: 20_000 })
        .toEqual({ complex_name: `Deneme Sitesi ${name}`, gross_m2: 1450, heating: choice });
      await page.reload();
      await expect(page.getByLabel('Site adı')).toHaveValue(`Deneme Sitesi ${name}`);
      await expect(page.getByLabel('Brüt alan')).toHaveValue('1.450');
      await expect(page.getByLabel('Isıtma')).toHaveValue(choice);
    });

    test('ERK-02 talep: erken yazılan not gönderilebilir, erken seçilen tür kaydedilir', async ({ page }) => {
      await login(page);
      const activate = await openSlowly(page, `/admin/talepler/${X.lead}`);
      const note = `Erken not ${name} ${RUN}`;
      await page.getByLabel('Kayıt türü').selectOption('call');
      await page.locator('#activity-body').fill(note);
      await activate();
      await page.locator('form', { has: page.locator('#activity-body') }).getByRole('button', { name: 'Kaydet' }).click();
      await expect.poll(async () => (await db.from('lead_activities').select('kind').eq('lead_id', X.lead).eq('body', note)).data, { timeout: 15_000 }).toEqual([{ kind: 'call' }]);
    });

    test('ERK-03 müşteri formu etkinleşmeden gönderilir: yazılanlar silinmez, adrese yazılmaz, bir kez kaydedilir', async ({ page }) => {
      await login(page);
      const activate = await openSlowly(page, `/admin/musteriler/${X.customer}?sekme=profil`);
      const full = `Erken Yazma ${name === 'telefon' ? 'Tel' : 'Mas'} ${RUN}`;
      const field = page.locator('input[name="full_name"]').first();
      await field.fill(full);
      await field.press('Enter');
      await page.waitForTimeout(500);
      expect(page.url()).not.toContain('full_name');
      await expect(field).toHaveValue(full);
      let posts = 0;
      page.on('request', (r) => (posts += r.method() === 'POST' && r.url().includes(`/musteriler/${X.customer}`) ? 1 : 0));
      await activate();
      await expect(page.getByText('Müşteri bilgileri kaydedildi.')).toBeVisible({ timeout: 20_000 });
      expect((await db.from('customers').select('full_name').eq('id', X.customer).single()).data).toEqual({ full_name: full });
      expect(posts).toBe(1);
      expect(page.url()).not.toContain('full_name');
    });

    test('ERK-04 ayarlar: erken yazılan metin ve işaretlenen seçenek forma geçer', async ({ page }) => {
      await login(page);
      const activate = await openSlowly(page, '/admin/ayarlar');
      const title = page.getByLabel('Ana sayfa başlığı');
      await title.fill('Erken başlık');
      const other = page.locator('input[name="agent_scope"]:not(:checked)').first();
      const value = await other.getAttribute('value');
      await other.check();
      await activate();
      // Sayaç ve "Kaydet" formun kendi durumundan üretilir: kayıt yapılmadan değerin geçtiği görülür
      await expect(page.getByText('12/120')).toBeVisible({ timeout: 20_000 });
      await expect(page.locator(`input[name="agent_scope"][value="${value}"]`)).toBeChecked();
      await expect(page.locator('form', { has: page.locator('input[name="agent_scope"]') }).getByRole('button', { name: 'Kaydet' })).toBeEnabled();
    });

    test('ERK-05 açılış sürerken yazmaya devam edilir: metin ve imleç bozulmaz', async ({ page }) => {
      await db.from('properties').update({ complex_name: null }).eq('id', X.listing);
      await login(page);
      const activate = await openSlowly(page, `/admin/ilanlar/${X.listing}?adim=ozellikler`);
      const field = page.getByLabel('Site adı');
      await field.click();
      await page.keyboard.type('Baş son');
      for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft');
      const release = activate();
      const text = ' ortada yazılan uzunca bir metin';
      await page.keyboard.type(text, { delay: 60 });
      await release;
      await expect(field).toHaveValue(`Baş${text} son`);
      await expect.poll(async () => (await db.from('properties').select('complex_name').eq('id', X.listing).single()).data?.complex_name, { timeout: 20_000 }).toBe(`Baş${text} son`);
    });

    test('ERK-06 bir dakikayı aşan açılış: yazılan değer ve gönderilen form yine aktarılır', async ({ page }) => {
      await login(page);
      await page.clock.install();
      const activate = await openSlowly(page, `/admin/musteriler/${X.customer}?sekme=profil`);
      const full = `Erken Yazma ${name === 'telefon' ? 'Tel' : 'Mas'} Geç ${RUN}`;
      const field = page.locator('input[name="full_name"]').first();
      await field.fill(full);
      await field.press('Enter');
      // Önce ilk dakika, sonra seyrek yoklamanın içinde birkaç dakika daha geçer; zamanlayıcılar yol boyunca çalışır
      await page.clock.runFor('01:05');
      await page.clock.runFor('04:00');
      await expect(field).toHaveValue(full);
      await activate();
      await expect(page.getByText('Müşteri bilgileri kaydedildi.')).toBeVisible({ timeout: 20_000 });
      expect((await db.from('customers').select('full_name').eq('id', X.customer).single()).data).toEqual({ full_name: full });
    });

    test('ERK-07 seçenek grubu: fikir değiştirilirse yalnız son seçim geçer', async ({ page }) => {
      await login(page);
      const scopes = page.locator('input[name="agent_scope"]');
      const save = page.locator('form', { has: scopes }).getByRole('button', { name: 'Kaydet' });
      for (const back of ['kayıtlı seçenek', 'ilk değişiklik'] as const) {
        const activate = await openSlowly(page, '/admin/ayarlar');
        await scopes.first().waitFor();
        const all = await scopes.evaluateAll((els) => els.map((e) => ({ value: (e as HTMLInputElement).value, on: (e as HTMLInputElement).checked })));
        const saved = all.find((x) => x.on)!.value;
        const [a, b] = all.filter((x) => !x.on).map((x) => x.value);
        const last = back === 'kayıtlı seçenek' ? saved : a;
        for (const v of [a, back === 'kayıtlı seçenek' ? saved : b, last]) await page.locator(`input[name="agent_scope"][value="${v}"]`).check();
        // Aynı ekrandaki metin alanı da değişir: sayacı görünce aktarımın bittiği anlaşılır
        await page.getByLabel('Ana sayfa başlığı').fill('Erken başlık');
        await activate();
        await expect(page.getByText('12/120')).toBeVisible({ timeout: 20_000 });
        await page.waitForTimeout(300);
        await expect(page.locator(`input[name="agent_scope"][value="${last}"]`), back).toBeChecked();
        await expect(save, back).toBeEnabled({ enabled: last !== saved });
      }
    });

    test('ERK-08 alan değiştirilmeden erken gönderilen form da gönderilir, sayfa yenilenmez', async ({ page, context, browserName }) => {
      await login(page);
      for (let i = 0; i < 4; i++) {
        // Her tur kendi sekmesinde: önceki kaydın yenileme isteği sürerken aynı sekmede adres açmak gezinmeyi keser (Firefox, WebKit)
        const tab = await context.newPage();
        // Yavaş cihaz: gönderim, formun işleyicisi bağlanmadan önce de denenir; sayfa donmamalı (yavaşlatma yalnız Chromium'da var)
        if (browserName === 'chromium') await (await context.newCDPSession(tab)).send('Emulation.setCPUThrottlingRate', { rate: 4 });
        let posts = 0;
        tab.on('request', (r) => void (r.method() === 'POST' && r.url().includes('/admin/musteriler/') && posts++));
        const activate = await openSlowly(tab, `/admin/musteriler/${X.customer}?sekme=profil`);
        const field = tab.locator('input[name="full_name"]').first();
        await field.click(); // alan görünmeden basılan Enter hiçbir yere gitmez
        await field.press('Enter');
        await activate();
        await expect(tab.getByText('Müşteri bilgileri kaydedildi.')).toBeVisible({ timeout: 20_000 });
        await tab.waitForTimeout(500); // ikinci bir istek gelecekse gelsin
        expect(posts, 'tek kayıt isteği').toBe(1);
        expect(tab.url()).not.toContain('full_name');
        await tab.close();
      }
    });

    test('ERK-09 geri dönüşte tarayıcının koyduğu eski değer ekranda kalmaz', async ({ page }) => {
      await login(page);
      const activate = await openSlowly(page, '/admin/ayarlar');
      const title = page.getByLabel('Ana sayfa başlığı');
      const saved = await title.inputValue();
      await title.fill('Kaydedilmemiş eski değer');
      await page.goto('/iletisim', { waitUntil: 'commit' });
      await activate();
      await page.goBack({ waitUntil: 'load' });
      await expect(title).toHaveValue(saved, { timeout: 20_000 });
    });

    test('ERK-10 KARAYS sayfası: erken seçilen seçenek, alan etkinleşince forma geçer', async ({ page }) => {
      // Sayfada form yok; kök belgedeki betik, sonradan etkinleşen (React özelliği eklenen) bir seçenek grubuyla sınanır
      const activate = await openSlowly(page, '/karay');
      await page.locator('#iletisim').waitFor({ state: 'attached' });
      await page.evaluate(() => {
        document.body.insertAdjacentHTML('beforeend', '<form id="erk10"><input type="radio" name="tur" value="a" checked><input type="radio" name="tur" value="b"></form>');
        const form = document.getElementById('erk10') as HTMLFormElement;
        const seen: string[] = [];
        Object.assign(form, { seen });
        (form.elements[1] as HTMLInputElement).click();
        // Form durumu yalnız etkinleştikten sonraki olayları görür
        form.addEventListener('change', (e) => {
          if (Object.keys(e.target as object).some((k) => k.startsWith('__reactProps'))) seen.push((e.target as HTMLInputElement).value);
        });
      });
      const seen = () => page.evaluate(() => (document.getElementById('erk10') as unknown as { seen: string[] }).seen);
      await activate();
      expect(await seen()).toEqual([]);
      // React sayfayı devralmayı bitirene kadar olayları kendi durdurabilir; elle eklenen alan bu yüzden devralma bitince etkin gösterilir
      await page.waitForFunction(() => {
        const root = Object.entries(document).find(([k]) => k.startsWith('__reactContainer'))?.[1] as { stateNode: { current: { memoizedState: { isDehydrated: boolean } } } } | undefined;
        return root?.stateNode.current.memoizedState.isDehydrated === false;
      });
      await page.evaluate(() => {
        for (const el of (document.getElementById('erk10') as HTMLFormElement).elements) Object.assign(el, { __reactPropsErk10: {} });
      });
      await expect.poll(seen).toEqual(['b']);
      await expect(page.locator('#erk10 input[value="b"]')).toBeChecked();
    });

    test('ERK-11 işleyicisi geç bağlanan form saniyede en çok 20 kez denenir, bağlanınca durur', async ({ page }) => {
      await page.clock.install();
      await page.goto('/karay');
      // Hazır görünen ama gönderimi henüz karşılamayan form; `ready` olunca olağan işleyici gibi durdurur
      await page.evaluate(() => {
        document.body.insertAdjacentHTML('beforeend', '<form id="erk11"></form>');
        const form = document.getElementById('erk11') as HTMLFormElement;
        const seen = { sent: 0, ready: false };
        Object.assign(form, { __reactPropsErk11: { onSubmit() {} }, seen });
        form.addEventListener('submit', (e) => {
          seen.sent++;
          if (seen.ready) e.preventDefault();
        });
      });
      await page.clock.pauseAt(Date.now() + 60_000);
      await page.evaluate(() => (document.getElementById('erk11') as HTMLFormElement).requestSubmit());
      const sent = () => page.evaluate(() => (document.getElementById('erk11') as unknown as { seen: { sent: number } }).seen.sent);
      await page.clock.runFor(1_000);
      const before = await sent();
      expect(before).toBeGreaterThan(1);
      expect(before).toBeLessThanOrEqual(21);
      await page.evaluate(() => void ((document.getElementById('erk11') as unknown as { seen: { ready: boolean } }).seen.ready = true));
      await page.clock.runFor(30_000);
      expect((await sent()) - before, 'bağlanınca tek gönderim').toBe(1);
    });

    test('ERK-12 işleyicisi gönderimi hiç durdurmayan form sürekli yeniden gönderilmez', async ({ page }) => {
      await page.clock.install();
      await page.goto('/karay');
      // Son doğal gönderim sayfayı değiştirmesin diye çerçeveye gider
      await page.evaluate(() => {
        document.body.insertAdjacentHTML('beforeend', '<iframe name="erk12" srcdoc=""></iframe><form id="erk12" target="erk12"></form>');
        const form = document.getElementById('erk12') as HTMLFormElement;
        const seen = { sent: 0, natural: 0 };
        Object.assign(form, { __reactPropsErk12: { onSubmit() {} }, seen });
        form.addEventListener('submit', () => seen.sent++);
        window.addEventListener('submit', (e) => void (e.target === form && !e.defaultPrevented && seen.natural++));
      });
      await page.clock.pauseAt(Date.now() + 60_000);
      await page.evaluate(() => (document.getElementById('erk12') as HTMLFormElement).requestSubmit());
      const seen = () => page.evaluate(() => ({ ...(document.getElementById('erk12') as unknown as { seen: { sent: number; natural: number } }).seen }));
      await page.clock.runFor(1_000);
      expect((await seen()).sent, 'aralık giderek açılır').toBeLessThan(10);
      await page.clock.runFor(30_000);
      expect(await seen()).toEqual({ sent: 21, natural: 1 });
      await page.clock.runFor(60_000);
      expect(await seen(), 'sonra yeniden denenmez').toEqual({ sent: 21, natural: 1 });
    });

    test('ERK-13 gönderim beklerken kullanıcı yeniden gönderirse form bir kez işlenir', async ({ page }) => {
      await page.clock.install();
      await page.goto('/karay');
      await page.evaluate(() => {
        document.body.insertAdjacentHTML('beforeend', '<form id="erk13"></form>');
        const form = document.getElementById('erk13') as HTMLFormElement;
        const seen = { handled: 0, ready: false };
        Object.assign(form, { __reactPropsErk13: { onSubmit() {} }, seen });
        form.addEventListener('submit', (e) => {
          if (!seen.ready) return;
          e.preventDefault();
          seen.handled++;
        });
      });
      await page.clock.pauseAt(Date.now() + 60_000);
      const submit = (ready: boolean) =>
        page.evaluate((r) => {
          const form = document.getElementById('erk13') as HTMLFormElement & { seen: { handled: number; ready: boolean } };
          form.seen.ready = r;
          form.requestSubmit();
          return form.seen.handled;
        }, ready);
      expect(await submit(false)).toBe(0);
      await page.clock.runFor(1_000);
      expect(await submit(true), 'kullanıcının gönderimi işlenir').toBe(1);
      await page.clock.runFor(30_000);
      expect(await page.evaluate(() => (document.getElementById('erk13') as unknown as { seen: { handled: number } }).seen.handled), 'bekleyen gönderim yinelenmez').toBe(1);
    });

    test('ERK-14 yarı yüklü ayar sayfası: önce ve arada yazılan metin, liste ve seçenek kaydedilir', async ({ page, browserName }) => {
      test.slow();
      const slow = name === 'telefon' && browserName === 'chromium';
      await login(page);
      // Alt başlık önceden doludur: React, devralmayı denedikçe dolu çok satırlı alana kayıtlı metni geri yazar
      const saved = 'Önceden kayıtlı alt başlık';
      const draft = (await readDraft()).draft as { brand?: object };
      await db.from('site_configs').update({ draft: { ...draft, brand: { ...draft.brand, hero_subtitle: saved } } }).eq('organization_id', X.org);
      const { scripts, rest } = await openHalf(page, '/admin/ayarlar', slow);
      const title = page.getByLabel('Ana sayfa başlığı');
      const subtitle = page.getByLabel('Ana sayfa alt başlığı');
      const precision = page.locator('#default-precision');
      const scope = page.locator('input[name="agent_scope"]');
      const [first, second] = [`Önce ${name} ${RUN}`, `Arada yazılan ${name} ${RUN}`];
      await expect(subtitle).toHaveValue(saved);
      await title.fill(first);
      await scripts();
      await expectBlocked(title);
      // Alan çizilmiş, sayfa henüz hazır değil: yazılanlar bu aralıkta da korunur
      await subtitle.press('ControlOrMeta+a');
      await subtitle.press('Backspace');
      await subtitle.pressSequentially(second);
      await expect(subtitle, 'yazarken metin geri dönmez').toHaveValue(second);
      const choice = (await precision.locator('option:not(:checked)').first().getAttribute('value'))!;
      await precision.selectOption(choice);
      const other = (await page.locator('input[name="agent_scope"]:not(:checked)').first().getAttribute('value'))!;
      await page.locator(`input[name="agent_scope"][value="${other}"]`).check();
      // Gönderim de bu aralıkta yapılır: yazılanlar aktarıldıktan sonra bir kez gider, sayfa yenilenmez
      let posts = 0;
      page.on('request', (r) => void (r.method() === 'POST' && r.url().endsWith('/admin/ayarlar') && posts++));
      await title.press('Enter');
      await letRetry(page);
      await expectBlocked(subtitle);
      expect(posts, 'sayfa hazır değil').toBe(0);
      expect(page.url()).toBe(`${half.url}/admin/ayarlar`);
      await rest();
      await expect.poll(async () => JSON.stringify((await readDraft()).draft), { timeout: 20_000 }).toContain(second);
      expect(JSON.stringify((await readDraft()).draft)).toContain(first);
      await expect.poll(readPrecision, { timeout: 20_000 }).toBe(choice);
      await letRetry(page);
      expect(posts, 'tek kayıt isteği').toBe(1);
      await expect(page.getByText(`${first.length}/120`)).toBeVisible({ timeout: 20_000 });
      await expect(page.locator('form', { has: scope }).getByRole('button', { name: 'Kaydet' })).toBeEnabled();
      await expect(page.locator(`input[name="agent_scope"][value="${other}"]`)).toBeChecked();
      await expect(title).toHaveValue(first);
      await expect(subtitle).toHaveValue(second);
      await expect(precision).toHaveValue(choice);
    });

    for (const when of ['önce', 'arada'] as const) {
      test(`ERK-15 yarı yüklü sayfa: hazır olmadan ${when} seçilen marka görseli bir kez yüklenir`, async ({ page, browserName }) => {
        test.slow();
        await login(page);
        let posts = 0;
        page.on('request', (r) => void (r.method() === 'POST' && r.url().endsWith('/api/admin/branding') && posts++));
        const { scripts, rest } = await openHalf(page, '/admin/ayarlar', name === 'telefon' && browserName === 'chromium');
        const input = page.locator('#branding-hero');
        const file = { name: 'erken.jpg', mimeType: 'image/jpeg', buffer: await photo() };
        const before = JSON.stringify((await readDraft()).draft);
        if (when === 'önce') await input.setInputFiles(file);
        await scripts();
        await expectBlocked(input);
        if (when === 'arada') await input.setInputFiles(file);
        await letRetry(page);
        expect(posts, 'sayfa hazır değil').toBe(0);
        expect(await input.evaluate((el: HTMLInputElement) => el.files!.length), 'seçim ekranda duruyor').toBe(1);
        await rest();
        await expect(page.getByText(/taslağa kaydedildi/i).first()).toBeVisible({ timeout: 40_000 });
        expect(JSON.stringify((await readDraft()).draft)).not.toBe(before);
        await letRetry(page);
        expect(posts, 'dosya bir kez gönderilir').toBe(1);
        expect(await input.evaluate((el: HTMLInputElement) => el.files!.length), 'seçili görünen ama yüklenmeyen dosya kalmaz').toBe(0);
      });
    }

    test('ERK-16 yarı yüklü giriş ekranları: yazılan e-posta ve şifre gönderilir', async ({ page, browserName }) => {
      test.slow();
      const slow = name === 'telefon' && browserName === 'chromium';
      // Konsol girişi: şifre, alan çizilmiş ama sayfa hazır değilken yazılıp gönderilir
      const konsol = await openHalf(page, '/platform/giris', slow);
      const pass = page.getByLabel('Şifre', { exact: true });
      await page.getByLabel('E-posta').fill(email!);
      await konsol.scripts();
      await expectBlocked(pass);
      await pass.pressSequentially(password!);
      await pass.press('Enter');
      await konsol.rest();
      await expect(page).toHaveURL(/\/platform$/, { timeout: 40_000 });
      await page.context().clearCookies();
      // Ofis paneli: sayfa hazır olmadan yazılıp gönderilir
      const tab = await page.context().newPage();
      const ofis = await openHalf(tab, '/admin/giris', slow);
      await tab.getByLabel('E-posta').fill(email!);
      await tab.getByLabel('Şifre', { exact: true }).fill(password!);
      await ofis.scripts();
      await tab.getByLabel('Şifre', { exact: true }).press('Enter');
      await ofis.rest();
      await expect(tab).toHaveURL(/\/admin\/bugun(\?|$)/, { timeout: 40_000 });
    });

    test('ERK-17 yarı yüklü SEO ayarları: erken yazılan başlık ve açıklama kaydedilir', async ({ page, browserName }) => {
      test.slow();
      await login(page);
      const { scripts, rest } = await openHalf(page, '/admin/seo', name === 'telefon' && browserName === 'chromium');
      const title = page.locator('input[id^="seo_title-"]');
      const description = page.locator('textarea[id^="seo_description-"]');
      const [first, second] = [`Seo ${name} ${RUN}`, `Yarım yüklemede yazılan açıklama ${name} ${RUN}`];
      await title.fill(first);
      await scripts();
      await description.fill(second);
      await letRetry(page);
      await rest();
      const form = page.locator('form', { has: title });
      await form.getByRole('button', { name: 'Taslağa kaydet' }).click();
      await expect.poll(async () => JSON.stringify((await readDraft()).draft), { timeout: 20_000 }).toContain(second);
      expect(JSON.stringify((await readDraft()).draft)).toContain(first);
    });

    test('ERK-18 yarı yüklü ilan sayfası: erken seçilen fotoğraf bir kez yüklenir', async ({ page, browserName }) => {
      test.slow();
      await db.from('media_assets').delete().eq('property_id', X.listing);
      await login(page);
      const { scripts, rest } = await openHalf(page, `/admin/ilanlar/${X.listing}?adim=fotograflar`, name === 'telefon' && browserName === 'chromium');
      const input = page.locator('input[type=file][multiple]');
      await input.setInputFiles({ name: 'erken-foto.jpg', mimeType: 'image/jpeg', buffer: await photo() });
      await scripts();
      await letRetry(page);
      await rest();
      const cards = page.locator('li[draggable="true"]');
      await expect(cards).toHaveCount(1, { timeout: 90_000 });
      await letRetry(page);
      await expect(cards).toHaveCount(1);
      expect((await db.from('media_assets').select('id').eq('property_id', X.listing)).data).toHaveLength(1);
      expect(await input.evaluate((el: HTMLInputElement) => el.files!.length)).toBe(0);
    });

    test('ERK-19 yarı yüklü değerleme formu: ziyaretçinin yazdıkları eksiksiz gönderilir', async ({ page, browserName }) => {
      test.slow();
      const { scripts, rest } = await openHalf(page, '/degerleme', name === 'telefon' && browserName === 'chromium');
      const full = `Yarım Yükleme ${name} ${RUN}`;
      const main = page.locator('main form').filter({ has: page.locator('[name="valuationLocation"]') });
      await main.locator('[name="valuationLocation"]').fill('Örnek Mahallesi');
      await main.locator('[name="valuationRooms"]').selectOption('3+1');
      await scripts();
      await expectBlocked(main.locator('[name="fullName"]'));
      await main.locator('[name="fullName"]').fill(full);
      await main.locator('[name="phone"]').fill('05320005566');
      await main.locator('[name="valuationAge"]').fill('12');
      await main.locator('[name="kvkk"]').check();
      await letRetry(page);
      await rest();
      // Sayfa hazır olunca gönderilir: hazır olduğu, alanın olayı geçirmesinden anlaşılır
      await expect
        .poll(() => main.evaluate((el) => {
          let through = false;
          const seen = () => void (through = true);
          document.documentElement.addEventListener('keyup', seen, { capture: true, once: true });
          el.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
          return through;
        }), { timeout: 30_000 })
        .toBe(true);
      await main.getByRole('button', { name: 'Değerleme talebi gönder' }).click();
      await expect(page.getByText('Değerleme talebiniz alındı', { exact: false })).toBeVisible({ timeout: 30_000 });
      const { data } = await db.from('customers').select('id, leads(details)').eq('organization_id', X.org).eq('full_name', full);
      expect(data).toHaveLength(1);
      const leads = data![0].leads as unknown as { details: unknown }[];
      expect(leads).toHaveLength(1);
      // Aynı telefon var olan karta bağlanır, form istemci başına sınırlıdır: sonraki koşu temiz başlasın
      await db.from('leads').delete().eq('customer_id', data![0].id);
      await db.from('customers').delete().eq('id', data![0].id);
      expect(JSON.stringify(leads[0].details)).toMatch(/Örnek Mahallesi.*3\+1|3\+1.*Örnek Mahallesi/);
    });

    test('ERK-20 sayfa hazır olmadan bırakılan dosya tarayıcıda açılmaz; hazır olunca alan dosyayı kabul eder', async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'gerçek dosya sürükleme yalnız Chromium hata ayıklama kanalıyla yapılabiliyor');
      test.slow();
      await db.from('media_assets').delete().eq('property_id', X.listing);
      await login(page);
      // Hata ayıklama kanalı Türkçe karakterli yolu dosya saymıyor: çıktı klasörü yerine düz adlı geçici klasör
      const file = join(mkdtempSync(join(tmpdir(), 'erk20-')), 'suruklenen.jpg');
      await sharp(await photo()).toFile(file);
      const path = `/admin/ilanlar/${X.listing}?adim=fotograflar`;
      const { scripts, rest } = await openHalf(page, path, false);
      const zone = page.getByText('Fotoğrafları sürükleyin veya seçin');
      const cdp = await page.context().newCDPSession(page);
      const drop = async () => {
        await zone.scrollIntoViewIfNeeded();
        const box = (await zone.boundingBox())!;
        const at = { x: box.x + box.width / 2, y: box.y + box.height / 2, data: { items: [], files: [file], dragOperationsMask: 1 } };
        for (const type of ['dragEnter', 'dragOver', 'drop'] as const) await cdp.send('Input.dispatchDragEvent', { type, ...at });
      };
      const media = async () => (await db.from('media_assets').select('id').eq('property_id', X.listing)).data!.length;
      await zone.waitFor();
      // Sayfadan çıkılırsa bu nesne kaybolur; tarayıcı dosyayı yeni sekmede de açabilir
      await page.evaluate(() => {
        const seen: string[] = [];
        Object.assign(window, { seen });
        window.addEventListener('dragover', (e) => void (e.dataTransfer!.types.includes('Files') && seen.push('dosya')), true);
      });
      const seen = () => page.evaluate(() => (window as unknown as { seen: string[] }).seen.length);
      await drop();
      expect(await seen(), 'dosya gerçekten sürüklendi').toBeGreaterThan(0);
      await scripts();
      await drop();
      await rest();
      const card = page.locator('li[draggable="true"]');
      await expect.poll(async () => { if (!(await media())) await drop(); return media(); }, { timeout: 40_000, message: 'hazır alan dosyayı kabul eder' }).toBeGreaterThan(0);
      await expect(card.first()).toBeVisible({ timeout: 60_000 });
      expect(await seen(), 'sayfadan çıkılmadı').toBeGreaterThan(0);
      expect(page.url()).toBe(half.url + path);
      expect(page.context().pages(), 'dosya yeni sekmede de açılmadı').toHaveLength(1);
      rmSync(dirname(file), { recursive: true });
    });

    test('ERK-21 iç içe Suspense sınırı ve kök: hazır olmayan parçadaki alan, parça hazır olunca bir kez aktarılır', async ({ page }) => {
      // Sınır davranışı, uygulamanın kullandığı React ile küçük bir sayfada sınanır; geç gelen parça alanın kardeşidir
      for (const where of ['kök', 'sınır', 'iç sınır'] as const) {
        await page.goto('about:blank');
        const fields = '<form><input id="t" value=""><input id="u" value=""><input type="radio" name="r" value="a" checked=""><input id="b" type="radio" name="r" value="b"><input id="f" type="file"><textarea id="m">Kayıtlı</textarea></form><p>x</p>';
        const wrap = { kök: fields, sınır: `<!--$-->${fields}<!--/$-->`, 'iç sınır': `<!--$--><section><!--$-->${fields}<!--/$--></section><!--/$-->` }[where];
        await page.setContent(`<!DOCTYPE html><html><head></head><body><script>${EARLY_INPUT_SCRIPT}</script><div>${wrap}</div></body></html>`);
        await page.fill('#t', 'erken');
        await page.check('#b');
        await page.setInputFiles('#f', { name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
        await page.addScriptTag({
          content: `${reactBundle()}
const React = req('react'), h = React.createElement, { hydrateRoot } = req('client');
window.seen = { t: [], u: [], r: [], f: [], m: [] };
function Form() {
  const [t, sT] = React.useState(''), [u, sU] = React.useState(''), [r, sR] = React.useState('a'), [m, sM] = React.useState('Kayıtlı');
  return h('form', null,
    h('input', { id: 't', value: t, onChange: (e) => { seen.t.push(e.target.value); sT(e.target.value); } }),
    h('input', { id: 'u', value: u, onChange: (e) => { seen.u.push(e.target.value); sU(e.target.value); } }),
    h('input', { type: 'radio', name: 'r', value: 'a', checked: r === 'a', onChange: () => { seen.r.push('a'); sR('a'); } }),
    h('input', { id: 'b', type: 'radio', name: 'r', value: 'b', checked: r === 'b', onChange: () => { seen.r.push('b'); sR('b'); } }),
    h('input', { id: 'f', type: 'file', onChange: (e) => seen.f.push(e.target.files.length) }),
    h('textarea', { id: 'm', value: m, onChange: (e) => { seen.m.push(e.target.value); sM(e.target.value); } }));
}
let done; const Late = React.lazy(() => new Promise((r) => (done = r)));
const inner = h(React.Fragment, null, h(Form), h(Late)), S = React.Suspense;
const tree = { 'kök': inner, 'sınır': h(S, null, inner), 'iç sınır': h(S, null, h('section', null, h(S, null, inner))) }[${JSON.stringify(where)}];
React.startTransition(() => hydrateRoot(document, h('html', null, h('head'), h('body', null, h('script', { dangerouslySetInnerHTML: { __html: '' }, suppressHydrationWarning: true }), h('div', null, tree)))));
window.release = () => done({ default: () => h('p', null, 'x') });`,
        });
        await expectBlocked(page.locator('#t'));
        await page.locator('#u').pressSequentially('arada');
        // Dolu çok satırlı alanın ortasına yazılır: metin geri dönmez, imleç yerinde kalır
        await page.locator('#m').press('Home');
        await page.locator('#m').pressSequentially('Önce ');
        await expect(page.locator('#m'), where).toHaveValue('Önce Kayıtlı');
        await page.evaluate(() => (window as unknown as { release: () => void }).release());
        const seen = () => page.evaluate(() => (window as unknown as { seen: Record<string, unknown[]> }).seen);
        await expect.poll(seen, { message: where }).toEqual({ t: ['erken'], u: ['arada'], r: ['b'], f: [1], m: ['Önce Kayıtlı'] });
        await expect(page.locator('#t')).toHaveValue('erken');
        await expect(page.locator('#b')).toBeChecked();
        await expect(page.locator('#m')).toHaveValue('Önce Kayıtlı');
        // Hazır alanda olağan yazma: her tuş bir kez işlenir, betik yinelemez
        await page.locator('#t').press('End');
        await page.locator('#t').pressSequentially('!?');
        expect((await seen()).t, where).toEqual(['erken', 'erken!', 'erken!?']);
      }
    });
  });
}
