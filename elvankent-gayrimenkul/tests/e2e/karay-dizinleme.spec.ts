import { expect, test, type APIRequestContext } from '@playwright/test';

/**
 * KARAY ana alan adının dizinlenmesi (gerçek sunucu, gerçek proxy). CI, aynı derlemeyi KARAY_HOSTS=karay.example.test ile
 * ikinci bir portta (E2E_KARAY_BASE_URL) başlatır; ortam SITE_ENV=demo'dur (canlıdaki durum: SITE_ENV≠production).
 * Host başlığı istekte elle verilir. Ayrıntılı host × ortam tablosu birim testindedir (tests/unit/karay-dizinleme.test.mjs).
 * Not: KARAY sayfasının meta/canonical/site haritası derleme anında üretilir; onlar birim testi ve derleme çıktısıyla sınanır.
 */
const BASE = process.env.E2E_KARAY_BASE_URL;
const KARAY = 'karay.example.test';
const NOINDEX = 'noindex, nofollow';

test.describe('KARAY_HOSTS=karay.example.test, SITE_ENV=demo', () => {
  test.skip(!BASE, 'E2E_KARAY_BASE_URL yok (KARAY_HOSTS’lu ikinci sunucu CI’da başlatılır)');
  let api: APIRequestContext;
  test.beforeAll(async ({ playwright }) => {
    api = await playwright.request.newContext({ baseURL: BASE });
  });
  test.afterAll(async () => {
    await api.dispose();
  });
  const get = (host: string, path: string, headers: Record<string, string> = {}) => api.get(path, { headers: { host, ...headers }, maxRedirects: 0 });

  test('KD-01: KARAY alan adında sayfa, robots.txt ve site haritası X-Robots-Tag taşımaz', async () => {
    for (const host of [KARAY, KARAY.toUpperCase()]) {
      for (const path of ['/', '/robots.txt', '/sitemap.xml', '/karay']) {
        const res = await get(host, path);
        expect(res.status(), `${host}${path}`).toBe(200);
        expect(res.headers()['x-robots-tag'], `${host}${path}`).toBeUndefined();
      }
    }
    const home = await (await get(KARAY, '/')).text();
    expect(home).toContain('KARAYS');
  });

  test('KD-02: ofis alan adı ve vercel.app noindex, nofollow kalır (sayfa, robots.txt, site haritası, ilan yolu)', async () => {
    for (const host of ['ofis.example.test', 'ofis1.karayapp.test', 'proje-abc123.vercel.app']) {
      for (const path of ['/', '/robots.txt', '/sitemap.xml', '/ilan/yok']) {
        const res = await get(host, path);
        expect(res.headers()['x-robots-tag'], `${host}${path}`).toBe(NOINDEX);
      }
    }
  });

  test('KD-03: KARAY_HOSTS’a benzeyen ama listede olmayan adlar KARAY sayfasını açmaz, noindex olur', async () => {
    for (const host of [`${KARAY}.evil.test`, `x${KARAY}`, `sub.${KARAY}`, 'karay.example.test.tr']) {
      const res = await get(host, '/');
      expect(res.headers()['x-robots-tag'], host).toBe(NOINDEX);
      expect((await get(host, '/karay')).status(), `${host}/karay`).toBe(404);
    }
  });

  test('KD-04: X-Forwarded-Host ve benzeri başlıklar KARAY istisnasını tetiklemez', async () => {
    const hileler = { 'x-forwarded-host': KARAY, forwarded: `host=${KARAY}`, 'x-original-host': KARAY, 'x-host': KARAY };
    for (const host of ['ofis.example.test', `${KARAY}.evil.test`, 'proje-abc123.vercel.app']) {
      for (const path of ['/', '/robots.txt']) {
        const res = await get(host, path, hileler);
        expect(res.headers()['x-robots-tag'], `${host}${path}`).toBe(NOINDEX);
      }
      expect((await get(host, '/karay', hileler)).status(), `${host}/karay`).toBe(404);
    }
    // Ters yön: Host KARAY ise başka başlık ofise çeviremez
    const res = await get(KARAY, '/', { 'x-forwarded-host': 'ofis.example.test' });
    expect(res.headers()['x-robots-tag']).toBeUndefined();
  });

  test('KD-05: KARAY alan adında kiracı ve panel yüzeyleri açılmaz (yüzey ayrımı bozulmadı)', async () => {
    for (const path of ['/ilan/yok', '/satilik']) expect((await get(KARAY, path)).status(), path).toBe(404);
  });
});
