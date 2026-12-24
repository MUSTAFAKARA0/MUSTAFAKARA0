import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { KONSOL_AYRINTI, KONSOL_OTURUMSUZ, KONSOL_ROTALARI, KURULUM_ROTASI, PANEL_AYRINTI, PANEL_ROTALARI, SITE_ROTALARI } from '../support/dil-rotalari.mjs';
import { ANASAYFA } from '@/i18n/tr/site/anasayfa';
import { KURUMSAL } from '@/i18n/tr/site/kurumsal';
import { MENU } from '@/i18n/tr/site/menu';
import { freePrefix } from '../support/org-prefix.mjs';
import { turkceIzi } from '../support/turkce-izi.mjs';

/**
 * İngilizce ekranda Türkçe kalmasını yakalar: görünen metin, erişilebilir ad, ipucu ve görsel açıklaması taranır
 * (ölçüt: tests/support/turkce-izi.mjs; kaynaktaki metinler: tests/unit/i18n-kalan.test.mjs).
 *
 *  DK-01  tarama gerçekten yakalar: bilerek bırakılan Türkçe metin bulunur, `lang="tr"` ile işaretli metin atlanır
 *  DK-02  ofis paneli: bütün ekranlar (tests/support/dil-rotalari.mjs)
 *  DK-03  ofis sitesi (/en)
 *  DK-04  karays.com (/karay/en)
 *  DK-05  platform konsolu: bütün ekranlar, yeni site sihirbazının adımları ve örnek içerikli önizlemenin kendi şeridi
 *  DK-06  ilk kurulum sihirbazının bütün adımları (palet adları dahil)
 *  DK-07  eşleşmeyen adresin 404'ü: panelde, konsolda ve karays.com/en altında İngilizce, Türkçe adreste Türkçe. Bu sayfa dil anahtarları
 *         kapalı derlemede durağandır ve Türkçe kalır (app/global-not-found.tsx); test derlemenin hangisi olduğunu kendisi okur
 *  DK-08  demo şeridi: Türkçe ve İngilizce sitede, eşleşmeyen adresin 404'ünde ve kayıtsız alan adında sayfanın dilinde ve bir kez
 *
 * İzinli Türkçe: `lang="tr"` işaretli metin (hukuki metin, ofisin Türkçe içeriği), yer adları (veritabanından) ve OFIS_ICERIGI'nde
 * ekranıyla yazılı olan, düğme adına ya da ipucuna karışan site metni; panelin giriş ekranında varsayılan ofisin adı; konsolda ayrıca öteki ofislerin ve kişilerin adları (veritabanından). Testin kendi ofis,
 * kişi ve ilan adları bilerek Türkçe harf ve sözcük taşımaz: bulunan her iz arayüzündür.
 *
 * PANEL_DIL ve KARAY_DIL canlıda kapalıdır; test aynı derlemeyi bu iki anahtarla ayrı bir kapıda açar, sonunda kapatır.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';

test.skip(!url || !serviceKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const HOST = `dk-${RUN}.e2e.test`;
const EMAIL = `dk-${RUN}@example.test`;
const YONETICI = `dk-${RUN}-console@example.test`;
const PASSWORD = `Dk-${randomBytes(6).toString('hex')}-9q`;
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const S = { org: '', user: '', yonetici: '', kok: '', site: '', yerler: [] as string[], girisOfisi: [] as string[], kimlik: {} as Record<string, string> };
let sunucu: ChildProcess | null = null;

test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined, args: [`--host-resolver-rules=MAP *.e2e.test 127.0.0.1`] } });

/** Panelin gösterdiği Türkçe SİTE metni (menü öğesinin adı, ofis yazana kadar görünen varsayılan): yalnız o ekranda izinlidir */
const OFIS_ICERIGI: Record<string, string[]> = {
  '/admin/site/menu': Object.values(MENU.tr),
  // Türkçe sitenin kendiliğinden ürettiği arama sonucu başlığı (ipucu)
  '/admin/seo': [' | Satılık ve kiralık gayrimenkuller'],
  '/admin/ayarlar': [ANASAYFA.tr.heroBaslik, ANASAYFA.tr.heroAciklama],
  '/admin/icerikler/sayfa/[key]': [KURUMSAL.tr['baslik.about'], '{{telefon}}', '{{adres}}'],
};

/** Konsolda aynı durum; plan ekranı ayrıca planın kod değerini (`kurumsal`) yazar */
const KONSOL_ICERIGI: Record<string, string[]> = {
  '/platform/planlar': ['kurumsal'],
  '/platform/siteler/[id]/menu': Object.values(MENU.tr),
};

const bosKapi = () =>
  new Promise<number>((coz, hata) => {
    const s = createServer().on('error', hata);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address() as AddressInfo;
      s.close(() => coz(port));
    });
  });

async function ekle(tablo: string, satir: Record<string, unknown>): Promise<string> {
  const { data, error } = await service!.from(tablo).insert({ organization_id: S.org, ...satir }).select('id').single();
  if (error) throw new Error(`${tablo}: ${error.message}`);
  return data.id;
}

test.beforeAll(async () => {
  test.setTimeout(120_000);
  const org = await service!.from('organizations').insert({ slug: `dk-${RUN}`, name: `Sample Homes ${RUN}`, reference_prefix: await freePrefix(service!, 'K'), status: 'active' }).select('id').single();
  if (org.error) throw org.error;
  S.org = org.data.id;
  const simdi = new Date();
  const yarin = new Date(simdi.getTime() + 86_400_000).toISOString();
  const diller = { header: { languages: ['en'] } };
  for (const [tablo, satir] of [
    ['organization_settings', { display_name: `Sample Homes ${RUN}`, tagline: 'Homes in the capital', address_city: 'Ankara', address_district: 'Etimesgut', phone: '+903120000000', email: EMAIL }],
    ['subscriptions', { plan_id: 'kurumsal', status: 'active' }],
    ['organization_domains', { hostname: HOST, is_primary: true, verified_at: simdi.toISOString(), status: 'active', activated_at: simdi.toISOString() }],
    ['site_configs', { draft: diller, published: diller, published_version: 1 }],
  ] as const) {
    const { error } = await service!.from(tablo).upsert({ organization_id: S.org, ...satir });
    if (error) throw new Error(`${tablo}: ${error.message}`);
  }
  const u = await service!.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'Alex Sample' } });
  if (u.error) throw u.error;
  S.user = u.data.user.id;
  await service!.from('profiles').update({ full_name: 'Alex Sample' }).eq('id', S.user);
  const uye = await service!.from('organization_members').insert({ organization_id: S.org, user_id: S.user, role: 'owner', status: 'active' });
  if (uye.error) throw uye.error;

  const y = await service!.auth.admin.createUser({ email: YONETICI, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'Casey Sample' } });
  if (y.error) throw y.error;
  S.yonetici = y.data.user.id;
  const yetki = await service!.from('profiles').update({ full_name: 'Casey Sample', is_super_admin: true }).eq('id', S.yonetici);
  if (yetki.error) throw yetki.error;

  const tip = (await service!.from('property_types').select('id, category').eq('slug', 'daire').single()).data!;
  const ilce = (await service!.from('districts').select('id, city_id').eq('slug', 'etimesgut').single()).data!;
  const ilan = await ekle('properties', {
    title: 'Sunny sample apartment', description: 'A fictional apartment written for this test. It is not a real property.', property_type_id: tip.id, category: tip.category, listing_type: 'sale', price: 4500000,
    city_id: ilce.city_id, district_id: ilce.id, gross_m2: 120, net_m2: 100, room_count: 3, living_room_count: 1, floor: '2', total_floors: 5, building_age: 0, heating: 'kombi-dogalgaz', dues: 900, status: 'published', published_at: simdi.toISOString(),
  });
  const musteri = await ekle('customers', { full_name: 'Robin Sample', phone: '+905000000001', assigned_to: S.user });
  const talep = await ekle('leads', { customer_id: musteri, assigned_to: S.user, message: 'Hello, may I see it this week?', property_id: ilan });
  await ekle('tasks', { title: 'Call Robin', assigned_to: S.user, customer_id: musteri, due_at: yarin });
  await ekle('appointments', { customer_id: musteri, lead_id: talep, property_id: ilan, scheduled_at: yarin, assigned_to: S.user });
  const secki = await ekle('collections', { title: 'Homes for Robin', customer_id: musteri, token: randomBytes(32).toString('base64url') });
  const kalem = await service!.from('collection_items').insert({ organization_id: S.org, collection_id: secki, property_id: ilan });
  if (kalem.error) throw kalem.error;
  const yazi = await ekle('posts', { slug: 'first-home', title: 'Buying a first home', excerpt: 'A short guide.', body: 'A fictional article written for this test. '.repeat(12), status: 'published', published_at: simdi.toISOString() });
  const bolge = await ekle('region_pages', { slug: 'west-side', name: 'West Side', city_id: ilce.city_id, district_id: ilce.id, body: 'A fictional area guide written for this test. '.repeat(20), status: 'published' });
  S.kimlik = {
    '/admin/ilanlar/[id]': ilan, '/admin/ilanlar/[id]/brosur': ilan, '/admin/musteriler/[id]': musteri, '/admin/talepler/[id]': talep,
    '/admin/koleksiyonlar/[id]': secki, '/admin/icerikler/[id]': yazi, '/admin/icerikler/sayfa/[key]': 'about', '/admin/bolgeler/[id]': bolge,
  };
  // Panelin giriş ekranı varsayılan ofisin adını ve baş harflerini gösterir: ofis verisidir, çevrilmez
  const varsayilan = await service!.from('organizations').select('name, organization_settings(display_name)').eq('is_default', true).maybeSingle();
  if (varsayilan.error) throw varsayilan.error;
  const adlar = [varsayilan.data?.name, ...[varsayilan.data?.organization_settings].flat().map((a) => a?.display_name)].filter((a): a is string => Boolean(a));
  S.girisOfisi = adlar.flatMap((ad) => [ad, ad.split(/\s+/).slice(0, 2).map((s) => s[0]).join('')]);
  // Yer adları çevrilmez
  for (const tablo of ['cities', 'districts']) {
    const { data } = await service!.from(tablo).select('name').limit(2000);
    S.yerler.push(...(data ?? []).map((r) => r.name as string));
  }
  const mahalle = await service!.from('neighborhoods').select('name').eq('district_id', ilce.id).limit(1000);
  S.yerler.push(...(mahalle.data ?? []).map((r) => r.name as string));

  const kapi = await bosKapi();
  S.kok = `http://localhost:${kapi}`;
  S.site = `http://${HOST}:${kapi}`;
  sunucu = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(kapi)], { env: { ...process.env, PANEL_DIL: '1', KARAY_DIL: '1' }, stdio: 'ignore', detached: true });
  await expect.poll(async () => fetch(`${S.kok}/robots.txt`).then((r) => r.status, () => 0), { timeout: 60_000 }).toBeGreaterThan(0);
});

test.afterAll(async () => {
  // Sunucunun alt süreci de aynı grupta; açılamayıp kendiliğinden kapandıysa yalnız kayıtlar silinir
  if (sunucu?.pid && sunucu.exitCode === null) process.kill(-sunucu.pid);
  if (!service) return;
  if (S.org) await service.from('organizations').delete().eq('id', S.org);
  for (const id of [S.user, S.yonetici]) if (id) await service.auth.admin.deleteUser(id);
});

/** Ekrandaki metinler ve erişilebilir adlar, her biri bir satır; `lang="tr"` işaretli bölüm atlanır */
const ekranMetni = (page: Page) =>
  page.evaluate(() => {
    const turkceMi = (e: Element) => e.closest('[lang]')?.getAttribute('lang') === 'tr';
    const gorunur = (e: Element) => e.checkVisibility({ visibilityProperty: true });
    const satirlar: string[] = [document.title];
    const gez = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (gez.nextNode()) {
      const ust = gez.currentNode.parentElement!;
      if (ust.closest('script, style, noscript, template') || turkceMi(ust)) continue;
      if (gorunur(ust.closest('option') ? ust.closest('select, datalist')! : ust)) satirlar.push(gez.currentNode.textContent ?? '');
    }
    for (const e of document.querySelectorAll('[aria-label], [alt], [title], [placeholder]'))
      if (!turkceMi(e) && gorunur(e)) for (const n of ['aria-label', 'alt', 'title', 'placeholder']) satirlar.push(e.getAttribute(n) ?? '');
    return satirlar.map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
  });
const izler = async (page: Page, izinli: string[] = []) => [...new Set((await ekranMetni(page)).map((s) => turkceIzi(s, [...S.yerler, ...izinli])).filter(Boolean))];

async function tara(page: Page, adres: string, izinli?: string[]) {
  const yanit = await page.goto(adres, { waitUntil: 'networkidle' });
  expect(yanit!.status(), adres).toBe(200);
  await expect(page.locator('html'), adres).toHaveAttribute('lang', 'en');
  expect((await ekranMetni(page)).length, `${adres}: ekran boş değil`).toBeGreaterThan(5);
  expect.soft(await izler(page, izinli), adres).toEqual([]);
}

test('DK-01: tarama bilerek bırakılan Türkçeyi bulur, lang="tr" işaretli metni atlar', async ({ page }) => {
  await page.goto(`${S.kok}/karay/en`);
  await page.evaluate(() => document.querySelector('main')!.insertAdjacentHTML('afterbegin', '<p>Kaydet</p><button aria-label="Pencereyi kapat">x</button><p lang="tr">Resmî metin</p><p hidden>Gizli yazı</p>'));
  expect(await izler(page)).toEqual(['Kaydet', 'Pencereyi kapat']);
});

async function ingilizceGiris(page: Page, konsol = false) {
  await page.goto(`${S.kok}/${konsol ? 'platform' : 'admin'}/giris`);
  await page.locator(`[data-${konsol ? 'konsol' : 'panel'}-dil] [value=en]`).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  expect.soft(await izler(page, konsol ? [] : S.girisOfisi), 'giriş').toEqual([]);
  await page.locator('#email').fill(konsol ? YONETICI : EMAIL);
  await page.locator('#password').fill(PASSWORD);
  await page.locator('#password').press('Enter');
  await expect(page).not.toHaveURL(/\/giris/);
}

test('DK-02: ofis paneli', async ({ page }) => {
  test.setTimeout(420_000);
  await ingilizceGiris(page);
  for (const y of PANEL_AYRINTI) expect(S.kimlik[y], `${y}: kayıt yok`).toBeTruthy();
  const adres = (y: string) => S.kok + (S.kimlik[y] ? y.replace(/\[\w+\]/, S.kimlik[y]) : y);
  for (const y of [...PANEL_ROTALARI, ...PANEL_AYRINTI]) await tara(page, adres(y), OFIS_ICERIGI[y]);
  await tara(page, `${adres('/admin/ilanlar/[id]/brosur')}?dil=en`);
});

test('DK-03: ofis sitesi', async ({ page }) => {
  test.setTimeout(180_000);
  const { data } = await service!.from('properties').select('slug').eq('organization_id', S.org).single();
  for (const yol of [...SITE_ROTALARI, `/ilan/${data!.slug}`, '/blog/first-home', '/bolgeler/west-side']) await tara(page, `${S.site}/en${yol === '/' ? '' : yol}`);
});

test('DK-04: karays.com', async ({ page }) => {
  await tara(page, `${S.kok}/karay/en`);
  // Ekrana yaklaşınca yüklenen tema vitrini ve form iletileri
  await page.locator('#temalar').scrollIntoViewIfNeeded();
  await expect(page.getByRole('radiogroup', { name: 'Choose a theme' })).toBeVisible();
  await page.locator('.ky-form button[type=submit]').click();
  await expect(page.locator('.ky-form .ky-alert')).toBeVisible();
  expect(await izler(page)).toEqual([]);
});

test('DK-05: platform konsolu', async ({ page }) => {
  test.setTimeout(300_000);
  // Liste ekranları bütün ofisleri gösterir: öteki ofislerin, kişilerin ve kayıt konularının adları veridir, çevrilmez
  const adlar: string[] = [];
  for (const [tablo, sutunlar] of [['organizations', 'name'], ['organization_settings', 'display_name'], ['profiles', 'full_name'], ['platform_leads', 'full_name, company, city, message'], ['audit_logs', 'actor_label, target_label']] as const) {
    const { data, error } = await service!.from(tablo).select(sutunlar).order(tablo === 'organization_settings' ? 'organization_id' : 'created_at', { ascending: false }).limit(1000);
    if (error) throw new Error(`${tablo}: ${error.message}`);
    adlar.push(...(data as unknown as Record<string, string | null>[]).flatMap((r) => Object.values(r)).filter((x): x is string => !!x && x.length > 1));
  }
  await page.goto(`${S.kok}/platform/giris`);
  await page.locator('[data-konsol-dil] [value=en]').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  for (const y of KONSOL_OTURUMSUZ) await tara(page, S.kok + y);
  await ingilizceGiris(page, true);
  for (const y of KONSOL_ROTALARI) await tara(page, S.kok + y, [...adlar, ...(KONSOL_ICERIGI[y] ?? [])]);
  for (const y of KONSOL_AYRINTI) await tara(page, S.kok + y.replace('[id]', S.org), KONSOL_ICERIGI[y]);

  // Yeni site sihirbazı: site açılmaz, son adımda durur
  await page.goto(`${S.kok}/platform/siteler/yeni`);
  await page.locator('#w-site-name').fill('Sample Console Homes');
  await page.locator('#w-slug').fill(`dk-${RUN}-w`);
  await page.locator('#w-owner-name').fill('Robin Sample');
  await page.locator('#w-owner-email').fill(`dk-${RUN}-owner@example.test`);
  await page.locator('#w-prefix').fill('DKW');
  for (const adim of ['Website type', 'Design family', 'Design options']) {
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByRole('heading', { name: adim })).toBeVisible();
    if (adim !== 'Design options') await page.getByRole('radiogroup', { name: adim }).getByRole('radio').first().click();
    expect.soft(await izler(page), adim).toEqual([]);
  }
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(page.frameLocator('iframe').getByRole('status').first()).toHaveText('Preview · sample content');
  expect.soft(await izler(page), 'önizleme').toEqual([]);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Create website' })).toBeVisible();
  expect.soft(await izler(page), 'özet').toEqual([]);
});

test('DK-06: ilk kurulum sihirbazı', async ({ page }) => {
  test.setTimeout(120_000);
  // Testin kendi ofisi: iki tasarım ailesine izinli ve kurulumu bekliyor
  const aile = await service!.from('organization_design_families').insert(['klasik-guven', 'deniz-kiyisi'].map((family_id) => ({ organization_id: S.org, family_id })));
  if (aile.error) throw aile.error;
  const kurulum = await service!.from('organization_setup').upsert({ organization_id: S.org, state: 'setup_pending', origin: 'onboarding', step: 0, selected_family: null });
  if (kurulum.error) throw kurulum.error;
  try {
    await ingilizceGiris(page);
    await page.goto(S.kok + KURULUM_ROTASI);
    await expect(page).toHaveURL(S.kok + KURULUM_ROTASI);
    for (const adim of ['welcome', 'office', 'design', 'palette', 'preview', 'confirm']) {
      const akis = page.locator(`[data-testid=setup-flow][data-step=${adim}]`);
      await expect(akis).toBeVisible();
      if (adim === 'design') await akis.getByRole('radio').first().click();
      if (adim === 'palette') {
        expect(await akis.locator('[data-palette]').count()).toBeGreaterThan(5);
        await akis.locator('[data-palette=corporate-navy]').click();
      }
      if (adim === 'preview' || adim === 'confirm') await expect(akis).toContainText('Corporate Navy');
      expect.soft(await izler(page), adim).toEqual([]);
      if (adim !== 'confirm') await akis.getByRole('button', { name: 'Continue' }).click();
    }
  } finally {
    await service!.from('organization_setup').delete().eq('organization_id', S.org);
  }
});

test('DK-07: eşleşmeyen adresin 404 sayfası', async ({ page }) => {
  const duragan = '/_not-found' in (JSON.parse(readFileSync('.next/prerender-manifest.json', 'utf8')) as { routes: Record<string, unknown> }).routes;
  const bak = async (adres: string, dil: 'tr' | 'en') => {
    const yanit = await page.goto(S.kok + adres);
    expect(yanit!.status(), adres).toBe(404);
    await expect(page.locator('html'), adres).toHaveAttribute('lang', dil);
    await expect(page.getByRole('heading', { level: 1 }), adres).toHaveText(dil === 'en' ? 'Page not found.' : 'Sayfa bulunamadı.');
    if (dil === 'en') expect(await izler(page), adres).toEqual([]);
  };
  const beklenen = duragan ? 'tr' : 'en';
  await bak('/karay/en/no-such-page', beklenen);
  await bak('/karay/no-such-page', 'tr');
  await ingilizceGiris(page);
  await bak('/admin/no-such-page', beklenen);
  await bak('/karay/no-such-page', 'tr');
  // Dil kişiye bağlıdır: konsola başka bir kişi, temiz oturumla girer
  await page.context().clearCookies();
  await ingilizceGiris(page, true);
  await bak('/platform/no-such-page', beklenen);
  await bak('/platform/siteler/00000000-0000-4000-8000-000000000009', 'en');
  await bak('/karay/no-such-page', 'tr');
});

test('DK-08: demo şeridi sayfanın dilinde ve bir kez', async ({ page }) => {
  const SERIT = {
    tr: 'DEMO ORTAMI · Bu sitedeki ilanlar, kişiler ve bilgiler örnektir; gerçek değildir.',
    en: 'DEMO SITE · The listings, people and details on this site are examples, not real.',
  };
  const { data } = await service!.from('properties').select('slug').eq('organization_id', S.org).single();
  const kayitsiz = S.site.replace(HOST, `dk-yok-${RUN}.e2e.test`);
  for (const [adres, dil, durum] of [
    [`${S.site}/`, 'tr', 200],
    [`${S.site}/en`, 'en', 200],
    [`${S.site}/ilan/${data!.slug}`, 'tr', 200],
    [`${S.site}/en/ilan/${data!.slug}`, 'en', 200],
    [`${S.site}/no-such-page`, 'tr', 404],
    [`${S.site}/en/no-such-page`, 'en', 404],
    [`${S.site}/ilan/no-such-listing`, 'tr', 404],
    [`${S.site}/en/ilan/no-such-listing`, 'en', 404],
    [`${kayitsiz}/`, 'tr', 404],
  ] as const) {
    expect((await page.goto(adres))!.status(), adres).toBe(durum);
    await expect(page.locator('html'), adres).toHaveAttribute('lang', dil);
    await expect(page.locator('.demo-notice'), adres).toHaveCount(1);
    await expect(page.locator('.demo-notice'), adres).toHaveText(SERIT[dil]);
    await expect(page.locator('.demo-notice'), adres).toBeVisible();
  }
});
