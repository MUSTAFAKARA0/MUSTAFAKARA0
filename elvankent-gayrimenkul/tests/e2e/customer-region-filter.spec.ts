import { execFile } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * Müşteri listesi · bölge süzgeci (il / ilçe / mahalle; etkin arama kriterine göre).
 *
 *  RGU-01  İl seçimi listeyi daraltır; ilçe ve mahalle seçimi daha da daraltır; "Bölge: …" çipi ve URL (il / ilce / mahalle)
 *  RGU-02  Çipteki kaldır düğmesi süzgeci temizler (diğer süzgeçler korunur); eşleşmeyen bölgede boş durum metni
 *  RGU-03  Mobil (390 px): süzgeç alanı ve çip taşmasız
 *  RGU-04  Çipteki kaldır bağlantısının dokunma hedefi en az 44 × 44 px (görünür düğme küçük kalır)
 *  RGU-05  Arşivlenmiş müşteri (etkin kriterli) bölge süzgecinde varsayılan olarak görünmez; Arşiv görünümünde görünür
 *  RGU-06  Müşteri okuma izni olmayan rol (editör) URL'den bölge süzgeci gönderse de hiçbir müşteri görmez (yetkisiz sayfası)
 *  RGU-07  Sayfalama: bölge süzgecinde 2. sayfa il / ilce parametrelerini ve çipi korur
 *
 * Kendi geçici kiracısını oluşturur ve siler. Kriterler psql ile kurulur (DB_URL). SC uygulanmamışsa atlanır.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const SHOT_DIR = process.env.SHOT_DIR;

test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey || !dbUrl, 'Supabase anahtarları ya da DB_URL tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');
test.skip(Boolean(dbUrl) && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl!), 'DB_URL yerel değil');

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Rgu-${randomBytes(6).toString('hex')}-7c`;
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const execFileP = promisify(execFile);
const psqlSql = async (sql: string) => {
  const child = execFileP('psql', [dbUrl!, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1']);
  child.child.stdin!.end(`${sql}\n`);
  return (await child).stdout.trim();
};

const S: {
  available?: boolean;
  org?: string;
  user?: { id: string; email: string };
  editor?: { id: string; email: string };
  ids: Record<string, string>;
  tax?: { city: number; cityName: string; d1: number; d1Name: string; d2: number; d2Name: string; dEmpty: number; dEmptyName: string; nb: number; nbName: string };
} = { ids: {} };

test.beforeAll(async () => {
  const probe = await service!.from('search_criteria_locations').select('id').limit(1);
  S.available = !probe.error;
  if (!S.available) return;
  // Sabit yerler: sırasız "ilk mahalle" tam Türkiye listesinde her koşuda başka ile düşer. dEmpty hiçbir kriterde yok
  const city = (await service!.from('cities').select('id, name').eq('slug', 'ankara').single()).data!;
  const districts = (await service!.from('districts').select('id, name, slug').eq('city_id', city.id).in('slug', ['etimesgut', 'sincan', 'cankaya'])).data!;
  const [d1, d2, dEmpty] = ['etimesgut', 'sincan', 'cankaya'].map((slug) => districts.find((d) => d.slug === slug)!);
  const nb = (await service!.from('neighborhoods').select('id, name').eq('district_id', d1.id).eq('slug', 'eryaman').single()).data!;
  S.tax = {
    city: city.id,
    cityName: city.name,
    d1: d1.id,
    d1Name: d1.name,
    d2: d2.id,
    d2Name: d2.name,
    dEmpty: dEmpty.id,
    dEmptyName: dEmpty.name,
    nb: nb.id,
    nbName: nb.name,
  };

  const org = await service!
    .from('organizations')
    .insert({ slug: `rgu-${RUN}`, name: `Bölge ${RUN}`, reference_prefix: await freePrefix(service!, 'G'), status: 'active' })
    .select('id')
    .single();
  if (org.error) throw org.error;
  S.org = org.data.id;
  await service!.from('organization_settings').insert({ organization_id: S.org, display_name: `Bölge Ofisi ${RUN}` });
  const sub = await service!.from('subscriptions').insert({ organization_id: S.org, plan_id: 'profesyonel', status: 'active' });
  if (sub.error) throw sub.error;
  const email = `rgu-${RUN}-owner@example.test`;
  const u = await service!.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'Deneme Bölge Sahip' } });
  if (u.error) throw u.error;
  S.user = { id: u.data.user.id, email };
  const m = await service!.from('organization_members').insert({ organization_id: S.org, user_id: S.user.id, role: 'owner', status: 'active' });
  if (m.error) throw m.error;

  const names: Record<string, string> = {
    mahalle: 'Deneme Mahalle Alıcı',
    ilce: 'Deneme İlçe Alıcı',
    diger: 'Deneme Diğer İlçe Alıcı',
    pasif: 'Deneme Pasif Alıcı',
    farketmez: 'Deneme Fark Etmez Alıcı',
  };
  for (const [key, full_name] of Object.entries(names)) {
    const c = await service!
      .from('customers')
      .insert({ organization_id: S.org, full_name, email: `rgu-${RUN}-${key}@example.test` })
      .select('id')
      .single();
    if (c.error) throw c.error;
    S.ids[key] = c.data.id;
  }
  const t = S.tax;
  const crit = (key: string, status: string, locAny: boolean, loc: [number, number | null, number | null] | null) => {
    const id = randomUUID();
    return `insert into public.search_criteria (id, organization_id, customer_id, listing_type, location_any, status)
        values ('${id}', '${S.org}', '${S.ids[key]}', 'sale', ${locAny}, '${status}');
      ${loc ? `insert into public.search_criteria_locations (criteria_id, organization_id, city_id, district_id, neighborhood_id) values ('${id}', '${S.org}', ${loc[0]}, ${loc[1] ?? 'null'}, ${loc[2] ?? 'null'});` : ''}`;
  };
  await psqlSql(`begin; set local session_replication_role = replica;
    ${crit('mahalle', 'active', false, [t.city, t.d1, t.nb])}
    ${crit('ilce', 'active', false, [t.city, t.d1, null])}
    ${crit('diger', 'active', false, [t.city, t.d2, null])}
    ${crit('pasif', 'on_hold', false, [t.city, t.d1, null])}
    ${crit('farketmez', 'active', true, null)}
    commit;`);
});

test.afterAll(async () => {
  if (!service) return;
  if (S.org) await service.from('organizations').delete().eq('id', S.org);
  if (S.user) await service.auth.admin.deleteUser(S.user.id);
  if (S.editor) await service.auth.admin.deleteUser(S.editor.id);
});

async function login(page: Page, who: { email: string } = S.user!) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(who.email);
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).not.toHaveURL(/\/giris/);
}

/** Yazarak aranan seçim kutusu (ui/search-select): yaz, listeden dokun */
async function pick(page: Page, box: Locator, text: string, option: string | RegExp = text) {
  await box.click();
  await box.fill(text);
  await page.getByRole('option', typeof option === 'string' ? { name: option, exact: true } : { name: option }).click();
  await expect(page.getByRole('listbox')).toHaveCount(0);
}

async function shot(page: Page, name: string) {
  if (!SHOT_DIR) return;
  await page.screenshot({ path: `${SHOT_DIR}/${test.info().project.name}-${name}.png`, fullPage: true });
}

const customerLinks = (page: Page) => page.locator('a[href^="/admin/musteriler/"]').filter({ hasText: 'Alıcı' });

test('RGU-01 il → ilçe → mahalle süzgeci listeyi daraltır', async ({ page }) => {
  test.skip(!S.available, 'SC uygulanmamış');
  const t = S.tax!;
  await login(page);
  await page.goto('/admin/musteriler');
  await expect(customerLinks(page)).toHaveCount(5);
  await expect(page.getByRole('combobox', { name: 'İlçe' })).toBeDisabled();

  await pick(page, page.getByRole('combobox', { name: 'İl', exact: true }), t.cityName);
  // İlçe, il seçilir seçilmez açılır ("Uygula" beklemez)
  await expect(page.getByRole('combobox', { name: 'İlçe' })).toBeEnabled();
  await page.getByRole('button', { name: 'Uygula' }).click();
  await expect(page).toHaveURL(new RegExp(`[?&]il=${t.city}(&|$)`));
  await expect(page.getByText(`Bölge: ${t.cityName}`, { exact: true })).toBeVisible();
  await expect(customerLinks(page)).toHaveCount(3);
  await expect(page.getByText('Deneme Pasif Alıcı')).toHaveCount(0);
  await expect(page.getByText('Deneme Fark Etmez Alıcı')).toHaveCount(0);
  await expect(page.getByText(/“Konum fark etmez” kriterleri dahil değildir/)).toBeVisible();

  await pick(page, page.getByRole('combobox', { name: 'İlçe' }), t.d1Name);
  await page.getByRole('button', { name: 'Uygula' }).click();
  await expect(page).toHaveURL(new RegExp(`ilce=${t.d1}`));
  await expect(page.getByText(`Bölge: ${t.cityName} / ${t.d1Name}`, { exact: true })).toBeVisible();
  await expect(customerLinks(page)).toHaveCount(2);
  await expect(page.getByText('Deneme Diğer İlçe Alıcı')).toHaveCount(0);
  await shot(page, 'rgu-ilce');

  await pick(page, page.getByRole('combobox', { name: 'Mahalle' }), `${t.nbName} Mah.`, t.nbName);
  await page.getByRole('button', { name: 'Uygula' }).click();
  await expect(page).toHaveURL(new RegExp(`mahalle=${t.nb}`));
  await expect(customerLinks(page)).toHaveCount(1);
  await expect(customerLinks(page).first()).toContainText('Deneme Mahalle Alıcı');
});

test('RGU-02 çip kaldırma süzgeci temizler; boş durum', async ({ page }) => {
  test.skip(!S.available, 'SC uygulanmamış');
  const t = S.tax!;
  await login(page);
  await page.goto(`/admin/musteriler?asama=prospect&il=${t.city}&ilce=${t.d1}`);
  await expect(customerLinks(page)).toHaveCount(2);
  await page.getByRole('link', { name: 'Bölge filtresini kaldır' }).click();
  await expect(page).toHaveURL(/\/admin\/musteriler\?asama=prospect$/);
  await expect(page.getByTestId('region-filter')).toHaveCount(0);
  await expect(customerLinks(page)).toHaveCount(5);

  // Aynı ilin, hiçbir etkin kriterde geçmeyen ilçesi → boş durum
  await page.goto(`/admin/musteriler?il=${t.city}&ilce=${t.dEmpty}`);
  await expect(page.getByText('Bu bölgede müşteri yok', { exact: true })).toBeVisible();
  await expect(page.getByText(/Seçilen bölgede etkin arama kriteri olan müşteri bulunamadı/)).toBeVisible();
  await shot(page, 'rgu-bos');

  // Geçersiz kimlik yok sayılır (süzgeç yok)
  await page.goto('/admin/musteriler?il=abc&ilce=1');
  await expect(page.getByTestId('region-filter')).toHaveCount(0);
  await expect(customerLinks(page)).toHaveCount(5);
});

test('RGU-03 mobil 390 px: taşma yok', async ({ page }) => {
  test.skip(!S.available, 'SC uygulanmamış');
  const t = S.tax!;
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.goto(`/admin/musteriler?il=${t.city}&ilce=${t.d1}&mahalle=${t.nb}`);
  await expect(page.getByTestId('region-filter')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const chip = await page.getByTestId('region-filter').boundingBox();
  expect(chip!.x + chip!.width).toBeLessThanOrEqual(390);
  await shot(page, 'rgu-mobil');
});

/** Etkin kriterli müşteriler (konum: il + ilçe) — psql ile, tetikleyiciler kapalı */
async function addCustomers(prefix: string, count: number, district: number, archived = false) {
  const rows = Array.from({ length: count }, (_, i) => ({
    organization_id: S.org!,
    full_name: `${prefix} ${String(i + 1).padStart(2, '0')} Alıcı`,
    email: `rgu-${RUN}-${prefix.toLowerCase().replace(/[^a-z]/g, '')}-${i}@example.test`,
    ...(archived ? { archived_at: new Date().toISOString() } : {}),
  }));
  const c = await service!.from('customers').insert(rows).select('id');
  if (c.error) throw c.error;
  const t = S.tax!;
  const sql = c.data
    .map((row) => {
      const id = randomUUID();
      return `insert into public.search_criteria (id, organization_id, customer_id, listing_type, location_any, status) values ('${id}', '${S.org}', '${row.id}', 'sale', false, 'active');
        insert into public.search_criteria_locations (criteria_id, organization_id, city_id, district_id) values ('${id}', '${S.org}', ${t.city}, ${district});`;
    })
    .join('\n');
  await psqlSql(`begin; set local session_replication_role = replica; ${sql} commit;`);
}

test('RGU-04 kaldır bağlantısının dokunma hedefi en az 44 px', async ({ page }) => {
  test.skip(!S.available, 'SC uygulanmamış');
  const t = S.tax!;
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.goto(`/admin/musteriler?il=${t.city}&ilce=${t.d1}`);
  const link = page.getByRole('link', { name: 'Bölge filtresini kaldır' });
  await expect(link).toBeVisible();
  // Gerçek isabet testi: merkezden ±21,5 px'teki noktalar (44 px kare içi) yine bu bağlantıya düşmeli
  const misses = await link.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const out: string[] = [];
    for (const [dx, dy] of [
      [-21.5, 0],
      [21.5, 0],
      [0, -21.5],
      [0, 21.5],
      [-21.5, -21.5],
      [21.5, 21.5],
      [-21.5, 21.5],
      [21.5, -21.5],
    ]) {
      const hit = document.elementFromPoint(cx + dx, cy + dy);
      if (!hit || hit.closest('a') !== el) out.push(`${dx},${dy}`);
    }
    return out;
  });
  expect(misses, 'dokunma hedefi 44 × 44 px altında').toEqual([]);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('RGU-05 arşivli müşteri bölge süzgecinde varsayılan olarak görünmez', async ({ page }) => {
  test.skip(!S.available, 'SC uygulanmamış');
  const t = S.tax!;
  await addCustomers('Deneme Arşivli', 1, t.d1, true);
  await login(page);
  await page.goto(`/admin/musteriler?il=${t.city}&ilce=${t.d1}`);
  await expect(customerLinks(page)).toHaveCount(2);
  await expect(page.getByText('Deneme Arşivli 01 Alıcı')).toHaveCount(0);
  // Liste varsayılanıyla aynı: süzgeçsiz listede de görünmez
  await page.goto('/admin/musteriler');
  await expect(page.getByText('Deneme Arşivli 01 Alıcı')).toHaveCount(0);
  // Arşiv görünümünde bölge süzgeciyle görünür
  await page.goto(`/admin/musteriler?arsiv=1&il=${t.city}&ilce=${t.d1}`);
  await expect(customerLinks(page)).toHaveCount(1);
  await expect(customerLinks(page).first()).toContainText('Deneme Arşivli 01 Alıcı');
});

test('RGU-06 müşteri okuma izni olmayan rol URL süzgeciyle hiçbir müşteri görmez', async ({ page }) => {
  test.skip(!S.available, 'SC uygulanmamış');
  const t = S.tax!;
  const email = `rgu-${RUN}-editor@example.test`;
  const u = await service!.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'Deneme Bölge Editör' } });
  if (u.error) throw u.error;
  S.editor = { id: u.data.user.id, email };
  const m = await service!.from('organization_members').insert({ organization_id: S.org, user_id: S.editor.id, role: 'editor', status: 'active' });
  if (m.error) throw m.error;
  await login(page, S.editor);
  await page.goto(`/admin/musteriler?il=${t.city}&ilce=${t.d1}&mahalle=${t.nb}`);
  await expect(page).toHaveURL(/\/admin\/yetkisiz/);
  await expect(page.getByTestId('region-filter')).toHaveCount(0);
  await expect(page.getByText(/Deneme .* Alıcı/)).toHaveCount(0);
});

test('RGU-07 sayfalama bölge parametrelerini korur', async ({ page }) => {
  test.skip(!S.available, 'SC uygulanmamış');
  const t = S.tax!;
  // Hiçbir başka kriterde geçmeyen ilçe: 26 müşteri → 25 + 1
  await addCustomers('Deneme Sayfa', 26, t.dEmpty);
  await login(page);
  await page.goto(`/admin/musteriler?il=${t.city}&ilce=${t.dEmpty}`);
  await expect(customerLinks(page)).toHaveCount(25);
  await page.getByRole('link', { name: 'Sayfa 2', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`[?&]sayfa=2(&|$)`));
  const u = new URL(page.url());
  expect(u.searchParams.get('il')).toBe(String(t.city));
  expect(u.searchParams.get('ilce')).toBe(String(t.dEmpty));
  await expect(page.getByText(`Bölge: ${t.cityName} / ${t.dEmptyName}`, { exact: true })).toBeVisible();
  await expect(customerLinks(page)).toHaveCount(1);
  await expect(page.getByText(/Deneme (Mahalle|İlçe|Diğer İlçe) Alıcı/)).toHaveCount(0);
});
