import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * P3-1 · KARAYS Match ekranları (yalnız okuma).
 *   MU-01  sahip: müşteri Kriterler sekmesinde "Uygun ilanlar", koşul çipleri (brüt m²), bütçeye yakın ayrı bölüm
 *   MU-02  ilan sayfasında "Uygun müşteriler"; müşteriye bağlantı; iletişim bilgisi yok
 *   MU-03  own kapsamında danışman başkasının müşterisini ilan sayfasında görmez
 *   MU-04  Başlangıç: kriterler korunur, eşleştirme yerine paket bilgisi
 *   MU-05  telefon (390 px) ve tablet (768 px): yatay taşma yok
 *   MU-06  P3-2 kurulmadan işlem düğmesi (iletildi / ilgisiz) yok
 * Veri psql ile (yerel veritabanı, tetikleyiciler kapalı) sentetik kurulur.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const SHOT_DIR = process.env.SHOT_DIR;

test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey || !dbUrl, 'Supabase anahtarları ya da DB_URL tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');
test.skip(!!dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl), 'DB_URL yerel değil');

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Mue-${randomBytes(6).toString('hex')}-7c`;
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
type Key = 'owner' | 'a' | 'b' | 'basic';
const S: { available?: boolean; orgs: string[]; users: Record<string, { id: string; email: string }>; ids: Record<string, string>; matrixBefore?: boolean } = {
  orgs: [],
  users: {},
  ids: {},
};
const psql = (sql: string) => execFileSync('psql', [dbUrl!, '-X', '-q', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' });

async function makeOrg(tag: string, plan: 'profesyonel' | 'baslangic') {
  const org = await service!
    .from('organizations')
    .insert({ slug: `mue-${tag}-${RUN}`, name: `Eşleşme ${tag} ${RUN}`, reference_prefix: await freePrefix(service!, 'W'), status: 'active' })
    .select('id')
    .single();
  if (org.error) throw org.error;
  S.orgs.push(org.data.id);
  await service!.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Eşleşme Ofisi ${tag} ${RUN}` });
  const sub = await service!.from('subscriptions').insert({ organization_id: org.data.id, plan_id: plan, status: 'active' });
  if (sub.error) throw sub.error;
  await service!.from('crm_settings').update({ agent_scope: 'own' }).eq('organization_id', org.data.id);
  return org.data.id as string;
}

async function makeMember(key: Key, orgId: string, role: 'owner' | 'agent', name: string) {
  const email = `mue-${RUN}-${key}@example.test`;
  const { data, error } = await service!.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: name } });
  if (error) throw error;
  S.users[key] = { id: data.user.id, email };
  const m = await service!.from('organization_members').insert({ organization_id: orgId, user_id: data.user.id, role, status: 'active' });
  if (m.error) throw m.error;
  await service!.from('profiles').update({ full_name: name }).eq('id', data.user.id);
}

let ref = 0;
function prop(org: string, key: string, title: string, price: number, extra: { gross?: number | null; net?: number | null } = {}) {
  const id = randomUUID();
  S.ids[key] = id;
  return `insert into public.properties (id, organization_id, slug, title, reference_no, listing_type, category, property_type_id, status, price, currency,
      city_id, district_id, gross_m2, net_m2, room_count, living_room_count, published_at)
    select '${id}', '${org}', 'mue-${RUN}-${key.toLowerCase()}', '${title}', 'MUE-2026-${String(++ref).padStart(4, '0')}${parseInt(RUN, 16) % 10000}', 'sale', 'konut', 1, 'published',
      ${price}, 'TRY', d.city_id, d.id, ${extra.gross === undefined ? 120 : (extra.gross ?? 'null')}, ${extra.net === undefined ? 100 : (extra.net ?? 'null')}, 3, 1, now()
      from public.districts d order by d.id limit 1;`;
}
function criteria(org: string, key: string, customer: string, bmax: number) {
  const id = randomUUID();
  S.ids[key] = id;
  return `insert into public.search_criteria (id, organization_id, customer_id, listing_type, category, budget_max, currency, room_counts, m2_min)
    values ('${id}', '${org}', '${customer}', 'sale', 'konut', ${bmax}, 'TRY', '{3}', 90);`;
}

test.beforeAll(async () => {
  const probe = await service!.rpc('crm_match_for_criteria', { p_criteria: '00000000-0000-0000-0000-000000000000', p_include_near: true });
  S.available = !(probe.error && /PGRST202|Could not find/.test(`${probe.error.code} ${probe.error.message}`));
  if (!S.available) return;
  const ps = await service!.from('platform_settings').select('enforce_feature_matrix').eq('id', true).single();
  S.matrixBefore = ps.data?.enforce_feature_matrix;
  await service!.from('platform_settings').update({ enforce_feature_matrix: true }).eq('id', true);
  const pro = await makeOrg('pro', 'profesyonel');
  await makeMember('owner', pro, 'owner', 'Deneme Eşleşme Sahip');
  await makeMember('a', pro, 'agent', 'Deneme Eşleşme Danışman A');
  await makeMember('b', pro, 'agent', 'Deneme Eşleşme Danışman B');
  const basic = await makeOrg('bas', 'baslangic');
  await makeMember('basic', basic, 'owner', 'Deneme Eşleşme Başlangıç');
  const [ca, cb] = [randomUUID(), randomUUID()];
  S.ids.ca = ca;
  S.ids.cb = cb;
  const cBasic = randomUUID();
  S.ids.cBasic = cBasic;
  psql(`begin; set local session_replication_role = replica;
    insert into public.customers (id, organization_id, full_name, phone, assigned_to) values
      ('${ca}', '${pro}', 'Deneme Eşleşme Ayşe', '0555 880 ${RUN.slice(0, 2)} 01', '${S.users.a.id}'),
      ('${cb}', '${pro}', 'Deneme Eşleşme Bora', '0555 880 ${RUN.slice(0, 2)} 02', '${S.users.b.id}'),
      ('${cBasic}', '${basic}', 'Deneme Başlangıç Müşteri', '0555 880 ${RUN.slice(0, 2)} 03', null);
    ${prop(pro, 'p1', 'Deneme Eşleşme Daire Bahçeli', 3000000)}
    ${prop(pro, 'p2', 'Deneme Eşleşme Daire Net', 3200000, { gross: null, net: 95 })}
    ${criteria(pro, 'k1', ca, 3000000)}
    ${criteria(pro, 'k2', cb, 3000000)}
    ${prop(basic, 'bp1', 'Deneme Başlangıç Daire', 1000000)}
    ${criteria(basic, 'kb', cBasic, 3000000)}
    commit;`);
});

test.afterAll(async () => {
  if (!service || !S.available) return;
  if (S.matrixBefore !== undefined) await service.from('platform_settings').update({ enforce_feature_matrix: S.matrixBefore }).eq('id', true);
  for (const id of S.orgs) await service.from('organizations').delete().eq('id', id);
  for (const u of Object.values(S.users)) await service.auth.admin.deleteUser(u.id);
});

async function login(page: Page, key: Key) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(S.users[key].email);
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/admin\/bugun(\?|$)/);
}
async function shot(page: Page, name: string) {
  if (!SHOT_DIR) return;
  await page.screenshot({ path: `${SHOT_DIR}/${test.info().project.name}-${name}.png`, fullPage: true });
}
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('MU-01 Kriterler sekmesi: uygun ilanlar, koşullar, bütçeye yakın ayrı', async ({ page }) => {
  test.skip(!S.available, 'MC uygulanmamış');
  await login(page, 'owner');
  await page.goto(`/admin/musteriler/${S.ids.ca}?sekme=kriterler`);
  const panel = page.getByRole('region', { name: 'Kriter 1: uygun ilanlar' });
  await expect(panel).toBeVisible();
  await expect(panel.getByText('1 uygun ilan')).toBeVisible();
  await expect(panel.getByRole('link', { name: 'Deneme Eşleşme Daire Bahçeli' })).toBeVisible();
  await expect(panel.getByText('Brüt m²: uygun').first()).toBeVisible();
  // KT-14: kriter Konut, alt tür seçilmemiş → kategori "uygun", alt tür "belirtilmemiş"; kategori asla "belirtilmemiş" değil
  await expect(panel.getByText('Gayrimenkul türü: uygun').first()).toBeVisible();
  await expect(panel.getByText('Alt tür: belirtilmemiş').first()).toBeVisible();
  await expect(panel.getByText('Gayrimenkul türü: belirtilmemiş')).toHaveCount(0);
  // P2: 3,2 M > 3,0 M bütçe (±%10 içinde) → yalnız "Bütçeye yakın" bölümünde; net m² etiketi
  await panel.getByText(/Bütçeye yakın \(1\)/).click();
  await expect(panel.getByRole('link', { name: 'Deneme Eşleşme Daire Net' })).toBeVisible();
  await expect(panel.getByText('Net m² (brüt yok): uygun')).toBeVisible();
  await shot(page, 'mu-kriterler');
});

test('MU-02 / MU-06 ilan sayfası: uygun müşteriler; iletişim bilgisi ve işlem düğmesi yok', async ({ page }) => {
  test.skip(!S.available, 'MC uygulanmamış');
  await login(page, 'owner');
  await page.goto(`/admin/ilanlar/${S.ids.p1}`);
  const panel = page.locator('section, div').filter({ has: page.getByRole('heading', { name: 'Uygun müşteriler' }) }).last();
  await expect(page.getByRole('heading', { name: 'Uygun müşteriler' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Deneme Eşleşme Ayşe' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Deneme Eşleşme Bora' })).toBeVisible();
  await expect(panel.getByText(/0555 880/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /iletildi|ilgisiz/i })).toHaveCount(0);
  await shot(page, 'mu-ilan');
});

test('MU-03 own: danışman yalnız kendi müşterisini görür', async ({ page }) => {
  test.skip(!S.available, 'MC uygulanmamış');
  await login(page, 'b');
  await page.goto(`/admin/ilanlar/${S.ids.p1}`);
  await expect(page.getByRole('heading', { name: 'Uygun müşteriler' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Deneme Eşleşme Bora' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Deneme Eşleşme Ayşe' })).toHaveCount(0);
});

test('MU-04 Başlangıç: kriter korunur, eşleştirme yerine paket bilgisi', async ({ page }) => {
  test.skip(!S.available, 'MC uygulanmamış');
  await login(page, 'basic');
  await page.goto(`/admin/musteriler/${S.ids.cBasic}?sekme=kriterler`);
  await expect(page.getByText(/KARAYS Match, Profesyonel ve Kurumsal paketlerde bulunur/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Deneme Başlangıç Daire' })).toHaveCount(0);
});

test('MU-05 telefon ve tablet: yatay taşma yok', async ({ page }) => {
  test.skip(!S.available, 'MC uygulanmamış');
  await login(page, 'owner');
  for (const width of [390, 768]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of [`/admin/musteriler/${S.ids.ca}?sekme=kriterler`, `/admin/ilanlar/${S.ids.p1}`]) {
      await page.goto(path);
      await expect(page.locator('#admin-icerik')).toBeVisible();
      expect(await overflow(page), `${width}px ${path}`).toBeLessThanOrEqual(0);
    }
  }
  await shot(page, 'mu-mobil');
});
