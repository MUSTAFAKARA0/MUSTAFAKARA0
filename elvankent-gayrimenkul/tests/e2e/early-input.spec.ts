import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { devices, expect, test, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import { EARLY_INPUT_SCRIPT } from '../../src/lib/early-input';
import { expectBlocked, expectOpen, HalfLoadedServer, reactBundle } from './half-loaded';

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
 *   ERK-22 kapalı parçadaki alan, hazır parçadaki alanı bekletmez · ERK-23 (küçük sayfa), ERK-24 (ayarlar) sayfa hazır olur olmaz
 *   kaydetme: seçilenler gider; bekleyen gönderimin üstüne yeniden basılırsa kayıt bir kez gider
 *   ERK-25…28 (küçük sayfa) React'in, devralırken ekrandaki yeni değeri "bilinen değer" sayması: ERK-25 değer devralmanın başladığı anda
 *   yazılır · ERK-26 devralmayı olayın kendisi bitirir (kök ve Suspense sınırı) · ERK-27 erken yazılan alandan, sayfa hazır olunca ama
 *   betiğin yoklamasından önce çıkılır · ERK-28 çok satırlı alana betikle art arda yazılır · ERK-29 SEO ayarlarında ERK-27'nin durumu
 *   ERK-30 (küçük sayfa) aktarılan değeri uygulama hemen temizlerse ya da form sıfırlanırsa alan yeniden dolmaz; aktarım kaybolmuşsa
 *   doğrulamadan önce gelen olay onu düşürmez · ERK-31 (küçük sayfa) değerini alandan çıkılınca kaydeden alan, erken çıkılsa da kaydeder
 *   ERK-32 (küçük sayfa) aktarım sırasında ekrandan kalkan alan öteki alanları ve bekleyen kaydı durdurmaz · ERK-33 (küçük sayfa) başka
 *   alan aktarılırken odaktaki alanın imleci, seçimi ve klavye birleştirmesi bozulmaz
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
let dragged = '';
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

test.afterEach(() => {
  if (dragged) rmSync(dragged, { recursive: true, force: true });
  dragged = '';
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
const photo = () =>
  sharp({ create: { width: 1600, height: 900, channels: 3, background: '#7a8c6e' } })
    .withExif({ IFD0: { Artist: 'KisiselIz' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '39/1 55/1 0/1' } })
    .jpeg()
    .toBuffer();
/**
 * Uygulamanın kullandığı React ile küçük sayfa: liste, onay kutusu, dosya ve iki kaydetme düğmesi olan form. `tek`: form (a) ile
 * geç gelen parça köktedir. `iki`: geç gelen parça ayrı bir formla (k) aynı Suspense sınırındadır, form (a) hazır köktedir.
 * window.saw forma geçenleri, window.saved kaydedilenleri tutar; window.release geç gelen parçayı bırakır.
 */
async function openSmall(page: Page, layout: 'tek' | 'iki') {
  const form = (id: string) =>
    `<form id="${id}"><input id="${id}-t" value=""><select id="${id}-s"><option value="1" selected="">1</option><option value="2">2</option></select><input id="${id}-c" type="checkbox"><input id="${id}-f" type="file"><button>Kaydet</button><button type="button">Hemen kaydet</button></form>`;
  const html = layout === 'tek' ? `${form('a')}<p>x</p>` : `<!--$-->${form('k')}<p>x</p><!--/$-->${form('a')}`;
  await page.route('**/kucuk-sayfa', (route) =>
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<!DOCTYPE html><html><head></head><body><script>${EARLY_INPUT_SCRIPT}</script><div>${html}</div></body></html>` }),
  );
  await page.goto('/kucuk-sayfa');
  return () =>
    page.addScriptTag({
      content: `${reactBundle()}
const React = req('react'), h = React.createElement, { hydrateRoot } = req('client');
window.saw = []; window.saved = [];
function Form({ id }) {
  const [v, set] = React.useState({ t: '', s: '1', c: false, f: 0 });
  const on = (k, x) => { saw.push(id + '.' + k + '=' + x); set((o) => ({ ...o, [k]: x })); };
  const save = () => saved.push({ id, ...v });
  return h('form', { id, onSubmit: (e) => { e.preventDefault(); save(); } },
    h('input', { id: id + '-t', value: v.t, onChange: (e) => on('t', e.target.value) }),
    h('select', { id: id + '-s', value: v.s, onChange: (e) => on('s', e.target.value) }, h('option', { value: '1' }, '1'), h('option', { value: '2' }, '2')),
    h('input', { id: id + '-c', type: 'checkbox', checked: v.c, onChange: (e) => on('c', e.target.checked) }),
    h('input', { id: id + '-f', type: 'file', onChange: (e) => on('f', e.target.files.length) }),
    h('button', null, 'Kaydet'), h('button', { type: 'button', onClick: save }, 'Hemen kaydet'));
}
let done; const Late = React.lazy(() => new Promise((r) => (done = r)));
const inner = ${layout === 'tek' ? "[h(Form, { id: 'a', key: 1 }), h(Late, { key: 2 })]" : "[h(React.Suspense, { key: 1 }, h(Form, { id: 'k' }), h(Late)), h(Form, { id: 'a', key: 2 })]"};
React.startTransition(() => hydrateRoot(document, h('html', null, h('head'), h('body', null, h('script', { dangerouslySetInnerHTML: { __html: '' }, suppressHydrationWarning: true }), h('div', null, inner)))));
window.release = () => done({ default: () => h('p', null, 'x') });`,
    });
}
type Small = { saw: string[]; saved: object[]; release: () => void };
const smallState = (page: Page) => page.evaluate(() => { const { saw, saved } = window as unknown as Small; return { saw, saved }; });
const releaseSmall = (page: Page) => page.evaluate(() => (window as unknown as Small).release());
/**
 * Her alan türünden bir tane: `late` ise geç gelen parça formla aynı köktedir ya da Suspense sınırındadır. Saat durdurulur: aktarımı
 * betiğin yoklaması yaparsa görülür. window.put(id) alana, tuş olayı üretmeden (otomatik doldurma, eklenti) yeni değeri yazar;
 * window.type(id, metin) odaktaki alana tarayıcının kendi yazma komutuyla yazar (yapıştırma, dikte). window.saw onChange'e ulaşanları tutar.
 */
const NEW = { t: 'yeni', n: '7', d: '2026-05-05', m: 'yeni', k: 'yeni', s: '2', c: true, r: 'b', f: 1, u: 'yeni', w: 'yeni' };
type Kind = keyof typeof NEW;
const kinds = Object.keys(NEW) as Kind[];
type Fields = { saw: string[]; begin: () => void; release: () => void; put: (id: string) => void; type: (id: string, text: string) => void; ready: () => Promise<void> };
async function openFields(page: Page, layout: 'hazır' | 'kök' | 'sınır', own?: { html: string; form: string }) {
  const fields = own ? `<form id="a">${own.html}</form><p>x</p>` :
    '<form id="a"><input id="t" value=""><input id="n" type="number" value="1"><input id="d" type="date" value="2026-01-01"><textarea id="m"></textarea><textarea id="k">Kayıtlı</textarea>' +
    '<select id="s"><option value="1" selected="">1</option><option value="2">2</option></select><input id="c" type="checkbox"><input type="radio" name="r" value="a" checked=""><input id="r" type="radio" name="r" value="b">' +
    '<input id="f" type="file"><input id="u" value="ilk"><textarea id="w"></textarea><button>Kaydet</button></form><p>x</p>';
  await page.route('**/alanlar', (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      // Yerleşik yazma yolu betikten önce alınır: eklentinin ayrı dünyası ve tarayıcının otomatik doldurması betiğin korumasından geçmez
      body: `<!DOCTYPE html><html><head><script>window.native = Object.fromEntries(['Input', 'TextArea', 'Select'].map((n) => [n.toUpperCase(), Object.getOwnPropertyDescriptor(window['HTML' + n + 'Element'].prototype, 'value').set]))</script></head><body><script>${EARLY_INPUT_SCRIPT}</script><div>${layout === 'sınır' ? `<!--$-->${fields}<!--/$-->` : fields}</div></body></html>`,
    }),
  );
  await page.goto('/alanlar');
  await page.addScriptTag({
    content: `${reactBundle()}
const React = req('react'), h = React.createElement, { hydrateRoot } = req('client');
window.saw = []; window.saved = [];
${own ? `function Form() { ${own.form} }` : `function Form() {
  const [v, set] = React.useState({ t: '', n: '1', d: '2026-01-01', m: '', k: 'Kayıtlı', s: '1', c: false, r: 'a' });
  const on = (k, x) => { saw.push(k + '=' + x); set((o) => ({ ...o, [k]: x })); };
  const text = (tag, id, type) => h(tag, { id, ...(type && { type }), value: v[id], onChange: (e) => on(id, e.target.value) });
  const radio = (value, id) => h('input', { id, type: 'radio', name: 'r', value, checked: v.r === value, onChange: () => on('r', value) });
  return h('form', { id: 'a', onSubmit: (e) => { e.preventDefault(); saved.push(v); } }, text('input', 't'), text('input', 'n', 'number'), text('input', 'd', 'date'), text('textarea', 'm'), text('textarea', 'k'),
    h('select', { id: 's', value: v.s, onChange: (e) => on('s', e.target.value) }, h('option', { value: '1' }, '1'), h('option', { value: '2' }, '2')),
    h('input', { id: 'c', type: 'checkbox', checked: v.c, onChange: (e) => on('c', e.target.checked) }), radio('a'), radio('b', 'r'),
    h('input', { id: 'f', type: 'file', onChange: (e) => on('f', e.target.files.length) }),
    h('input', { id: 'u', defaultValue: 'ilk', onChange: (e) => on('u', e.target.value) }), h('textarea', { id: 'w', defaultValue: '', onChange: (e) => on('w', e.target.value) }), h('button', null, 'Kaydet'));
}`}
let done; const gone = new Promise((r) => (done = r)), Late = React.lazy(() => gone);
const inner = [h(Form, { key: 1 }), ${layout === 'hazır' ? "h('p', { key: 2 }, 'x')" : 'h(Late, { key: 2 })'}];
const tree = ${layout === 'sınır' ? 'h(React.Suspense, null, inner)' : 'inner'};
const raw = (tag) => h(tag, null, h('script', { dangerouslySetInnerHTML: { __html: '' }, suppressHydrationWarning: true }), ...(tag === 'body' ? [h('div', null, tree)] : []));
window.begin = () => React.startTransition(() => hydrateRoot(document, h('html', null, raw('head'), raw('body'))));
window.release = () => done({ default: () => h('p', null, 'x') });
// React parçanın geldiğini öğrenir ama devralmayı kendisi sürdürmeden aynı görevde olay gönderilebilir
window.ready = async () => { release(); for (let i = 0; i < 5; i++) await null; };
const NEW = ${JSON.stringify(NEW)};
window.put = (id) => {
  const el = document.getElementById(id);
  if (id === 'c' || id === 'r') return el.click();
  if (id === 'f') { const d = new DataTransfer(); d.items.add(new File(['x'], 'a.txt')); el.files = d.files; }
  else native[el.tagName].call(el, NEW[id]);
  for (const type of ['input', 'change']) el.dispatchEvent(new Event(type, { bubbles: true }));
};
window.type = (id, text) => { if (document.activeElement.id !== id) throw new Error('odak ' + id + ' alanında değil'); document.execCommand('insertText', false, text); };`,
  });
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 5_000);
}
/** Devralmayı başlatır, geç gelen parçayı bırakır ve alanın olayları geçirdiğini bekler */
async function openForm(page: Page, layout: 'hazır' | 'kök' | 'sınır', field: ReturnType<Page['locator']>) {
  await page.evaluate(() => (window as unknown as Fields).begin());
  if (layout !== 'hazır') {
    await expectBlocked(field);
    await page.evaluate(() => (window as unknown as Fields).release());
  }
  await expectOpen(field);
}
const sawFields = (page: Page) => page.evaluate(() => [...(window as unknown as Fields).saw]);
const shown = (page: Page, id: Kind) =>
  page.locator(`#${id}`).evaluate((el: HTMLInputElement) => (el.type === 'radio' ? (el.checked ? 'b' : 'a') : el.type === 'checkbox' ? el.checked : el.type === 'file' ? el.files!.length : el.value));
const tinyFile = { name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('x') };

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
      // Bu form yanıtın son satırını beklemez: açıklama yazılırken ya da hemen ardından devralınabilir (belirlenimli hâli ERK-29)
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
      const { data: rows } = await db.from('media_assets').select('id, original_path').eq('property_id', X.listing);
      expect(rows).toHaveLength(1);
      // Kapalı depodaki özgün dosyada konum ve kişi bilgisi kalmaz
      expect((await photo()).includes('KisiselIz')).toBe(true);
      const original = await db.storage.from('media-originals').download(rows![0].original_path!);
      expect(Buffer.from(await original.data!.arrayBuffer()).includes('KisiselIz')).toBe(false);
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
      await expectOpen(main);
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
      dragged = mkdtempSync(join(tmpdir(), 'erk20-'));
      const file = join(dragged, 'suruklenen.jpg');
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

    test('ERK-22 hazır olmayan parçadaki alan, hazır parçadaki alanın aktarımını ve kaydını bekletmez', async ({ page }) => {
      const hydrate = await openSmall(page, 'iki');
      await page.fill('#k-t', 'kapalı');
      await page.selectOption('#k-s', '2');
      await page.selectOption('#a-s', '2');
      await page.check('#a-c');
      await page.setInputFiles('#a-f', tinyFile);
      await hydrate();
      await expect.poll(async () => (await smallState(page)).saw).toEqual(['a.s=2', 'a.c=true', 'a.f=1']);
      await expectBlocked(page.locator('#k-t'));
      await page.locator('#a').getByRole('button', { name: 'Kaydet', exact: true }).click();
      expect((await smallState(page)).saved).toEqual([{ id: 'a', t: '', s: '2', c: true, f: 1 }]);
      // Kapalı parçanın alanları beklemeyi sürdürür; açılınca yazıldıkları sırayla birer kez geçer
      await releaseSmall(page);
      await expect.poll(async () => (await smallState(page)).saw).toEqual(['a.s=2', 'a.c=true', 'a.f=1', 'k.t=kapalı', 'k.s=2']);
      expect((await smallState(page)).saved).toHaveLength(1);
    });

    test('ERK-23 sayfa hazır olur olmaz kaydedilirse seçilenler gider; yeniden basılan form bir kez gider', async ({ page }) => {
      const save = page.getByRole('button', { name: 'Kaydet', exact: true });
      const picked = { id: 'a', t: '', s: '2', c: true, f: 1 };
      const saw = ['a.s=2', 'a.c=true', 'a.f=1'];
      await page.clock.install();
      // Saat durdurulur: betiğin sonraki yoklaması gelmeden sayfa hazır olur
      const open = async (early: boolean) => {
        const hydrate = await openSmall(page, 'tek');
        await hydrate();
        await expectBlocked(page.locator('#a-s'));
        await page.selectOption('#a-s', '2');
        await page.check('#a-c');
        await page.setInputFiles('#a-f', tinyFile);
        if (early) await save.click();
        await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 5_000);
        await releaseSmall(page);
        await expectOpen(page.locator('#a-s'));
        expect(await smallState(page), 'henüz hiçbir şey aktarılmadı').toEqual({ saw: [], saved: [] });
      };
      const ways = {
        gönder: () => save.click(),
        düğme: () => page.getByRole('button', { name: 'Hemen kaydet' }).click(),
        betik: () => page.evaluate(() => (document.getElementById('a') as HTMLFormElement).requestSubmit()),
      };
      for (const [way, act] of Object.entries(ways)) {
        await open(false);
        await act();
        await letRetry(page);
        expect(await smallState(page), way).toEqual({ saw, saved: [picked] });
        await page.clock.resume();
      }
      // Arada gönderilmiş form: ikinci basış aktarımdan önce ve aktarımın hemen ardından, bekleyen gönderim çıkmadan
      for (const after of [false, true]) {
        await open(true);
        if (after) {
          for (let i = 0; i < 200 && !(await smallState(page)).saw.length; i++) await page.clock.runFor(10);
          expect(await smallState(page), 'aktarıldı, bekleyen gönderim henüz çıkmadı').toEqual({ saw, saved: [] });
        }
        await save.click();
        await letRetry(page);
        expect(await smallState(page), `ikinci basış, aktarımdan ${after ? 'sonra' : 'önce'}`).toEqual({ saw, saved: [picked] });
        await page.clock.resume();
      }
    });

    test('ERK-24 ayarlar: sayfa hazır olur olmaz Kaydet seçileni gönderir; bekleyen gönderimle birlikte tek istek gider', async ({ page, browserName }) => {
      test.slow();
      await login(page);
      const precision = page.locator('#default-precision');
      const save = page.locator('form', { has: precision }).getByRole('button', { name: 'Kaydet' });
      let posts: string[] = [];
      page.on('request', (r) => void (r.method() === 'POST' && r.url().endsWith('/admin/ayarlar') && posts.push(r.postData() ?? '')));
      for (const [i, twice] of [false, true].entries()) {
        // Yavaş bağlantı ayarı sekmede kalır: bir kez verilir
        const { scripts, rest } = await openHalf(page, '/admin/ayarlar', i === 0 && name === 'telefon' && browserName === 'chromium');
        await scripts();
        await expectBlocked(precision);
        const choice = (await precision.locator('option:not(:checked)').first().getAttribute('value'))!;
        await precision.selectOption(choice);
        await precision.evaluate((el) => {
          const seen = { moved: 0 };
          Object.assign(window, { seen });
          el.addEventListener('change', () => seen.moved++);
        });
        const moved = () => page.evaluate(() => (window as unknown as { seen: { moved: number } }).seen.moved);
        posts = [];
        if (twice) await save.click();
        await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 5_000);
        await rest();
        await expectOpen(precision);
        expect([await moved(), posts.length], 'henüz aktarılmadı ve gönderilmedi').toEqual([0, 0]);
        if (twice) for (let n = 0; n < 200 && !(await moved()); n++) await page.clock.runFor(10);
        await save.click();
        await page.clock.resume();
        await expect.poll(readPrecision, { timeout: 20_000 }).toBe(choice);
        await letRetry(page);
        expect(posts, twice ? 'yeniden basış' : 'tek basış').toHaveLength(1);
        expect(posts[0]).toContain(`"default_location_precision":"${choice}"`);
        await expect(precision).toHaveValue(choice);
      }
    });

    test('ERK-25 devralmanın başladığı anda, tuş olayı olmadan yazılan her alan forma bir kez geçer', async ({ page }) => {
      await page.clock.install();
      for (const id of kinds)
        for (const focused of [false, true]) {
          await openFields(page, 'hazır');
          if (focused) await page.locator(`#${id}`).focus();
          // React alanı çizmeden, aynı görevde: devralmayı bu olay tetikler
          const saw = await page.evaluate((field) => {
            const w = window as unknown as Fields;
            w.begin();
            if (Object.keys(document.getElementById(field)!).some((k) => k.startsWith('__react'))) throw new Error('React alanı erken çizdi');
            w.put(field);
            return [...w.saw];
          }, id);
          const once = [`${id}=${NEW[id]}`];
          expect(once, `${id}: olay sırasında en çok bir kez`).toEqual(expect.arrayContaining(saw));
          await letRetry(page);
          expect(await sawFields(page), `${id}, odak ${focused}`).toEqual(once);
          expect(await shown(page, id)).toBe(NEW[id]);
          await page.clock.resume();
        }
      // Yapıştırma ve dikte gibi tarayıcının kendi yazması, metnin ortasına: imleç yerinde kalır, yazmaya devam edilince metin geri sarmaz
      for (const paste of [false, true])
        for (const more of [false, true]) {
          await openFields(page, 'hazır');
          const field = page.locator('#u');
          await field.focus();
          await field.evaluate((el: HTMLInputElement) => el.setSelectionRange(1, 2));
          await page.evaluate((first) => {
            const w = window as unknown as Fields;
            w.begin();
            if (first) document.activeElement!.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true }));
            w.type('u', 'ARA');
          }, paste);
          if (more) await field.pressSequentially('xy');
          await letRetry(page);
          const text = more ? 'iARAxyk' : 'iARAk';
          const at = `yapıştırma olayı ${paste}, devam ${more}`;
          const all = await sawFields(page);
          expect(all.at(-1), at).toBe(`u=${text}`);
          expect(new Set(all).size, `${at}: hiçbir değer iki kez bildirilmez`).toBe(all.length);
          expect(await field.evaluate((el: HTMLInputElement) => [el.value, el.selectionStart, el.selectionEnd]), at).toEqual([text, more ? 6 : 4, more ? 6 : 4]);
          await page.clock.resume();
        }
    });

    test('ERK-26 alan çizilmiş ama olaylar durmuşken devralmayı olayın kendisi bitirirse değer bir kez geçer', async ({ page }) => {
      await page.clock.install();
      for (const layout of ['kök', 'sınır'] as const)
        for (const id of kinds) {
          await openFields(page, layout);
          await page.evaluate(() => (window as unknown as Fields).begin());
          // Yoklama olayı gönderilmez: gelen her olay React'in devralmayı öne almasına yol açar, sınanan aralık kaybolur
          await expect.poll(() => page.locator(`#${id}`).evaluate((el) => Object.keys(el).some((k) => k.startsWith('__reactProps'))), { message: 'alan çizildi' }).toBe(true);
          const saw = await page.evaluate(async (field) => {
            const w = window as unknown as Fields;
            await w.ready();
            // Devralınmamış parçanın işareti: kökte belgenin, sınırda yorum düğümünün React kaydı
            const node = [...document.querySelector('form')!.parentElement!.childNodes].find((x) => x.nodeType === 8) ?? document;
            const state = Object.entries(node).find(([k]) => /^__react(Container|Fiber)/.test(k))![1].memoizedState;
            if (!state?.dehydrated && !state?.isDehydrated) throw new Error('devralma yazmadan önce bitti');
            w.put(field);
            return [...w.saw];
          }, id);
          const once = [`${id}=${NEW[id]}`];
          expect(once, `${layout} ${id}: olay sırasında en çok bir kez`).toEqual(expect.arrayContaining(saw));
          await letRetry(page);
          expect(await sawFields(page), `${layout} ${id}`).toEqual(once);
          expect(await shown(page, id)).toBe(NEW[id]);
          await page.clock.resume();
        }
    });

    test('ERK-27 erken yazılan alandan, betiğin yoklaması gelmeden çıkılırsa değer kaybolmaz; olağan çıkışta yinelenmez', async ({ page, browserName }) => {
      await page.clock.install();
      const save = page.getByRole('button', { name: 'Kaydet' });
      for (const layout of ['hazır', 'kök', 'sınır'] as const)
        for (const id of ['t', 'm', 'k', 'u', 'w'] as const)
          for (const leave of ['sekme', 'Kaydet'] as const) {
            await openFields(page, layout);
            const field = page.locator(`#${id}`);
            await field.press('ControlOrMeta+a');
            await field.pressSequentially('erken');
            await page.evaluate(() => (window as unknown as Fields).begin());
            if (layout !== 'hazır') {
              await expectBlocked(field);
              await page.evaluate(() => (window as unknown as Fields).release());
            }
            await expectOpen(field);
            const at = `${layout} ${id} ${leave}`;
            expect(await sawFields(page), `${at}: henüz aktarılmadı`).toEqual([]);
            if (leave === 'sekme') await field.press('Tab');
            else {
              // Yoklama beklenmez: basılan Kaydet yazılanı götürür
              await save.click();
              expect(await sawFields(page), at).toEqual([`${id}=erken`]);
              const saved = await page.evaluate(() => (window as unknown as { saved: Record<string, unknown>[] }).saved);
              expect(saved, at).toHaveLength(1);
              if (id !== 'u' && id !== 'w') expect(saved[0][id], at).toBe('erken');
            }
            await letRetry(page);
            expect(await sawFields(page), `${at}: bir kez`).toEqual([`${id}=erken`]);
            // Hazır alanda olağan yazma ve çıkış: her tuş bir kez işlenir, alandan çıkmak yinelemez
            await field.press('End');
            await field.pressSequentially('!');
            await field.press('Tab');
            await letRetry(page);
            expect(await sawFields(page), `${at}: hazır alan`).toEqual([`${id}=erken`, `${id}=erken!`]);
            await page.clock.resume();
          }
      // Yeniden seçilen dosya ve liste: React son seçimi kendisi işler, betik ikinci kez aktarmaz
      await openFields(page, 'hazır');
      await page.setInputFiles('#f', tinyFile);
      await page.selectOption('#s', '2');
      await page.evaluate(() => (window as unknown as Fields).begin());
      await expectOpen(page.locator('#f'));
      await page.setInputFiles('#f', [tinyFile]);
      await page.selectOption('#s', '2');
      await letRetry(page);
      expect(await sawFields(page)).toEqual(['f=1', 's=2']);
      await page.clock.resume();
      // Klavyenin birleştirme durumu: devralma sürerken ve yoklamalarda bozulmaz (yalnız Chromium hata ayıklama kanalıyla kurulabiliyor)
      if (browserName !== 'chromium') return;
      await openFields(page, 'hazır');
      const cdp = await page.context().newCDPSession(page);
      const compose = (text: string) => cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
      await page.locator('#t').focus();
      await compose('ka');
      await page.evaluate(() => (window as unknown as Fields).begin());
      await expectOpen(page.locator('#t'));
      await letRetry(page);
      await compose('kar');
      await letRetry(page);
      await cdp.send('Input.insertText', { text: 'karı' });
      await letRetry(page);
      await expect(page.locator('#t')).toHaveValue('karı');
      expect(await sawFields(page)).toEqual(['t=kar', 't=karı']);
    });

    test('ERK-28 çok satırlı alana betikle art arda yazılırsa son metin kalır ve geçer; React kayıtlı metni geri yazamaz', async ({ page }) => {
      await page.clock.install();
      // Betiğin gördüğü olağan yol (el.value = …): eklenti ya da uygulama
      const write = (text: string) =>
        page.locator('#k').evaluate((el: HTMLTextAreaElement, value) => {
          el.value = value;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          return el.value;
        }, text);
      for (const drawn of [false, true]) {
        await openFields(page, 'kök');
        const area = page.locator('#k');
        if (drawn) {
          await page.evaluate(() => (window as unknown as Fields).begin());
          await expectBlocked(area);
        }
        for (const text of ['bir', 'iki', 'üç']) expect(await write(text), `çizilmiş ${drawn}`).toBe(text);
        if (!drawn) {
          expect(await write('Kayıtlı'), 'çizilmeden kayıtlı metne de dönülebilir').toBe('Kayıtlı');
          await write('üç');
          await page.evaluate(() => (window as unknown as Fields).begin());
        }
        // Gelen her olay React'e devralmayı yeniden denetir: kayıtlı metin geri gelmez
        await expectBlocked(area);
        await area.dispatchEvent('keydown', { key: 'a' });
        await expect(area).toHaveValue('üç');
        await page.evaluate(() => (window as unknown as Fields).release());
        await expectOpen(area);
        await letRetry(page);
        expect(await sawFields(page), `çizilmiş ${drawn}`).toEqual(['k=üç']);
        await expect(area).toHaveValue('üç');
        // Aktarım bitince koruma kalkar: uygulama kayıtlı metni de yazabilir (form sıfırlama, kayıttan sonra yenileme)
        expect(await write('Kayıtlı')).toBe('Kayıtlı');
        await letRetry(page);
        await expect(area).toHaveValue('Kayıtlı');
        await page.clock.resume();
      }
      // Kayıtlı metnin satır sonu CRLF olabilir: tarayıcı LF okutur, React kayıtlı hâliyle geri yazar. Yazılanlar yine korunur ve bir kez geçer
      for (const layout of ['hazır', 'kök'] as const) {
        const own = {
          html: '<textarea id="k">bir\r\niki</textarea><button>Kaydet</button>',
          form: `const [v, set] = React.useState('bir\\r\\niki');
  return h('form', { id: 'a', onSubmit: (e) => { e.preventDefault(); saved.push({ k: v }); } }, h('textarea', { id: 'k', value: v, onChange: (e) => { saw.push(e.target.value); set(e.target.value); } }), h('button', null, 'Kaydet'));`,
        };
        await openFields(page, layout, own);
        const area = page.locator('#k');
        await area.press('Control+Home');
        await page.keyboard.type('Yeni ');
        await page.evaluate(() => (window as unknown as Fields).begin());
        if (layout === 'kök') await expectBlocked(area);
        else await expectOpen(area);
        await page.keyboard.type('ilan ');
        await expect(area, layout).toHaveValue('Yeni ilan bir\niki');
        await page.evaluate(() => (window as unknown as Fields).release());
        await expectOpen(area);
        await page.locator('#a button').click();
        await letRetry(page);
        await expect(area).toHaveValue('Yeni ilan bir\niki');
        expect(await page.evaluate(() => (window as unknown as Small).saved), layout).toEqual([{ k: 'Yeni ilan bir\niki' }]);
        await page.clock.resume();
      }
      // İlk yazımın olayı durdurulmuştur, ikincisi devralmayı bitirir: React ikisinde de değişiklik görmez, yine de son metin geçer
      for (const layout of ['kök', 'sınır'] as const) {
        await openFields(page, layout);
        await page.evaluate(() => (window as unknown as Fields).begin());
        await expect.poll(() => page.locator('#t').evaluate((el) => Object.keys(el).some((k) => k.startsWith('__reactProps')))).toBe(true);
        await page.evaluate(async () => {
          const el = document.getElementById('t') as HTMLInputElement;
          for (const text of ['bir', 'iki']) {
            if (text === 'iki') await (window as unknown as Fields).ready();
            el.value = text;
            el.dispatchEvent(new Event('input', { bubbles: true }));
          }
        });
        await letRetry(page);
        expect(await sawFields(page), layout).toEqual(['t=iki']);
        await expect(page.locator('#t')).toHaveValue('iki');
        await page.clock.resume();
      }
    });

    test('ERK-29 SEO ayarları: erken yazılan açıklama, sayfa hazır olur olmaz basılan Kaydet ile gider', async ({ page, browserName }) => {
      test.slow();
      await login(page);
      // Kayıtlı başlık ve açıklama boştur: React dolu çok satırlı alana kayıtlı metni geri yazar, boş alana yazmaz
      const draft = (await readDraft()).draft as { seo?: object };
      await db.from('site_configs').update({ draft: { ...draft, seo: { ...draft.seo, title: '', description: '' } } }).eq('organization_id', X.org);
      const { scripts, rest } = await openHalf(page, '/admin/seo', name === 'telefon' && browserName === 'chromium');
      const title = page.locator('input[id^="seo_title-"]');
      const description = page.locator('textarea[id^="seo_description-"]');
      const [first, second] = [`Hemen ${name} ${RUN}`, `Hazır olmadan yazılan açıklama ${name} ${RUN}`];
      await expect(description).toHaveValue('');
      await title.fill(first);
      await description.fill(second);
      // Saat durdurulur: betiğin yoklaması gelmeden sayfa hazır olur; Kaydet'e basmak, odaktaki açıklamadan çıkılmasına yol açar
      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 5_000);
      await scripts();
      await rest();
      await expectOpen(description);
      await expect(description).toHaveValue(second);
      const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/admin/seo'));
      await page.locator('form', { has: title }).getByRole('button', { name: 'Taslağa kaydet' }).click();
      const body = (await sent).postData() ?? '';
      expect([body.includes(first), body.includes(second)], 'başlık ve açıklama istekte').toEqual([true, true]);
      await page.clock.resume();
      await expect.poll(async () => ((await readDraft()).draft as { seo?: object }).seo, { timeout: 20_000 }).toMatchObject({ title: first, description: second });
    });

    test('ERK-30 aktarılan değeri uygulama hemen temizlerse ya da form sıfırlanırsa alan yeniden dolmaz; kaybolan aktarım yinelenir', async ({ page }) => {
      await page.clock.install();
      const own = {
        html: '<input id="n" value=""><button type="button">Ekle</button><input id="u" value="ilk"><input id="x" value=""><input id="y" value=""><button type="reset">Sıfırla</button>',
        // x: ilk aktarım kaybolur (başka alanın aktarımı formu eski değerle yeniden çizdirmiş gibi). y: değer forma olaydan sonra geçer
        form: `const [v, set] = React.useState({ n: '', x: '', y: '' }), lost = React.useRef(false);
          window.clear = () => set((o) => ({ ...o, n: '' }));
          window.now = v;
          const on = (k, keep = true) => (e) => { const x = e.target.value; saw.push(k + '=' + x); if (keep) set((o) => ({ ...o, [k]: x })); };
          return h('form', { id: 'a' }, h('input', { id: 'n', value: v.n, onChange: on('n') }),
            h('button', { type: 'button', onClick: () => { saved.push(v.n); set((o) => ({ ...o, n: '' })); } }, 'Ekle'),
            h('input', { id: 'u', defaultValue: 'ilk', onChange: on('u') }),
            h('input', { id: 'x', value: v.x, onChange: (e) => { on('x', lost.current)(e); lost.current = true; } }),
            h('input', { id: 'y', value: v.y, onChange: (e) => { const y = e.target.value; saw.push('y=' + y); Promise.resolve().then(() => set((o) => ({ ...o, y }))); } }), h('button', { type: 'reset' }, 'Sıfırla'));`,
      };
      type Own = Fields & { saved: string[]; clear: () => void; now: Record<string, string> };
      const own$ = () => page.evaluate(() => { const { saw, saved } = window as unknown as Own; return { saw, saved }; });
      const begin = () => page.evaluate(() => (window as unknown as Fields).begin());
      // Betiğin yoklaması alanı aktarana kadar saat küçük adımlarla ilerler
      const transferred = async (n: number) => {
        for (let i = 0; i < 100 && (await sawFields(page)).length < n; i++) await page.clock.runFor(10);
        expect(await sawFields(page)).toHaveLength(n);
      };
      for (const by of ['düğme', 'uygulama'] as const) {
        await openFields(page, 'hazır', own);
        const field = page.locator('#n');
        await field.pressSequentially('5000');
        await begin();
        await expectOpen(field);
        if (by === 'düğme') await page.getByRole('button', { name: 'Ekle' }).click();
        else {
          await transferred(1);
          await page.evaluate(() => (window as unknown as Own).clear());
        }
        await letRetry(page);
        expect(await own$(), by).toEqual({ saw: ['n=5000'], saved: by === 'düğme' ? ['5000'] : [] });
        await expect(field, by).toHaveValue('');
        await page.clock.resume();
      }
      // Sayfa hazır olmadan sıfırlanan form: silinen değer geri yazılmaz. Sıfırlama durdurulmuşsa yazılan geçer
      for (const stopped of [false, true]) {
        await openFields(page, 'hazır', own);
        const field = page.locator('#u');
        await field.fill('erken');
        if (stopped) await page.evaluate(() => document.addEventListener('reset', (e) => e.preventDefault()));
        await page.getByRole('button', { name: 'Sıfırla' }).click();
        await begin();
        await expectOpen(field);
        await letRetry(page);
        expect(await sawFields(page), `durduruldu ${stopped}`).toEqual(stopped ? ['u=erken'] : []);
        await expect(field).toHaveValue(stopped ? 'erken' : 'ilk');
        await page.clock.resume();
      }
      // Bekletilen gönderim de sıfırlanınca düşer: hazır olunca boş form kaydedilmez
      await openFields(page, 'hazır', {
        html: '<input id="n" value=""><button>Kaydet</button><button type="reset">Sıfırla</button>',
        form: `const [n, set] = React.useState('');
          return h('form', { id: 'a', onSubmit: (e) => { e.preventDefault(); saved.push(n); } }, h('input', { id: 'n', value: n, onChange: (e) => set(e.target.value) }), h('button', null, 'Kaydet'), h('button', { type: 'reset' }, 'Sıfırla'));`,
      });
      await page.locator('#n').fill('erken');
      await page.getByRole('button', { name: 'Kaydet' }).click();
      await page.getByRole('button', { name: 'Sıfırla' }).click();
      await begin();
      await expectOpen(page.locator('#n'));
      await letRetry(page);
      expect((await own$()).saved).toEqual([]);
      await page.clock.resume();
      // Uygulamanın kabul etmediği değer ekranda kalmaz: alan, formun bildiği değere döner
      await openFields(page, 'hazır', { html: '<input id="n" value="ilk">', form: `return h('form', { id: 'a' }, h('input', { id: 'n', value: 'ilk', onChange: (e) => saw.push(e.target.value) }));` });
      await page.locator('#n').fill('erken');
      await begin();
      await expectOpen(page.locator('#n'));
      await letRetry(page);
      expect(new Set(await sawFields(page))).toEqual(new Set(['erken']));
      await expect(page.locator('#n')).toHaveValue('ilk');
      await page.clock.resume();
      // Aktarım formda kalmadıysa yinelenir; yoklamadan önce alandan çıkışın olayı gelirse de
      await openFields(page, 'hazır', own);
      await page.locator('#x').pressSequentially('erken');
      await begin();
      await expectOpen(page.locator('#x'));
      await transferred(1);
      await page.locator('#x').evaluate((el: HTMLInputElement) => {
        (window as unknown as { native: Record<string, (v: string) => void> }).native.INPUT.call(el, 'erken');
        el.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await letRetry(page);
      expect(await page.evaluate(() => (window as unknown as Own).now.x)).toBe('erken');
      await expect(page.locator('#x')).toHaveValue('erken');
      await page.clock.resume();
      // Forma geç de olsa geçen değer yeniden aktarılmaz
      await openFields(page, 'hazır', own);
      await page.locator('#y').pressSequentially('erken');
      await begin();
      await expectOpen(page.locator('#y'));
      await transferred(1);
      await expect.poll(() => page.evaluate(() => (window as unknown as Own).now.y)).toBe('erken');
      await letRetry(page);
      expect(await sawFields(page)).toEqual(['y=erken']);
      await expect(page.locator('#y')).toHaveValue('erken');
      await page.clock.resume();
    });

    test('ERK-31 değerini alandan çıkılınca kaydeden alan, sayfa hazır olmadan ya da yoklamadan önce çıkılsa da yazılanı kaydeder', async ({ page }) => {
      await page.clock.install();
      const own = {
        html: '<input id="q" value=""><input id="e" value="ilk"><button type="button">Bitir</button>',
        form: `const [q, set] = React.useState('');
          const left = (k, x, e) => saw.push(k + '=' + x + '>' + (e.relatedTarget ? e.relatedTarget.id || 'Bitir' : ''));
          return h('form', { id: 'a' }, h('input', { id: 'q', value: q, onChange: (e) => set(e.target.value), onBlur: (e) => left('q', q, e) }),
            h('input', { id: 'e', defaultValue: 'ilk', onBlur: (e) => left('e', e.target.value, e) }), h('button', { type: 'button' }, 'Bitir'));`,
      };
      for (const layout of ['hazır', 'kök', 'sınır'] as const)
        for (const id of ['q', 'e'] as const)
          for (const leave of ['önce', 'arada', 'sonra', 'düğme', 'çıkılmadı', 'dönüldü'] as const) {
            await openFields(page, layout, own);
            const field = page.locator(`#${id}`), at = `${layout} ${id} ${leave}`;
            const to = id === 'q' && leave !== 'düğme' ? 'e' : 'Bitir';
            await field.press('ControlOrMeta+a');
            await field.pressSequentially('erken');
            if (leave === 'önce' || leave === 'dönüldü') await field.press('Tab');
            if (leave === 'dönüldü') await field.focus();
            await page.evaluate(() => (window as unknown as Fields).begin());
            if (layout !== 'hazır') {
              await expectBlocked(field);
              if (leave === 'arada') await field.press('Tab');
              await page.evaluate(() => (window as unknown as Fields).release());
            } else if (leave === 'arada') await field.press('Tab');
            await expectOpen(field);
            if (leave === 'sonra') await field.press('Tab');
            if (leave === 'düğme') await page.getByRole('button', { name: 'Bitir' }).click();
            await letRetry(page);
            const saw = await sawFields(page);
            if (leave === 'çıkılmadı' || leave === 'dönüldü') expect(saw, at).toEqual([]);
            else {
              expect(saw.at(-1), at).toBe(`${id}=erken>${to}`);
              // Tarayıcının kendi olayı React'e geçtiyse o eski değeri görmüş olabilir; yinelenen çıkış tektir
              expect(saw.length, `${at}: ${saw}`).toBeLessThanOrEqual(2);
            }
            // Hazır alanda olağan çıkış bir kez bildirilir
            await field.press('End');
            await field.pressSequentially('!');
            await field.press('Tab');
            await letRetry(page);
            expect((await sawFields(page)).slice(saw.length).filter((x) => x.startsWith(`${id}=`)), `${at}: hazır alan`).toEqual([`${id}=erken!>${id === 'q' ? 'e' : 'Bitir'}`]);
            await page.clock.resume();
          }
    });

    test('ERK-32 aktarım sırasında ya da ardından ekrandan kalkan alan, öteki alanları ve bekleyen kaydı durdurmaz', async ({ page }) => {
      await page.clock.install();
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const own = {
        html: '<input id="q" value=""><input id="f" type="file"><input id="g" value=""><select id="s"><option value="1" selected="">1</option><option value="2">2</option></select><input id="t" value=""><button>Kaydet</button>',
        // q: başka alanın (liste) kaldırdığı alan · f: kendi onChange'inde kalkan dosya · g: değeri forma geçmeden, biraz sonra kalkan alan
        form: `const [v, set] = React.useState({ s: '1', t: '', f: 0 }), [q, setQ] = React.useState(''), [g, setG] = React.useState(true);
          const on = (k) => (e) => { const x = k === 'f' ? e.target.files.length : e.target.value; saw.push(k + '=' + x); set((o) => ({ ...o, [k]: x })); };
          return h('form', { id: 'a', onSubmit: (e) => { e.preventDefault(); saved.push(v); } },
            v.s === '1' && h('input', { id: 'q', value: q, onChange: (e) => { saw.push('q=' + e.target.value); setQ(e.target.value); } }),
            !v.f && h('input', { id: 'f', type: 'file', onChange: on('f') }),
            g && h('input', { id: 'g', value: '', onChange: () => setTimeout(() => setG(false), 10) }),
            h('select', { id: 's', value: v.s, onChange: on('s') }, h('option', { value: '1' }, '1'), h('option', { value: '2' }, '2')),
            h('input', { id: 't', value: v.t, onChange: on('t') }), h('button', null, 'Kaydet'));`,
      };
      for (const layout of ['hazır', 'kök', 'sınır'] as const)
        for (const gone of ['q', 'f', 'g'] as const)
          for (const save of ['önce', 'hemen', 'sonra'] as const) {
            await openFields(page, layout, own);
            const at = `${layout} ${gone} ${save}`, button = page.getByRole('button', { name: 'Kaydet' });
            if (gone === 'f') await page.setInputFiles('#f', tinyFile);
            else await page.locator(`#${gone}`).pressSequentially('5');
            if (gone === 'q') await page.selectOption('#s', '2');
            await page.locator('#t').pressSequentially('erken');
            if (save === 'önce') await button.click();
            await openForm(page, layout, page.locator('#t'));
            if (save === 'sonra') await letRetry(page);
            if (save !== 'önce') await button.click();
            await letRetry(page);
            const { saw, saved } = await page.evaluate(() => { const { saw, saved } = window as unknown as Fields & { saved: object[] }; return { saw, saved }; });
            expect(saved, `${at}: ${saw}`).toEqual([{ s: gone === 'q' ? '2' : '1', t: 'erken', f: gone === 'f' ? 1 : 0 }]);
            expect(saw.filter((x) => !x.startsWith('q=')).sort(), at).toEqual([...(gone === 'f' ? ['f=1'] : []), ...(gone === 'q' ? ['s=2'] : []), 't=erken']);
            await expect(page.locator(`#${gone}`), at).toHaveCount(0);
            expect(errors, at).toEqual([]);
            await page.clock.resume();
          }
    });

    test('ERK-33 önce başka alan aktarılırsa odaktaki alanın imleci, seçimi ve klavye birleştirmesi bozulmaz', async ({ page, browserName }) => {
      await page.clock.install();
      // React kök ya da sınır yarı yüklüyken alanı çizer; aktarımdan önce formu yeniden çizdiren alan: onay kutusu ya da metin
      for (const layout of ['hazır', 'kök', 'sınır'] as const)
        for (const id of ['t', 'n', 'm', 'k'] as const)
          for (const first of ['c', 'u', 's'] as const) {
            await openFields(page, layout);
            const field = page.locator(`#${id}`), at = `${layout} ${id} ${first}`;
            await page.evaluate((x) => (window as unknown as Fields).put(x), first);
            await field.press('ControlOrMeta+a');
            await field.pressSequentially('123');
            if (id !== 'n') await field.press('ArrowLeft');
            await openForm(page, layout, field);
            await letRetry(page);
            await page.keyboard.type('4');
            const text = id === 'n' ? '1234' : '1243';
            await expect(field, at).toHaveValue(text);
            await letRetry(page);
            const saw = await sawFields(page);
            expect(saw.slice(1), at).toEqual([`${id}=123`, `${id}=${text}`]);
            await page.clock.resume();
          }
      for (const id of ['t', 'm'] as const) {
        await openFields(page, 'hazır');
        const field = page.locator(`#${id}`);
        await page.evaluate(() => (window as unknown as Fields).put('c'));
        await field.pressSequentially('12345');
        // Seçimin yönü: geriye doğru seçim aynı yönde genişler
        await field.press('Shift+ArrowLeft');
        await field.press('Shift+ArrowLeft');
        await openForm(page, 'hazır', field);
        await letRetry(page);
        expect(await sawFields(page)).toEqual(['c=true', `${id}=12345`]);
        await page.keyboard.press('Shift+ArrowLeft');
        expect(await field.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd, el.selectionDirection]), id).toEqual([2, 5, 'backward']);
        await page.clock.resume();
        // Yoklamadan önce hazır bir alana yazılır, sonra erken yazılan alana dönülür: metin ekranda kalır, yazma sürer
        await openFields(page, 'hazır');
        await field.pressSequentially('ilk');
        await openForm(page, 'hazır', field);
        await page.locator('#d').fill('2026-05-05');
        await expect(field).toHaveValue('ilk');
        await field.press('End');
        await page.keyboard.type('Z');
        await letRetry(page);
        await expect(field).toHaveValue('ilkZ');
        const saw = await sawFields(page);
        expect(saw.filter((x) => x === `${id}=ilkZ`), `${saw}`).toHaveLength(1);
        expect(saw.at(-1)).toBe(`${id}=ilkZ`);
        await page.clock.resume();
        // Klavye birleştirmesi sürerken başka alan aktarılır: birleştirme kaldığı yerden sürer, değer bitince geçer (hata ayıklama kanalı ister)
        if (browserName !== 'chromium') continue;
        const cdp = await page.context().newCDPSession(page);
        await openFields(page, 'hazır');
        await page.evaluate(() => (window as unknown as Fields).put('c'));
        await field.pressSequentially('ev ');
        await cdp.send('Input.imeSetComposition', { text: 'ar', selectionStart: 2, selectionEnd: 2 });
        await openForm(page, 'hazır', field);
        await letRetry(page);
        expect(await sawFields(page), id).toEqual(['c=true']);
        await expect(field).toHaveValue('ev ar');
        await cdp.send('Input.imeSetComposition', { text: 'arsa', selectionStart: 4, selectionEnd: 4 });
        await cdp.send('Input.insertText', { text: 'arsa' });
        await letRetry(page);
        await expect(field).toHaveValue('ev arsa');
        expect((await sawFields(page)).at(-1)).toBe(`${id}=ev arsa`);
        await page.clock.resume();
      }
    });
  });
}
