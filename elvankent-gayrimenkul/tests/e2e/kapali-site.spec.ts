import { createHmac, randomBytes } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { createClient } from '@supabase/supabase-js';
import { expect, test } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * Yayında olmayan ofis sitesi ("çok yakında" ve bakım) ziyaretçiye yalnız bilgi sayfasını gönderir: ofisin içeriği ne ekranda,
 * ne sayfa kaynağında, ne sayfa geçişi (RSC) verisinde, ne de ilan verisi dönen adreslerde bulunur.
 *   KPS-01  bütün sayfa adresleri: HTML, geçiş ve ön yükleme verisi; yönlendirme hedefi de sızmaz
 *   KPS-02  paylaşım görselleri, site haritası, robots.txt, manifest
 *   KPS-03  favori / karşılaştırma eylemleri ve sunum adresi
 *   KPS-04  imzalı site önizlemesi kapalı sitede çalışmaya devam eder (ilan, bölge, yazı, sayfa, sunum)
 *   KPS-05  paneldeki tasarım önizlemesi kapalı sitede ofisin kendi ilanını gösterir
 *   KPS-06  ziyaretçi formları: aynı istek kapalı sitede kayıt oluşturmaz, yayındaki sitede ve imzalı önizlemede çalışır; sayaç da yazmaz
 *   KPS-07  herkese açık ayar yanıtı kapalı sitede yalnız bilgi sayfasındaki alanlardır; panel bütün ayarları görür
 * Her denetim aynı içerikli YAYINDAKİ ofiste içeriği bulur (denetimin kendisi sınanır). Geçici ofisler sonda silinir. Yalnız yerel DB.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const PORT = new URL(baseURL).port || '80';

test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');
test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined, args: ['--host-resolver-rules=MAP *.e2e.test 127.0.0.1'] } });

const RUN = randomBytes(3).toString('hex');
const DURUM = { yakinda: 'draft', bakim: 'maintenance', acik: 'active' } as const;
type Ofis = keyof typeof DURUM;
const KAPALI: Ofis[] = ['yakinda', 'bakim'];
const host = (k: Ofis) => `kps-${k}-${RUN}.e2e.test`;
const O = {} as Record<Ofis, { org: string; ilan: string; slug: string; sunum: string }>;
/** Ofisin yazdığı her metin bu işareti taşır; fiyat ayrıca aranır */
const ISARET = `zq${RUN}`;
const IZ = new RegExp(`${ISARET}|7\\.654\\.321|7654321`, 'i');
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;

function ok<T>(r: { data: T; error: unknown }): NonNullable<T> {
  if (r.error) throw r.error;
  return r.data as NonNullable<T>;
}

async function ofisKur(k: Ofis) {
  const db = service!;
  const simdi = new Date().toISOString();
  const org = ok(await db.from('organizations').insert({ slug: `kps-${k}-${RUN}`, name: `Kapı ${k}`, reference_prefix: await freePrefix(db, 'K'), status: 'active' }).select('id').single()).id as string;
  O[k] = { org, ilan: '', slug: '', sunum: randomBytes(32).toString('base64url') };
  const seo = { title: `Başlık ${ISARET}`, description: `Arama açıklaması ${ISARET}` };
  for (const [tablo, satir] of [
    ['organization_settings', { display_name: `Kapı ${k}`, tagline: `Slogan ${ISARET}`, description: `Tanıtım ${ISARET}`, hero_title: `Karşılama ${ISARET}`, service_area: `Bölge ${ISARET}`, address_city: 'Ankara', address_line: `Adres ${ISARET}`, phone: '+903120000000' }],
    ['subscriptions', { plan_id: 'kurumsal', status: 'active' }],
    ['organization_domains', { hostname: host(k), is_primary: true, verified_at: simdi, status: 'active', activated_at: simdi }],
    ['site_configs', { draft: { seo }, published: { seo }, published_version: 1, site_status: DURUM[k] }],
    ['redirects', { from_path: '/eski', to_path: `/ilan/${ISARET}-hedef`, status_code: 301 }],
  ] as const) {
    const { error } = await db.from(tablo).upsert({ organization_id: org, ...satir });
    if (error) throw new Error(`${tablo}: ${error.message}`);
  }
  const tip = ok(await db.from('property_types').select('id').eq('slug', 'daire').single());
  const ilce = ok(await db.from('districts').select('id, city_id').limit(1).single());
  const ilan = ok(
    await db
      .from('properties')
      .insert({ organization_id: org, title: `Satılık daire ${ISARET}`, description: `Bu test için yazılmış uydurma ilan açıklaması ${ISARET}; gerçek kayıt değildir.`, listing_type: 'sale', property_type_id: tip.id, category: 'konut', city_id: ilce.city_id, district_id: ilce.id, slug: '', reference_no: '', status: 'draft', price: 7654321, currency: 'TRY' })
      .select('id')
      .single(),
  );
  ok(await db.from('media_assets').insert({ organization_id: org, property_id: ilan.id, kind: 'property_photo', status: 'ready', public_base: '/demo/living-room', variant_widths: [320, 640, 960, 1440, 1920], width: 1920, height: 1280, sort_order: 0, is_cover: true }).select('id'));
  O[k].ilan = ilan.id;
  O[k].slug = ok(await db.from('properties').update({ status: 'published', published_at: simdi }).eq('id', ilan.id).select('slug').single()).slug;
  const metin = `Bu test için yazılmış uydurma metin ${ISARET}. `.repeat(15);
  for (const [tablo, satir] of [
    ['region_pages', { slug: 'test-bolgesi', name: `Semt ${ISARET}`, city_id: ilce.city_id, district_id: ilce.id, body: metin, status: 'published' }],
    ['posts', { slug: 'test-yazisi', title: `Yazı ${ISARET}`, excerpt: `Özet ${ISARET}`, body: metin, status: 'published', published_at: simdi }],
  ] as const) ok(await db.from(tablo).insert({ organization_id: org, ...satir }).select('id'));
  ok(await db.from('posts').insert({ organization_id: org, slug: 'ileri-yazi', title: 'İleri tarihli', excerpt: 'Özet', body: metin, status: 'published', published_at: new Date(Date.now() + 86_400_000).toISOString() }).select('id'));
  for (const key of ['about', 'services', 'kvkk', 'privacy', 'cookies', 'terms']) {
    const { error } = await db.from('pages').upsert({ organization_id: org, key, title: `Sayfa ${ISARET}`, body: metin }, { onConflict: 'organization_id,key' });
    if (error) throw new Error(`pages/${key}: ${error.message}`);
  }
  const sunum = ok(await db.from('collections').insert({ organization_id: org, title: `Sunum ${ISARET}`, token: O[k].sunum }).select('id').single());
  ok(await db.from('collection_items').insert({ organization_id: org, collection_id: sunum.id, property_id: ilan.id }).select('property_id'));
}

test.beforeAll(async () => {
  test.setTimeout(90_000);
  for (const k of Object.keys(DURUM) as Ofis[]) await ofisKur(k);
});

test.afterAll(async () => {
  if (!service) return;
  for (const o of Object.values(O)) await service.from('organizations').delete().eq('id', o.org);
});

interface Yanit {
  kod: number;
  metin: string;
  basliklar: Record<string, string | string[] | undefined>;
}
/** Tarayıcı araya girmeden, ofisin alan adıyla ham istek (yönlendirme izlenmez) */
function iste(k: Ofis, yol: string, { headers = {}, govde }: { headers?: Record<string, string>; govde?: string } = {}): Promise<Yanit> {
  return new Promise((coz, hata) => {
    const r = httpRequest({ host: '127.0.0.1', port: Number(PORT), path: yol, method: govde === undefined ? 'GET' : 'POST', headers: { host: `${host(k)}:${PORT}`, ...headers } }, (y) => {
      const parcalar: Buffer[] = [];
      y.on('data', (p: Buffer) => parcalar.push(p));
      y.on('end', () => coz({ kod: y.statusCode ?? 0, metin: Buffer.concat(parcalar).toString('utf8'), basliklar: y.headers }));
    });
    r.on('error', hata);
    r.end(govde);
  });
}

/** Next, geçiş isteğini önce doğrulama parametresi taşıyan aynı adrese (`_rsc`) yönlendirir; yalnız o yönlendirme izlenir */
async function getir(k: Ofis, yol: string, headers: Record<string, string>): Promise<Yanit> {
  const y = await iste(k, yol, { headers });
  const hedef = String(y.basliklar.location ?? '');
  return headers.RSC && y.kod === 307 && hedef.includes('_rsc') ? iste(k, hedef, { headers }) : y;
}

/** İstenen adresin kendisi yanıtta yankılanır (yol parametresi); içerik sızıntısı değildir */
const izVar = (y: Yanit, yol: string) => IZ.test([y.metin, String(y.basliklar.location ?? ''), String(y.basliklar.link ?? '')].join('\n').replaceAll(yol.split('/').at(-1) || '\0', ''));

const sayfalar = (k: Ofis) => [
  '/', '/ilanlar', '/ilanlar?siralama=fiyat-artan', '/satilik', '/konut', `/ilan/${O[k].slug}`, '/bolgeler', '/bolgeler/test-bolgesi', '/blog', '/blog/test-yazisi',
  '/hakkimizda', '/hizmetlerimiz', '/iletisim', '/degerleme', '/favoriler', '/karsilastir', '/kvkk', '/gizlilik-politikasi', '/cerez-politikasi', '/kullanim-kosullari',
  '/s', `/koleksiyon/${O[k].sunum}`, '/eski',
];
const OLMAYAN = ['/ilan/olmayan-ilan', '/blog/olmayan-yazi', '/bolgeler/olmayan-bolge', '/olmayan', '/olmayan/alt/yol'];
const KIPLER: [string, Record<string, string>][] = [
  ['sayfa kaynağı', {}],
  ['geçiş verisi', { RSC: '1' }],
  ['ön yükleme verisi', { RSC: '1', 'Next-Router-Prefetch': '1' }],
];

test('KPS-01 kapalı sitede hiçbir sayfa adresi içerik göndermez', async () => {
  test.setTimeout(180_000);
  // Denetim gerçekten görüyor: aynı içerik yayındaki sitede kaynakta ve geçiş verisinde bulunur
  for (const yol of ['/', '/satilik', `/ilan/${O.acik.slug}`, '/bolgeler/test-bolgesi', '/blog', '/blog/test-yazisi', '/hakkimizda', '/eski'])
    for (const [kip, headers] of KIPLER.slice(0, 2)) expect(izVar(await getir('acik', yol, headers), yol), `açık · ${kip} · ${yol}`).toBe(true);

  for (const k of KAPALI)
    for (const [kip, headers] of KIPLER)
      for (const yol of [...sayfalar(k), ...OLMAYAN]) {
        const y = await getir(k, yol, headers);
        const ad = `${k} · ${kip} · ${yol}`;
        expect.soft(y.kod, ad).toBe(200);
        expect.soft(izVar(y, yol), `${ad}: içerik gönderildi`).toBe(false);
        if (kip !== 'sayfa kaynağı') continue;
        expect.soft(y.metin, ad).toContain(k === 'yakinda' ? 'Sitemiz çok yakında yayında' : 'Sitemiz kısa bir bakımda');
        expect.soft(y.metin, ad).toContain('noindex');
      }
});

test('KPS-02 paylaşım görselleri, site haritası, robots.txt ve manifest', async () => {
  expect((await iste('acik', '/og')).kod).toBe(200);
  expect((await iste('acik', `/ilan/${O.acik.slug}/og`)).kod).toBe(200);
  expect((await iste('acik', '/manifest.webmanifest')).metin).toContain(ISARET);
  for (const k of KAPALI) {
    for (const yol of ['/og', `/ilan/${O[k].slug}/og`]) {
      const y = await iste(k, yol);
      expect.soft(y.kod, `${k} ${yol}`).toBe(404);
      expect.soft(String(y.basliklar['content-type']), `${k} ${yol}`).not.toContain('image');
    }
    for (const yol of ['/sitemap.xml', '/robots.txt', '/manifest.webmanifest']) {
      const y = await iste(k, yol);
      expect.soft(y.kod, `${k} ${yol}`).toBe(200);
      expect.soft(y.metin, `${k} ${yol}`).not.toMatch(IZ);
    }
    expect.soft((await iste(k, '/sitemap.xml')).metin, k).not.toContain('<url>');
  }
});

test('KPS-03 ilan verisi dönen eylemler ve sunum adresi', async ({ page }) => {
  // Kapalı sitede eylemler ilan verisi döndürmez; aynı istek yayındaki sitede döndürür
  const site = `http://${host('acik')}:${PORT}`;
  await page.goto(`${site}/ilan/${O.acik.slug}`);
  await page.evaluate((id) => {
    localStorage.setItem('eg:favorites', JSON.stringify([id]));
    localStorage.setItem('eg:compare', JSON.stringify([id]));
  }, O.acik.ilan);
  for (const yol of ['/favoriler', '/karsilastir']) {
    const istek = page.waitForRequest((r) => r.method() === 'POST' && Boolean(r.headers()['next-action']) && (r.postData() ?? '').includes(O.acik.ilan));
    await page.goto(`${site}${yol}`);
    const r = await istek;
    const gonder = (k: Ofis) =>
      iste(k, yol, { govde: r.postData()!.replaceAll(O.acik.ilan, O[k].ilan), headers: { 'next-action': r.headers()['next-action'], 'content-type': r.headers()['content-type'], accept: 'text/x-component', origin: `http://${host(k)}:${PORT}` } });
    expect((await gonder('acik')).metin, `açık ${yol}`).toMatch(IZ);
    for (const k of KAPALI) expect.soft((await gonder(k)).metin, `${k} ${yol}`).not.toMatch(IZ);
  }
  const sunum = (k: Ofis) => iste(k, '/api/sunum', { govde: JSON.stringify({ action: 'get', token: O[k].sunum }), headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140 Safari/537.36', origin: `http://${host(k)}:${PORT}` } });
  expect((await sunum('acik')).metin).toMatch(IZ);
  for (const k of KAPALI) {
    const y = await sunum(k);
    expect.soft(y.metin, k).not.toMatch(IZ);
    expect.soft(JSON.parse(y.metin), k).toEqual({ status: 'not_found' });
  }
});

test('KPS-04 imzalı önizleme kapalı sitede sayfaları gösterir', async () => {
  const anahtar = process.env.APP_SIGNING_SECRET || serviceKey!;
  for (const k of KAPALI) {
    const yuk = `${O[k].org}.${Math.floor(Date.now() / 1000) + 600}`;
    const belirtec = `${yuk}.${createHmac('sha256', anahtar).update(`eg-site-preview|${yuk}`).digest('base64url')}`;
    const giris = await iste(k, `/api/site-preview?token=${belirtec}&to=/`);
    expect(giris.kod).toBe(307);
    const cookie = [giris.basliklar['set-cookie'] ?? []].flat().map((c) => c.split(';')[0]).join('; ');
    // Her sayfa kendi içeriğiyle gelir (başlık ya da adresteki iz yetmez)
    for (const [yol, icerik] of [
      ['/', '7.654.321'], ['/satilik', '7.654.321'], [`/ilan/${O[k].slug}`, '7.654.321'], ['/bolgeler/test-bolgesi', `uydurma metin ${ISARET}`],
      ['/blog', `Yazı ${ISARET}`], ['/blog/test-yazisi', `uydurma metin ${ISARET}`], ['/hakkimizda', `uydurma metin ${ISARET}`], ['/og', ''],
    ]) {
      const y = await iste(k, yol, { headers: { cookie } });
      expect.soft(y.kod, `${k} ${yol}`).toBe(200);
      expect.soft(y.metin.includes(icerik), `${k} ${yol}: ${icerik}`).toBe(true);
    }
    // İleri tarihli yazı önizlemede de görünmez
    expect.soft((await iste(k, '/blog', { headers: { cookie } })).metin, `${k} ileri tarihli yazı`).not.toContain('İleri tarihli');
    const sunum = await iste(k, '/api/sunum', { govde: JSON.stringify({ action: 'get', token: O[k].sunum }), headers: { cookie, 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140 Safari/537.36', origin: `http://${host(k)}:${PORT}` } });
    expect.soft(sunum.metin, `${k} sunum`).toContain('"status":"ok"');
    // Önizleme yalnız çerezi taşıyana açıktır
    expect((await iste(k, `/ilan/${O[k].slug}`)).metin.replaceAll(O[k].slug, '')).not.toMatch(IZ);
  }
});

test('KPS-05 panel tasarım önizlemesi kapalı sitede ofisin kendi ilanıyla çizilir', async ({ page }) => {
  const db = service!;
  const email = `kps-${RUN}@example.test`;
  const password = `Kapi-${randomBytes(8).toString('hex')}-7c`;
  const yeni = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (!yeni.data.user) throw new Error(yeni.error?.message);
  const uye = yeni.data.user.id;
  try {
    const org = O.yakinda.org;
    ok(await db.from('organization_members').insert({ organization_id: org, user_id: uye, role: 'owner', status: 'active' }).select('user_id'));
    ok(await db.from('organization_design_families').insert({ organization_id: org, family_id: 'klasik-guven' }).select('family_id'));
    await page.goto('/admin/giris');
    await page.getByLabel('E-posta').fill(email);
    await page.getByLabel('Şifre', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Giriş yap' }).click();
    await expect(page).toHaveURL(/\/admin(?!\/giris)/);
    // Panel, kapalı sitenin ayarlarını tam okur (yasal metnin otomatik alanları)
    await page.goto('/admin/icerikler/sayfa/kvkk');
    await expect(page.getByText(`Adres ${ISARET}`).first()).toBeVisible();
    for (const yuzey of ['ana-sayfa', 'ilanlar', 'ilan']) {
      await page.goto(`/site-onizleme/ofis?aile=klasik-guven&s=${yuzey}`);
      await expect(page.locator('[data-preview-family="klasik-guven"]')).toContainText(`Satılık daire ${ISARET}`);
    }
  } finally {
    await db.auth.admin.deleteUser(uye);
  }
});

/** Kapalı ofis için imzalı site önizlemesinin çerezleri */
async function onizlemeCerezi(k: Ofis): Promise<string> {
  const yuk = `${O[k].org}.${Math.floor(Date.now() / 1000) + 600}`;
  const belirtec = `${yuk}.${createHmac('sha256', process.env.APP_SIGNING_SECRET || serviceKey!).update(`eg-site-preview|${yuk}`).digest('base64url')}`;
  const giris = await iste(k, `/api/site-preview?token=${belirtec}&to=/`);
  return [giris.basliklar['set-cookie'] ?? []].flat().map((c) => c.split(';')[0]).join('; ');
}
const kayit = async (k: Ofis) => {
  const say = async (t: string) => (await service!.from(t).select('*', { count: 'exact', head: true }).eq('organization_id', O[k].org)).count;
  return { talep: await say('leads'), musteri: await say('customers'), olay: await say('property_events') };
};

test('KPS-06 formlar ve sayaç kapalı sitede kayıt oluşturmaz', async ({ page }) => {
  test.setTimeout(150_000);
  const site = `http://${host('acik')}:${PORT}`;
  const yakala = async (gonder: () => Promise<void>) => {
    const istek = page.waitForRequest((r) => r.method() === 'POST' && Boolean(r.headers()['next-action']) && (r.postData() ?? '').includes('Deneme Ziyaretçi'));
    await gonder();
    const r = await istek;
    return { govde: r.postData()!, action: r.headers()['next-action'], type: r.headers()['content-type'] };
  };
  // Mesaj formu (en kısa doldurma süresi beklenmez: sayfanın saati ileri alınır)
  await page.clock.install();
  await page.goto(`${site}/iletisim`);
  const mesaj = page.locator('main form').filter({ has: page.getByRole('button', { name: 'Mesajı gönder' }) });
  await mesaj.locator('[name="fullName"]').fill('Deneme Ziyaretçi');
  await mesaj.locator('[name="phone"]').fill('0555 111 22 33');
  await mesaj.locator('[name="message"]').fill('Bilgi almak istiyorum, teşekkürler.');
  await mesaj.locator('[name="kvkk"]').check();
  await page.clock.fastForward(5000);
  const talep = await yakala(() => mesaj.getByRole('button', { name: 'Mesajı gönder' }).click());
  await expect(page.getByText('Mesajınız alındı.').first()).toBeVisible();
  // Arama talebi formu (yalnız # değişirse sayfa yeniden yüklenmez)
  await page.goto('about:blank');
  await page.goto(`${site}/iletisim#arama`);
  const arama = page.locator('form').filter({ has: page.getByRole('list', { name: 'Form adımları' }) });
  await arama.getByRole('radio', { name: 'Satın almak' }).click();
  await arama.getByRole('button', { name: 'Konut' }).click();
  await arama.getByRole('button', { name: 'İleri' }).click();
  await arama.getByLabel('Konum fark etmez').check();
  await arama.getByLabel('Bütçe fark etmez').check();
  await arama.getByLabel('Alan fark etmez').check();
  await arama.getByRole('button', { name: 'İleri' }).click();
  await arama.getByLabel(/^Ad soyad/).fill('Deneme Ziyaretçi');
  await arama.getByLabel(/^Telefon/).fill('0555 111 22 34');
  await arama.getByRole('checkbox').first().check();
  await page.clock.fastForward(5000);
  const aramaTalebi = await yakala(() => arama.getByRole('button', { name: 'Talebi gönder' }).click());
  await expect(page.getByText('Teşekkürler!').first()).toBeVisible();
  expect(await kayit('acik')).toMatchObject({ talep: 2, musteri: 2 });

  const gonder = (k: Ofis, y: typeof talep, cookie = '') => iste(k, '/iletisim', { govde: y.govde, headers: { 'next-action': y.action, 'content-type': y.type, accept: 'text/x-component', origin: `http://${host(k)}:${PORT}`, ...(cookie ? { cookie } : {}) } });
  const sayac = (k: Ofis, cookie = '') => iste(k, '/api/track', { govde: JSON.stringify({ propertyId: O[k].ilan, event: 'phone_click' }), headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 Chrome/140', ...(cookie ? { cookie } : {}) } });
  for (const k of KAPALI) {
    for (const y of [talep, aramaTalebi]) expect.soft((await gonder(k, y)).metin, k).toContain('Bu ofis şu anda çevrimiçi talep kabul etmiyor. Lütfen telefonla ulaşın.');
    expect.soft((await sayac(k)).kod, k).toBe(204);
    expect(await kayit(k), k).toEqual({ talep: 0, musteri: 0, olay: 0 });
  }
  await sayac('acik');
  expect((await kayit('acik')).olay).toBeGreaterThan(0);
  // İmzalı önizleme bugünkü gibi: önizleyen formu deneyebilir
  expect((await gonder('yakinda', talep, await onizlemeCerezi('yakinda'))).metin).toContain('Mesajınız alındı.');
  expect(await kayit('yakinda')).toMatchObject({ talep: 1, musteri: 1 });
});

test('KPS-07 kapalı sitenin herkese açık ayarları', async ({ page }) => {
  const anon = createClient(url!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const oku = async (k: Ofis) => JSON.stringify(ok(await anon.rpc('public_tenant_settings', { p_org: O[k].org })));
  expect(await oku('acik')).toMatch(IZ);
  for (const k of KAPALI) {
    expect.soft((await (await page.goto(`http://${host(k)}:${PORT}/`))!.text()), k).not.toMatch(IZ);
    for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      await page.setViewportSize(size);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(k === 'yakinda' ? 'Sitemiz çok yakında yayında' : 'Sitemiz kısa bir bakımda');
      await expect(page.locator('a[href="tel:+903120000000"]')).toBeVisible();
      await expect(page.locator('form, input, textarea')).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    }
  }
  const uygulandi = !(await oku('yakinda')).includes(ISARET);
  if (!uygulandi && process.env.CI) throw new Error('CI: site_closed_guard geçişi uygulanmamış');
  test.skip(!uygulandi, 'site_closed_guard (bekleyen migration) uygulanmamış');
  for (const k of KAPALI) {
    expect(await oku(k), k).not.toMatch(IZ);
    expect(await oku(k), k).toContain(`Kapı ${k}`);
  }
});
