import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * P2-E · CRM analitik ekranları ve talep devri zaman çizelgesi (supabase/pending/20270115000001…2).
 *
 *  AN-E01  Satış (Kurumsal sahip): özet kartları, "Nasıl hesaplanır?" klavyeyle açılır, huni, kaynak tablosu; kaynak bağlantısı
 *          talepler listesini AYNI dönem + kaynak süzgeciyle açar ve aynı sayıyı gösterir; özel tarih aralığı formu
 *  AN-E02  Ekip (Kurumsal sahip): danışman satırı, atanmamış satırı, ofis toplamı; sıralama (aria-sort); CSV yalnız toplamlar
 *  AN-E03  Danışman: Ekip sekmesi yok, doğrudan adres "yöneticilere açık"; CSV 403; "Kendi taleplerim" kapsamı
 *  AN-E04  Profesyonel: Ekip yok; Başlangıç: Satış "paketinizde yok", Etkileşim çalışır
 *  AN-E05  Talep zaman çizelgesi: devir kayıtları (atandı / devredildi / işlemi yapan)
 *  AN-E06  Mobil (390 / 320 px), tablet (768 px) ve koyu tema: taşma yok
 *  AN-E07  Yeni randevu penceresi 14.10 gibi saati kabul eder
 *  AN-E08  Talep geçmişi: sistem kaydında "Sistem" bir kez yazar
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const SHOT_DIR = process.env.SHOT_DIR;

test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Ane-${randomBytes(6).toString('hex')}-7c`;
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
type Key = 'owner' | 'agent' | 'proOwner' | 'basic';
const S: {
  available?: boolean;
  orgs: string[];
  users: Record<string, { id: string; email: string }>;
  ids: Record<string, string>;
  matrixBefore?: boolean;
  ent?: string;
} = {
  orgs: [],
  users: {},
  ids: {},
};

async function makeOrg(tag: string, plan: 'kurumsal' | 'profesyonel' | 'baslangic') {
  const org = await service!
    .from('organizations')
    .insert({ slug: `ane-${tag}-${RUN}`, name: `Analitik ${tag} ${RUN}`, reference_prefix: await freePrefix(service!, 'Q'), status: 'active' })
    .select('id')
    .single();
  if (org.error) throw org.error;
  S.orgs.push(org.data.id);
  await service!
    .from('organization_settings')
    .insert({ organization_id: org.data.id, display_name: `Analitik Ofisi ${tag} ${RUN}`, address_city: 'Ankara', service_area: 'Ankara' });
  const sub = await service!.from('subscriptions').insert({ organization_id: org.data.id, plan_id: plan, status: 'active' });
  if (sub.error) throw sub.error;
  return org.data.id as string;
}

async function makeMember(key: Key, orgId: string, role: 'owner' | 'agent', name: string) {
  const email = `ane-${RUN}-${key}@example.test`;
  const { data, error } = await service!.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: name } });
  if (error) throw error;
  S.users[key] = { id: data.user.id, email };
  const m = await service!.from('organization_members').insert({ organization_id: orgId, user_id: data.user.id, role, status: 'active' });
  if (m.error) throw m.error;
  await service!.from('profiles').update({ full_name: name }).eq('id', data.user.id);
}

test.beforeAll(async () => {
  const probe = await service!.rpc('crm_analytics', {
    p_org: '00000000-0000-0000-0000-000000000000',
    p_from: '2026-01-01',
    p_to: '2026-01-02',
    p_as_of: new Date().toISOString(),
  });
  S.available = !(probe.error && /PGRST202|Could not find/.test(`${probe.error.code} ${probe.error.message}`));
  if (!S.available) return;
  const ps = await service!.from('platform_settings').select('enforce_feature_matrix').eq('id', true).single();
  S.matrixBefore = ps.data?.enforce_feature_matrix;
  await service!.from('platform_settings').update({ enforce_feature_matrix: true }).eq('id', true);
  const ent = await makeOrg('ent', 'kurumsal');
  S.ent = ent;
  await makeMember('owner', ent, 'owner', 'Deneme Analitik Sahip');
  await makeMember('agent', ent, 'agent', 'Deneme Analitik Danışman');
  await makeMember('proOwner', await makeOrg('pro', 'profesyonel'), 'owner', 'Deneme Pro Sahip');
  await makeMember('basic', await makeOrg('bas', 'baslangic'), 'owner', 'Deneme Başlangıç Sahip');
  // 6 talep (web 4, telefon 2): 5'inde danışmanın arama kaydı (medyan gösterilir), 3'ünde randevu
  for (let i = 1; i <= 6; i++) {
    const c = await service!
      .from('customers')
      .insert({ organization_id: ent, full_name: `Deneme Analitik Müşteri ${i}`, phone: `0555 600 ${RUN.slice(0, 2)} 0${i}` })
      .select('id')
      .single();
    if (c.error) throw c.error;
    const l = await service!
      .from('leads')
      .insert({ organization_id: ent, customer_id: c.data.id, source: i <= 4 ? 'website' : 'phone', assigned_to: S.users.agent.id })
      .select('id')
      .single();
    if (l.error) throw l.error;
    S.ids[`l${i}`] = l.data.id;
    if (i <= 5) {
      const a = await service!
        .from('lead_activities')
        .insert({ organization_id: ent, lead_id: l.data.id, kind: 'call', body: 'Deneme arama', created_by: S.users.agent.id });
      if (a.error) throw a.error;
    }
    if (i <= 3) {
      const ap = await service!.from('appointments').insert({
        organization_id: ent,
        customer_id: c.data.id,
        lead_id: l.data.id,
        assigned_to: S.users.agent.id,
        scheduled_at: new Date(Date.now() + 86_400_000).toISOString(),
        status: 'confirmed',
      });
      if (ap.error) throw ap.error;
    }
  }
  // Devir: danışman → sahip → danışman (zaman çizelgesi)
  await service!.from('leads').update({ assigned_to: S.users.owner.id }).eq('id', S.ids.l1);
  await service!.from('leads').update({ assigned_to: S.users.agent.id }).eq('id', S.ids.l1);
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
  await expect(page).toHaveURL(/\/admin\/bugun(\?|$)/);
}
async function shot(page: Page, name: string) {
  if (!SHOT_DIR) return;
  await page.screenshot({ path: `${SHOT_DIR}/${test.info().project.name}-${name}.png`, fullPage: true });
}
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const tabs = (page: Page) => page.getByRole('navigation', { name: 'Analitik bölümleri' });
const card = (page: Page, label: string) => page.getByRole('region', { name: label });

test('AN-E01 Satış: kartlar, açıklama, huni, kaynak bağlantısı, özel aralık', async ({ page }) => {
  test.skip(!S.available, 'AN uygulanmamış');
  await login(page, 'owner');
  await page.goto('/admin/analitik?sekme=satis');
  await expect(page.getByRole('heading', { name: 'Satış analitiği' })).toBeVisible();
  await expect(tabs(page).getByRole('link', { name: 'Satış' })).toHaveAttribute('aria-current', 'page');
  await expect(card(page, 'Yeni talep')).toContainText('6');
  await expect(card(page, 'İlk yanıt süresi (medyan)')).toContainText('5 yanıtlanan talep');
  await expect(card(page, 'Yanıtlanmamış açık talep')).toContainText('1');
  // 3/6 randevu: oran payda ≥ 5 → %50
  await expect(card(page, 'Randevuya dönüşüm')).toContainText('%50');
  await expect(card(page, 'Randevuya dönüşüm')).toContainText('3 / 6');
  // "Nasıl hesaplanır?" klavyeyle açılır
  const summary = card(page, 'İlk yanıt süresi (medyan)').getByText('Nasıl hesaplanır?');
  await summary.focus();
  await page.keyboard.press('Enter');
  await expect(card(page, 'İlk yanıt süresi (medyan)').getByText(/doğrulanmış bir telefon görüşmesi değildir/)).toBeVisible();
  await expect(page.getByRole('list', { name: 'Satış hunisi aşamaları' })).toBeVisible();
  await shot(page, 'an-satis');
  // Kaynak → talepler listesi aynı süzgeçle
  const row = page.getByRole('table', { name: 'Kaynağa göre talepler' }).getByRole('row', { name: /Web sitesi/ });
  await expect(row).toContainText('4');
  await row.getByRole('link', { name: 'Web sitesi' }).click();
  await expect(page).toHaveURL(/\/admin\/talepler\?.*kaynak=website/);
  await expect(page).toHaveURL(/bas=\d{4}-\d{2}-\d{2}.*bit=\d{4}-\d{2}-\d{2}/);
  // Liste aynı süzgeçle aynı sayıyı gösterir
  await expect(page.getByText(/^4 talep · Oluşturma tarihi:/)).toBeVisible();
  // Özel aralık: geçmiş bir hafta → talep yok
  await page.goto('/admin/analitik?sekme=satis');
  const form = page.getByRole('form', { name: 'Özel tarih aralığı' });
  await form.getByLabel('Başlangıç').fill('2026-01-01');
  await form.getByLabel('Bitiş').fill('2026-01-07');
  await form.getByRole('button', { name: 'Uygula' }).click();
  await expect(page).toHaveURL(/bas=2026-01-01&bit=2026-01-07/);
  await expect(card(page, 'Yeni talep')).toContainText('0');
  await expect(page.getByText('Bu dönemde talep yok.').first()).toBeVisible();
});

test('AN-E02 Ekip: satırlar, sıralama, CSV', async ({ page }) => {
  test.skip(!S.available, 'AN uygulanmamış');
  await login(page, 'owner');
  await page.goto('/admin/analitik?sekme=ekip');
  await expect(page.getByRole('heading', { name: 'Ekip analitiği' })).toBeVisible();
  const table = page.getByRole('table', { name: 'Danışman bazında satış ve görev sayıları' });
  await expect(table.getByRole('row', { name: /Deneme Analitik Danışman/ })).toContainText('6');
  await expect(table.getByRole('row', { name: /Atanmamış talepler/ })).toBeVisible();
  await expect(table.getByRole('row', { name: /Ofis toplamı/ })).toContainText('6');
  await table.getByRole('link', { name: 'Yanıtlanmamış' }).click();
  await expect(page).toHaveURL(/sirala=yanitsiz/);
  await expect(page.getByRole('columnheader', { name: 'Yanıtlanmamış' })).toHaveAttribute('aria-sort', 'descending');
  await shot(page, 'an-ekip');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'CSV indir' }).click()]);
  const csv = await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'));
  expect(csv).toContain('Danışman');
  expect(csv).toContain('Deneme Analitik Danışman');
  expect(csv).toContain('Ofis toplamı');
  expect(csv).not.toMatch(/0555|Deneme Analitik Müşteri/);
  const audit = await service!.from('audit_logs').select('action, target_type').eq('organization_id', S.ent!).eq('action', 'data.exported');
  expect((audit.data ?? []).some((a) => a.target_type === 'ekip_analitigi')).toBe(true);
});

test('AN-E03 danışman: Ekip yok, CSV 403, kendi taleplerim', async ({ page }) => {
  test.skip(!S.available, 'AN uygulanmamış');
  await login(page, 'agent');
  await page.goto('/admin/analitik?sekme=satis');
  await expect(tabs(page).getByRole('link', { name: 'Ekip' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Kendi taleplerim' }).click();
  await expect(page).toHaveURL(/kapsam=benim/);
  await expect(page.getByText(/^Kendi taleplerim ·/)).toBeVisible();
  await expect(card(page, 'Yeni talep')).toContainText('6');
  await page.goto('/admin/analitik?sekme=ekip');
  await expect(page.getByText('Ekip analitiği yöneticilere açık')).toBeVisible();
  const res = await page.request.get('/api/admin/analitik/ekip');
  expect(res.status()).toBe(403);
});

test('AN-E04 paketler', async ({ page }) => {
  test.skip(!S.available, 'AN uygulanmamış');
  await login(page, 'proOwner');
  await page.goto('/admin/analitik?sekme=satis');
  await expect(page.getByRole('heading', { name: 'Satış analitiği' })).toBeVisible();
  await expect(tabs(page).getByRole('link', { name: 'Ekip' })).toHaveCount(0);
  await page.goto('/admin/analitik?sekme=ekip');
  await expect(page.getByText('Ekip analitiği Kurumsal pakette')).toBeVisible();
  await page.context().clearCookies();
  await login(page, 'basic');
  await page.goto('/admin/analitik?sekme=satis');
  await expect(page.getByText('Satış analitiği Profesyonel ve Kurumsal pakette')).toBeVisible();
  await page.goto('/admin/analitik');
  await expect(page.getByRole('heading', { name: 'Etkileşim analitiği' })).toBeVisible();
});

test('AN-E05 talep zaman çizelgesinde devir kaydı', async ({ page }) => {
  test.skip(!S.available, 'AN uygulanmamış');
  await login(page, 'owner');
  await page.goto(`/admin/talepler/${S.ids.l1}`);
  await expect(page.getByText('Talep atandı: Deneme Analitik Danışman')).toBeVisible();
  await expect(page.getByText('Sorumluluk devredildi: Deneme Analitik Danışman → Deneme Analitik Sahip')).toBeVisible();
  await expect(page.getByText('Sorumluluk devredildi: Deneme Analitik Sahip → Deneme Analitik Danışman')).toBeVisible();
  await shot(page, 'an-devir');
});

test('AN-E06 mobil ve koyu tema', async ({ page }) => {
  test.skip(!S.available, 'AN uygulanmamış');
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, 'owner');
  for (const sekme of ['satis', 'ekip']) {
    await page.goto(`/admin/analitik?sekme=${sekme}`);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await shot(page, `an-mobil-${sekme}`);
  }
  // Tablet (768 px)
  await page.setViewportSize({ width: 768, height: 1024 });
  for (const sekme of ['satis', 'ekip']) {
    await page.goto(`/admin/analitik?sekme=${sekme}`);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await shot(page, `an-tablet-${sekme}`);
  }
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/admin/analitik?sekme=satis');
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/admin/analitik?sekme=satis');
  await shot(page, 'an-koyu');
});

test('AN-E07 randevu saati çeyreklere bağlı değil', async ({ page }) => {
  test.skip(!S.available, 'AN uygulanmamış');
  await login(page, 'owner');
  for (const [size, date, time, saved] of [
    [{ width: 1440, height: 900 }, '2030-03-04', '14:10', '2030-03-04T11:10:00.000Z'],
    [{ width: 390, height: 844 }, '2030-03-05', '09:07', '2030-03-05T06:07:00.000Z'],
  ] as const) {
    await page.setViewportSize(size);
    await page.goto(`/admin/talepler/${S.ids.l1}`);
    await page.getByRole('button', { name: 'Ekle', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Yeni randevu' });
    await dialog.getByLabel('Tarih').fill(date);
    await dialog.getByLabel('Saat').fill(time);
    await dialog.getByRole('button', { name: 'Randevuyu kaydet' }).click();
    await expect(dialog).toHaveCount(0);
    const rows = await service!.from('appointments').select('scheduled_at').eq('lead_id', S.ids.l1).gte('scheduled_at', `${date}T00:00:00Z`);
    expect(rows.data?.map((r) => new Date(r.scheduled_at).toISOString())).toEqual([saved]);
    await service!.from('appointments').delete().eq('lead_id', S.ids.l1).gte('scheduled_at', '2030-01-01T00:00:00Z');
  }
});

test('AN-E08 sistem kaydı bir kez "Sistem" yazar', async ({ page }) => {
  test.skip(!S.available, 'AN uygulanmamış');
  await login(page, 'owner');
  for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    await page.goto(`/admin/talepler/${S.ids.l1}`);
    const assigned = page.locator('li', { hasText: 'Talep atandı: Deneme Analitik Danışman' }).last();
    await expect(assigned).toBeVisible();
    expect((await assigned.innerText()).match(/Sistem/g)).toHaveLength(1);
    await expect(page.locator('main')).not.toContainText(/Sistem\s*·\s*Sistem/);
  }
});
