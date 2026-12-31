import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * P5-2 · Talep Radar ekranı (supabase/pending/20270510000001_demand_radar.sql gerekli; yoksa atlanır).
 *
 *  TE-01  Genel (Profesyonel sahip): sekme, üst kartlar, bölge tablosu (talep / arz / oran), sabit notlar, harita, CSV bağlantısı
 *  TE-02  Bölge inişi il → ilçe → mahalle; "… geneli" satırı ayrı; <5 hücre bağlantı değil; satılık / kiralık asla karışmaz;
 *         il olmadan ilçe reddedilir
 *  TE-03  Profil (bütçe bantları, medyan, oda, tür) ve eğilim (istenen / genişletilmiş pencere, son tamamlanan dönem, yalnız
 *         müşteri; kısa dönem invalid_range)
 *  TE-04  Roller ve paketler: danışman (own) yalnız kendi müşterileri ve "Görünürlüğünüz"; editör sayfayı göremez; Başlangıç
 *         paket kartı; süresi 30 günden önce bitmiş ofis "Talep Radar şu anda kapalı"
 *  TE-05  CSV: sahip indirir (başlık notları, "<5", kişi verisi yok, denetim kaydı); danışman 403; başka köken 403
 *  TE-07  Erişilebilirlik: 360 / 390 px taşma yok, klavye ile bölüm gezinmesi, tablo başlıkları (caption, th scope)
 *  TE-06  Boşluk (P5-3; supabase/pending/20270517000001_demand_radar_gap.sql gerekli, yoksa atlanır): karşılanmamış talep (kartlar,
 *         bölge / neden, <5), en çok aranan ilanlar (tam eşleşen müşteri, "1–4", ilanın Match bölümüne bağlantı), danışman yalnız
 *         kendi müşterileri; bölüm AYRI yüklenir: boşluk fonksiyonu hata verince yalnız o bölüm "yüklenemedi" der, sekme çalışır;
 *         KARAYS Match'i olmayan (Radar hakkı ofise özel verilmiş) ofiste paket kartı
 *
 * Veri psql ile (yerel veritabanı, tetikleyiciler kapalı) sentetik kurulur; Ankara = test ili (D1, D2 ilçe; N1 D1'in mahallesi).
 *  satılık konut TRY: D1 8 müşteri (3 M, oda 3, Daire) · N1 2 müşteri (5 M) · D2 3 müşteri (2,5 M) · konum fark etmez 5 (bütçe yok)
 *  kiralık: D1 6 müşteri · ilanlar: D1/N1 2 yayında satılık konut
 *  Eğilim (created olayları): 7 müşteri 21 gün önce, 6 müşteri 14 gün önce, 2 müşteri 28 gün önce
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
const PASSWORD = `Dre-${randomBytes(6).toString('hex')}-7c`;
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
type Key = 'owner' | 'agent' | 'editor' | 'basic' | 'sus';
const S: {
  available?: boolean;
  gap?: boolean;
  orgs: string[];
  users: Record<string, { id: string; email: string }>;
  pro?: string;
  sus?: string;
  tax?: { city: number; d1: number; d2: number; nb1: number; cityName: string; d1Name: string; d2Name: string; nb1Name: string };
  before?: { enforce_feature_matrix: boolean; enforce_subscription_policy: boolean; restricted_edit_lock: boolean };
} = { orgs: [], users: {} };
const psql = (sql: string) => execFileSync('psql', [dbUrl!, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' }).trim();

async function makeOrg(tag: string, plan: 'profesyonel' | 'baslangic') {
  const org = await service!
    .from('organizations')
    .insert({ slug: `dre-${tag}-${RUN}`, name: `Radar ${tag} ${RUN}`, reference_prefix: await freePrefix(service!, 'R'), status: 'active' })
    .select('id')
    .single();
  if (org.error) throw org.error;
  S.orgs.push(org.data.id);
  await service!.from('organization_settings').insert({ organization_id: org.data.id, display_name: `Radar Ofisi ${tag} ${RUN}` });
  const sub = await service!.from('subscriptions').insert({ organization_id: org.data.id, plan_id: plan, status: 'active' });
  if (sub.error) throw sub.error;
  await service!.from('crm_settings').update({ agent_scope: 'own' }).eq('organization_id', org.data.id);
  return org.data.id as string;
}

async function makeMember(key: Key, orgId: string, role: 'owner' | 'agent' | 'editor', name: string) {
  const email = `dre-${RUN}-${key}@example.test`;
  const { data, error } = await service!.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: name } });
  if (error) throw error;
  S.users[key] = { id: data.user.id, email };
  const m = await service!.from('organization_members').insert({ organization_id: orgId, user_id: data.user.id, role, status: 'active' });
  if (m.error) throw m.error;
  await service!.from('profiles').update({ full_name: name }).eq('id', data.user.id);
}

let seq = 0;
const q = (v: string | number | null | undefined) =>
  v === null || v === undefined ? 'null' : typeof v === 'number' ? String(v) : `'${v.replace(/'/g, "''")}'`;
/** Müşteri + kriter + konum + 1. sürüm "created" olayı (eğilim) */
function person(
  org: string,
  c: {
    lt?: 'sale' | 'rent';
    bmax?: number | null;
    rooms?: number[] | null;
    types?: number[] | null;
    loc?: { d?: number; nb?: number } | 'any';
    who?: string | null;
    eventDaysAgo?: number | null;
  },
) {
  const cu = randomUUID();
  const cr = randomUUID();
  const n = ++seq;
  const lt = c.lt ?? 'sale';
  const loc = c.loc === 'any' ? null : { city: S.tax!.city, d: c.loc?.d ?? null, nb: c.loc?.nb ?? null };
  const at = c.eventDaysAgo ? `now() - interval '${c.eventDaysAgo} days'` : `now() - interval '40 days'`;
  const snap = JSON.stringify({
    listing_type: lt,
    category: 'konut',
    status: 'active',
    locations: loc ? [{ city_id: loc.city, district_id: loc.d, neighborhood_id: loc.nb }] : [],
  });
  return `insert into public.customers (id, organization_id, full_name, phone, assigned_to, created_at)
      values ('${cu}', '${org}', 'Deneme Radar Kişi ${n}', '0555 77${String(n).padStart(5, '0')}', ${q(c.who ?? null)}, now() - interval '60 days');
    insert into public.search_criteria (id, organization_id, customer_id, title, listing_type, category, property_type_ids, location_any, budget_max, currency,
      room_counts, notes, source, created_at, updated_at)
      values ('${cr}', '${org}', '${cu}', 'Gizli başlık ${n}', '${lt}', 'konut', ${c.types ? `'{${c.types.join(',')}}'` : 'null'}, ${c.loc === 'any'},
        ${q(c.bmax ?? null)}, 'TRY', ${c.rooms ? `'{${c.rooms.join(',')}}'` : 'null'}, 'gizli not', 'panel', ${at}, ${at});
    ${loc ? `insert into public.search_criteria_locations (criteria_id, organization_id, city_id, district_id, neighborhood_id) values ('${cr}', '${org}', ${loc.city}, ${q(loc.d)}, ${q(loc.nb)});` : ''}
    ${c.eventDaysAgo ? `insert into public.search_criteria_events (organization_id, criteria_id, version, action, snapshot, created_at) values ('${org}', '${cr}', 1, 'created', ${q(snap)}::jsonb, ${at});` : ''}`;
}
function listing(org: string, key: string, nb: number | null) {
  const id = randomUUID();
  return `insert into public.properties (id, organization_id, slug, title, reference_no, listing_type, category, property_type_id, status, price, currency,
      city_id, district_id, neighborhood_id, gross_m2, room_count, living_room_count, published_at)
    values ('${id}', '${org}', 'dre-${RUN}-${key}', 'Deneme Radar İlan ${key}', 'DRE-2026-${String(++seq).padStart(4, '0')}${parseInt(RUN, 16) % 10000}', 'sale', 'konut', 1,
      'published', 3000000, 'TRY', ${S.tax!.city}, ${S.tax!.d1}, ${q(nb)}, 120, 3, 1, now());`;
}

test.beforeAll(async () => {
  const probe = await service!.rpc('crm_radar', { p_org: '00000000-0000-0000-0000-000000000000', p_filters: { listing_type: 'sale' } });
  S.available = !(probe.error && /PGRST202|42883|Could not find/.test(`${probe.error.code} ${probe.error.message}`));
  if (!S.available) return;
  const gapProbe = await service!.rpc('crm_radar_gap', { p_org: '00000000-0000-0000-0000-000000000000', p_filters: { listing_type: 'sale' } });
  S.gap = !(gapProbe.error && /PGRST202|42883|Could not find/.test(`${gapProbe.error.code} ${gapProbe.error.message}`));
  const ps = await service!
    .from('platform_settings')
    .select('enforce_feature_matrix, enforce_subscription_policy, restricted_edit_lock')
    .eq('id', true)
    .single();
  S.before = ps.data ?? undefined;
  await service!.from('platform_settings').update({ enforce_feature_matrix: true }).eq('id', true);
  const t = psql(`select d1.city_id, d1.id, d2.id, nb.id, c.name, d1.name, d2.name, nb.name
      from public.districts d1 join public.districts d2 on d2.city_id = d1.city_id and d2.id <> d1.id
      join public.neighborhoods nb on nb.district_id = d1.id join public.cities c on c.id = d1.city_id
     order by d1.id, d2.id, nb.id limit 1`).split('|');
  S.tax = { city: Number(t[0]), d1: Number(t[1]), d2: Number(t[2]), nb1: Number(t[3]), cityName: t[4], d1Name: t[5], d2Name: t[6], nb1Name: t[7] };
  const pro = await makeOrg('pro', 'profesyonel');
  S.pro = pro;
  await makeMember('owner', pro, 'owner', 'Deneme Radar Sahip');
  await makeMember('agent', pro, 'agent', 'Deneme Radar Danışman');
  await makeMember('editor', pro, 'editor', 'Deneme Radar Editör');
  await makeMember('basic', await makeOrg('bas', 'baslangic'), 'owner', 'Deneme Radar Başlangıç');
  S.sus = await makeOrg('sus', 'profesyonel');
  await makeMember('sus', S.sus, 'owner', 'Deneme Radar Askı');
  const { d1, d2, nb1 } = S.tax;
  const parts: string[] = [];
  // D1: 8 müşteri (2'si danışmanın); 7'sinin olayı 21 gün önce, 1'i 28 gün önce
  for (let i = 0; i < 8; i++)
    parts.push(person(pro, { bmax: 3_000_000, rooms: [3], types: [1], loc: { d: d1 }, who: i < 2 ? S.users.agent.id : null, eventDaysAgo: i < 7 ? 21 : 28 }));
  // N1: 2 müşteri (5 M); olay 28 gün önce (1) ve 14 gün önce (1)
  for (let i = 0; i < 2; i++) parts.push(person(pro, { bmax: 5_000_000, loc: { d: d1, nb: nb1 }, eventDaysAgo: i === 0 ? 28 : 14 }));
  // D2: 3 müşteri (2,5 M), olay 14 gün önce
  for (let i = 0; i < 3; i++) parts.push(person(pro, { bmax: 2_500_000, loc: { d: d2 }, eventDaysAgo: 14 }));
  // Konum fark etmez: 5 müşteri, bütçe belirtilmemiş; olay 14 gün önce (2)
  for (let i = 0; i < 5; i++) parts.push(person(pro, { loc: 'any', eventDaysAgo: i < 2 ? 14 : null }));
  // Kiralık: D1 6 müşteri (satılıkla asla karışmaz)
  for (let i = 0; i < 6; i++) parts.push(person(pro, { lt: 'rent', bmax: 20_000, loc: { d: d1 } }));
  parts.push(listing(pro, 'p1', nb1), listing(pro, 'p2', null));
  psql(`begin; set local session_replication_role = replica;\n${parts.join('\n')}\ncommit;`);
});

test.afterAll(async () => {
  if (!service || !S.available) return;
  if (S.before) await service.from('platform_settings').update(S.before).eq('id', true);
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
  await page.screenshot({ path: `${SHOT_DIR}/${name}.png`, fullPage: true });
}
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const tabs = (page: Page) => page.getByRole('navigation', { name: 'Analitik bölümleri' });
const card = (page: Page, label: string) => page.locator('.pn-kpi').filter({ has: page.getByText(label, { exact: true }) });
const SUP = '<5 · yetersiz veri';

test('TE-01 Genel: kartlar, bölge tablosu, notlar, harita, CSV bağlantısı', async ({ page }) => {
  test.skip(!S.available, 'Talep Radar uygulanmamış');
  if (SHOT_DIR) await page.setViewportSize({ width: 1440, height: 900 });
  await login(page, 'owner');
  await page.goto('/admin/analitik');
  await tabs(page).getByRole('link', { name: 'Talep Radar' }).click();
  await expect(page).toHaveURL(/sekme=talep/);
  await expect(page.getByRole('heading', { name: 'Talep Radar', level: 1 })).toBeVisible();
  await expect(tabs(page).getByRole('link', { name: 'Talep Radar' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('navigation', { name: 'Talep Radar bölümleri' }).getByRole('link', { name: 'Genel' })).toHaveAttribute('aria-current', 'page');
  // 8 + 2 + 3 + 5 = 18 etkin müşteri / kriter; beklemede 0; konum fark etmez 5; belirtilmemiş 0
  await expect(card(page, 'Etkin müşteri')).toContainText('18');
  await expect(card(page, 'Etkin kriter')).toContainText('18');
  await expect(card(page, 'Beklemede')).toContainText('0');
  await expect(card(page, 'Konum fark etmez')).toContainText('5');
  await expect(card(page, 'Konumsuz')).toContainText('0');
  await expect(card(page, 'Konumsuz')).toContainText('Konum belirtilmemiş kriterler');
  await expect(card(page, 'Veri başlangıcı')).toContainText(/\d{1,2} \S+ \d{4}/);
  const table = page.getByRole('table', { name: 'İllere göre talep' });
  const row = table.getByRole('row', { name: new RegExp(S.tax!.cityName) });
  // Ankara: 13 müşteri, 2 ilan, oran 6,5
  await expect(row).toContainText('13');
  await expect(row.getByRole('cell').nth(1)).toHaveText('2');
  await expect(row).toContainText('6,5');
  for (const note of [
    'Referans zamanı:',
    'Görünürlüğünüz:',
    'hücreler gösterilmez',
    'Arz = ofisinizin yayındaki ilanları (piyasa değil).',
    'Kırılım toplamları toplanmaz',
  ])
    await expect(page.getByRole('list', { name: 'Okuma notları' })).toContainText(note);
  await expect(page.getByRole('list', { name: 'Okuma notları' })).toContainText('ofisin bütün müşterileri');
  await expect(page.getByRole('link', { name: 'CSV indir' })).toBeVisible();
  // Harita: görünüm alanına gelince yüklenir; tek daire (Ankara ≥ 5)
  await page.getByRole('heading', { name: 'Talep haritası' }).scrollIntoViewIfNeeded();
  const mapRegion = page.getByRole('region', { name: /Talep haritası: 1 il/ });
  await expect(mapRegion).toBeVisible();
  await expect(page.locator('.leaflet-interactive')).toHaveCount(1);
  // Kişi verisi sayfada yok
  await expect(page.getByText(/Deneme Radar Kişi|Gizli başlık|gizli not/)).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot(page, 'radar-genel-desktop-1440');
});

test('TE-02 Bölge inişi, ayrı "geneli" satırı, <5 bağlantı değil, satılık / kiralık ayrı', async ({ page }) => {
  test.skip(!S.available, 'Talep Radar uygulanmamış');
  const { cityName, d1Name, d2Name, nb1Name, city } = S.tax!;
  await login(page, 'owner');
  await page.goto('/admin/analitik?sekme=talep');
  await page.getByRole('table', { name: 'İllere göre talep' }).getByRole('link', { name: cityName }).click();
  await expect(page).toHaveURL(new RegExp(`il=${city}`));
  const dt = page.getByRole('table', { name: `${cityName} ilçelerine göre talep` });
  const d1 = dt.getByRole('row', { name: new RegExp(d1Name) });
  await expect(d1).toContainText('10');
  await expect(d1).toContainText('5'); // 10 / 2
  const d2 = dt.getByRole('row', { name: new RegExp(d2Name) });
  await expect(d2).toContainText(SUP);
  await expect(d2.getByRole('link')).toHaveCount(0);
  // Telefonda gizli hücre tek satırdır; açıklaması tablonun altındadır
  const desk = page.viewportSize()!;
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await d2.getByRole('cell').first().locator('span').first().evaluate((e) => {
    const range = document.createRange();
    range.selectNode(e.firstChild!);
    return [range.getClientRects().length, getComputedStyle(e).whiteSpace];
  })).toEqual([1, 'nowrap']);
  await expect(page.getByText('<5: yetersiz veri. 1–4 müşteri varsa sayı gösterilmez.').first()).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.setViewportSize(desk);
  await expect(d2).toContainText('Portföyde ilan yok');
  await expect(dt.getByRole('row', { name: new RegExp(`${cityName} geneli`) })).toContainText('0');
  await d1.getByRole('link', { name: d1Name }).click();
  const nt = page.getByRole('table', { name: `${d1Name} mahallelerine göre talep` });
  await expect(nt.getByRole('row', { name: new RegExp(nb1Name) })).toContainText(SUP);
  await expect(nt.getByRole('row', { name: new RegExp(nb1Name) }).getByRole('link')).toHaveCount(0);
  // İlçe geneli: ilçe düzeyindeki 8 müşteri (mahalleye dağıtılmaz); 1 ilan mahallesiz
  const upper = nt.getByRole('row', { name: new RegExp(`${d1Name} geneli`) });
  await expect(upper).toContainText('8');
  // Kırıntıdan il düzeyine dönüş
  await page.getByRole('navigation', { name: 'Bölge düzeyi' }).getByRole('link', { name: cityName }).click();
  await expect(page.getByRole('table', { name: `${cityName} ilçelerine göre talep` })).toBeVisible();
  // Kiralık: form ile; 6 müşteri (satılıkla karışmaz)
  const form = page.getByRole('form', { name: 'Talep Radar filtreleri' });
  await form.getByLabel('İlan türü').selectOption('kiralik');
  await form.getByRole('button', { name: 'Uygula' }).click();
  await expect(page).toHaveURL(/tur=kiralik/);
  await expect(card(page, 'Etkin müşteri')).toContainText('6');
  await expect(page.getByRole('table', { name: `${cityName} ilçelerine göre talep` }).getByRole('row', { name: new RegExp(d1Name) })).toContainText('6');
  // Geçersiz tür → satılık; il olmadan ilçe reddedilir
  await page.goto(`/admin/analitik?sekme=talep&tur=hepsi&ilce=${S.tax!.d1}&kapsam=herkes`);
  const notice = page.getByRole('status').filter({ hasText: 'Geçersiz ilan türü' });
  await expect(notice).toContainText('Geçersiz ilan türü; satılık gösteriliyor.');
  await expect(notice).toContainText('İlçe filtresi için önce il seçin');
  await expect(notice).toContainText('Geçersiz kapsam; ofis geneli gösteriliyor.');
  await expect(card(page, 'Etkin müşteri')).toContainText('18');
  await expect(page.getByRole('table', { name: 'İllere göre talep' })).toBeVisible();
});

test('TE-03 Profil ve eğilim', async ({ page }) => {
  test.skip(!S.available, 'Talep Radar uygulanmamış');
  await login(page, 'owner');
  await page.goto('/admin/analitik?sekme=talep');
  await page.getByRole('navigation', { name: 'Talep Radar bölümleri' }).getByRole('link', { name: 'Talep profili' }).click();
  await expect(page).toHaveURL(/bolum=profil/);
  const budget = page.getByRole('table', { name: 'Bütçe bantları' });
  // [2M,4M) = 8 (3 M) + 3 (2,5 M) = 11; [4M,6M) = 2 → <5; tek bastırılmış hücre → en küçük görünür (belirtilmemiş 5) de gizlenir
  await expect(budget.getByRole('row', { name: /^2 M – 4 M/ })).toContainText('11');
  await expect(budget.getByRole('row', { name: /^4 M – 6 M/ })).toContainText(SUP);
  await expect(budget.getByRole('row', { name: /^Belirtilmemiş/ })).toContainText(SUP);
  await expect(page.getByText('Medyan üst sınır').locator('..')).toContainText('3.000.000');
  const rooms = page.getByRole('table', { name: 'Oda sayısına göre talep' });
  await expect(rooms.getByRole('row', { name: /^3\+1/ })).toContainText('8');
  await expect(rooms.getByRole('row', { name: /^Belirtilmemiş/ })).toContainText('10');
  await expect(page.getByRole('table', { name: 'Emlak türüne göre talep' }).getByRole('row', { name: /^Daire/ })).toContainText('8');
  await expect(page.getByText('Zorunlu özellik seçilmemiş.')).toBeVisible();
  // Eğilim (30 gün, haftalık): yalnız tamamlanmış haftalar
  await page.getByRole('navigation', { name: 'Talep Radar bölümleri' }).getByRole('link', { name: 'Eğilim' }).click();
  await expect(page).toHaveURL(/bolum=egilim/);
  await expect(page.getByText(/^Son tamamlanan dönem: \d{1,2} \S+ \d{4} – \d{1,2} \S+ \d{4}/)).toBeVisible();
  await expect(page.getByText('İstenen dönem')).toBeVisible();
  await expect(page.getByText(/Haftalık \(Pazartesi – Pazar\)/)).toBeVisible();
  // Toplam yeni talep: 8 + 2 + 3 + 2 = 15 tekil müşteri
  await expect(card(page, 'Yeni talep')).toContainText('15');
  const series = page.getByRole('table', { name: 'Dönemlere göre yeni, karşılanan ve iptal edilen talep' });
  await expect(series).toBeVisible();
  // 21 gün önceki hafta: 7 müşteri görünür
  // Görünür sayı müşteri listesine bağlantıdır (radar-list.spec.ts); gizli hücre değildir
  await expect(series.getByRole('cell', { name: '7 müşteri, listeyi aç', exact: true })).toHaveCount(1);
  await expect(series).toContainText(SUP);
  // Kısa dönem (7 gün): pencere 28 günden kısa → açıklama
  await page.getByRole('group', { name: 'Hazır dönem' }).getByRole('link', { name: '7 gün' }).click();
  await expect(page).toHaveURL(/donem=7/);
  await expect(page.getByText('Bu dönem için eğilim hesaplanamıyor')).toBeVisible();
});

test('TE-04 Roller ve paketler', async ({ page }) => {
  test.skip(!S.available, 'Talep Radar uygulanmamış');
  // Danışman (own): yalnız kendisine atanmış 2 müşteri → kartlar bastırılır
  await login(page, 'agent');
  await page.goto('/admin/analitik?sekme=talep');
  await expect(page.getByRole('heading', { name: 'Talep Radar', level: 1 })).toBeVisible();
  await expect(card(page, 'Etkin müşteri')).toContainText(SUP);
  await expect(page.getByRole('list', { name: 'Okuma notları' })).toContainText('yalnız size atanmış müşteriler');
  await expect(page.getByRole('link', { name: 'CSV indir' })).toHaveCount(0);
  await page.context().clearCookies();
  // Editör: analitik yetkisi yok → sayfa açılmaz
  await login(page, 'editor');
  await page.goto('/admin/analitik?sekme=talep');
  await expect(page).toHaveURL(/\/admin\/yetkisiz/);
  await expect(page.getByRole('link', { name: 'Talep Radar' })).toHaveCount(0);
  await page.context().clearCookies();
  // Başlangıç: sekme görünür, paket kartı
  await login(page, 'basic');
  await page.goto('/admin/analitik?sekme=talep');
  await expect(page.getByText('Talep Radar Profesyonel ve Kurumsal pakette')).toBeVisible();
  await page.context().clearCookies();
  // Askıdaki ofis: abonelik 60 gün önce bitmiş, abonelik politikası açık
  await login(page, 'sus');
  await service!.from('platform_settings').update({ enforce_subscription_policy: true }).eq('id', true);
  try {
    await service!
      .from('subscriptions')
      .update({ status: 'expired', renewal_at: new Date(Date.now() - 60 * 86_400_000).toISOString() })
      .eq('organization_id', S.sus!);
    await page.goto('/admin/analitik?sekme=talep');
    await expect(page.getByText('Talep Radar şu anda kapalı')).toBeVisible();
  } finally {
    await service!
      .from('platform_settings')
      .update({ enforce_subscription_policy: S.before?.enforce_subscription_policy ?? false })
      .eq('id', true);
  }
  // Kısıtlama uygulanmıyorken de kapalıdır: yazı "askıda" demez
  for (const path of ['/admin/analitik?sekme=talep', '/admin/eslesmeler']) {
    await page.goto(path);
    await expect(page.locator('main').getByText('Abonelik ya da deneme süreniz bittiği için')).toBeVisible();
    await expect(page.locator('main')).not.toContainText(/askıda/i);
  }
});

test('TE-05 CSV', async ({ page }) => {
  test.skip(!S.available, 'Talep Radar uygulanmamış');
  await login(page, 'owner');
  await page.goto(`/admin/analitik?sekme=talep&il=${S.tax!.city}`);
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'CSV indir' }).click()]);
  expect(download.suggestedFilename()).toMatch(/-talep-radar-satilik-\d{4}-\d{2}-\d{2}\.csv$/);
  const csv = await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'));
  for (const h of [
    'Referans zamanı:',
    'Filtre: ilan türü Satılık',
    'k-anonimlik (k=5)',
    'Arz = ofisinizin yayındaki ilanları (piyasa değil).',
    'Kırılım toplamları toplanmaz',
  ])
    expect(csv).toContain(h);
  expect(csv).toContain(`${S.tax!.d1Name};10;;2;5`);
  // Bütçe istatistiği ayrı Değer sütununda; müşteri sütunu boş
  expect(csv).toContain('Değer (tutar)');
  expect(csv).toContain('Üst sınır medyanı (TRY);;;;;3000000');
  // Bastırılmış D2 → "<5", hiçbir zaman 3
  expect(csv).toContain(`${S.tax!.d2Name};<5;;0;Portföyde ilan yok`);
  expect(csv).not.toMatch(new RegExp(`${S.tax!.d2Name};3`));
  expect(csv).not.toMatch(/Deneme Radar Kişi|0555 77|Gizli başlık|gizli not/);
  const audit = await service!.from('audit_logs').select('action, target_type, metadata').eq('organization_id', S.pro!).eq('action', 'data.exported');
  const row = (audit.data ?? []).find((a) => a.target_type === 'talep_radar');
  expect(row).toBeTruthy();
  expect(JSON.stringify(row!.metadata)).not.toMatch(/customers|criteria/);
  // Başka köken
  const cross = await page.request.get('/api/admin/analitik/talep', { headers: { 'sec-fetch-site': 'cross-site' } });
  expect(cross.status()).toBe(403);
  // Geçersiz süzgeç dosyada düzeltilmez
  expect((await page.request.get(`/api/admin/analitik/talep?ilce=${S.tax!.d1}`)).status()).toBe(400);
  expect((await page.request.get('/api/admin/analitik/talep?kapsam=herkes')).status()).toBe(400);
  await page.context().clearCookies();
  await login(page, 'agent');
  expect((await page.request.get('/api/admin/analitik/talep')).status()).toBe(403);
});

const GAP_SQL = 'supabase/pending/20270517000001_demand_radar_gap.sql';

test('TE-06 Boşluk: karşılanmamış talep, en çok aranan ilanlar, ayrı yükleme ve hata yalıtımı', async ({ page }) => {
  test.skip(!S.available || !S.gap, 'Talep Radar boşluk uygulanmamış');
  const { cityName, d1Name, d2Name, city } = S.tax!;
  await login(page, 'owner');
  await page.goto('/admin/analitik?sekme=talep&bolum=bosluk');
  const sections = page.getByRole('navigation', { name: 'Talep Radar bölümleri' });
  await expect(sections.getByRole('link', { name: 'Karşılanmamış talep' })).toHaveAttribute('aria-current', 'page');
  // Etkin 18; tam eşleşen: D1 8 + N1 2 + konum fark etmez 5 = 15 → karşılanmamış 3 (D2) → bastırılır
  await expect(card(page, 'Etkin müşteri')).toContainText('18');
  await expect(card(page, 'Hiçbir ilanla tam eşleşmeyen')).toContainText(SUP);
  const form = page.getByRole('form', { name: 'Talep Radar filtreleri' });
  await expect(form.getByLabel('Para birimi')).toHaveCount(0);
  const rt = page.getByRole('table', { name: 'Bölgelere göre karşılanmamış talep' });
  const cityRow = rt.getByRole('row', { name: new RegExp(cityName) });
  await expect(cityRow).toContainText('13');
  await expect(cityRow).toContainText(SUP);
  await expect(cityRow).toContainText('İlan var, kriterlere uyan yok');
  await expect(page.getByRole('list', { name: 'Okuma notları' })).toContainText('Yalnız tam eşleşme sayılır:');
  await cityRow.getByRole('link', { name: cityName }).click();
  await expect(page).toHaveURL(new RegExp(`bolum=bosluk.*il=${city}|il=${city}.*bolum=bosluk`));
  // D1: talep 10, hepsi D1 ilanıyla tam → 0 · D2: talep 3 (<5), D2'de ilan yok
  const d1 = page.getByRole('table', { name: 'Bölgelere göre karşılanmamış talep' }).getByRole('row', { name: new RegExp(d1Name) });
  await expect(d1.getByRole('cell').nth(0)).toHaveText('10 müşteri, listeyi aç');
  await expect(d1.getByRole('cell').nth(1)).toHaveText('0');
  const d2 = page.getByRole('table', { name: 'Bölgelere göre karşılanmamış talep' }).getByRole('row', { name: new RegExp(d2Name) });
  await expect(d2).toContainText('Portföyde ilan yok');
  await expect(d2.getByRole('link')).toHaveCount(0);

  // En çok aranan ilanlar: p1 15 (D1 8 + N1 2 + fark etmez 5), p2 13 (mahallesiz ilan N1'e uymaz)
  await page.goto('/admin/analitik?sekme=talep&bolum=ilanlar');
  const lt = page.getByRole('table', { name: 'En çok aranan ilanlar' });
  const rows = lt.locator('tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Deneme Radar İlan p1');
  await expect(rows.nth(0).getByRole('cell').last()).toHaveText('15');
  await expect(rows.nth(1)).toContainText('Deneme Radar İlan p2');
  await expect(rows.nth(1).getByRole('cell').last()).toHaveText('13');
  await expect(page.getByText(/Deneme Radar Kişi|Gizli başlık|gizli not/)).toHaveCount(0);
  const link = rows.nth(0).getByRole('link', { name: 'Deneme Radar İlan p1' });
  await expect(link).toHaveAttribute('href', /^\/admin\/ilanlar\/[0-9a-f-]{36}#uygun-musteriler$/);
  await link.click();
  await expect(page).toHaveURL(/\/admin\/ilanlar\/[0-9a-f-]{36}(\?[^#]*)?#uygun-musteriler$/);
  await expect(page.locator('#uygun-musteriler').getByRole('heading', { name: 'Uygun müşteriler' })).toBeVisible();

  // Danışman (own): yalnız kendi 2 müşterisi → iki ilan da "1–4"
  await page.context().clearCookies();
  await login(page, 'agent');
  await page.goto('/admin/analitik?sekme=talep&bolum=ilanlar');
  const at = page.getByRole('table', { name: 'En çok aranan ilanlar' }).locator('tbody tr');
  await expect(at).toHaveCount(2);
  for (const i of [0, 1]) await expect(at.nth(i).getByRole('cell').last()).toHaveText('1–4');

  // Hata yalıtımı: boşluk fonksiyonu beklenmeyen hata verirse yalnız bölüm "yüklenemedi"; süzgeç, gezinme ve Genel çalışır
  psql(`create or replace function public.crm_radar_gap(p_org uuid, p_filters jsonb default '{}'::jsonb) returns jsonb language plpgsql stable
        security invoker set search_path = '' as $$ begin raise exception 'e2e boşluk hatası' using errcode = 'XX000'; end; $$;`);
  try {
    // Önbellek (kullanıcı + süzgeç, 60 sn) bu süzgeçte boş: kategori süzgeci daha önce istenmedi
    await page.goto('/admin/analitik?sekme=talep&bolum=bosluk&kategori=konut');
    await expect(page.getByRole('heading', { name: 'Talep Radar', level: 1 })).toBeVisible();
    await expect(page.getByRole('alert').filter({ hasText: 'Bu bölüm yüklenemedi' })).toBeVisible();
    await expect(page.getByText("Talep Radar'ın diğer bölümleri etkilenmedi")).toBeVisible();
    await expect(page.getByRole('form', { name: 'Talep Radar filtreleri' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Talep Radar bölümleri' }).getByRole('link', { name: 'Genel' })).toBeVisible();
    await page.getByRole('navigation', { name: 'Talep Radar bölümleri' }).getByRole('link', { name: 'Genel' }).click();
    await expect(page.getByRole('table', { name: 'İllere göre talep' })).toBeVisible();
  } finally {
    execFileSync('psql', [dbUrl!, '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-f', GAP_SQL], { encoding: 'utf8' });
  }

  // KARAYS Match'i olmayan ofis (Başlangıç + ofise özel Talep Radar hakkı): Radar açılır, boşluk paket kartı
  const basicOrg = psql(`select organization_id from public.organization_members where user_id = '${S.users.basic.id}'`);
  const grant = await service!.from('org_feature_grants').insert({ organization_id: basicOrg, feature_key: 'analytics.demand', enabled: true, reason: 'e2e-p53' });
  expect(grant.error).toBeNull();
  try {
    await page.context().clearCookies();
    await login(page, 'basic');
    await page.goto('/admin/analitik?sekme=talep&bolum=bosluk');
    await expect(page.getByText('Karşılanmamış talep KARAYS Match ile çalışır')).toBeVisible();
    await page.goto('/admin/analitik?sekme=talep');
    await expect(card(page, 'Etkin müşteri')).toContainText('0');
  } finally {
    await service!.from('org_feature_grants').delete().eq('organization_id', basicOrg).eq('feature_key', 'analytics.demand');
  }
});

test('TE-07 Erişilebilirlik: 360 / 390 px, klavye, tablo başlıkları', async ({ page }) => {
  test.skip(!S.available, 'Talep Radar uygulanmamış');
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, 'owner');
  await page.goto('/admin/analitik?sekme=talep');
  await expect(page.getByRole('table', { name: 'İllere göre talep' })).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await shot(page, 'radar-genel-mobile-390');
  await page.setViewportSize({ width: 360, height: 780 });
  for (const bolum of [
    '',
    '&bolum=profil',
    '&bolum=egilim',
    ...(S.gap ? ['&bolum=bosluk', '&bolum=ilanlar'] : []),
    `&il=${S.tax!.city}`,
    `&il=${S.tax!.city}&ilce=${S.tax!.d1}`,
  ]) {
    await page.goto(`/admin/analitik?sekme=talep${bolum}`);
    await expect(page.getByRole('heading', { name: 'Talep Radar', level: 1 })).toBeVisible();
    expect(await overflow(page), bolum).toBeLessThanOrEqual(0);
  }
  // Tablo başlıkları: caption, sütun (scope=col) ve satır (scope=row) başlıkları
  await page.goto('/admin/analitik?sekme=talep');
  const table = page.getByRole('table', { name: 'İllere göre talep' });
  await expect(table.locator('thead th[scope="col"]')).toHaveCount(4);
  await expect(table.locator('tbody th[scope="row"]').first()).toBeVisible();
  // Klavye: bölüm bağlantısına Tab ile gelinip Enter ile geçilir
  const profil = page.getByRole('navigation', { name: 'Talep Radar bölümleri' }).getByRole('link', { name: 'Talep profili' });
  await profil.focus();
  await expect(profil).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/bolum=profil/);
  // Süzgeç formu klavyeyle: il → ilçe → Uygula
  const form = page.getByRole('form', { name: 'Talep Radar filtreleri' });
  // Yazarak il, ardından Uygula beklemeden ilçe
  for (const [ad, yer] of [['İl', S.tax!.cityName], ['İlçe', S.tax!.d1Name]] as const) {
    const alan = form.getByRole('combobox', { name: ad, exact: true });
    await expect(alan).toBeEnabled();
    await alan.focus();
    await page.keyboard.type(yer);
    await expect(alan).toHaveAttribute('aria-activedescendant', /.+/);
    await page.keyboard.press('Enter');
    await expect(alan).toHaveValue(yer);
  }
  await form.getByRole('button', { name: 'Uygula' }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(`[?&]il=${S.tax!.city}(&|$)`));
  await expect(page).toHaveURL(new RegExp(`[?&]ilce=${S.tax!.d1}(&|$)`));
  await expect(page).toHaveURL(/bolum=profil/);
  await expect(page.getByRole('form', { name: 'Talep Radar filtreleri' }).getByRole('combobox', { name: 'İlçe', exact: true })).toHaveValue(S.tax!.d1Name);
});
