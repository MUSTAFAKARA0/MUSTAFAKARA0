import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { konumSec } from '../support/konum-sec';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * P2-D · Panelde arama kriterleri (supabase/pending/20261222000001_search_criteria.sql).
 *
 *  SCU-01  Sahip: müşteri › Arama kriterleri; iki bağımsız kriter (konut + arsa), zorunlu / tercih özellikler, karşılaştırma
 *          görünümü, düzenleme (sürüm ve geçmiş), durum değişikliği
 *  SCU-02  Talep detayı › Kritere dönüştür: serbest metin otomatik çevrilmez, referans olarak gösterilir; kayıt talebe bağlanır
 *  SCU-03  Danışman ('own'): başkasının müşterisinin kriterlerini göremez; kendi müşterisine ekler
 *  SCU-04  Başlangıç paketi (matris açık): kriter oluşturur
 *  SCU-05  Mobil (390 px): kriter sekmesi ve düzenleyici taşmasız
 *
 * Kendi geçici kiracılarını oluşturur ve siler; demo kiracısına dokunmaz. SC uygulanmamışsa atlanır.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const SHOT_DIR = process.env.SHOT_DIR;

test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Scu-${randomBytes(6).toString('hex')}-7c`;
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
type Key = 'owner' | 'agent' | 'basic';
const S: { available?: boolean; orgs: string[]; users: Record<string, { id: string; email: string }>; ids: Record<string, string>; matrixBefore?: boolean } = {
  orgs: [],
  users: {},
  ids: {},
};

async function makeOrg(tag: string, plan: 'profesyonel' | 'baslangic') {
  const org = await service!
    .from('organizations')
    .insert({ slug: `scu-${tag}-${RUN}`, name: `Kriter ${tag} ${RUN}`, reference_prefix: await freePrefix(service!, 'R'), status: 'active' })
    .select('id')
    .single();
  if (org.error) throw org.error;
  S.orgs.push(org.data.id);
  await service!
    .from('organization_settings')
    .insert({ organization_id: org.data.id, display_name: `Kriter Ofisi ${tag} ${RUN}`, address_city: 'Ankara', service_area: 'Ankara' });
  const sub = await service!.from('subscriptions').insert({ organization_id: org.data.id, plan_id: plan, status: 'active' });
  if (sub.error) throw sub.error;
  return org.data.id as string;
}

async function makeMember(key: Key, orgId: string, role: 'owner' | 'agent', name: string) {
  const email = `scu-${RUN}-${key}@example.test`;
  const { data, error } = await service!.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: name } });
  if (error) throw error;
  S.users[key] = { id: data.user.id, email };
  const m = await service!.from('organization_members').insert({ organization_id: orgId, user_id: data.user.id, role, status: 'active' });
  if (m.error) throw m.error;
  await service!.from('profiles').update({ full_name: name }).eq('id', data.user.id);
}

async function insert(table: string, row: Record<string, unknown>, key: string) {
  const r = await service!.from(table).insert(row).select('id').single();
  if (r.error) throw r.error;
  S.ids[key] = (r.data as { id: string }).id;
}

test.beforeAll(async () => {
  const probe = await service!.from('search_criteria').select('id').limit(1);
  S.available = !probe.error;
  if (!S.available) return;
  const ps = await service!.from('platform_settings').select('enforce_feature_matrix').eq('id', true).single();
  S.matrixBefore = ps.data?.enforce_feature_matrix;
  await service!.from('platform_settings').update({ enforce_feature_matrix: true }).eq('id', true);
  const pro = await makeOrg('pro', 'profesyonel');
  const basic = await makeOrg('bas', 'baslangic');
  await makeMember('owner', pro, 'owner', 'Deneme Kriter Sahip');
  await makeMember('agent', pro, 'agent', 'Deneme Kriter Danışman');
  await makeMember('basic', basic, 'owner', 'Deneme Başlangıç Sahip');
  await service!.from('crm_settings').update({ agent_scope: 'own' }).eq('organization_id', pro);
  await insert('customers', { organization_id: pro, full_name: 'Deneme Gül Alıcı', phone: '0555 200 00 01' }, 'c1');
  await insert('customers', { organization_id: pro, full_name: 'Deneme Hakan Danışan', phone: '0555 200 00 02', assigned_to: S.users.agent.id }, 'c2');
  await insert(
    'leads',
    {
      organization_id: pro,
      customer_id: S.ids.c1,
      message: 'Eryaman civarında 3+1 arıyorum, 4-5 milyon',
      budget_min: 4_000_000,
      budget_max: 5_000_000,
      currency: 'TRY',
      desired_location: 'Eryaman / Elvankent',
      intent: 'buy',
      assigned_to: S.users.owner.id,
    },
    'l1',
  );
  await insert('customers', { organization_id: basic, full_name: 'Deneme Başlangıç Müşteri', phone: '0555 200 00 09' }, 'cb');
});

test.afterAll(async () => {
  if (!service) return;
  if (S.matrixBefore !== undefined) await service.from('platform_settings').update({ enforce_feature_matrix: S.matrixBefore }).eq('id', true);
  for (const id of S.orgs) await service.from('organizations').delete().eq('id', id);
  for (const u of Object.values(S.users)) await service.auth.admin.deleteUser(u.id);
});

async function login(page: Page, key: Key) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(S.users[key].email);
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).not.toHaveURL(/\/giris/);
}

async function shot(page: Page, name: string) {
  if (!SHOT_DIR) return;
  await page.screenshot({ path: `${SHOT_DIR}/${test.info().project.name}-${name}.png`, fullPage: true });
}

const dialog = (page: Page) => page.getByRole('dialog');
/** Düğme çubuğu pencerenin dibinde mi (kesirli piksel dışında): altında boşluk kalırsa kaydırılan yazı oradan görünür */
const underBar = (page: Page) => dialog(page).evaluate((d) => {
  const bar = d.querySelector('button[type="submit"]')!.parentElement!;
  const flush = () => Math.abs(d.getBoundingClientRect().bottom - bar.getBoundingClientRect().bottom) <= 1;
  d.scrollTop = 0;
  const top = flush();
  d.scrollTop = d.scrollHeight;
  return { scrolls: d.scrollHeight > d.clientHeight, top, end: flush(), wide: d.scrollWidth > d.clientWidth };
});

test('SCU-01 müşteri › arama kriterleri: iki kriter, karşılaştırma, düzenleme, durum', async ({ page }) => {
  test.skip(!S.available, 'SC uygulanmamış');
  await login(page, 'owner');
  await page.goto(`/admin/musteriler/${S.ids.c1}`);
  await page.getByRole('navigation', { name: 'Müşteri bölümleri' }).getByRole('link', { name: 'Arama kriterleri' }).click();
  await expect(page).toHaveURL(/sekme=kriterler/);
  await expect(page.getByText('Henüz arama kriteri yok')).toBeVisible();

  // 1) Konut kriteri
  await page.getByRole('button', { name: 'Yeni kriter' }).click();
  const d = dialog(page);
  await d.getByLabel(/^Kısa başlık/).fill('Aile dairesi');
  await d.getByRole('button', { name: 'Konut' }).click();
  await d.getByRole('button', { name: 'Daire' }).click();
  await d.getByRole('button', { name: '3+1' }).click();
  await d.getByRole('button', { name: '4+1' }).click();
  await konumSec(d.getByRole('combobox', { name: 'İl', exact: true }), 'Ankara');
  await konumSec(d.getByRole('combobox', { name: /^İlçe/ }), 'Etimesgut');
  await d.getByRole('button', { name: 'Konumu ekle' }).click();
  await d.getByRole('textbox', { name: /En az \(/ }).fill('4.000.000');
  await d.getByRole('textbox', { name: /En çok \(/ }).fill('6.000.000');
  await d.getByLabel('Para birimi').selectOption('TRY');
  await d.getByRole('textbox', { name: 'En az m²' }).fill('110');
  await d.getByText('Özellikler (zorunlu / tercih)').click();
  const kapici = d.getByRole('button', { name: /Kapıcı/ });
  await kapici.click(); // tercih
  await expect(kapici).toHaveAttribute('data-state', 'preferred');
  const havuz = d.getByRole('button', { name: /Yüzme Havuzu/i });
  await havuz.click();
  await havuz.click(); // zorunlu
  await expect(havuz).toHaveAttribute('data-state', 'required');
  await shot(page, 'scu-duzenleyici');
  await d.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByText('Arama kriteri eklendi.')).toBeVisible();
  const list = page.getByRole('list', { name: 'Arama kriterleri' });
  await expect(list.getByRole('heading', { name: 'Aile dairesi' })).toBeVisible();
  await expect(list.getByText('3+1, 4+1')).toBeVisible();
  await expect(list.getByText(/Etimesgut/)).toBeVisible();

  // 2) Arsa kriteri (kiralık değil, satılık; bütçe fark etmez; oda alanı yok)
  await page.getByRole('button', { name: 'Yeni kriter' }).click();
  await d.getByLabel(/^Kısa başlık/).fill('Yatırımlık arsa');
  await d.getByRole('button', { name: 'Arsa' }).click();
  await expect(d.getByText('Oda sayısı')).toHaveCount(0);
  await d.getByRole('button', { name: 'Fark etmez' }).first().click();
  await d.getByLabel('Konum fark etmez').check();
  await d.getByLabel('Bütçe fark etmez').check();
  await d.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByText('Arama kriteri eklendi.').last()).toBeVisible();
  await expect(list.getByRole('heading', { name: 'Yatırımlık arsa' })).toBeVisible();
  await shot(page, 'scu-kartlar');

  // Karşılaştırma görünümü
  await page.getByRole('radio', { name: 'Karşılaştır' }).click();
  const table = page.getByRole('table', { name: 'Arama kriterlerinin karşılaştırması' });
  await expect(table).toBeVisible();
  await expect(table.getByRole('columnheader', { name: /Aile dairesi/ })).toBeVisible();
  await expect(table.getByRole('row', { name: /Bütçe/ })).toContainText('Fark etmez');
  await shot(page, 'scu-karsilastir');
  await page.getByRole('radio', { name: 'Kartlar' }).click();

  // Düzenleme: sürüm 2, geçmişte iki kayıt
  await list.getByRole('button', { name: 'Aile dairesi düzenle' }).click();
  await d.getByRole('textbox', { name: /En çok \(/ }).fill('6.500.000');
  await d.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByText('Arama kriteri güncellendi.')).toBeVisible();
  const card = list.locator(':scope > li').filter({ hasText: 'Aile dairesi' });
  await expect(card).toContainText('· v2');
  await card.getByText(/Değişiklik geçmişi/).click();
  await expect(card).toContainText('Güncellendi');

  // Durum: beklemede
  await card.getByLabel('Aile dairesi durumu').selectOption('on_hold');
  await expect(page.getByText('Kriter durumu güncellendi.')).toBeVisible();
  await expect(card).toContainText('Beklemede');
  const db = await service!.from('search_criteria').select('status, version, budget_max').eq('customer_id', S.ids.c1).eq('title', 'Aile dairesi').single();
  expect(db.data?.status).toBe('on_hold');
  expect(Number(db.data?.budget_max)).toBe(6_500_000);
});

test('SCU-02 talep detayı › kritere dönüştür (kullanıcı onaylı)', async ({ page }) => {
  test.skip(!S.available, 'SC uygulanmamış');
  await login(page, 'owner');
  await page.goto(`/admin/talepler/${S.ids.l1}`);
  const panel = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Arama kriterleri', exact: true }) });
  await expect(panel.getByText(/henüz yapılandırılmış arama kriteri oluşturulmadı/)).toBeVisible();
  await panel.getByRole('button', { name: 'Kritere dönüştür' }).click();
  const d = dialog(page);
  await expect(d.getByText('Talepteki serbest bilgiler (otomatik aktarılmaz, kontrol edip doldurun)')).toBeVisible();
  await expect(d.getByText('Eryaman / Elvankent')).toBeVisible();
  // Bütçe başlangıç değeri talepten gelir (kullanıcı görüp onaylar)
  await expect(d.getByRole('textbox', { name: /En az \(/ })).toHaveValue('4.000.000');
  await shot(page, 'scu-donustur');
  await d.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByText('Arama kriteri eklendi.')).toBeVisible();
  await expect(panel.getByText(/Satılık/)).toBeVisible();
  const row = await service!.from('search_criteria').select('lead_id, source').eq('lead_id', S.ids.l1).single();
  expect(row.data?.source).toBe('lead');
  // Serbest metin alanları korunur
  const lead = await service!.from('leads').select('desired_location, budget_min').eq('id', S.ids.l1).single();
  expect(lead.data?.desired_location).toBe('Eryaman / Elvankent');
});

test("SCU-03 danışman ('own'): yalnız kendi müşterisi", async ({ page }) => {
  test.skip(!S.available, 'SC uygulanmamış');
  await login(page, 'agent');
  const res = await page.goto(`/admin/musteriler/${S.ids.c1}?sekme=kriterler`);
  expect(res?.status()).toBe(404);
  await page.goto(`/admin/musteriler/${S.ids.c2}?sekme=kriterler`);
  await page.getByRole('button', { name: 'Yeni kriter' }).click();
  const d = dialog(page);
  await d.getByRole('radio', { name: 'Kiralamak' }).click();
  await d.getByRole('button', { name: 'Ticari' }).click();
  await d.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByText('Arama kriteri eklendi.')).toBeVisible();
  await expect(page.getByText(/Kiralık · Ticari/).first()).toBeVisible();
});

test('SCU-04 Başlangıç paketi kriter oluşturur', async ({ page }) => {
  test.skip(!S.available, 'SC uygulanmamış');
  await login(page, 'basic');
  await page.goto(`/admin/musteriler/${S.ids.cb}?sekme=kriterler`);
  await page.getByRole('button', { name: 'Yeni kriter' }).click();
  await dialog(page).getByRole('button', { name: 'Konut' }).click();
  await dialog(page).getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByText('Arama kriteri eklendi.')).toBeVisible();
});

test('SCU-05 mobil: kriter sekmesi ve düzenleyici', async ({ page }) => {
  test.skip(!S.available, 'SC uygulanmamış');
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, 'owner');
  await page.goto(`/admin/musteriler/${S.ids.c1}?sekme=kriterler`);
  await expect(page.getByRole('list', { name: 'Arama kriterleri' })).toBeVisible();
  const overflow = async () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await shot(page, 'scu-mobil');
  await page.getByRole('button', { name: 'Yeni kriter' }).click();
  await expect(dialog(page)).toBeVisible();
  await shot(page, 'scu-mobil-duzenleyici');
  for (const size of [{ width: 390, height: 844 }, { width: 1280, height: 600 }]) {
    await page.setViewportSize(size);
    expect(await underBar(page), `${size.width} px`).toEqual({ scrolls: true, top: true, end: true, wide: false });
  }
  await dialog(page).getByRole('button', { name: 'Vazgeç' }).click();
});
