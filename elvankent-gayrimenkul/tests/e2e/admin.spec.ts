import { mkdirSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { expect, test, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { konumSec } from '../support/konum-sec';

/**
 * Yönetici senaryoları (V2): giriş ve yetki, ilan sihirbazı (konum, fotoğraf
 * yükleme ve işleme, fiyat, açıklama, yayın), fotoğraf döndürme ve silme, sitede görünme, fiyat
 * değişikliği, çöp kutusu, talepler, blog yazısı ve yönetim sayfaları.
 *
 * Gerekli: E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD (organizasyonda owner/admin rolü)
 * Not: Test, sonunda çöp kutusuna taşıdığı bir test ilanı ve kalıcı sildiği bir
 * test yazısı oluşturur.
 */
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;
const fixtureDir = path.join(__dirname, '.fixtures');
const images = ['bir', 'iki'].map((n) => path.join(fixtureDir, `foto-${n}.jpg`));
// KI-45 döndürme/silme testi için ayrı ölçülü fotoğraf: boyut yazısı (1800×1200 ↔ 1200×1800) diğer kartlarla karışmaz
const rotateImage = path.join(fixtureDir, 'foto-dondur.jpg');

test.describe.configure({ mode: 'serial' });
test.skip(!email || !password, 'E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD tanımlı değil');

const stamp = Date.now().toString(36);
const title = `E2E test ilanı ${stamp} – Elvankent 3+1 daire`;
let editorUrl = '';
let publicPath = '';

test.beforeAll(async () => {
  mkdirSync(fixtureDir, { recursive: true });
  const colors = ['#2f7c6e', '#c08a3e'];
  await Promise.all(
    images.map((file, i) =>
      sharp({ create: { width: 1600, height: 1067, channels: 3, background: colors[i] } })
        .composite([{ input: Buffer.from(`<svg width="1600" height="1067"><text x="800" y="560" font-size="200" text-anchor="middle" fill="#fff" font-family="sans-serif">${i + 1}</text></svg>`) }])
        .jpeg({ quality: 85 })
        .toFile(file),
    ),
  );
  await sharp({ create: { width: 1800, height: 1200, channels: 3, background: '#4a5d8c' } })
    .jpeg({ quality: 85 })
    .toFile(rotateImage);
});

/** Kayıtlı fiyat (service_role ile yalnız okuma): otomatik kaydın gerçekten yazıldığını gösterir */
async function savedPrice(editor: string): Promise<number | null> {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const { data } = await db.from('properties').select('price').eq('id', editor.split('/').pop()!).single();
  return data?.price == null ? null : Number(data.price);
}

async function login(page: Page) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  // P2-C1: next yoksa varsayılan açılış Bugün ekranı (genel bakış /admin'de kalır)
  await expect(page).toHaveURL(/\/admin\/bugun(\?|$)/);
}

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => {
    throw new Error(`Sayfa hatası: ${e.message}`);
  });
});

test('Yetkisiz erişim girişe yönlenir, hatalı şifre reddedilir', async ({ page }) => {
  await page.goto('/admin/ilanlar');
  await expect(page).toHaveURL(/\/admin\/giris\?next=%2Fadmin%2Filanlar/);
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill('yanlis-sifre-123');
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page.getByText('E-posta veya şifre hatalı.')).toBeVisible();
});

test('İlan sihirbazı: taslak, konum, fotoğraflar, fiyat, açıklama ve yayın', async ({ page }) => {
  test.setTimeout(240_000);
  await login(page);
  await page.goto('/admin/ilanlar/yeni');
  await page.locator('#property_type_id').selectOption({ label: 'Daire' });
  await page.locator('#title').fill(title);
  await page.getByRole('button', { name: /Taslağı oluştur/ }).click();
  await expect(page).toHaveURL(/\/admin\/ilanlar\/[0-9a-f-]{36}/, { timeout: 60_000 });
  editorUrl = page.url().split('?')[0];

  // Konum (otomatik kaydedilir)
  await konumSec(page.getByLabel(/^İl\*?$/), 'Ankara');
  await konumSec(page.getByLabel(/^İlçe\*?$/), 'Etimesgut');
  await konumSec(page.getByLabel(/^Mahalle$/), 'Elvankent');
  await expect(page.getByText(/Kaydedildi/).first()).toBeVisible({ timeout: 30_000 });

  // Fotoğraflar: doğrudan depolamaya yükleme + sunucuda WebP boyutları
  await page.getByRole('button', { name: /Fotoğraflar/ }).first().click();
  await page.locator('input[type=file][multiple]').setInputFiles(images);
  await page.waitForFunction(() => document.querySelectorAll('li[draggable="true"]').length >= 2, null, { timeout: 120_000 });
  await expect(page.getByText('Kapak').first()).toBeVisible();

  // Fiyat, özellikler, açıklama
  await page.getByRole('button', { name: /Temel bilgiler/ }).first().click();
  // Taslakta fazladan sıfırla kaydedilip düzeltilen fiyat: sitede "Fiyat düştü" sayılmamalı (aşağıda denetlenir)
  await page.getByLabel('Satış fiyatı').fill('45000000');
  await expect.poll(() => savedPrice(editorUrl), { timeout: 30_000 }).toBe(45_000_000);
  await page.getByLabel('Satış fiyatı').fill('4500000');
  await page.getByRole('button', { name: /Özellikler/ }).first().click();
  await page.getByLabel('Brüt alan').fill('145');
  await page.getByLabel('Net alan').fill('120');
  await page.getByLabel('Oda sayısı').fill('3');
  await page.getByLabel('Salon sayısı').fill('1');
  await page.getByRole('button', { name: /Açıklama/ }).first().click();
  await page
    .getByLabel('İlan açıklaması')
    .fill('Güney cepheli, gün boyu güneş alan geniş salon. Site içinde kapalı otopark bulunmaktadır. Bu ilan otomatik uçtan uca test için oluşturulmuştur.');
  await expect(page.getByText(/Kaydedildi/).first()).toBeVisible({ timeout: 30_000 });

  // Yayın
  await page.getByRole('button', { name: /Yayınlama/ }).first().click();
  await page.getByRole('button', { name: 'Yayınla', exact: true }).click();
  await page.getByRole('alertdialog', { name: 'Boş kalan bilgiler' }).getByRole('button', { name: 'Yine de yayınla' }).click();
  await expect(page.getByText('İlan yayınlandı.')).toBeVisible({ timeout: 30_000 });
  const siteHref = (await page.locator('a[target="_blank"][href*="/ilan/"]:not([href*="/onizleme/"])').first().getAttribute('href')) ?? '';
  expect(siteHref).toMatch(/^https?:\/\/[^/]+\/ilan\/[a-z0-9-]+$/); // KT-01: bağlantı ofisin site adresine mutlak
  publicPath = new URL(siteHref).pathname;
  expect(publicPath).toMatch(/^\/ilan\/[a-z0-9-]+$/);
});

test('Yayındaki ilan sitede görünür; fiyat değişikliği yansır', async ({ page }) => {
  test.skip(!publicPath, 'Önceki test ilanı yayınlamadı');
  await page.goto(publicPath);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  await expect(page.getByText(/4\.500\.000/).first()).toBeVisible();
  await expect(page.getByText(/Önceki fiyat/)).toHaveCount(0); // düşüş taslaktayken oldu, hiç yayınlanmadı
  const inDropFilter = () => page.getByRole('region', { name: 'Arama sonuçları' }).getByRole('heading', { name: title });
  await page.goto('/ilanlar?fiyat_dustu=1');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(inDropFilter()).toHaveCount(0); // süzgeç de aynı kuralı izler

  await login(page);
  await page.goto(`${editorUrl}?adim=temel`);
  await page.getByLabel('Satış fiyatı').fill('4250000');
  await expect(page.getByText(/Kaydedildi/).first()).toBeVisible({ timeout: 30_000 });
  await expect(async () => {
    await page.goto(publicPath);
    await expect(page.getByText(/4\.250\.000/).first()).toBeVisible({ timeout: 2_000 });
    await expect(page.getByText(/Önceki fiyat ₺4\.500\.000/).first()).toBeVisible({ timeout: 2_000 }); // yayındaki gerçek indirim gösterilir
    await page.goto('/ilanlar?fiyat_dustu=1');
    await expect(inDropFilter()).toHaveCount(1, { timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
});

test('KT-10 başlıktaki HTML etiketleri panelde ve ilan sayfasında temizlenir; karşılaştırma korunur', async ({ page }) => {
  test.skip(!publicPath, 'Önceki test ilanı yayınlamadı');
  const siteLink = page.locator('a[target="_blank"][href*="/ilan/"]:not([href*="/onizleme/"])').first();
  const dirty = `${title} <script>x</script><img src=x onerror=alert(1)> < 5 milyon >`;
  const clean = `${title} x < 5 milyon >`;
  let dialogs = 0;
  page.on('dialog', (d) => {
    dialogs += 1;
    void d.dismiss();
  });

  await login(page);
  await page.goto(`${editorUrl}?adim=temel`);
  await page.getByLabel('İlan başlığı').fill(dirty);
  await expect(page.getByText(/Kaydedildi/).first()).toBeVisible({ timeout: 30_000 });
  await page.reload();
  await expect(page.getByLabel('İlan başlığı')).toHaveValue(clean); // panel: kayıtlı başlık temiz
  const href = (await siteLink.getAttribute('href')) ?? '';
  await expect(async () => {
    await page.goto(new URL(href).pathname);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(clean, { timeout: 2_000 }); // ilan sayfası
  }).toPass({ timeout: 30_000 });
  expect(await page.locator('script', { hasText: /^x$/ }).count()).toBe(0);
  expect(dialogs).toBe(0);

  // Sonraki testler özgün başlığı bekler: geri al
  await page.goto(`${editorUrl}?adim=temel`);
  await page.getByLabel('İlan başlığı').fill(title);
  await expect(page.getByText(/Kaydedildi/).first()).toBeVisible({ timeout: 30_000 });
  await page.reload();
  await expect(page.getByLabel('İlan başlığı')).toHaveValue(title);
  publicPath = new URL((await siteLink.getAttribute('href')) ?? '').pathname;
  await expect(async () => {
    await page.goto(publicPath);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title, { timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
});

test('İlan fotoğrafı döndürülür (sağa/sola, kalıcı) ve silinir (KI-36/KI-45)', async ({ page }) => {
  test.skip(!editorUrl, 'Test ilanı oluşturulmadı');
  test.setTimeout(180_000);
  await login(page);
  await page.goto(`${editorUrl}?adim=fotograflar`);
  const cards = page.locator('li[draggable="true"]');
  await expect(cards).toHaveCount(2, { timeout: 30_000 });

  // Ayrı bir fotoğraf eklenir; yayındaki ilanın iki fotoğrafına dokunulmaz
  await page.locator('input[type=file][multiple]').setInputFiles(rotateImage);
  await expect(cards).toHaveCount(3, { timeout: 120_000 });
  const card = cards.filter({ has: page.getByRole('button', { name: 'Fotoğraf 3 işlemleri' }) });
  await expect(card).toContainText('1800×1200');
  const img = card.locator('img').first();
  await expect(img).not.toHaveAttribute('src', /-r(90|180|270)\//);

  // Sağa döndür: varyantlar orijinalden 90° ile yeniden üretilir, boyutlar yer değiştirir, adres değişir
  await page.getByRole('button', { name: 'Fotoğraf 3 işlemleri' }).click();
  await page.getByRole('menuitem', { name: 'Sağa döndür' }).click();
  await expect(card).toContainText('1200×1800', { timeout: 60_000 });
  await expect(img).toHaveAttribute('src', /-r90(\/|%2F)/i);

  // Kalıcı: yeniden yüklemede döndürülmüş hâli gelir
  await page.reload();
  await expect(cards).toHaveCount(3, { timeout: 30_000 });
  await expect(card).toContainText('1200×1800');
  await expect(img).toHaveAttribute('src', /-r90(\/|%2F)/i);

  // Sola döndür: başlangıç açısına döner (yeni sürüm klasörü, açı eki yok)
  await page.getByRole('button', { name: 'Fotoğraf 3 işlemleri' }).click();
  await page.getByRole('menuitem', { name: 'Sola döndür' }).click();
  await expect(card).toContainText('1800×1200', { timeout: 60_000 });
  await expect(img).not.toHaveAttribute('src', /-r(90|180|270)\//);

  // Sil: onay penceresi → kart kalkar, yeniden yüklemede de yok
  await page.getByRole('button', { name: 'Fotoğraf 3 işlemleri' }).click();
  await page.getByRole('menuitem', { name: 'Sil' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('Fotoğraf silinsin mi?');
  await dialog.getByRole('button', { name: 'Sil', exact: true }).click();
  await expect(page.getByText('Fotoğraf silindi.').first()).toBeVisible({ timeout: 20_000 });
  await expect(cards).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Fotoğraf 3 işlemleri' })).toHaveCount(0);
  await page.reload();
  await expect(cards).toHaveCount(2, { timeout: 30_000 });
  await expect(page.getByText('1800×1200')).toHaveCount(0);
  await expect(page.getByText('1200×1800')).toHaveCount(0);
});

test('Talepler listesi ve yönetim sayfaları hatasız açılır', async ({ page }) => {
  await login(page);
  for (const [url, heading] of [
    ['/admin', /Merhaba|Genel bakış/],
    ['/admin/ilanlar', 'İlanlar'],
    ['/admin/talepler', 'Talepler'],
    ['/admin/medya', 'Medya kütüphanesi'],
    ['/admin/icerikler', 'Blog ve içerikler'],
    ['/admin/bolgeler', 'Bölge sayfaları'],
    ['/admin/seo', 'SEO ve yönlendirmeler'],
    ['/admin/ayarlar', 'Ayarlar'],
    ['/admin/sirket', 'Marka ve Görünüm'],
    ['/admin/kullanicilar', 'Kullanıcılar'],
    ['/admin/guvenlik', 'Güvenlik ve işlem kayıtları'],
  ] as const) {
    const res = await page.goto(url);
    expect(res?.status(), url).toBeLessThan(400);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
  }
});

test('Blog yazısı yayınlanır, sitede görünür ve kalıcı silinir', async ({ page, request }) => {
  await login(page);
  await page.goto('/admin/icerikler/yeni');
  const postTitle = `E2E test yazısı ${stamp}`;
  await page.getByRole('textbox', { name: /^Başlık/ }).fill(postTitle);
  await page
    .locator('textarea[id^="md-"]')
    .fill(
      '## Giriş\n\nBu yazı otomatik uçtan uca test için oluşturulmuştur. Kira sözleşmesinde tarafların bilgileri, kira bedeli, artış koşulları ve depozito açıkça yazılmalıdır.\n\n- Teslim tutanağı hazırlayın\n- Demirbaşları listeleyin\n\nTest sonunda bu yazı kalıcı olarak silinir.',
    );
  await page.getByRole('button', { name: 'Yayınla' }).click();
  await expect(page.getByText('Yazı yayınlandı.')).toBeVisible({ timeout: 20_000 });
  const slug = await page.locator('#post-slug').inputValue();
  expect((await request.get(`/blog/${slug}`)).status()).toBe(200);

  await page.getByRole('button', { name: 'Çöp kutusuna taşı' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Taşı' }).click();
  await expect(page).toHaveURL(/\/admin\/icerikler$/);
  await page.goto('/admin/icerikler?durum=cop');
  await page.locator('li', { hasText: postTitle }).getByRole('button', { name: 'Kalıcı sil' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Kalıcı sil' }).click();
  await expect(page.getByText(/kalıcı olarak silindi/)).toBeVisible({ timeout: 20_000 });
});

test('Test ilanı çöp kutusuna taşınır ve sitede artık görünmez', async ({ page, request }) => {
  test.skip(!editorUrl, 'Test ilanı oluşturulmadı');
  await login(page);
  await page.goto('/admin/ilanlar');
  await page.getByRole('button', { name: `${title} için işlemler` }).filter({ visible: true }).first().click();
  await page.getByRole('menuitem', { name: 'Çöpe taşı' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Çöpe taşı' }).click();
  await expect(page.getByText('1 ilan çöp kutusuna taşındı.')).toBeVisible({ timeout: 20_000 });
  await expect(async () => {
    const res = await request.get(publicPath, { maxRedirects: 0 });
    expect(res.status()).toBe(404);
  }).toPass({ timeout: 30_000 });
});

test('P0-8 yetki belgesi numarası: kayıt sitede alt bilgide görünür; sütun yoksa (eski şema) kart gizli', async ({ page }) => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  test.skip(!url || !key, 'Supabase anahtarları tanımlı değil');
  const probe = await createClient(url!, key!, { auth: { persistSession: false } }).from('organization_settings').select('license_no').limit(1);
  await login(page);
  await page.goto('/admin/sirket');
  await expect(page.getByRole('heading', { name: 'Marka ve Görünüm' })).toBeVisible();
  const form = page.getByTestId('license-form');
  if (probe.error) {
    // Bekleyen migration G uygulanmamış şema (CI database-legacy-schema): yeni kod formu bozmaz, kartı göstermez
    await expect(form).toHaveCount(0);
    return;
  }
  const no = `06${Date.now().toString().slice(-6)}`;
  await form.getByLabel('Yetki belgesi numarası').fill(` ${no.slice(0, 4)} ${no.slice(4)} `);
  await form.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByText('Yetki belgesi numarası kaydedildi')).toBeVisible();
  await expect.poll(async () => (await (await page.request.get('/')).text()).replace(/<!-- -->/g, '').includes(`Yetki belgesi no: ${no}`), { timeout: 30_000 }).toBe(true);
  // Geçersiz biçim reddedilir
  await form.getByLabel('Yetki belgesi numarası').fill('12<a>');
  await form.getByRole('button', { name: 'Kaydet' }).click();
  await expect(form.getByText(/yalnız rakam, harf ve tire/)).toBeVisible();
  // Temizle: boş değer numarayı kaldırır, sitede görünmez
  await form.getByLabel('Yetki belgesi numarası').fill('');
  await form.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByText('Yetki belgesi numarası kaydedildi')).toBeVisible();
  await expect.poll(async () => (await (await page.request.get('/')).text()).replace(/<!-- -->/g, '').includes('Yetki belgesi no:'), { timeout: 30_000 }).toBe(false);
});


test('Değerleme talebinin form bilgileri ve izin isteği talep sayfasında görünür', async ({ page }) => {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const { data: users } = await db.auth.admin.listUsers({ perPage: 1000 });
  const userId = users.users.find((u) => u.email === email)!.id;
  const { data: member } = await db.from('organization_members').select('organization_id').eq('user_id', userId).eq('status', 'active').limit(1).single();
  const { data: customer, error: customerError } = await db
    .from('customers')
    .insert({ organization_id: member!.organization_id, full_name: `E2E Değerleme ${stamp}`, email: `degerleme-${stamp}@example.test` })
    .select('id')
    .single();
  expect(customerError).toBeNull();
  try {
    const { data: lead, error } = await db
      .from('leads')
      .insert({
        organization_id: member!.organization_id,
        customer_id: customer!.id,
        source: 'website',
        intent: 'sell',
        details: { valuation: { intent: 'sell', location: `Örnek Mah. ${stamp}`, gross_m2: 137, rooms: '3+1', building_age: null, condition: 'iyi' }, marketing_consent_requested: true },
      })
      .select('id')
      .single();
    expect(error).toBeNull();
    await login(page);
    await page.goto(`/admin/talepler/${lead!.id}`);
    for (const text of [`Örnek Mah. ${stamp}`, '137', '3+1', 'Bakımlı', 'Formda istendi; kaydetmeden önce kişiyle doğrulayın']) {
      await expect(page.locator('dd').filter({ hasText: text }).first()).toBeVisible();
    }
  } finally {
    await db.from('leads').delete().eq('customer_id', customer!.id);
    await db.from('customers').delete().eq('id', customer!.id);
  }
});
