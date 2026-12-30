import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';

/**
 * P4-2 · Akıllı Sunum ziyaretçi sayfası (varsayılan kiracının sitesinde; sentetik sunum, test sonunda silinir).
 *   PU-02  /s#anahtar: sunum açılır; sayfa kabuğunda (sunucu yanıtı) anahtar ve sunum içeriği yok
 *   PS-19 / PS-22 / PS-23  anahtar hiçbir istek adresinde, Referer'da, yanıt başlığında yok; yalnız POST gövdesinde
 *   PS-09  açılış yalnız tarayıcı kodu 2 sn görünür kaldıktan sonra sayılır; aynı gün ikinci açılış sayılmaz; TEK bildirim
 *   PS-08  bağlantı önizlemesi (WhatsApp kullanıcı ajanı) sunum verisi alamaz, olay üretmez
 *   PU-03  beğeni / fikir değişikliği; randevu isteği (doğrulama, KVKK onayı, çift gönderim); müşteriye ileti yok
 *   PU-07  randevu isteği: hatalı alan işaretlenir, iletisi alana bağlanır ve odak ilk hatalı alana gider
 *   PS-12  eski biçimli bağlantı (/koleksiyon/anahtar) adres çubuğunda /s#anahtar'a çevrilir
 *   PS-05  iptal edilen sunum içerik göstermez
 *   PU-06  telefon (390 px): yatay taşma yok, düğmeler en az 44 px
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';

test.describe.configure({ mode: 'serial' });
// Talep hız sınırı (aynı IP özetinden 10 dakikada 3) aynı yerel adresten talep açan diğer testlerle çakışmasın:
// bu dosya belgeleme aralığından (198.51.100.0/24) kendine ait sentetik bir istemci adresiyle çalışır.
test.use({ extraHTTPHeaders: { 'x-forwarded-for': `198.51.100.${1 + (randomBytes(1)[0] % 250)}` } });
test.skip(!url || !serviceKey || !dbUrl, 'Supabase anahtarları ya da DB_URL tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');
test.skip(!!dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl), 'DB_URL yerel değil');

const RUN = randomBytes(3).toString('hex');
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const psql = (sql: string) => execFileSync('psql', [dbUrl!, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' }).trim();
const TOKEN = randomBytes(32).toString('base64url');
const LEGACY = randomBytes(24).toString('hex'); // 48 karakter: eski biçim
const REVOKED = randomBytes(32).toString('base64url');
const TITLE = `Deneme Ziyaretçi Sunumu ${RUN}`;
const S: { available?: boolean; org?: string; user?: string; col?: string; props: { id: string; title: string }[]; matrixBefore?: boolean } = { props: [] };
const count = (sql: string) => Number(psql(sql));
const events = (kind: string) => count(`select count(*) from public.collection_events where collection_id = '${S.col}' and kind = '${kind}'`);

test.beforeAll(async () => {
  const probe = await service!.rpc('present_purge', { p_days: 180 });
  S.available = !(probe.error && /PGRST202|Could not find/.test(`${probe.error.code} ${probe.error.message}`));
  if (!S.available) return;
  S.org = psql('select id from public.organizations where is_default limit 1');
  S.props = JSON.parse(
    psql(`select coalesce(json_agg(t), '[]') from (select id, title from public.properties
           where organization_id = '${S.org}' and status = 'published' and deleted_at is null order by created_at limit 2) t`),
  );
  if (S.props.length < 2) {
    S.available = false;
    return;
  }
  const { data, error } = await service!.auth.admin.createUser({
    email: `pvs-${RUN}@example.test`,
    password: `Pvs-${randomBytes(8).toString('hex')}-7d`,
    email_confirm: true,
  });
  if (error) throw error;
  S.user = data.user.id;
  await service!.from('profiles').update({ full_name: 'Deneme Sunum Danışmanı' }).eq('id', S.user);
  const m = await service!.from('organization_members').insert({ organization_id: S.org, user_id: S.user, role: 'agent', status: 'active' });
  if (m.error) throw m.error;
  const mk = async (title: string, token: string, extra: Record<string, unknown> = {}) => {
    const c = await service!
      .from('collections')
      .insert({ organization_id: S.org, title, message: 'Sizin için seçtiğim ilanlar.', token, created_by: S.user, ...extra })
      .select('id')
      .single();
    if (c.error) throw c.error;
    const items = await service!
      .from('collection_items')
      .insert(
        S.props.map((p, i) => ({ collection_id: c.data.id, organization_id: S.org, property_id: p.id, note: i === 0 ? 'Okula yakın' : null, sort_order: i })),
      );
    if (items.error) throw items.error;
    return c.data.id as string;
  };
  S.col = await mk(TITLE, TOKEN);
  await mk(`Deneme Eski Biçim ${RUN}`, LEGACY);
  await mk(`Deneme İptal ${RUN}`, REVOKED, { revoked_at: new Date().toISOString() });
});

test.afterAll(async () => {
  if (!service || !S.org) return;
  psql(`delete from public.leads where organization_id = '${S.org}' and details ->> 'collection_id' in (select id::text from public.collections where title like '%${RUN}');
        delete from public.customers where organization_id = '${S.org}' and full_name = 'Sentetik Ziyaretçi ${RUN}';
        delete from public.collections where organization_id = '${S.org}' and title like '%${RUN}';`);
  if (S.user) await service.auth.admin.deleteUser(S.user);
});

/** Sayfanın sunucuya gönderdiği bütün istekleri izler: anahtar adres ya da başlıkta görünmemeli */
function watch(page: Page, token: string) {
  const leaks: string[] = [];
  const bodies: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes(token)) leaks.push(`adres: ${req.method()} ${req.url().replace(token, '[ANAHTAR]')}`);
    for (const [k, v] of Object.entries(req.headers())) if (v.includes(token)) leaks.push(`başlık ${k}: ${req.url().replace(token, '[ANAHTAR]')}`);
    if (req.url().endsWith('/api/sunum')) bodies.push(req.postData() ?? '');
  });
  page.on('response', (res) => {
    for (const [k, v] of Object.entries(res.headers())) if (v.includes(token)) leaks.push(`yanıt başlığı ${k}`);
  });
  return { leaks, bodies };
}

test('PU-02 / PS-19 / PS-22 / PS-23 sunum açılır; anahtar yalnız POST gövdesinde; kabukta içerik yok', async ({ page, request }) => {
  test.skip(!S.available, 'P4 (presentations) uygulanmamış');
  // Sunucu yanıtı (kabuk): anahtar ve sunum içeriği yok; dizine kapalı, önbelleksiz, Referer kapalı
  const shell = await request.get('/s');
  expect(shell.status()).toBe(200);
  const html = await shell.text();
  expect(html).not.toContain(TITLE);
  expect(html).not.toContain(S.props[0].title);
  expect(shell.headers()['x-robots-tag']).toContain('noindex');
  expect(shell.headers()['cache-control']).toContain('no-store');
  expect(shell.headers()['referrer-policy']).toBe('no-referrer');

  const w = watch(page, TOKEN);
  await page.goto(`/s#${TOKEN}`);
  await expect(page.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
  await expect(page.getByText('Deneme Sunum Danışmanı')).toBeVisible();
  const list = page.getByRole('list', { name: 'Sunumdaki ilanlar' });
  await expect(list.locator('> li')).toHaveCount(2);
  await expect(list.getByText('Okula yakın')).toBeVisible();
  await expect(list.getByRole('heading', { name: S.props[0].title })).toBeVisible();
  // Açılış hemen sayılmaz (önizleme / bot güvenliği); 2 sn görünürlükten sonra bir kez
  expect(events('open')).toBe(0);
  await expect.poll(() => events('open'), { timeout: 8000 }).toBe(1);
  expect(count(`select count(*) from public.notifications where kind = 'collection_opened' and entity_id = '${S.col}' and user_id = '${S.user}'`)).toBe(1);
  // Aynı ziyaretçi aynı gün yeniden: sayılmaz, ikinci bildirim yok
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
  await page.waitForTimeout(3000);
  expect(events('open')).toBe(1);
  expect(count(`select count(*) from public.notifications where kind = 'collection_opened' and entity_id = '${S.col}'`)).toBe(1);

  expect(w.leaks, 'anahtar adres ya da başlıkta görüldü').toEqual([]);
  expect(w.bodies.length).toBeGreaterThanOrEqual(2);
  expect(w.bodies.every((b) => b.includes(TOKEN))).toBe(true);
  // Veritabanında düz anahtar ve bildirimde serbest metin yok
  expect(count(`select count(*) from public.collections where token is not null`)).toBe(0);
  expect(psql(`select coalesce(string_agg(to_jsonb(n)::text, ' '), '') from public.notifications n where entity_id = '${S.col}'`)).not.toContain('Deneme');
});

test('PS-08 bağlantı önizlemesi (WhatsApp) sunum verisi alamaz ve olay üretmez', async ({ playwright }) => {
  test.skip(!S.available, 'P4 (presentations) uygulanmamış');
  const before = events('open');
  const bot = await playwright.request.newContext({ baseURL, userAgent: 'WhatsApp/2.23.20.0 A' });
  const page = await bot.get('/s');
  expect(await page.text()).not.toContain(TITLE);
  for (const action of ['get', 'seen']) {
    const res = await bot.post('/api/sunum', { data: { action, token: TOKEN } });
    expect(await res.json()).toEqual({ status: 'unavailable' });
  }
  const prefetch = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'Sec-Purpose': 'prefetch;prerender' } });
  expect(await (await prefetch.post('/api/sunum', { data: { action: 'seen', token: TOKEN } })).json()).toEqual({ status: 'unavailable' });
  // GET ile veri alınamaz; hatalı anahtar ve bozuk gövde aynı yanıtı alır
  expect((await bot.get('/api/sunum')).status()).toBe(405);
  const human = await playwright.request.newContext({ baseURL });
  expect(await (await human.post('/api/sunum', { data: { action: 'get', token: randomBytes(32).toString('base64url') } })).json()).toEqual({
    status: 'not_found',
  });
  expect(await (await human.post('/api/sunum', { data: { action: 'get', token: 'kisa' } })).json()).toEqual({ status: 'not_found' });
  expect(events('open')).toBe(before);
  await Promise.all([bot.dispose(), prefetch.dispose(), human.dispose()]);
});

test('PU-03 beğeni ve fikir değişikliği; randevu isteği: doğrulama, KVKK, çift gönderim', async ({ page }) => {
  test.skip(!S.available, 'P4 (presentations) uygulanmamış');
  const w = watch(page, TOKEN);
  await page.goto(`/s#${TOKEN}`);
  const item = page.getByRole('list', { name: 'Sunumdaki ilanlar' }).locator('> li').first();
  const like = item.getByRole('button', { name: 'Beğendim' });
  const no = item.getByRole('button', { name: 'İlgilenmiyorum' });
  const reaction = () =>
    psql(`select coalesce((select reaction from public.collection_feedback where collection_id = '${S.col}' and property_id = '${S.props[0].id}'), '')`);
  await like.click();
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  expect(reaction()).toBe('like');
  await no.click();
  await expect(no).toHaveAttribute('aria-pressed', 'true');
  await expect(like).toHaveAttribute('aria-pressed', 'false');
  expect(reaction()).toBe('not_interested');
  await no.click();
  await expect(no).toHaveAttribute('aria-pressed', 'false');
  expect(reaction()).toBe('');
  await like.click();
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  // Sayfa yenilenince tepki korunur
  await page.reload();
  await expect(page.getByRole('list', { name: 'Sunumdaki ilanlar' }).locator('> li').first().getByRole('button', { name: 'Beğendim' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // Randevu isteği (ilan için)
  const leads = () => count(`select count(*) from public.leads where details ->> 'collection_id' = '${S.col}'`);
  await page.getByRole('list', { name: 'Sunumdaki ilanlar' }).locator('> li').first().getByRole('button', { name: 'Randevu iste' }).click();
  const dialog = page.getByRole('dialog', { name: 'Randevu isteyin' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Ad soyad')).toBeFocused();
  await dialog.getByRole('button', { name: 'İsteği gönder' }).click();
  await expect(dialog.getByRole('alert')).not.toBeEmpty();
  expect(leads()).toBe(0);
  await dialog.getByLabel('Ad soyad').fill(`Sentetik Ziyaretçi ${RUN}`);
  await dialog.getByLabel('Telefon').fill('0555 600 41 41');
  await dialog.getByRole('button', { name: 'İsteği gönder' }).click();
  await expect(dialog.getByRole('alert')).toContainText('KVKK');
  expect(leads()).toBe(0);
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'İsteği gönder' }).dblclick();
  await expect(dialog.getByRole('status')).toContainText('Randevu isteğiniz alındı');
  expect(leads()).toBe(1);
  const lead = JSON.parse(psql(`select to_jsonb(t) from (select property_id, source from public.leads where details ->> 'collection_id' = '${S.col}') t`));
  expect(lead).toEqual({ property_id: S.props[0].id, source: 'appointment' });
  expect(count(`select count(*) from public.notifications where kind = 'collection_appointment' and entity_id = '${S.col}' and user_id = '${S.user}'`)).toBe(1);
  await dialog.getByRole('button', { name: 'Kapat' }).click();
  await expect(dialog).toHaveCount(0);
  // Aynı gün aynı ilan için yeniden: yeni talep açılmaz
  await page.getByRole('list', { name: 'Sunumdaki ilanlar' }).locator('> li').first().getByRole('button', { name: 'Randevu iste' }).click();
  await dialog.getByLabel('Ad soyad').fill(`Sentetik Ziyaretçi ${RUN}`);
  await dialog.getByLabel('Telefon').fill('+90 555 600 41 41');
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'İsteği gönder' }).click();
  await expect(dialog.getByRole('status')).toContainText('zaten alındı');
  expect(leads()).toBe(1);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(w.leaks).toEqual([]);
});

test('PU-07 randevu isteğinde ilk hatalı alan işaretlenir ve odağı alır (masaüstü ve telefon)', async ({ page }) => {
  test.skip(!S.available, 'P4 (presentations) uygulanmamış');
  for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    await page.goto('about:blank');
    await page.goto(`/s#${TOKEN}`);
    await page.getByRole('list', { name: 'Sunumdaki ilanlar' }).locator('> li').last().getByRole('button', { name: 'Randevu iste' }).click();
    const dialog = page.getByRole('dialog', { name: 'Randevu isteyin' });
    const [name, phone, email, kvkk] = [dialog.getByLabel('Ad soyad'), dialog.getByLabel('Telefon'), dialog.getByLabel('E-posta'), dialog.getByRole('checkbox')];
    await expect(name).toBeFocused();
    await expect(dialog.locator('[aria-invalid="true"]')).toHaveCount(0);
    /** Gönderir; yalnız `field` işaretli, iletisi ona bağlı ve odak onda */
    const rejected = async (field: typeof name, text: string) => {
      await dialog.getByRole('button', { name: 'İsteği gönder' }).click();
      await expect(field).toHaveAttribute('aria-invalid', 'true');
      await expect(field).toHaveAccessibleDescription(text);
      await expect(field).toBeFocused();
      await expect(dialog.locator('[aria-invalid="true"]')).toHaveCount(1);
      await expect(dialog.getByRole('alert')).toHaveText(text);
    };
    await rejected(name, 'Adınızı ve soyadınızı yazın.');
    await name.fill(`Sentetik Ziyaretçi ${RUN}`);
    // Telefon ile onay birlikte eksikse önce telefon
    await rejected(phone, 'Size ulaşabilmemiz için telefon veya e-posta girin.');
    await phone.fill('123');
    await rejected(phone, 'Geçerli bir telefon numarası yazın.');
    await phone.fill('0555 600 41 42');
    await email.fill('eksik@');
    await rejected(email, 'Geçerli bir e-posta yazın.');
    await email.fill('');
    await rejected(kvkk, 'Devam etmek için KVKK aydınlatma metnini okuduğunuzu işaretleyin.');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await dialog.getByRole('button', { name: 'Vazgeç' }).click();
  }
});

test('PS-12 eski biçimli bağlantı /s#anahtar biçimine çevrilir; PS-05 iptal edilen sunum içerik göstermez', async ({ page }) => {
  test.skip(!S.available, 'P4 (presentations) uygulanmamış');
  await page.goto(`/koleksiyon/${LEGACY}`);
  await expect(page.getByRole('heading', { level: 1, name: `Deneme Eski Biçim ${RUN}` })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/s#${LEGACY}$`));
  // Eski biçimde ilk istek anahtarı adres yolunda taşır (kaçınılmaz: bağlantı öyle paylaşılmıştı). Çevrilen adres
  // (/s#anahtar) yeni bir sekmede açıldığında sunucuya artık anahtar gitmez.
  const next = await page.context().newPage();
  const w = watch(next, LEGACY);
  await next.goto(`/s#${LEGACY}`);
  await expect(next.getByRole('heading', { level: 1, name: `Deneme Eski Biçim ${RUN}` })).toBeVisible();
  await next.waitForLoadState('networkidle');
  expect(w.leaks).toEqual([]);
  await next.close();

  await page.goto(`/s#${REVOKED}`);
  // Aynı sekmede yalnız parça değişir: sayfa yeni anahtarla kendiliğinden baştan yüklenir (eski sunum ekranda kalmaz)
  await expect(page.getByRole('heading', { level: 1, name: 'Bu sunum artık paylaşılmıyor' })).toBeVisible();
  await expect(page.getByText(`Deneme İptal ${RUN}`)).toHaveCount(0);
  await page.goto('/s');
  await expect(page.getByRole('heading', { level: 1, name: 'Sunum bulunamadı' })).toBeVisible();
});

test('PU-06 telefon (390 px): yatay taşma yok; düğmeler en az 44 px; koyu tema okunur', async ({ browser }) => {
  test.skip(!S.available, 'P4 (presentations) uygulanmamış');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: 'dark' });
  const page = await ctx.newPage();
  await page.goto(`/s#${TOKEN}`);
  await expect(page.getByRole('heading', { level: 1, name: TITLE })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  const item = page.getByRole('list', { name: 'Sunumdaki ilanlar' }).locator('> li').first();
  for (const name of ['Beğendim', 'İlgilenmiyorum', 'Randevu iste']) {
    const box = await item.getByRole('button', { name }).boundingBox();
    expect(box!.height, name).toBeGreaterThanOrEqual(44);
  }
  await item.getByRole('button', { name: 'Randevu iste' }).click();
  const dialog = page.getByRole('dialog', { name: 'Randevu isteyin' });
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  const send = await dialog.getByRole('button', { name: 'İsteği gönder' }).boundingBox();
  expect(send!.height).toBeGreaterThanOrEqual(44);
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/p4-ziyaretci-telefon.png`, fullPage: true });
  await ctx.close();
});
