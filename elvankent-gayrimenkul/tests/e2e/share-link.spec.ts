import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * Paylaşım / WhatsApp bağlantısı (ilan detayı): adresli ofiste kopyalanan bağlantı ve WhatsApp `href`'i
 * yalnız o ofisin kendi alan adını taşır; başka kiracının adresi görünmez.
 *
 * SHR-02: adressiz ofis (siteAddress = null; birincil olmayan etkin alan adıyla açılan site) — kopyalanan
 * bağlantı ziyaretçinin o anki adresidir, varsayılan kiracının adresi değildir; WhatsApp metninde bağlantı yok.
 * Saf davranış ayrıca tests/unit/listing-share-url.test.mjs ile kilitlidir.
 * Geçici kiracı test sonunda silinir. Yalnızca yerel DB.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';

test.skip(!url || !serviceKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const PORT = new URL(baseURL).port || '80';
const HOST = `shr-${RUN}.e2e.test`;
const SITE = `http://${HOST}:${PORT}`;
const HOST_NP = `shr-np-${RUN}.e2e.test`; // SHR-02: birincil alan adı olmayan (adressiz) ofis
const SITE_NP = `http://${HOST_NP}:${PORT}`;
const WA_PHONE = '05321112233';

test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined, args: [`--host-resolver-rules=MAP ${HOST} 127.0.0.1,MAP ${HOST_NP} 127.0.0.1`, `--unsafely-treat-insecure-origin-as-secure=${SITE},${SITE_NP}`] } });

const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const S: { org?: string; slug?: string } = {};

test.beforeAll(async () => {
  const org = await service!.from('organizations').insert({ slug: `shr-${RUN}`, name: `Paylaşım ${RUN}`, reference_prefix: await freePrefix(service!, 'P'), status: 'active' }).select('id').single();
  if (org.error) throw org.error;
  S.org = org.data.id;
  await service!.from('organization_settings').insert({ organization_id: S.org, display_name: `Paylaşım ${RUN}`, address_city: 'Ankara', phone: WA_PHONE, whatsapp: WA_PHONE });
  await service!.from('subscriptions').insert({ organization_id: S.org, plan_id: 'kurumsal', status: 'active' });
  await service!.from('organization_domains').insert({ organization_id: S.org, hostname: HOST, is_primary: true, verified_at: new Date().toISOString(), status: 'active', activated_at: new Date().toISOString() });
  const type = await service!.from('property_types').select('id').eq('slug', 'daire').single();
  const district = await service!.from('districts').select('id, city_id').limit(1).single();
  const prop = await service!.from('properties').insert({ organization_id: S.org, title: `Paylaşım ilanı ${RUN}`, listing_type: 'sale', property_type_id: type.data!.id, category: 'konut', city_id: district.data!.city_id, district_id: district.data!.id, slug: '', reference_no: '', status: 'draft', price: 1500000, currency: 'TRY', description: 'Paylaşım bağlantısı testi için sentetik ilan açıklaması.' }).select('id').single();
  if (prop.error) throw prop.error;
  // Yayın kontrol listesi (publish_checklist) açıklama ve en az bir hazır fotoğraf ister.
  const media = await service!.from('media_assets').insert({ organization_id: S.org, property_id: prop.data.id, kind: 'property_photo', status: 'ready', public_base: '/demo/living-room', variant_widths: [320, 640, 960, 1440, 1920], width: 1920, height: 1280, sort_order: 0, is_cover: true });
  if (media.error) throw media.error;
  const pub = await service!.from('properties').update({ status: 'published' }).eq('id', prop.data.id).select('slug').single();
  if (pub.error) throw pub.error;
  S.slug = pub.data.slug;
});

test.afterAll(async () => {
  if (service && S.org) await service.from('organizations').delete().eq('id', S.org);
});

test('SHR-01 adresli ofis: kopyalanan bağlantı ve WhatsApp href yalnız o ofisin alan adını taşır', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: SITE });
  await page.goto(`${SITE}/ilan/${S.slug}`);
  await page.getByRole('button', { name: 'İlan bağlantısını kopyala' }).first().click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(`https://${HOST}/ilan/${S.slug}`);

  const wa = page.locator('a[href^="https://wa.me/"]').first();
  const text = new URL((await wa.getAttribute('href'))!).searchParams.get('text')!;
  expect(text).toContain(`https://${HOST}/ilan/${S.slug}`);
  expect(text.match(/https?:\/\/\S+/g)).toEqual([`https://${HOST}/ilan/${S.slug}`]);
});

/**
 * SHR-02 adressiz ofis: birincil alan adı YOK, yalnız birincil olmayan aktif bir alan adı var
 * (public_tenant host'u çözer; loadTenant primaryDomain'i boş bırakır → ownAddress=false, siteAddress=null).
 * Bu durumda tenant.baseUrl başka bir siteye (NEXT_PUBLIC_SITE_URL, E2E'de localhost:3000) düşer.
 * Beklenen: kopyalanan bağlantı ziyaretçinin bulunduğu adres (window.location.origin + /ilan/slug),
 * WhatsApp mesajında hiç bağlantı yok; başka sitenin adresi hiçbir yerde yok.
 * Satır service_role ile doğrudan eklenir (RPC yolu ilk aktif alan adını birincil yapar).
 */
const N: { org?: string; slug?: string; name?: string } = {};

test.describe('SHR-02 adressiz ofis', () => {
  // Kök alan adı tanımlıyken her ofis adres alır; adressiz durum üretilemez. CI'da bu sessizce atlanmasın.
  if (process.env.CI && process.env.PLATFORM_ROOT_DOMAIN) throw new Error('SHR-02: CI ortamında PLATFORM_ROOT_DOMAIN tanımlı; adressiz kiracı testi koşamaz');
  test.skip(Boolean(process.env.PLATFORM_ROOT_DOMAIN), 'Kök alan adı tanımlıyken adressiz durum üretilemez');

  test.beforeAll(async () => {
    N.name = `Adressiz ${RUN}`;
    const org = await service!.from('organizations').insert({ slug: `shr-np-${RUN}`, name: N.name, reference_prefix: await freePrefix(service!, 'N'), status: 'active' }).select('id').single();
    if (org.error) throw org.error;
    N.org = org.data.id;
    await service!.from('organization_settings').insert({ organization_id: N.org, display_name: N.name, address_city: 'Ankara', phone: WA_PHONE, whatsapp: WA_PHONE });
    await service!.from('subscriptions').insert({ organization_id: N.org, plan_id: 'kurumsal', status: 'active' });
    const now = new Date().toISOString();
    const dom = await service!.from('organization_domains').insert({ organization_id: N.org, hostname: HOST_NP, is_primary: false, verified_at: now, status: 'active', activated_at: now });
    if (dom.error) throw dom.error;
    const type = await service!.from('property_types').select('id').eq('slug', 'daire').single();
    const district = await service!.from('districts').select('id, city_id').limit(1).single();
    const prop = await service!.from('properties').insert({ organization_id: N.org, title: `Adressiz ilan ${RUN}`, listing_type: 'sale', property_type_id: type.data!.id, category: 'konut', city_id: district.data!.city_id, district_id: district.data!.id, slug: '', reference_no: '', status: 'draft', price: 1500000, currency: 'TRY', description: 'Adressiz ofis paylaşım testi için sentetik ilan açıklaması.' }).select('id').single();
    if (prop.error) throw prop.error;
    const media = await service!.from('media_assets').insert({ organization_id: N.org, property_id: prop.data.id, kind: 'property_photo', status: 'ready', public_base: '/demo/living-room', variant_widths: [320, 640, 960, 1440, 1920], width: 1920, height: 1280, sort_order: 0, is_cover: true });
    if (media.error) throw media.error;
    const pub = await service!.from('properties').update({ status: 'published' }).eq('id', prop.data.id).select('slug').single();
    if (pub.error) throw pub.error;
    N.slug = pub.data.slug;
    // Ön koşul: birincil alan adı gerçekten yok (tetikleyici otomatik birincil yapmadı).
    const prim = await service!.from('organization_domains').select('id').eq('organization_id', N.org).eq('is_primary', true);
    expect(prim.data ?? []).toHaveLength(0);
  });

  test.afterAll(async () => {
    if (service && N.org) await service.from('organizations').delete().eq('id', N.org);
  });

  test('SHR-02 kopyalanan bağlantı ziyaretçinin adresi; WhatsApp mesajında bağlantı yok; başka sitenin adresi sızmaz', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: SITE_NP });
    const res = await page.goto(`${SITE_NP}/ilan/${N.slug}`);
    expect(res?.status()).toBe(200);
    await expect(page.getByText(`Adressiz ilan ${RUN}`).first()).toBeVisible();

    await page.getByRole('button', { name: 'İlan bağlantısını kopyala' }).first().click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(`${SITE_NP}/ilan/${N.slug}`);
    const copied = await page.evaluate(() => navigator.clipboard.readText());

    const other = new URL(baseURL).host; // başka sitenin (varsayılan) adresi
    const wa = page.locator('a[href^="https://wa.me/"]').first();
    const text = new URL((await wa.getAttribute('href'))!).searchParams.get('text')!;
    expect(text).toContain('ilanı hakkında bilgi almak istiyorum');
    expect(text).not.toMatch(/https?:\/\//);
    expect(copied).not.toContain(other);
    expect(text).not.toContain(other);
  });
});
