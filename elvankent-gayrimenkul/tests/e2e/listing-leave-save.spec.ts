import sharp from 'sharp';
import { expect, test, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

/**
 * İlan formundan panel menüsüyle çıkış (tarayıcının ayrılma uyarısı bu geçişte çalışmaz):
 *   - LS-01 yazıp hemen çıkınca değer kaydedilir
 *   - LS-02 önceki kayıt sürerken yazılıp çıkılınca son değer kaydedilir
 *   - LS-03 kayıt gönderilemezse açık ileti çıkar; geçersiz değer sessizce kaybolmaz
 *   - LS-04 çıkış kaydı bitmeden yeniden açılan form kayıtlı son değerle kurulur
 *   - LS-05 / LS-06 özellik kutuları: önceki seçim ve başka oturumun seçimi silinmez
 *   - LS-07 başka oturumun kaydı çıkışta ezilmez
 *   - LS-08 durum değişikliği sürerken yazılan (çıkılsa da çıkılmasa da) kaydedilir
 *   - LS-09 / LS-10 "Çıkış yap" önce bekleyen kaydı gönderir; gönderilemiyorsa sorar
 *   - LS-11 / LS-12 fotoğraf yüklemesi adım değişince sürer, menüyle çıkışta sorulur
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;
test.skip(!url || !serviceKey || !email || !password, 'Supabase anahtarları ya da E2E yöneticisi tanımlı değil');

const db = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
let id = '';

const signIn = async (page: Page) => {
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/admin\/bugun(\?|$)/);
};

test.beforeEach(async ({ page }) => {
  const org = await db!.from('organizations').select('id').eq('is_default', true).single();
  const type = await db!.from('property_types').select('id').eq('category', 'konut').limit(1).single();
  const p = await db!
    .from('properties')
    .insert({ organization_id: org.data!.id, title: 'Çıkışta kayıt sınaması', listing_type: 'sale', property_type_id: type.data!.id, category: 'konut', slug: '', reference_no: '', status: 'draft' })
    .select('id')
    .single();
  expect(p.error).toBeNull();
  id = p.data!.id;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/admin/giris');
  await signIn(page);
  await page.goto(`/admin/ilanlar/${id}`);
});

test.afterEach(async () => {
  if (id) await db!.from('properties').delete().eq('id', id);
});

const savedTitle = async () => (await db!.from('properties').select('title').eq('id', id).single()).data?.title;
const savedFeatures = async () => ((await db!.from('property_features').select('feature_id').eq('property_id', id)).data ?? []).length;
const title = (page: Page) => page.getByLabel(/^İlan başlığı/);
const message = (page: Page) => page.getByText('İlandaki son değişiklik kaydedilemedi.', { exact: false });
/** Hata iletisi 8 sn kalır: beklemeden bakılır, yoksa kaybolması başarı sayılırdı */
const noError = async (page: Page) => expect(await message(page).count()).toBe(0);
const conflict = (page: Page) => page.getByRole('dialog', { name: 'İlan başka bir oturumda değiştirildi' });
const step = (page: Page, name: string) => page.getByRole('navigation', { name: 'İlan adımları' }).getByRole('button', { name }).click();
const feature = (page: Page, i: number) => page.getByRole('group').getByRole('checkbox').nth(i);
const leave = async (page: Page) => {
  await page.locator('nav a[href="/admin/ilanlar"]:visible').first().click();
  await expect(page).toHaveURL(/\/admin\/ilanlar$/);
};
const isAction = (r: { method: () => string; url: () => string }) => r.method() === 'POST' && r.url().includes('/admin/ilanlar');

/**
 * Sıradaki sunucu eyleminin yanıtı sonuna kadar gelince döner. `response.finished()` kullanılmaz: yanıt başladıktan sonra
 * bağlantı kesilirse (requestfailed) hiç dönmez. Yoklama da kullanılmaz: gecikmesi LS-04'teki eski sayfa durumunu kaçırır.
 */
function actionEnd(page: Page) {
  const answer = page.waitForResponse((r) => isAction(r.request()));
  const ended = Promise.race([page.waitForEvent('requestfinished', isAction), page.waitForEvent('requestfailed', isAction)]);
  return async () => {
    await ended;
    expect((await answer).ok()).toBe(true);
  };
}

/** İlk sunucu eylemi `release` çağrılana dek bekletilir */
async function holdFirstAction(page: Page) {
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  let first = true;
  await page.route(/\/admin\/ilanlar/, async (route) => {
    if (route.request().method() === 'POST' && first) {
      first = false;
      await held;
    }
    await route.continue();
  });
  return release;
}

test('LS-01 yazıp hemen menüden çıkınca değer kaydedilir', async ({ page }) => {
  await title(page).fill('Hemen çıkışta yazılan başlık');
  await expect(page.getByText('Değişiklikler kaydedilecek')).toBeVisible();
  const saved = actionEnd(page);
  await leave(page);
  await saved();
  await expect.poll(savedTitle).toBe('Hemen çıkışta yazılan başlık');
  await page.goBack();
  await expect(title(page)).toHaveValue('Hemen çıkışta yazılan başlık');
  await noError(page);
});

test('LS-02 önceki kayıt sürerken yazılıp çıkılınca son değer kaydedilir', async ({ page }) => {
  const release = await holdFirstAction(page);
  await title(page).fill('Süren kaydın başlığı');
  await expect(page.getByText('Kaydediliyor…')).toBeVisible();
  await title(page).fill('Kayıt sürerken yazılan başlık');
  await leave(page);
  release();
  await expect.poll(savedTitle, { timeout: 15_000 }).toBe('Kayıt sürerken yazılan başlık');
  await page.goBack();
  await expect(title(page)).toHaveValue('Kayıt sürerken yazılan başlık');
  await noError(page);
});

test('LS-03 çıkışta gönderilemeyen ya da geçersiz değer için açık ileti çıkar', async ({ page }) => {
  await title(page).fill('');
  await leave(page);
  await expect(message(page)).toBeVisible();
  await page.goto(`/admin/ilanlar/${id}`);
  await page.route(/\/admin\/ilanlar/, (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()));
  await title(page).fill('Bağlantı yokken yazılan başlık');
  await leave(page);
  await expect(message(page)).toBeVisible();
});

for (const [how, reopen] of [
  ['geri tuşuyla', (page: Page) => page.goBack()],
  ['listeden', (page: Page) => page.locator(`a[href="/admin/ilanlar/${id}"]:visible`).last().click()],
] as const) {
  test(`LS-04 çıkış kaydı bitmeden ${how} yeniden açılan form son değerle kurulur, çakışma çıkmaz`, async ({ page }) => {
    const release = await holdFirstAction(page);
    await title(page).fill('Çıkarken yazılan başlık');
    await leave(page);
    await reopen(page);
    await expect(page).toHaveURL(new RegExp(`/admin/ilanlar/${id}$`));
    await expect(page.getByText('Önceki değişiklik kaydediliyor…').or(title(page))).toBeVisible();
    release();
    await expect.poll(savedTitle).toBe('Çıkarken yazılan başlık');
    await expect(title(page)).toHaveValue('Çıkarken yazılan başlık');
    await title(page).fill('Yeniden açınca yazılan başlık');
    await expect.poll(savedTitle).toBe('Yeniden açınca yazılan başlık');
    await expect(page.getByText(/Kaydedildi ·/)).toBeVisible();
    await expect(conflict(page)).toHaveCount(0);
    await noError(page);
  });
}

test('LS-04 yeniden açılan sayfa kayıttan önce okunup sonra gelirse form yine son değerle kurulur', async ({ page }) => {
  const releaseSave = await holdFirstAction(page);
  await title(page).fill('Çıkarken yazılan başlık');
  await leave(page);
  let releasePage = () => {};
  const held = new Promise<void>((r) => (releasePage = r));
  let markRead = () => {};
  const read = new Promise<void>((r) => (markRead = r));
  let stale = true;
  await page.route(
    (u) => u.pathname === `/admin/ilanlar/${id}`,
    async (route) => {
      if (route.request().method() !== 'GET' || !stale) return route.fallback();
      const response = await route.fetch();
      if (!route.request().headers()['next-router-prefetch']) markRead();
      await held;
      await route.fulfill({ response });
    },
  );
  await page.locator(`a[href="/admin/ilanlar/${id}"]:visible`).last().click();
  await read;
  const saved = actionEnd(page);
  releaseSave();
  await saved();
  stale = false;
  releasePage();
  await expect(title(page)).toHaveValue('Çıkarken yazılan başlık');
  await title(page).fill('Yeniden açınca yazılan başlık');
  await expect.poll(savedTitle).toBe('Yeniden açınca yazılan başlık');
  await expect(conflict(page)).toHaveCount(0);
});

test('LS-05 özellik işaretle, çık, geri dön, bir tane daha işaretle: ikisi de kayıtlı', async ({ page }) => {
  const release = await holdFirstAction(page);
  await step(page, 'Özellikler');
  await feature(page, 0).check();
  await leave(page);
  await page.goBack();
  await expect(page.getByText('Önceki değişiklik kaydediliyor…').or(title(page))).toBeVisible();
  release();
  await expect.poll(savedFeatures).toBe(1);
  await step(page, 'Özellikler');
  await expect(feature(page, 0)).toBeChecked();
  await feature(page, 1).check();
  await expect(page.getByText(/Kaydedildi ·/)).toBeVisible();
  expect(await savedFeatures()).toBe(2);
  await expect(conflict(page)).toHaveCount(0);
});

test('LS-06 başka oturumda yalnız özellik değiştiyse çakışma çıkar, seçim silinmez', async ({ page, context }) => {
  const other = await context.newPage();
  await other.setViewportSize({ width: 1440, height: 900 });
  await other.goto(`/admin/ilanlar/${id}`);
  await step(other, 'Özellikler');
  await feature(other, 0).check();
  await expect(other.getByText(/Kaydedildi ·/)).toBeVisible();
  const kept = await db!.from('property_features').select('feature_id').eq('property_id', id);
  await step(page, 'Özellikler');
  await feature(page, 1).check();
  await expect(conflict(page)).toBeVisible();
  expect((await db!.from('property_features').select('feature_id').eq('property_id', id)).data).toEqual(kept.data);
});

test('LS-07 başka oturumun kaydı çıkışta ezilmez, açık ileti çıkar', async ({ page }) => {
  await expect(title(page)).toHaveValue('Çıkışta kayıt sınaması');
  await db!.from('properties').update({ title: 'Başka oturumun başlığı' }).eq('id', id);
  await title(page).fill('Ezmemesi gereken başlık');
  await leave(page);
  await expect(message(page)).toBeVisible();
  expect(await savedTitle()).toBe('Başka oturumun başlığı');
});

test('LS-08 durum değişikliği sürerken yazılıp çıkılınca ikisi de kaydedilir', async ({ page }) => {
  const release = await holdFirstAction(page);
  await step(page, 'Yayın');
  await page.getByRole('button', { name: 'Arşivle' }).click();
  await step(page, 'Temel bilgiler');
  await title(page).fill('Durum sürerken yazılan başlık');
  await leave(page);
  release();
  await expect.poll(savedTitle, { timeout: 15_000 }).toBe('Durum sürerken yazılan başlık');
  expect((await db!.from('properties').select('status').eq('id', id).single()).data?.status).toBe('archived');
  await noError(page);
});

test('LS-08 durum değişikliği sürerken yazılan, formdan çıkmadan da çakışmasız kaydedilir', async ({ page }) => {
  await page.clock.install();
  await page.goto(`/admin/ilanlar/${id}`);
  const release = await holdFirstAction(page);
  await step(page, 'Yayın');
  await page.getByRole('button', { name: 'Arşivle' }).click();
  await step(page, 'Temel bilgiler');
  await title(page).fill('Durum sürerken yazılan başlık');
  await page.clock.fastForward(2_000); // otomatik kayıt süresi dolar; durum isteği hâlâ bekliyor
  release();
  await expect.poll(savedTitle).toBe('Durum sürerken yazılan başlık');
  await expect(conflict(page)).toHaveCount(0);
});

const signOut = async (page: Page) => {
  await page.getByRole('button', { name: 'Hesap menüsü' }).click();
  await page.getByRole('menuitem', { name: 'Çıkış yap' }).click();
};

test('LS-09 "Çıkış yap" önce bekleyen kaydı gönderir', async ({ page }) => {
  await title(page).fill('Oturum kapanırken yazılan başlık');
  await signOut(page);
  await expect(page).toHaveURL(/\/admin\/giris/);
  expect(await savedTitle()).toBe('Oturum kapanırken yazılan başlık');
});

test('LS-10 gönderilemeyen değer varken "Çıkış yap" sorar; vazgeçince form durur', async ({ page }) => {
  const asked: string[] = [];
  let accept = false;
  page.on('dialog', (d) => {
    asked.push(d.message());
    void (accept ? d.accept() : d.dismiss());
  });
  await title(page).fill('');
  await signOut(page);
  await expect.poll(() => asked).toEqual(['Kaydedilemeyen değişiklikler var. Kaydetmeden çıkılsın mı?']);
  await expect(title(page)).toHaveValue('');
  accept = true;
  await signOut(page);
  await expect(page).toHaveURL(/\/admin\/giris/);
  // Vazgeçildiği onaylandı: ayrıca "kaydedilemedi" denmez (hata iletisi 8 sn kalır; yeniden girince de görünürdü)
  await signIn(page);
  await noError(page);
});

const photo = () => sharp({ create: { width: 900, height: 600, channels: 3, background: '#2f7c6e' } }).jpeg().toBuffer();

/** Üç fotoğraf seçilir (aynı anda ikisi yüklenir, biri sırada bekler); depolamaya yükleme `release` çağrılana dek bekletilir */
async function queuePhotos(page: Page) {
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route(/\/storage\/v1\/object\/upload\/sign\//, async (route) => {
    await held;
    await route.continue().catch(() => undefined); // sayfadan çıkılmış olabilir
  });
  const buffer = await photo();
  await step(page, 'Fotoğraflar');
  await page.locator('input[type=file][multiple]').setInputFiles([1, 2, 3].map((n) => ({ name: `foto-${n}.jpg`, mimeType: 'image/jpeg', buffer })));
  await expect(page.getByRole('list', { name: 'Yüklenen dosyalar' }).getByRole('listitem')).toHaveCount(3);
  return release;
}

test('LS-11 fotoğraf kuyruğu adım değişince sürer', async ({ page }) => {
  const release = await queuePhotos(page);
  await step(page, 'Temel bilgiler');
  await expect(title(page)).toBeVisible();
  await expect(page.getByRole('list', { name: 'Yüklenen dosyalar' })).toHaveCount(0);
  release();
  const ready = async () => (await db!.from('media_assets').select('id').eq('property_id', id).eq('status', 'ready')).data?.length;
  await expect.poll(ready, { timeout: 30_000 }).toBe(3);
  await step(page, 'Fotoğraflar');
  await expect(page.locator('li[draggable="true"]')).toHaveCount(3);
});

test('LS-11 başka adımdayken yüklenemeyen fotoğraf bildirilir, çıkışta sorulur ve yeniden denenir', async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  let broken = true;
  await page.route(/\/storage\/v1\/object\/upload\/sign\//, async (route) => {
    if (!broken) return route.continue();
    await held;
    await route.abort();
  });
  await step(page, 'Fotoğraflar');
  await page.locator('input[type=file][multiple]').setInputFiles([{ name: 'foto.jpg', mimeType: 'image/jpeg', buffer: await photo() }]);
  await expect(page.getByRole('list', { name: 'Yüklenen dosyalar' }).getByRole('listitem')).toHaveCount(1);
  await step(page, 'Temel bilgiler');
  release();
  await expect(page.getByText('Yüklenemeyen fotoğraf var. Fotoğraflar adımına bakın.')).toBeVisible();
  const asked = page.waitForEvent('dialog');
  const click = page.locator('nav a[href="/admin/ilanlar"]:visible').first().click();
  await (await asked).dismiss();
  await click;
  broken = false;
  await step(page, 'Fotoğraflar');
  await page.getByRole('button', { name: 'Tekrar dene' }).click();
  await expect(page.locator('li[draggable="true"]')).toHaveCount(1, { timeout: 30_000 });
  await leave(page); // yüklendi: sorulmaz (sorulsaydı kendiliğinden vazgeçilir, sayfa değişmezdi)
});

test('LS-12 yükleme sürerken menüyle çıkışta sorulur; vazgeçince kuyruk durur', async ({ page }) => {
  const release = await queuePhotos(page);
  const asked = page.waitForEvent('dialog');
  const click = page.locator('nav a[href="/admin/ilanlar"]:visible').first().click();
  await (await asked).dismiss();
  await click;
  await expect(page.getByRole('list', { name: 'Yüklenen dosyalar' }).getByRole('listitem')).toHaveCount(3);
  await expect(page).toHaveURL(new RegExp(`/admin/ilanlar/${id}$`));
  page.once('dialog', (d) => void d.accept());
  await leave(page);
  release();
});
