import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * Talep Radar sayısından müşteri listesine (supabase/pending/20270626000001_demand_radar_list.sql gerekli; CI'da zorunlu).
 *
 *  RL-01  sahip: bölge sayısına tıklar, liste sayıyla aynı uzunlukta; süzgeçler adreste; geri tuşu ve "Radar'a dön" aynı görünümü açar;
 *         kart, profil, eğilim ve karşılanmamış sayılar da listeye gider; gizli (<5) ve sıfır hücre bağlantı değildir
 *  RL-02  danışman: aynı bağlantıda yalnız kendi müşterileri, açıklama metni; başkasının müşterisi sayfanın kaynağında da yok
 *  RL-03  sayfalama, boş durum, geçersiz ve aşan adres
 *  RL-04  başka ofis kendi (boş) sonucunu görür; editör, Başlangıç paketi ve "yalnız site ve ilan" kipindeki ofis listeye giremez
 *  RL-05  telefon (390 px): taşma yok, dokunma hedefi en az 40 px, erişilebilirlik taraması temiz
 *
 * Veri: test ilinde D1 30 müşteri (6'sı danışmanın), D2 3 müşteri (gizli hücre). D1'de 1 ilan (3 M; bütçesi yeten 10 müşteri).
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
const PASSWORD = `Rl-${randomBytes(6).toString('hex')}-7c`;
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
type Key = 'owner' | 'agent' | 'editor' | 'other' | 'basic' | 'site';
const users = {} as Record<Key, { id: string; email: string }>;
const orgs: string[] = [];
let ready = false;
let flag: boolean | undefined;
let tax: { city: number; d1: number; d2: number; cityName: string; d1Name: string; d2Name: string };
const psql = (sql: string) => execFileSync('psql', [dbUrl!, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' }).trim();

async function makeOrg(tag: string, plan: string, members: [Key, 'owner' | 'agent' | 'editor'][]) {
  const org = await service!
    .from('organizations')
    .insert({ slug: `rle-${tag}-${RUN}`, name: `Radar liste ${tag} ${RUN}`, reference_prefix: await freePrefix(service!, 'R'), status: 'active' })
    .select('id')
    .single();
  if (org.error) throw org.error;
  const id = org.data.id as string;
  orgs.push(id);
  await service!.from('organization_settings').insert({ organization_id: id, display_name: `Radar Liste ${tag} ${RUN}` });
  const sub = await service!.from('subscriptions').insert({ organization_id: id, plan_id: plan, status: 'active' });
  if (sub.error) throw sub.error;
  await service!.from('crm_settings').update({ agent_scope: 'own' }).eq('organization_id', id);
  for (const [key, role] of members) {
    const email = `rle-${RUN}-${key}@example.test`;
    const { data, error } = await service!.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: `Liste ${key}` } });
    if (error) throw error;
    users[key] = { id: data.user.id, email };
    const m = await service!.from('organization_members').insert({ organization_id: id, user_id: data.user.id, role, status: 'active' });
    if (m.error) throw m.error;
  }
  return id;
}
function person(org: string, name: string, d: number, bmax: number, who: string | null) {
  const cu = randomUUID();
  const cr = randomUUID();
  const snap = JSON.stringify({ listing_type: 'sale', category: 'konut', status: 'active', locations: [{ city_id: tax.city, district_id: d, neighborhood_id: null }] });
  return `insert into public.customers (id, organization_id, full_name, phone, assigned_to, created_at)
      values ('${cu}', '${org}', '${name}', '0555 44${String(parseInt(name.replace(/\D/g, ''), 10)).padStart(5, '0')}', ${who ? `'${who}'` : 'null'}, now() - interval '60 days');
    insert into public.search_criteria (id, organization_id, customer_id, title, listing_type, category, location_any, budget_max, currency, source, created_at, updated_at)
      values ('${cr}', '${org}', '${cu}', 'Liste kriteri', 'sale', 'konut', false, ${bmax}, 'TRY', 'panel', now() - interval '21 days', now() - interval '21 days');
    insert into public.search_criteria_locations (criteria_id, organization_id, city_id, district_id) values ('${cr}', '${org}', ${tax.city}, ${d});
    insert into public.search_criteria_events (organization_id, criteria_id, version, action, snapshot, created_at) values ('${org}', '${cr}', 1, 'created', '${snap}'::jsonb, now() - interval '21 days');`;
}

test.beforeAll(async () => {
  const probe = await service!.rpc('crm_radar_customers', { p_org: '00000000-0000-0000-0000-000000000000', p_filters: {} });
  ready = !(probe.error && /PGRST202|42883/.test(probe.error.code));
  if (!ready) {
    if (process.env.CI) throw new Error('CI: bekleyen migration (demand_radar_list) uygulanmamış');
    return;
  }
  flag = (await service!.from('platform_settings').select('enforce_feature_matrix').eq('id', true).single()).data?.enforce_feature_matrix;
  await service!.from('platform_settings').update({ enforce_feature_matrix: true }).eq('id', true);
  const t = psql(`select d1.city_id, d1.id, d2.id, c.name, d1.name, d2.name from public.districts d1 join public.districts d2 on d2.city_id = d1.city_id and d2.id > d1.id
    join public.cities c on c.id = d1.city_id order by d1.id, d2.id limit 1`).split('|');
  tax = { city: Number(t[0]), d1: Number(t[1]), d2: Number(t[2]), cityName: t[3], d1Name: t[4], d2Name: t[5] };
  const main = await makeOrg('ana', 'profesyonel', [['owner', 'owner'], ['agent', 'agent'], ['editor', 'editor']]);
  await makeOrg('baska', 'profesyonel', [['other', 'owner']]);
  await makeOrg('bas', 'baslangic', [['basic', 'owner']]);
  const site = await makeOrg('site', 'profesyonel', [['site', 'owner']]);
  const grant = await service!.from('org_feature_grants').insert({ organization_id: site, feature_key: 'org.site_only', enabled: true, reason: 'Kip testi' });
  if (grant.error) throw grant.error;
  const sql = Array.from({ length: 30 }, (_, i) =>
    person(main, `Deneme ${i < 6 ? 'Benim' : 'Gizli'} ${i + 1}`, tax.d1, i % 3 === 0 ? 3_500_000 : 2_200_000, i < 6 ? users.agent.id : null),
  );
  for (let i = 0; i < 3; i++) sql.push(person(main, `Deneme Gizli ${i + 41}`, tax.d2, 2_200_000, null));
  sql.push(`insert into public.properties (id, organization_id, slug, title, reference_no, listing_type, category, property_type_id, status, price, currency, city_id, district_id,
      gross_m2, room_count, living_room_count, published_at)
    values ('${randomUUID()}', '${main}', 'rle-${RUN}', 'Deneme liste ilanı', 'RLE-2026-${parseInt(RUN, 16) % 100000}', 'sale', 'konut', 1, 'published', 3000000, 'TRY', ${tax.city}, ${tax.d1}, 120, 3, 1, now());`);
  psql(`begin; set local session_replication_role = replica;\n${sql.join('\n')}\ncommit;`);
});
test.afterAll(async () => {
  if (!ready) return;
  await service!.from('platform_settings').update({ enforce_feature_matrix: flag }).eq('id', true);
  for (const id of orgs) await service!.from('organizations').delete().eq('id', id);
  for (const u of Object.values(users)) await service!.auth.admin.deleteUser(u.id);
});
test.beforeEach(() => test.skip(!ready, 'demand_radar_list uygulanmamış'));

async function login(page: Page, key: Key) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(users[key].email);
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/admin(\/bugun)?(\?|$)/);
}
const people = (page: Page) => page.getByRole('list', { name: 'Müşteriler' }).getByRole('listitem').filter({ hasText: 'Deneme' });
const heading = (page: Page, name: string | RegExp) => expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
const count = (page: Page, n: number) => expect(page.getByText(`${n} müşteri`, { exact: true })).toBeVisible();
const listUrl = (extra = '') => `/admin/analitik/talep-listesi?il=${tax.city}&hucre=bolge%3A${tax.d1}${extra}`;
const shot = async (page: Page, name: string) => {
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/${name}.png`, fullPage: true });
};

test('RL-01 sahip: sayı, liste, adres, geri tuşu', async ({ page }) => {
  await login(page, 'owner');
  const radar = `/admin/analitik?sekme=talep&kategori=konut&il=${tax.city}`;
  await page.goto(radar);
  const table = page.getByRole('table', { name: `${tax.cityName} ilçelerine göre talep` });
  const row = (name: string) => table.getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) });
  // Gizli hücre: ne sayıda ne adda bağlantı
  await expect(row(tax.d2Name).getByRole('link')).toHaveCount(0);
  await row(tax.d1Name).getByRole('link', { name: '30 müşteri, listeyi aç' }).click();
  await expect(page).toHaveURL(/\/admin\/analitik\/talep-listesi\?/);
  const p = new URL(page.url()).searchParams;
  expect([p.get('kategori'), p.get('il'), p.get('hucre')]).toEqual(['konut', String(tax.city), `bolge:${tax.d1}`]);
  await heading(page, `Bölge: ${tax.d1Name}`);
  await count(page, 30);
  await expect(page.getByRole('list', { name: 'Seçili filtreler' })).toContainText(`SatılıkKonut${tax.cityName}Ofis geneli`);
  await expect(page.getByTestId('radar-list-note')).toContainText('ofisin bütün müşterilerinden hesaplanır');
  await expect(people(page)).toHaveCount(25);
  await shot(page, 'radar-liste-1440');
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`sekme=talep&kategori=konut&il=${tax.city}$`));
  await expect(row(tax.d1Name)).toContainText('30');
  await page.goForward();
  await count(page, 30);
  await page.getByRole('link', { name: "Talep Radar'a dön" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/analitik\\?sekme=talep&kategori=konut&il=${tax.city}$`));

  // Kart: 33 = D1 30 + D2 3
  await page.locator('.pn-kpi').filter({ hasText: 'Etkin müşteri' }).click();
  await heading(page, 'Etkin arama kriteri olan müşteriler');
  await count(page, 33);
  // Profil: [2M, 4M) 33 müşteri; boş bant bağlantı değil
  await page.goto('/admin/analitik?sekme=talep&bolum=profil');
  const budget = page.getByRole('table', { name: 'Bütçe bantları' });
  await expect(budget.getByRole('row', { name: /^4 M – 6 M/ }).getByRole('link')).toHaveCount(0);
  await budget.getByRole('row', { name: /^2 M – 4 M/ }).getByRole('link', { name: '33 müşteri, listeyi aç' }).click();
  await heading(page, 'Bütçe üst sınırı: 2 M – 4 M');
  await count(page, 33);
  await page.goBack();
  await expect(page).toHaveURL(/bolum=profil/);
  // Seçili dönem eğilim dışındaki sayıda da kaybolmaz: liste → Radar'a dön → Eğilim aynı 90 günü gösterir
  await page.goto('/admin/analitik?sekme=talep&bolum=profil&donem=90');
  await budget.getByRole('row', { name: /^2 M – 4 M/ }).getByRole('link', { name: '33 müşteri, listeyi aç' }).click();
  await count(page, 33);
  await page.getByRole('link', { name: "Talep Radar'a dön" }).click();
  await expect(page).toHaveURL(/\/admin\/analitik\?sekme=talep&bolum=profil&donem=90$/);
  // Eğilim: 33 yeni talep; dönem adreste sabit tarih
  await page.goto('/admin/analitik?sekme=talep&bolum=egilim&donem=90');
  await page.locator('.pn-kpi').filter({ hasText: 'Yeni talep' }).click();
  await expect(page).toHaveURL(/bas=\d{4}-\d{2}-\d{2}&bit=\d{4}-\d{2}-\d{2}/);
  await heading(page, 'Yeni talep');
  await count(page, 33);
  await expect(page.getByRole('list', { name: 'Seçili filtreler' })).toContainText('İstenen dönem: ');
  await expect(page.getByTestId('radar-list-note')).toContainText('yalnız tamamlanmış hafta ya da aylar');
  // Karşılanmamış: D1'de bütçesi yetmeyen 20 müşteri (30 − 10)
  await page.goto(`/admin/analitik?sekme=talep&bolum=bosluk&il=${tax.city}`);
  const gap = page.getByRole('table', { name: 'Bölgelere göre karşılanmamış talep' });
  await gap.getByRole('row').filter({ hasText: tax.d1Name }).getByRole('link', { name: '20 müşteri, listeyi aç' }).click();
  await heading(page, `${tax.d1Name}: bölgedeki ilanlarla tam eşleşmeyen müşteriler`);
  await count(page, 20);
  // Satır müşteri kartına gider
  await people(page).first().getByRole('link').click();
  await expect(page).toHaveURL(/\/admin\/musteriler\/[0-9a-f-]{36}/);
});

test('RL-02 danışman yalnız yetkili olduğu kayıtları görür', async ({ page }) => {
  await login(page, 'agent');
  await page.goto(`/admin/analitik?sekme=talep&il=${tax.city}`);
  await page.getByRole('table', { name: `${tax.cityName} ilçelerine göre talep` }).getByRole('link', { name: '6 müşteri, listeyi aç' }).click();
  await count(page, 6);
  await expect(people(page)).toHaveCount(6);
  // Sahibin gönderdiği bağlantı: aynı adres, yalnız kendi 6 müşterisi ve açık metin
  const res = await page.goto(listUrl());
  await count(page, 6);
  const note = page.getByTestId('radar-list-note');
  await expect(note).toContainText('Yalnız görme yetkiniz olan kayıtlar listelenir: size atanmış müşteriler.');
  await expect(note).toContainText('bu listeden yüksek olabilir');
  const html = await res!.text();
  expect(html).toContain('Deneme Benim');
  expect(html).not.toContain('Deneme Gizli');
  expect(await page.content()).not.toContain('Deneme Gizli');
  await expect(page.locator('main')).not.toContainText('30 müşteri');
  // İlçe 2'de yalnız başkasının müşterileri var: boş durum, gizli kayıttan söz edilmez
  await page.goto(`/admin/analitik/talep-listesi?il=${tax.city}&hucre=bolge%3A${tax.d2}`);
  await count(page, 0);
  await expect(page.getByText('Bu seçimde müşteri yok')).toBeVisible();
});

test('RL-03 sayfalama, boş durum, geçersiz adres', async ({ page }) => {
  await login(page, 'owner');
  await page.goto(listUrl());
  const first = await people(page).allInnerTexts();
  await page.getByRole('navigation', { name: 'Sayfalama' }).getByRole('link', { name: 'Sayfa 2' }).click();
  await expect(page).toHaveURL(/sayfa=2/);
  await expect(people(page)).toHaveCount(5);
  expect(new Set([...first, ...(await people(page).allInnerTexts())]).size).toBe(30);
  await page.goBack();
  await expect(people(page)).toHaveCount(25);
  await page.goto(listUrl('&sayfa=9'));
  await expect(page.getByText('Bu sayfada müşteri yok')).toBeVisible();
  await page.getByRole('link', { name: 'İlk sayfaya git' }).click();
  await expect(people(page)).toHaveCount(25);
  await page.goto(`/admin/analitik/talep-listesi?tur=kiralik&hucre=etkin`);
  await expect(page.getByText('Bu seçimde müşteri yok')).toBeVisible();
  // Geçersiz dönem: Radar'daki uyarı listede de yazar; dönemi kullanmayan sayıda uyarı ve dönem açıklaması çıkmaz
  const warn = page.getByText('Tarih aralığı geçersiz; son 30 gün gösteriliyor.');
  await page.goto('/admin/analitik/talep-listesi?bolum=egilim&hucre=yeni&bas=2026-13-01&bit=2026-12-20');
  await count(page, 33);
  await expect(warn).toBeVisible();
  await page.goto('/admin/analitik/talep-listesi?hucre=etkin&bas=2026-13-01&bit=2026-12-20');
  await count(page, 33);
  await expect(warn).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText('İstenen dönem');
  for (const bad of ['', 'hucre=bilinmeyen', 'hucre=butce%3A123', 'hucre=yeni%3A2026-02-30', 'il=999999&hucre=etkin']) {
    await page.goto(`/admin/analitik/talep-listesi?${bad}`);
    await expect(page.getByText('Bu seçim geçerli değil')).toBeVisible();
    await expect(page.getByRole('link', { name: "Talep Radar'a dön" })).toBeVisible();
  }
});

test('RL-04 başka ofis, editör, Başlangıç ve yalnız site kipi', async ({ page, context }) => {
  await login(page, 'other');
  await page.goto(listUrl());
  await expect(page.getByText('Bu seçimde müşteri yok')).toBeVisible();
  expect(await page.content()).not.toMatch(/Deneme (Gizli|Benim)/);
  await context.clearCookies();
  await login(page, 'editor');
  await page.goto(listUrl());
  await expect(page).toHaveURL(/\/admin\/yetkisiz/);
  await context.clearCookies();
  await login(page, 'basic');
  await page.goto(listUrl());
  await expect(page.locator('main')).not.toContainText('Deneme');
  await expect(page.getByRole('list', { name: 'Müşteriler' })).toHaveCount(0);
  await context.clearCookies();
  await login(page, 'site');
  await page.goto(listUrl());
  await expect(page).not.toHaveURL(/talep-listesi/);
});

test('RL-05 telefon', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, 'owner');
  await page.goto(`/admin/analitik?sekme=talep&il=${tax.city}`);
  const link = page.getByRole('table', { name: `${tax.cityName} ilçelerine göre talep` }).getByRole('link', { name: '30 müşteri, listeyi aç' });
  const size = await link.evaluate((e) => {
    const a = getComputedStyle(e, '::after');
    return { w: parseFloat(a.width), h: parseFloat(a.height) };
  });
  expect(size.h).toBeGreaterThanOrEqual(40);
  expect(size.w).toBeGreaterThanOrEqual(40);
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await wide()).toBeLessThanOrEqual(0);
  await shot(page, 'radar-390');
  // Genişletilen dokunma alanı tablolara kaydırma çubuğu eklemez
  await page.goto('/admin/analitik?sekme=talep&bolum=profil');
  await expect(page.getByRole('table', { name: 'Bütçe bantları' })).toBeVisible();
  expect(await wide()).toBeLessThanOrEqual(0);
  expect(await page.getByRole('table').evaluateAll((all) => all.filter((t) => t.parentElement!.scrollHeight > t.parentElement!.clientHeight).length)).toBe(0);
  await page.goBack();
  await link.click();
  await count(page, 30);
  expect(await wide()).toBeLessThanOrEqual(0);
  await shot(page, 'radar-liste-390');
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
});
