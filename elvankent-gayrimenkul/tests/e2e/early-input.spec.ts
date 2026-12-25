import { devices, expect, test, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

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
});

test.afterAll(async () => {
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
      // React sayfayı devralana kadar olayları kendi durdurur; gerçek alanda özellik ancak devralınırken eklenir, elle eklenende de öyle olmalı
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
  });
}
