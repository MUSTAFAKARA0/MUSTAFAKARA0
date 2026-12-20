import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test } from '@playwright/test';

/**
 * İlan açıklaması yatay taşma regresyonu (canlı /ilan/isid: 390 px'te belge 854 px'e çıkıyordu).
 *
 *  LD-01  Boşluksuz 104 karakterlik sözcük, uzun bağlantı ve normal metin içeren üç ilan
 *         320 / 390 / 768 / 1440 px'te: belge genişliği görünümü aşmaz, açıklama görünür ve
 *         metni eksiksizdir, sayfada JavaScript hatası (ör. React #418) oluşmaz.
 *  LD-02  Normal metnin satır kırılımı düzeltmeden etkilenmez (overflow-wrap:normal ile aynı yükseklik).
 *
 * Geçici ilanlar varsayılan kiracıdaki yayımlanmış bir ilandan kopyalanır ve test sonunda silinir.
 * Yalnızca yerel DB.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';

test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');
// Servis anahtarıyla ilan yazılır: yalnız yerel Supabase'e (canlı veriye asla)
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(url ?? ''), 'Yalnızca yerel Supabase ile çalışır');

const RUN = randomBytes(3).toString('hex');
const WIDTHS = [320, 390, 768, 1440];
const LONG_WORD = 'Jsjdksklclslflslcldogoksnsjkdkdksmckkskckekgkdkfkkskskfkskckdkkvksofosogıskvodokfodkfkekgıeıgıeıoeıfırıe';
const SCENARIOS = {
  sozcuk: LONG_WORD,
  baglanti: `Ayrıntılar için: https://ofis-ornek-gayrimenkul.example.test/ilanlar/satilik/ankara-etimesgut-elvankent-mahallesi-site-ici-uc-arti-bir-daire-${RUN}?kaynak=e2e&kampanya=uzun-baglanti`,
  normal:
    'Site içinde, güney cepheli ve bakımlı daire. Toplu taşımaya, okullara ve alışveriş merkezine yürüme mesafesinde.\nAsansör, kapalı otopark ve oyun alanı mevcuttur.',
} as const;
type Key = keyof typeof SCENARIOS;

const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
// Veritabanında üretilen (yazılamaz) sütunlar
const GENERATED = ['rooms_label', 'floor_position'];
const created: string[] = [];
const slugs = {} as Record<Key, string>;

test.beforeAll(async () => {
  const org = await service!.from('organizations').select('id').eq('is_default', true).single();
  expect(org.error).toBeNull();
  const src = await service!
    .from('properties')
    .select('*')
    .eq('organization_id', org.data!.id)
    .eq('status', 'published')
    .is('deleted_at', null)
    .limit(1)
    .single();
  expect(src.error, 'kopyalanacak yayımlanmış ilan yok').toBeNull();
  const base: Record<string, unknown> = { ...src.data };
  for (const c of ['id', ...GENERATED]) delete base[c];
  for (const [i, key] of (Object.keys(SCENARIOS) as Key[]).entries()) {
    const slug = `e2e-aciklama-${key}-${RUN}`;
    const row = {
      ...base,
      slug,
      title: `Açıklama taşma testi ${key} ${RUN}`,
      description: SCENARIOS[key],
      reference_no: `LD${RUN.toUpperCase()}${i}`,
      seo_title: null,
      seo_description: null,
      is_demo: false,
      published_at: new Date().toISOString(),
    };
    const ins = await service!.from('properties').insert(row).select('id').single();
    expect(ins.error).toBeNull();
    created.push(ins.data!.id);
    slugs[key] = slug;
  }
});

test.afterAll(async () => {
  if (!service || created.length === 0) return;
  await service.from('properties').delete().in('id', created);
});

test('LD-01: uzun sözcük, uzun bağlantı ve normal metin dört genişlikte taşmaz; hata yok', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Genişlikler bu testte tek tek ayarlanır');
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const problems: string[] = [];
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    for (const key of Object.keys(SCENARIOS) as Key[]) {
      const res = await page.goto(`/ilan/${slugs[key]}`, { waitUntil: 'load' });
      expect(res?.status()).toBe(200);
      // Tüm ilan detayı desenlerinde açıklama kutusu tektir (varsayılan, immersive, information-first, map-first)
      const desc = page.locator('.listing-description');
      await expect(desc).toBeVisible();
      expect(await desc.textContent()).toBe(SCENARIOS[key]);
      const m = await page.evaluate(() => {
        const doc = document.documentElement;
        const el = document.querySelector('.listing-description') as HTMLElement;
        return { sw: doc.scrollWidth, cw: doc.clientWidth, elSw: el.scrollWidth, elCw: el.clientWidth };
      });
      if (m.sw > m.cw) problems.push(`${key} @${width}px: belge ${m.sw} > ${m.cw}`);
      if (m.elSw > m.elCw + 1) problems.push(`${key} @${width}px: açıklama ${m.elSw} > ${m.elCw}`);
    }
  }
  expect(problems).toEqual([]);
  expect(errors).toEqual([]);
});

test('LD-02: normal metnin satır kırılımı değişmez', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Genişlik bu testte ayarlanır');
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/ilan/${slugs.normal}`, { waitUntil: 'load' });
    const h = await page.evaluate(() => {
      const el = document.querySelector('.listing-description') as HTMLElement;
      const withFix = el.getBoundingClientRect().height;
      el.style.overflowWrap = 'normal';
      const without = el.getBoundingClientRect().height;
      return { withFix, without };
    });
    expect(h.withFix).toBe(h.without);
  }
});
