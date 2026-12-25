import { createClient } from '@supabase/supabase-js';
import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * P2-D · Ziyaretçi arama talebi (İletişim › "Gayrimenkul arıyorum"). Masaüstü ve mobil projelerde koşar (dosya adı
 * visitor.spec.ts ile biter). Eski mesaj formu varsayılan kalır ve değişmez.
 *
 *  SCV-01  aşamalı form: amaç → tür / alt tür / oda → konum / bütçe / alan → iletişim; ters bütçe aralığında "İleri" adımda
 *          kalır ve hatalı alana odaklanır (sunucu tarafı ret SC-02 / SC-08'de); gönderim talep + müşteri + kriter üretir
 *          (pazarlama izni ayrı)
 *  SCV-02  arsa seçilince oda sayısı alanı görünmez; mobilde yatay taşma yok
 *  SCV-03  sayfayla ilçe ve mahalle listesi gelmez; il ve ilçe seçilince yalnız seçilenin listesi istenir
 *  SCV-04  site filtresi: ilçe ve mahalle yazarak aranır (büyük harf, "Mah."), seçim adrese yazılır, geri açınca korunur
 *
 * Veritabanına sentetik bir test talebi yazar ve sonunda siler. Aynı IP'den kısa sürede tekrarlanan gönderimde hız sınırı
 * devreye girebilir; bu da beklenen bir sonuçtur.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SHOT_DIR = process.env.SHOT_DIR;
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const created: string[] = [];

/** Yazarak aranan seçim kutusu (ui/search-select): yaz, listeden dokun */
async function pick(page: Page, box: Locator, text: string, option: string | RegExp = text) {
  await box.click();
  await box.fill(text);
  await page.getByRole('option', typeof option === 'string' ? { name: option, exact: true } : { name: option }).click();
  await expect(page.getByRole('listbox')).toHaveCount(0);
}

async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, 'yatay kaydırma olmamalı').toBeLessThanOrEqual(0);
}

async function shot(page: Page, name: string) {
  if (!SHOT_DIR) return;
  await page.screenshot({ path: `${SHOT_DIR}/${test.info().project.name}-${name}.png`, fullPage: true });
}

let pageErrors: string[] = [];
test.beforeEach(async ({ page }) => {
  pageErrors = [];
  await page.addInitScript(() => localStorage.setItem('eg:consent', JSON.stringify({ v: 1, analytics: false, at: new Date().toISOString() })));
  page.on('pageerror', (e) => pageErrors.push(e.message));
});
test.afterEach(() => {
  expect(pageErrors, 'sayfada yakalanmamış hata olmamalı').toEqual([]);
});

test.afterAll(async () => {
  if (!service) return;
  for (const id of created) await service.from('customers').delete().eq('id', id);
});

test('SCV-01 aşamalı arama talebi formu', async ({ page }) => {
  test.skip(!service, 'Supabase anahtarları tanımlı değil');
  const phone = `0532 ${test.info().project.name === 'desktop' ? '101' : '202'} ${String(Date.now()).slice(-4, -2)} ${String(Date.now()).slice(-2)}`;
  await page.goto('/iletisim#arama');
  const form = page.locator('form').filter({ has: page.getByRole('list', { name: 'Form adımları' }) });
  await expect(page.getByRole('radio', { name: 'Gayrimenkul arıyorum' })).toBeChecked();
  await expect(form).toBeVisible();
  await page.waitForTimeout(3000); // bot korumasının en kısa doldurma süresi

  // 1) Ne arıyorsunuz?
  await form.getByRole('radio', { name: 'Satın almak' }).click();
  await form.getByRole('button', { name: 'Konut' }).click();
  await form.getByRole('button', { name: 'Daire' }).click();
  await form.getByRole('button', { name: '3+1' }).click();
  await shot(page, 'scv-adim1');
  await form.getByRole('button', { name: 'İleri' }).click();

  // 2) Nerede, hangi bütçeyle?
  await expect(form.getByRole('heading', { name: /Nerede, hangi bütçeyle\?/ })).toBeFocused();
  // Tek il yüklüyse kendiliğinden seçilidir; yeniden seçmek zararsızdır
  await pick(page, form.getByRole('combobox', { name: 'İl', exact: true }), 'ANKARA', 'Ankara');
  await expect(form.getByText('İlçeler yükleniyor…')).toHaveCount(0);
  await pick(page, form.getByRole('combobox', { name: /^İlçe/ }), 'etimesgut', 'Etimesgut');
  await expect(form.getByRole('combobox', { name: /^Mahalle/ })).toBeEnabled();
  await pick(page, form.getByRole('combobox', { name: /^Mahalle/ }), 'eryaman mah.', 'Eryaman');
  await form.getByRole('button', { name: 'Konumu ekle' }).click();
  await expect(form.getByRole('list', { name: 'Seçilen konumlar' })).toContainText('Etimesgut › Eryaman');
  await form.getByRole('textbox', { name: /En az \(/ }).fill('5.000.000');
  await form.getByRole('textbox', { name: /En çok \(/ }).fill('1.000.000');
  await shot(page, 'scv-adim2');
  await form.getByRole('button', { name: 'İleri' }).click();
  // Ters bütçe aralığı: adımda kalınır, hata gösterilir, odak hatalı alana gider
  await expect(form.getByText('En yüksek bütçe en düşükten küçük olamaz.')).toBeVisible();
  await expect(form.getByRole('heading', { name: /Nerede, hangi bütçeyle\?/ })).toBeVisible();
  await expect(form.locator('[aria-invalid="true"]').first()).toBeFocused();
  await shot(page, 'scv-adim2-hata');
  await form.getByRole('textbox', { name: /En çok \(/ }).fill('6.000.000');
  await form.getByRole('button', { name: 'İleri' }).click();

  // 3) İletişim
  await expect(form.getByRole('heading', { name: /İletişim bilgileriniz/ })).toBeFocused();
  await form.getByLabel(/^Ad soyad/).fill('Deneme Arama Ziyaretçi');
  await form.getByLabel(/^Telefon/).fill(phone);
  await form.getByRole('checkbox').first().check(); // KVKK aydınlatma onayı
  await expect(form.getByRole('checkbox').nth(1)).not.toBeChecked(); // pazarlama izni ayrı ve işaretsiz
  await shot(page, 'scv-adim3');
  await form.getByRole('button', { name: 'Talebi gönder' }).click();
  const done = page.getByText('Teşekkürler!').first();
  const limited = page.getByText(/Kısa süre içinde çok sayıda talep/);
  await expect(done.or(limited)).toBeVisible({ timeout: 20_000 });
  await noHorizontalOverflow(page);
  if (!(await done.isVisible())) {
    // Aynı IP'den kısa sürede çok gönderim: hız sınırı beklenen sonuçtur; veritabanı doğrulaması bu koşuda yapılamadı
    test.info().annotations.push({ type: 'hız sınırı', description: 'Gönderim hız sınırına takıldı; kayıt doğrulaması atlandı.' });
  } else {
    await shot(page, 'scv-tamam');
    const digits = phone.replace(/\D/g, '').slice(-10);
    const c = await service!
      .from('customers')
      .select('id, marketing_consent_at, kvkk_consent_at')
      .eq('phone_key', digits)
      .order('created_at', { ascending: false })
      .limit(1)
      .single();
    expect(c.error).toBeNull();
    created.push(c.data!.id);
    expect(c.data!.kvkk_consent_at).toBeTruthy();
    expect(c.data!.marketing_consent_at).toBeNull();
    const k = await service!
      .from('search_criteria')
      .select('listing_type, category, room_counts, budget_min, budget_max, currency, source, search_criteria_locations(district_id, neighborhood_id)')
      .eq('customer_id', c.data!.id)
      .single();
    expect(k.error).toBeNull();
    expect(k.data).toMatchObject({ listing_type: 'sale', category: 'konut', room_counts: [3], currency: 'TRY', source: 'web' });
    expect(Number(k.data!.budget_min)).toBe(5_000_000);
    expect(Number(k.data!.budget_max)).toBe(6_000_000);
    expect(k.data!.search_criteria_locations).toHaveLength(1);
  }
});

test('SCV-02 arsada oda sayısı yok; varsayılan mesaj formu değişmedi', async ({ page }) => {
  await page.goto('/iletisim');
  await expect(page.getByRole('radio', { name: 'Mesaj gönder' })).toBeChecked();
  await expect(page.getByRole('button', { name: 'Mesajı gönder' })).toBeVisible();
  await page.getByRole('radio', { name: 'Gayrimenkul arıyorum' }).click();
  const form = page.locator('form').filter({ has: page.getByRole('list', { name: 'Form adımları' }) });
  await form.getByRole('button', { name: 'Konut' }).click();
  await expect(form.getByText('Oda sayısı')).toBeVisible();
  await form.getByRole('button', { name: 'Arsa' }).click();
  await expect(form.getByText('Oda sayısı')).toHaveCount(0);
  await expect(form.getByRole('button', { name: 'Tarla' })).toBeVisible();
  await expect(form.getByRole('button', { name: 'Daire' })).toHaveCount(0);
  await noHorizontalOverflow(page);
  await shot(page, 'scv-arsa');
});

test('SCV-03 ziyaretçiye yalnız seçtiği ilin ve ilçenin listesi gider', async ({ page }) => {
  test.skip(!service, 'Supabase anahtarları tanımlı değil');
  const cities = await service!.from('cities').select('id', { count: 'exact', head: true });
  const html = await (await page.request.get('/iletisim')).text();
  // Eski listede tek il vardır: onun ilçeleri sayfayla gelir. Mahalle hiçbir durumda gelmez
  if ((cities.count ?? 0) > 1) expect(html).not.toContain('Şereflikoçhisar');
  expect(html).not.toContain('Şehit Osman Avcı');

  const answers: Promise<string>[] = [];
  page.on('response', (r) => {
    if (r.request().method() === 'POST' && new URL(r.url()).pathname === '/iletisim') answers.push(r.text().catch(() => ''));
  });
  await page.goto('/iletisim#arama');
  const form = page.locator('form').filter({ has: page.getByRole('list', { name: 'Form adımları' }) });
  await form.getByRole('button', { name: 'İleri' }).click();
  await pick(page, form.getByRole('combobox', { name: 'İl', exact: true }), 'Ankara');
  await expect(form.getByText('İlçeler yükleniyor…')).toHaveCount(0);
  await pick(page, form.getByRole('combobox', { name: /^İlçe/ }), 'Etimesgut');
  await form.getByRole('combobox', { name: /^Mahalle/ }).click();
  await expect(page.getByRole('option', { name: 'Eryaman', exact: true })).toBeVisible();
  // Liste ekrana, yanıtın gövdesi teste ulaşmadan önce gelebilir: bütün gövdeler beklenir
  const all = (await Promise.all(answers)).join('\n');
  expect(all).toContain('Eryaman');
  for (const other of ['Törekent', 'Kadıköy']) expect(all, `${other} seçilen yerde değil`).not.toContain(other);
  await noHorizontalOverflow(page);
});

test('SCV-04 site filtresinde ilçe ve mahalle yazarak aranır', async ({ page }) => {
  await page.goto('/ilanlar');
  const open = page.getByRole('button', { name: /^(Filtreler|Tüm filtreler)/ });
  await open.click();
  const sheet = page.getByRole('dialog', { name: 'Filtreler' });
  const district = sheet.getByRole('combobox', { name: 'İlçe' });
  const hood = sheet.getByRole('combobox', { name: 'Mahalle' });
  await expect(hood).toBeDisabled();
  await pick(page, district, 'ETİMES', /^Etimesgut \(\d+\)$/);
  await expect(hood).toBeEnabled();
  await hood.click();
  await hood.fill('elvankent mah.');
  const liste = page.getByRole('listbox').getByRole('option');
  await expect(liste).toHaveCount(1);
  // Liste açılırken küçükten büyür: ölçü, açılma bitince alınır
  await expect.poll(async () => (await liste.boundingBox())!.height, { message: 'dokunma hedefi' }).toBeGreaterThanOrEqual(44);
  await shot(page, 'scv-filtre');
  await liste.click();
  await noHorizontalOverflow(page);
  await sheet.getByRole('button', { name: 'Sonuçları göster' }).click();
  await expect(page).toHaveURL(/[?&]il=ankara&ilce=etimesgut&mahalle=elvankent(&|$)/);
  await expect(page.getByRole('list', { name: 'Seçili filtreler' })).toContainText('Elvankent');
  await expect(page.locator('a[href^="/ilan/"]').first()).toBeVisible();

  // Seçili ad üstüne yazılınca değişir, eski ada eklenmez (klavyeyle, harf harf)
  await open.click();
  await district.click();
  await page.keyboard.type('etimes');
  await expect(district).toHaveValue('etimes');
  await expect(page.getByRole('listbox').getByRole('option', { name: /^Etimesgut/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(district).toHaveValue(/^Etimesgut/);

  // İl yazılmamış eski bağlantı da çözülür; Esc yalnız listeyi kapatır, panel açık kalır
  await page.goto('/ilanlar?ilce=etimesgut&mahalle=elvankent');
  await expect(page.locator('a[href^="/ilan/"]').first()).toBeVisible();
  await open.click();
  await expect(district).toHaveValue(/^Etimesgut/);
  await expect(hood).toHaveValue(/^Elvankent/);
  await hood.click();
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await expect(sheet).toBeVisible();
});
