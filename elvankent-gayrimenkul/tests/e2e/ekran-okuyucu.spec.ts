import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { settled, SIZES, violations } from '../support/erisilebilirlik';

/**
 * Ekran okuyucu ve klavye: a11y-axe.spec.ts'in dışında kalan ekranlar (production build, 1440 ve 390 px; aynı axe-core kuralları,
 * hiçbir kural kapatılmaz). Demo ofiste müşteri, talep ve
 * blog yazısı bulunmadığından birer örnek yazılır ve sonunda silinir; başka kayıt oluşturulmaz.
 *  EO-01  Ofis panelinin öteki ekranları
 *  EO-02  Ofis sitesinin öteki sayfaları
 *  EO-03  Konsolun öteki ekranları
 *  EO-04  Açık menü, pencere ve çekmece; odak içeri girer, Escape kapatır, odak açan düğmeye döner
 *  EO-05  Başlık sırası ve bölge adları (ana sayfa, ilan, iletişim, giriş, panel)
 *  EO-06  Form hatası duyurulur, hatalı alan işaretlenir ve ilk hatalı alan odak alır
 *  EO-07  Klavye: ilk Tab "içeriğe geç" bağlantısıdır; odak sırası sayfadaki sırayla aynıdır
 * Gerçek ekran okuyucuyla (VoiceOver) dinleme bu testin yerine geçmez; elle yapılır.
 */
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

test.skip(!email || !password || !url || !serviceKey, 'E2E_ADMIN_* ve Supabase anahtarları tanımlı değil');
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;

const ornek = { musteri: '', talep: '', yazi: '' };
const YAZI = `ekran-okuyucu-${Date.now().toString(36)}`;
test.beforeAll(async () => {
  const org = await service!.from('organizations').select('id').eq('is_default', true).single();
  if (org.error) throw org.error;
  const m = await service!.from('customers').insert({ organization_id: org.data.id, full_name: 'Ekran Okuyucu Denemesi', phone: '05320001122' }).select('id').single();
  if (m.error) throw m.error;
  ornek.musteri = m.data.id;
  const t = await service!.from('leads').insert({ organization_id: org.data.id, customer_id: ornek.musteri, status: 'new', source: 'manual' }).select('id').single();
  if (t.error) throw t.error;
  ornek.talep = t.data.id;
  const y = await service!
    .from('posts')
    .insert({ organization_id: org.data.id, slug: YAZI, title: 'Ekran okuyucu denemesi', excerpt: 'Kısa özet', body: `## Alt başlık\n\n${'Kurgusal deneme yazısı. '.repeat(12)}`, status: 'published', published_at: new Date(Date.now() - 60_000).toISOString() })
    .select('id')
    .single();
  if (y.error) throw y.error;
  ornek.yazi = y.data.id;
});
test.afterAll(async () => {
  if (ornek.yazi) await service!.from('posts').delete().eq('id', ornek.yazi);
  if (ornek.talep) await service!.from('leads').delete().eq('id', ornek.talep);
  if (ornek.musteri) await service!.from('customers').delete().eq('id', ornek.musteri);
});

async function login(page: Page, area: 'admin' | 'platform') {
  await page.goto(`/${area}/giris`);
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await page.waitForURL((u) => !u.pathname.endsWith('/giris'), { timeout: 30_000 });
  await page.waitForLoadState('networkidle');
}

/** Varsayılan (demo) ofisin ilk kaydı; kayıt yoksa test açıkça düşer */
async function ilk(tablo: string, kosul: Record<string, string> = {}, secim = 'id') {
  const org = await service!.from('organizations').select('id').eq('is_default', true).single();
  if (org.error) throw org.error;
  let q = service!.from(tablo).select(secim).eq('organization_id', org.data.id);
  for (const [k, v] of Object.entries(kosul)) q = q.eq(k, v);
  const { data, error } = await q.order('id').limit(1).single();
  if (error) throw new Error(`${tablo}: ${error.message}`);
  return data as unknown as Record<string, string>;
}

/** Ekranları iki genişlikte açar; bütün ihlaller tek listede yazılır */
async function tara(page: Page, yollar: string[]) {
  const bulunan: string[] = [];
  for (const size of SIZES) {
    await page.setViewportSize(size);
    for (const yol of yollar) {
      await page.goto(yol);
      await expect(page.getByRole('heading', { level: 1 }).first(), yol).toBeVisible();
      await settled(page);
      for (const v of await violations(page)) bulunan.push(`${yol} @${size.width} ${v}`);
    }
  }
  expect(bulunan).toEqual([]);
}

test('EO-01 ofis panelinin öteki ekranlarında ihlal yok', async ({ page }) => {
  test.setTimeout(420_000);
  const [ilan, bolge] = await Promise.all([ilk('properties', { status: 'published' }), ilk('region_pages')]);
  await login(page, 'admin');
  await tara(page, [
    `/admin/ilanlar/${ilan.id}`,
    '/admin/ilanlar/yeni',
    `/admin/talepler/${ornek.talep}`,
    `/admin/musteriler/${ornek.musteri}`,
    '/admin/bugun',
    '/admin/takvim',
    '/admin/randevular',
    '/admin/satis',
    '/admin/satis/asamalar',
    '/admin/eslesmeler',
    '/admin/koleksiyonlar',
    '/admin/koleksiyonlar/yeni',
    '/admin/analitik',
    '/admin/medya',
    '/admin/icerikler',
    `/admin/icerikler/${ornek.yazi}`,
    '/admin/icerikler/sayfa/hakkimizda',
    '/admin/bolgeler',
    `/admin/bolgeler/${bolge.id}`,
    '/admin/seo',
    '/admin/ayarlar',
    '/admin/sirket',
    '/admin/kullanicilar',
    '/admin/guvenlik',
    '/admin/abonelik',
    '/admin/hesap',
    '/admin/ara?q=daire',
  ]);
});

test('EO-01b site düzenleyicinin sekmelerinde ihlal yok', async ({ page }) => {
  test.setTimeout(240_000);
  await login(page, 'admin');
  await tara(page, ['', '/tasarim', '/ana-sayfa', '/header', '/footer', '/menu', '/sayfalar', '/seo', '/iletisim', '/alan-adi', '/gecmis'].map((s) => `/admin/site${s}`));
});

test('EO-02 ofis sitesinin öteki sayfalarında ihlal yok', async ({ page }) => {
  test.setTimeout(240_000);
  const bolge = await ilk('region_pages', { status: 'published' }, 'id, slug');
  await tara(page, ['/favoriler', '/karsilastir', '/hakkimizda', '/hizmetlerimiz', '/degerleme', '/blog', `/blog/${YAZI}`, '/bolgeler', `/bolgeler/${bolge.slug}`, '/kvkk', '/kiralik']);
});

test('EO-03 konsolun öteki ekranlarında ihlal yok', async ({ page }) => {
  test.setTimeout(300_000);
  const org = await service!.from('organizations').select('id').eq('is_default', true).single();
  if (org.error) throw org.error;
  const site = `/platform/siteler/${org.data.id}`;
  await login(page, 'platform');
  await tara(page, [
    '/platform',
    '/platform/organizasyonlar',
    '/platform/organizasyonlar/yeni',
    '/platform/kullanicilar',
    '/platform/planlar',
    '/platform/talepler',
    '/platform/kayitlar',
    '/platform/ayarlar',
    '/platform/siteler',
    site,
    ...['marka', 'renkler', 'tipografi', 'header', 'ana-sayfa', 'sayfalar', 'menu', 'footer', 'seo', 'alan-adi', 'ozellikler', 'gecmis'].map((s) => `${site}/${s}`),
  ]);
});

test('EO-04 açık menü, pencere ve çekmecede ihlal yok; odak içeri girer, Escape kapatır, odak geri döner', async ({ page }) => {
  test.setTimeout(180_000);
  await login(page, 'admin');

  // Telefon menüsü: liste ikinci adımda çizilir; ilk odak "Kapat"tadır ve liste gelince yer değiştirmez
  await page.setViewportSize(SIZES[1]);
  await page.goto('/admin');
  const menu = page.getByRole('button', { name: 'Menüyü aç' });
  await menu.click();
  const sayfa = page.getByRole('dialog');
  await expect(sayfa.getByRole('navigation', { name: 'Yönetim menüsü' }).getByRole('link', { name: 'İlanlar', exact: true })).toBeVisible();
  await expect(sayfa.getByRole('button', { name: 'Kapat' })).toBeFocused();
  await settled(page);
  expect(await violations(page), 'telefon menüsü').toEqual([]);
  await page.keyboard.press('Escape');
  await expect(sayfa).toHaveCount(0);
  await expect(menu).toBeFocused();

  for (const size of SIZES) {
    await page.setViewportSize(size);
    // İlan satırının menüsü
    await page.goto('/admin/ilanlar');
    const satir = page.getByRole('button', { name: /için işlemler$/ }).filter({ visible: true }).first();
    await satir.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menuitem', { name: 'Düzenle' })).toBeFocused();
    await settled(page);
    // Menü açıkken arkadaki sayfa okunmaz ve odak menüden çıkamaz (aşağıda sınanır); taranan yalnız menüdür
    await page.keyboard.press('Tab');
    expect(await page.getByRole('menu').evaluate((el) => el.contains(document.activeElement)), 'Tab menüden çıkarmaz').toBe(true);
    expect(await violations(page, '[role="menu"]'), `satır menüsü @${size.width}`).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(satir).toBeFocused();

    // Pencere
    await page.goto('/admin/seo');
    const ac = page.getByRole('button', { name: 'Yeni yönlendirme' });
    await ac.click();
    const pencere = page.getByRole('dialog');
    await expect(pencere).toBeVisible();
    await settled(page);
    expect(await pencere.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    expect(await violations(page), `pencere @${size.width}`).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(pencere).toHaveCount(0);
    await expect(ac).toBeFocused();
  }
});

/** Sayfadaki görünür başlık düzeyleri (sr-only dahil), sırayla */
const basliklar = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6')].filter((h) => h.checkVisibility({ visibilityProperty: true }) && !h.closest('[aria-hidden="true"]')).map((h) => ({ duzey: Number(h.tagName[1]), ad: h.innerText.trim().slice(0, 40) })));

test('EO-05 başlık sırası atlamaz, tek ana başlık ve tek ana bölge var, aynı türden bölgeler adıyla ayrılır', async ({ page }) => {
  test.setTimeout(120_000);
  const ilan = await ilk('properties', { status: 'published' }, 'id, slug');
  const denetle = async (yol: string) => {
    await page.goto(yol);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    const h = await basliklar(page);
    expect(h.filter((x) => x.duzey === 1), `${yol} tek h1`).toHaveLength(1);
    const atlama = h.flatMap((x, i) => (i > 0 && x.duzey > h[i - 1].duzey + 1 ? [`${h[i - 1].duzey}→${x.duzey} "${x.ad}"`] : []));
    expect(atlama, `${yol} başlık atlaması`).toEqual([]);
    await expect(page.getByRole('main'), yol).toHaveCount(1);
    const navlar = await page.getByRole('navigation').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? (e.getAttribute('aria-labelledby') ? 'bağlı ad' : '')));
    if (navlar.length > 1) expect([navlar.includes(''), new Set(navlar).size], `${yol} menü adları: ${navlar}`).toEqual([false, navlar.length]);
  };
  for (const size of SIZES) {
    await page.setViewportSize(size);
    for (const yol of ['/', '/satilik', `/ilan/${ilan.slug}`, '/iletisim', '/admin/giris']) await denetle(yol);
  }
  await login(page, 'admin');
  for (const yol of ['/admin', '/admin/ilanlar', `/admin/ilanlar/${ilan.id}`]) await denetle(yol);
});

test('EO-06 iletişim formu: boş gönderimde hata duyurulur, alan işaretlenir ve ilk hatalı alan odak alır', async ({ page }) => {
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await page.goto('/iletisim', { waitUntil: 'networkidle' });
    const form = page.locator('main form').filter({ has: page.getByLabel(/^Ad soyad/) }).first();
    // Çok hızlı gönderilen form ayrı bir iletiyle geri çevrilir (spam koruması); süre dolunca alan denetimi yapılır
    await expect.poll(() => page.evaluate(() => performance.now())).toBeGreaterThan(3_000);
    await form.getByRole('button', { name: /gönder/i }).click();
    const ad = form.getByLabel(/^Ad soyad/);
    await expect(ad).toHaveAttribute('aria-invalid', 'true');
    await expect(ad).toBeFocused();
    // Hatanın metni alana bağlıdır: odak gelince ekran okuyucu okur
    expect(await ad.evaluate((el) => (el.getAttribute('aria-describedby') ?? '').split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' ').trim().length)).toBeGreaterThan(5);
    await expect(form.getByRole('alert').first()).toBeVisible();
    await settled(page);
    expect(await violations(page), `hatalı form @${size.width}`).toEqual([]);
  }
});

test('EO-07 klavye: ilk Tab "İçeriğe geç"tir ve ana bölgeye götürür; odak sırası sayfadaki sırayı izler', async ({ page }) => {
  const odak = () => page.evaluate(() => ({ ad: document.activeElement?.textContent?.trim().slice(0, 40) ?? '', sira: [...document.querySelectorAll('*')].indexOf(document.activeElement!) }));
  const denetle = async (yol: string) => {
    await page.goto(yol, { waitUntil: 'networkidle' });
    await page.keyboard.press('Tab');
    const ilkOdak = await odak();
    expect(ilkOdak.ad, yol).toBe('İçeriğe geç');
    let once = ilkOdak.sira;
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      const simdi = await odak();
      expect(simdi.sira, `${yol} ${i + 2}. Tab: "${simdi.ad}"`).toBeGreaterThan(once);
      once = simdi.sira;
    }
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[tabindex]')].filter((e) => e.tabIndex > 0).length), `${yol} artı tabindex`).toBe(0);
  };
  await page.setViewportSize(SIZES[0]);
  await denetle('/');
  await login(page, 'admin');
  await denetle('/admin');
});
