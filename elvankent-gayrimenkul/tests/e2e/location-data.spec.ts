import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * KV · Konum verisi (81 il, 973 ilçe, Etimesgut ve Sincan mahalleleri) ekranlarda.
 *
 *  KVE-01  İlan formu: Ankara › Sincan › Törekent seçilir ve kaydedilir; Etimesgut listesi 39 satır
 *  KVE-02  Ofis sitesi: ilan bölge sayfasında (/ankara-sincan-torekent) ve bölge süzgecinde görünür, komşu mahallede görünmez
 *  KVE-03  Talep Radar: Sincan › Törekent talebi doğru satırda; noktası olmayan mahalle (Atakent) sayfayı bozmaz
 *
 * Kendi geçici kiracısını oluşturur ve siler. KV uygulanmamışsa atlanır.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const PORT = new URL(baseURL).port || '80';
const SHOT_DIR = process.env.SHOT_DIR;

test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey || !dbUrl, 'Supabase anahtarları ya da DB_URL tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');
test.skip(!!dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl), 'DB_URL yerel değil');

const RUN = randomBytes(3).toString('hex');
const HOST = `kve-${RUN}.e2e.test`;
const PASSWORD = `Kve-${randomBytes(6).toString('hex')}-7c`;
const EMAIL = `kve-${RUN}@example.test`;
test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined, args: [`--host-resolver-rules=MAP ${HOST} 127.0.0.1`] } });

const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const psql = (sql: string) => execFileSync('psql', [dbUrl!, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' }).trim();
function ok<T>(r: { data: T; error: unknown }): NonNullable<T> {
  if (r.error) throw r.error;
  return r.data as NonNullable<T>;
}
const S: { applied?: boolean; org?: string; user?: string; prop?: string; before?: { enforce_feature_matrix: boolean } } = {};
const hood = (ilce: string, slug: string) =>
  psql(`select c.id, d.id, n.id from public.neighborhoods n join public.districts d on d.id = n.district_id join public.cities c on c.id = d.city_id where c.slug = 'ankara' and d.slug = '${ilce}' and n.slug = '${slug}'`)
    .split('|')
    .map(Number);

test.beforeAll(async () => {
  S.applied = psql("select to_regclass('public.location_data_log') is not null") === 't';
  if (!S.applied) return;
  const db = service!;
  S.before = ok(await db.from('platform_settings').select('enforce_feature_matrix').eq('id', true).single());
  await db.from('platform_settings').update({ enforce_feature_matrix: true }).eq('id', true);
  S.org = ok(await db.from('organizations').insert({ slug: `kve-${RUN}`, name: `Konum ${RUN}`, reference_prefix: await freePrefix(db, 'K'), status: 'active' }).select('id').single()).id as string;
  ok(await db.from('organization_settings').insert({ organization_id: S.org, display_name: `Konum Ofisi ${RUN}`, address_city: 'Ankara' }).select('organization_id'));
  ok(await db.from('subscriptions').insert({ organization_id: S.org, plan_id: 'profesyonel', status: 'active' }).select('id'));
  const now = new Date().toISOString();
  ok(await db.from('organization_domains').insert({ organization_id: S.org, hostname: HOST, is_primary: true, verified_at: now, status: 'active', activated_at: now }).select('id'));
  const u = await db.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'Konum Deneme' } });
  if (u.error) throw u.error;
  S.user = u.data.user.id;
  ok(await db.from('organization_members').insert({ organization_id: S.org, user_id: S.user, role: 'owner', status: 'active' }).select('organization_id'));
  const type = ok(await db.from('property_types').select('id').eq('slug', 'daire').single());
  S.prop = ok(
    await db
      .from('properties')
      .insert({
        organization_id: S.org, title: `Törekent deneme ilanı ${RUN}`, listing_type: 'sale', property_type_id: type.id, category: 'konut', slug: '', reference_no: '', status: 'draft',
        price: 1500000, currency: 'TRY', gross_m2: 100, description: 'Sentetik konum denemesi ilanı açıklaması. '.repeat(4),
      })
      .select('id')
      .single(),
  ).id as string;
  // Radar: 6 müşteri Törekent, 6 müşteri Atakent
  const parts: string[] = [];
  [hood('sincan', 'torekent'), hood('etimesgut', 'atakent')].forEach(([c, d, n], k) => {
    for (let i = 0; i < 6; i++) {
      const cu = randomUUID();
      const cr = randomUUID();
      parts.push(`insert into public.customers (id, organization_id, full_name, phone) values ('${cu}', '${S.org}', 'Deneme Konum ${k}${i}', '0555 66${k}00${10 + i}');
        insert into public.search_criteria (id, organization_id, customer_id, title, listing_type, category, currency, source) values ('${cr}', '${S.org}', '${cu}', 'k', 'sale', 'konut', 'TRY', 'panel');
        insert into public.search_criteria_locations (criteria_id, organization_id, city_id, district_id, neighborhood_id) values ('${cr}', '${S.org}', ${c}, ${d}, ${n});`);
    }
  });
  psql(`begin; set local session_replication_role = replica;\n${parts.join('\n')}\ncommit;`);
});

test.afterAll(async () => {
  if (!service || !S.applied) return;
  if (S.before) await service.from('platform_settings').update(S.before).eq('id', true);
  if (S.org) await service.from('organizations').delete().eq('id', S.org);
  if (S.user) await service.auth.admin.deleteUser(S.user);
});

async function login(page: Page) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(EMAIL);
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/admin\/bugun(\?|$)/);
}
const shot = async (page: Page, name: string) => {
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/${name}.png`, fullPage: true });
};
/** Seçimdeki etiketler (yer tutucu hariç) */
const select = (page: Page, name: 'İl' | 'İlçe' | 'Mahalle') => page.getByRole('combobox', { name: new RegExp(`^${name}(\\s|\\*|$)`) });
const labels = async (page: Page, name: 'İl' | 'İlçe' | 'Mahalle') => (await select(page, name).locator('option').allTextContents()).slice(1);

test('KVE-01 ilan formunda il, ilçe ve mahalle seçilir', async ({ page }) => {
  test.skip(!S.applied, 'KV uygulanmamış');
  await login(page);
  await page.goto(`/admin/ilanlar/${S.prop}?adim=konum`);
  await expect(page.getByRole('heading', { name: 'Harita konumu ve adres' })).toBeVisible();
  expect(await labels(page, 'İl')).toHaveLength(81);
  await select(page, 'İl').selectOption({ label: 'Ankara' });
  expect(await labels(page, 'İlçe')).toHaveLength(25);
  await select(page, 'İlçe').selectOption({ label: 'Etimesgut' });
  await expect.poll(async () => (await labels(page, 'Mahalle')).length).toBe(39);
  const etimesgut = await labels(page, 'Mahalle');
  for (const ad of ['Ahi Mesut', 'Elvan', 'Elvankent', 'Eryaman', 'Göksu', '30 Ağustos']) expect(etimesgut).toContain(ad);
  await select(page, 'İlçe').selectOption({ label: 'Sincan' });
  await expect.poll(async () => (await labels(page, 'Mahalle')).length).toBe(57);
  await select(page, 'Mahalle').selectOption({ label: 'Törekent' });
  const [, d, n] = hood('sincan', 'torekent');
  await expect.poll(() => psql(`select district_id, neighborhood_id from public.properties where id = '${S.prop}'`), { timeout: 15_000 }).toBe(`${d}|${n}`);
  await shot(page, 'kv-ilan-formu');
});

test('KVE-02 ilan sitede kendi mahallesinde listelenir', async ({ page }) => {
  test.skip(!S.applied, 'KV uygulanmamış');
  psql(`begin; set local session_replication_role = replica;
    insert into public.media_assets (organization_id, property_id, kind, status, public_base, variant_widths, width, height, sort_order, is_cover)
      values ('${S.org}', '${S.prop}', 'property_photo', 'ready', '/demo/living-room', '{320,640,960,1440,1920}', 1920, 1280, 0, true); commit;`);
  const p = ok(await service!.from('properties').update({ status: 'published' }).eq('id', S.prop!).select('public_latitude, public_longitude').single());
  expect(p).toBeTruthy();
  const site = `http://${HOST}:${PORT}`;
  const title = `Törekent deneme ilanı ${RUN}`;
  await page.goto(`${site}/ankara-sincan-torekent`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Törekent');
  await expect(page.getByText(title).first()).toBeVisible();
  await shot(page, 'kv-site-bolge');
  await page.goto(`${site}/ankara-sincan-fatih`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Fatih');
  await expect(page.getByText(title)).toHaveCount(0);
  await page.goto(`${site}/satilik?il=ankara&ilce=sincan&mahalle=torekent`);
  await expect(page.getByText(title).first()).toBeVisible();
});

test('KVE-03 Talep Radar mahalleyi doğru ilçede gösterir; noktası olmayan mahalle sorun çıkarmaz', async ({ page }) => {
  test.skip(!S.applied, 'KV uygulanmamış');
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await login(page);
  for (const [ilce, slug, ad] of [['Sincan', 'torekent', 'Törekent'], ['Etimesgut', 'atakent', 'Atakent']]) {
    const [c, d] = hood(ilce.toLowerCase(), slug);
    await page.goto(`/admin/analitik?sekme=talep&il=${c}&ilce=${d}`);
    const row = page.getByRole('table', { name: `${ilce} mahallelerine göre talep` }).getByRole('row', { name: new RegExp(ad) });
    await expect(row).toContainText('6');
    await page.getByRole('heading', { name: 'Talep haritası' }).scrollIntoViewIfNeeded();
    await shot(page, `kv-radar-${slug}`);
  }
  expect(errors).toEqual([]);
});
