import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * P3-2 · KARAYS Match olay ekranları.
 *   MU-07  Bugün: "Yeni eşleşme" kartı sayıyla; Eşleşmeler sayfasına götürür
 *   MU-08  danışman: Eşleşmeler kutusunda yalnız kendi müşterisi; "Müşteriye ilettim" → İletildi sekmesi (beyan açıklaması)
 *   MU-09  bildirim zili: "Yeni eşleşme", ilan no; müşteri adı ve telefon yok
 *   MU-10  müşteri Kriterler sekmesi: kesin eşleşmede "İlgisiz" → rozet; bütçeye yakın bölümde düğme yok
 *   MU-11  telefon (390 px, dokunmatik): Eşleşmeler sayfasında yatay taşma yok, düğmeler en az 44 px
 *   MU-12  Başlangıç: menüde Eşleşmeler yok, sayfa paket bilgisi gösterir, Bugün kartı yok
 * Taban veri psql ile tetikleyiciler kapalı kurulur (ilk kurulum: olay yok); olay, tetikleyiciler açıkken fiyat değişikliğiyle oluşur.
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
const PASSWORD = `Mev-${randomBytes(6).toString('hex')}-7d`;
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
    .insert({ slug: `mev-${tag}-${RUN}`, name: `Olay ${tag} ${RUN}`, reference_prefix: await freePrefix(service!, 'V'), status: 'active' })
    .select('id')
    .single();
  if (org.error) throw org.error;
  S.orgs.push(org.data.id);
  await service!.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Olay Ofisi ${tag} ${RUN}` });
  const sub = await service!.from('subscriptions').insert({ organization_id: org.data.id, plan_id: plan, status: 'active' });
  if (sub.error) throw sub.error;
  await service!.from('crm_settings').update({ agent_scope: 'own' }).eq('organization_id', org.data.id);
  return org.data.id as string;
}

async function makeMember(key: Key, orgId: string, role: 'owner' | 'agent', name: string) {
  const email = `mev-${RUN}-${key}@example.test`;
  const { data, error } = await service!.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: name } });
  if (error) throw error;
  S.users[key] = { id: data.user.id, email };
  const m = await service!.from('organization_members').insert({ organization_id: orgId, user_id: data.user.id, role, status: 'active' });
  if (m.error) throw m.error;
  await service!.from('profiles').update({ full_name: name }).eq('id', data.user.id);
}

let ref = 0;
function prop(org: string, key: string, title: string, price: number) {
  const id = randomUUID();
  S.ids[key] = id;
  return `insert into public.properties (id, organization_id, slug, title, description, reference_no, listing_type, category, property_type_id, status, price, currency,
      city_id, district_id, gross_m2, net_m2, room_count, living_room_count, published_at)
    select '${id}', '${org}', 'mev-${RUN}-${key.toLowerCase()}', '${title}', 'Eşleşme olayı uçtan uca testi için sentetik ilan açıklaması.',
      'MEV-2026-${String(++ref).padStart(4, '0')}${parseInt(RUN, 16) % 10000}', 'sale', 'konut', 1, 'published',
      ${price}, 'TRY', d.city_id, d.id, 120, 100, 3, 1, now()
      from public.districts d order by d.id limit 1;`;
}
function criteria(org: string, key: string, customer: string, bmax: number) {
  const id = randomUUID();
  S.ids[key] = id;
  return `insert into public.search_criteria (id, organization_id, customer_id, listing_type, category, budget_max, currency)
    values ('${id}', '${org}', '${customer}', 'sale', 'konut', ${bmax}, 'TRY');`;
}

test.beforeAll(async () => {
  const probe = await service!.rpc('crm_match_new_count');
  S.available = !(probe.error && /PGRST202|Could not find/.test(`${probe.error.code} ${probe.error.message}`));
  if (!S.available) return;
  const ps = await service!.from('platform_settings').select('enforce_feature_matrix').eq('id', true).single();
  S.matrixBefore = ps.data?.enforce_feature_matrix;
  await service!.from('platform_settings').update({ enforce_feature_matrix: true }).eq('id', true);
  const pro = await makeOrg('pro', 'profesyonel');
  await makeMember('owner', pro, 'owner', 'Deneme Olay Sahip');
  await makeMember('a', pro, 'agent', 'Deneme Olay Danışman A');
  await makeMember('b', pro, 'agent', 'Deneme Olay Danışman B');
  const basic = await makeOrg('bas', 'baslangic');
  await makeMember('basic', basic, 'owner', 'Deneme Olay Başlangıç');
  const [ca, cb] = [randomUUID(), randomUUID()];
  S.ids.ca = ca;
  S.ids.cb = cb;
  // Taban: ilk kurulum (olay yok). p1 2,9 M; k1 (a) ve k2 (b) üst sınır 3,0 M; p2 3,25 M yalnız "bütçeye yakın"
  psql(`begin; set local session_replication_role = replica;
    insert into public.customers (id, organization_id, full_name, phone, assigned_to) values
      ('${ca}', '${pro}', 'Deneme Olay Ayşe', '0555 881 ${RUN.slice(0, 2)} 01', '${S.users.a.id}'),
      ('${cb}', '${pro}', 'Deneme Olay Bora', '0555 881 ${RUN.slice(0, 2)} 02', '${S.users.b.id}');
    ${prop(pro, 'p1', 'Deneme Olay Daire Bahçeli', 3100000)}
    ${prop(pro, 'p2', 'Deneme Olay Daire Yakın', 3250000)}
    ${criteria(pro, 'k1', ca, 3000000)}
    ${criteria(pro, 'k2', cb, 3000000)}
    commit;
    -- Tetikleyiciler açık: fiyat bütçeye iner → k1 ve k2 için olay + sorumlulara bildirim
    update public.properties set price = 2900000 where id = '${S.ids.p1}';`);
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

test('MU-07 Bugün: yeni eşleşme kartı', async ({ page }) => {
  test.skip(!S.available, 'ME uygulanmamış');
  await login(page, 'a');
  const card = page.getByRole('navigation', { name: 'Bugünün özeti' }).getByRole('link', { name: /Yeni eşleşme/ });
  await expect(card).toContainText('1');
  await card.click();
  await expect(page).toHaveURL(/\/admin\/eslesmeler/);
  await expect(page.getByRole('heading', { name: 'Eşleşmeler', level: 1 })).toBeVisible();
});

test('MU-08 danışman: yalnız kendi müşterisi; Müşteriye ilettim → İletildi', async ({ page }) => {
  test.skip(!S.available, 'ME uygulanmamış');
  await login(page, 'a');
  await page.goto('/admin/eslesmeler');
  const list = page.getByRole('list', { name: 'Yeni eşleşmeler' });
  await expect(list.getByRole('link', { name: 'Deneme Olay Ayşe' })).toBeVisible();
  await expect(page.getByText('Deneme Olay Bora')).toHaveCount(0);
  await expect(page.getByText('Deneme Olay Daire Yakın')).toHaveCount(0);
  await shot(page, 'mev-kutu');
  await list.getByRole('button', { name: /^Müşteriye ilettim: .*Deneme Olay Ayşe$/ }).click();
  await expect(page.getByText(/sizin beyanınız/)).toBeVisible();
  await page.goto('/admin/eslesmeler?durum=iletildi');
  await expect(page.getByRole('list', { name: 'İletildi eşleşmeler' }).getByRole('link', { name: 'Deneme Olay Ayşe' })).toBeVisible();
  await expect(page.getByText(/danışmanın beyanıdır/)).toBeVisible();
  await page.goto('/admin/eslesmeler');
  await expect(page.getByText(/Yeni eşleşme yok/)).toBeVisible();
});

test('MU-09 bildirim zili: ilan no, müşteri adı ve telefon yok', async ({ page }) => {
  test.skip(!S.available, 'ME uygulanmamış');
  await login(page, 'b');
  await page.getByRole('button', { name: /Bildirim/ }).click();
  const box = page.getByRole('dialog', { name: 'Bildirimler' }).or(page.getByLabel('Bildirimler'));
  await expect(box.getByText('Yeni eşleşme')).toBeVisible();
  await expect(box.getByText(/MEV-|müşteri kriterine uydu/).first()).toBeVisible();
  await expect(box.getByText(/Deneme Olay Bora|0555 881/)).toHaveCount(0);
});

test('MU-10 Kriterler sekmesi: İlgisiz işareti; yakın sonuçta düğme yok', async ({ page }) => {
  test.skip(!S.available, 'ME uygulanmamış');
  await login(page, 'b');
  await page.goto(`/admin/musteriler/${S.ids.cb}?sekme=kriterler`);
  const panel = page.getByRole('region', { name: 'Kriter 1: uygun ilanlar' });
  await expect(panel.getByRole('link', { name: 'Deneme Olay Daire Bahçeli' })).toBeVisible();
  await panel.getByRole('button', { name: /^İlgisiz: .*Deneme Olay Daire Bahçeli$/ }).click();
  await expect(page.getByText('İlgisiz olarak işaretlendi.')).toBeVisible();
  await expect(panel.getByText('İlgisiz', { exact: true })).toBeVisible();
  await expect(panel.getByRole('button', { name: /^İşareti kaldır: / })).toBeVisible();
  const near = panel.locator('details');
  await near.locator('summary').click();
  await expect(near.getByRole('button')).toHaveCount(0);
  await shot(page, 'mev-kriterler');
});

test('MU-11 telefon (dokunmatik): taşma yok, düğmeler ≥ 44 px', async ({ browser }) => {
  test.skip(!S.available, 'ME uygulanmamış');
  // Dokunmatik bağlam: pointer: coarse → düğmeler tasarım dilindeki dokunmatik boyuta (44 px) büyür
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  try {
    await login(page, 'owner');
    // Önceki adımlar (MU-08, MU-10) iki eşleşmeyi de işaretledi: düğme "İletildi" sekmesinde (İşareti kaldır)
    await page.goto('/admin/eslesmeler?durum=iletildi');
    await expect(page.getByRole('heading', { name: 'Eşleşmeler', level: 1 })).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    const buttons = await page.getByRole('button', { name: /Müşteriye ilettim|İlgisiz|İşareti kaldır/ }).all();
    expect(buttons.length).toBeGreaterThan(0);
    for (const b of buttons) {
      const box = await b.boundingBox();
      expect(box && box.height).toBeGreaterThanOrEqual(44);
    }
    for (const l of await page.getByRole('navigation', { name: 'Eşleşme durumu' }).getByRole('link').all()) {
      const box = await l.boundingBox();
      expect(box && box.height).toBeGreaterThanOrEqual(40);
    }
    await shot(page, 'mev-mobil');
  } finally {
    await context.close();
  }
});

test('MU-12 Başlangıç: menü yok, paket bilgisi, Bugün kartı yok', async ({ page }) => {
  test.skip(!S.available, 'ME uygulanmamış');
  await login(page, 'basic');
  await expect(page.getByRole('link', { name: /Yeni eşleşme/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Eşleşmeler', exact: true })).toHaveCount(0);
  await page.goto('/admin/eslesmeler');
  await expect(page.getByText('KARAYS Match paketinizde yok')).toBeVisible();
});
