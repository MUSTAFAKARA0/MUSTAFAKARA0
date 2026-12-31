import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * P2-B · Satış aşamaları, Kanban ve zaman çizelgesi (supabase/pending/20261215000001_sales_pipeline.sql).
 *
 *  SPU-01  Profesyonel sahip: pano; seçimle, sürükle-bırakla ve klavyeyle taşıma; kayıp nedeni penceresi; talep durumu eşlenir.
 *  SPU-02  Aşama yönetimi: ekle, yeniden adlandır, sırala, arşivle; açık talebi olan aşama arşivlenemez.
 *  SPU-03  Talep detayı "Satış" bölümü (aşama, kazanıldı, tahmini değer) ve müşteri zaman çizelgesi.
 *  SPU-04  Başlangıç paketi: pano ve özel aşama yok (tanıtım), talep detayında standart aşamalar arasında taşıma var.
 *  SPU-05  Görünürlük: 'own' danışman panoda yalnız kendi talebini görür.
 *  SPU-06  Mobil (390 px): aşama sekmeleri ve liste, yatay taşma yok, seçimle taşıma.
 *  SPU-07  Pano ve talep detayı WCAG 2.1 AA denetiminden (axe) geçer.
 *
 * Paket matrisi (platform_settings.enforce_feature_matrix) bu dosya boyunca açılır ve sonda eski değerine döner (canlıda açık;
 * workers: 1). Kendi geçici kiracılarını oluşturur ve siler; demo kiracısına dokunmaz. Yalnızca yerel sunucu. SP uygulanmamışsa atlanır.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const SHOT_DIR = process.env.SHOT_DIR;

test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Spu-${randomBytes(6).toString('hex')}-7c`;
const service =
  url && serviceKey
    ? createClient(url, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : null;
type Key = 'owner' | 'agent' | 'basic';
const S: {
  available?: boolean;
  orgs: string[];
  pro?: string;
  basic?: string;
  users: Record<string, { id: string; email: string }>;
  ids: Record<string, string>;
  stages: Record<string, string>;
  matrixBefore?: boolean;
} = { orgs: [], users: {}, ids: {}, stages: {} };

async function makeOrg(tag: string, plan: 'profesyonel' | 'baslangic') {
  const org = await service!
    .from('organizations')
    .insert({
      slug: `spu-${tag}-${RUN}`,
      name: `Satış ${tag} ${RUN}`,
      reference_prefix: await freePrefix(service!, 'S'),
      status: 'active',
    })
    .select('id')
    .single();
  if (org.error) throw org.error;
  S.orgs.push(org.data.id);
  await service!.from('organization_settings').insert({
    organization_id: org.data.id,
    display_name: `Satış Ofisi ${tag} ${RUN}`,
    address_city: 'Ankara',
    service_area: 'Ankara',
  });
  const sub = await service!.from('subscriptions').insert({ organization_id: org.data.id, plan_id: plan, status: 'active' });
  if (sub.error) throw sub.error;
  return org.data.id;
}

async function makeMember(key: Key, orgId: string, role: 'owner' | 'agent', name: string) {
  const email = `spu-${RUN}-${key}@example.test`;
  const { data, error } = await service!.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: name },
  });
  if (error) throw error;
  S.users[key] = { id: data.user.id, email };
  const m = await service!.from('organization_members').insert({
    organization_id: orgId,
    user_id: data.user.id,
    role,
    status: 'active',
  });
  if (m.error) throw m.error;
  await service!.from('profiles').update({ full_name: name }).eq('id', data.user.id);
}

async function insert(table: string, row: Record<string, unknown>, key: string) {
  const r = await service!.from(table).insert(row).select('id').single();
  if (r.error) throw r.error;
  S.ids[key] = (r.data as { id: string }).id;
}

async function lead(id: string) {
  const r = await service!.from('leads').select('status, stage_id, outcome, lost_reason, expected_value, version').eq('id', id).single();
  if (r.error) throw r.error;
  return r.data as {
    status: string;
    stage_id: string | null;
    outcome: string | null;
    lost_reason: string | null;
    expected_value: number | null;
    version: number;
  };
}

test.beforeAll(async () => {
  const probe = await service!.from('pipeline_stages').select('id').limit(1);
  S.available = !probe.error;
  if (!S.available) return;
  const ps = await service!.from('platform_settings').select('enforce_feature_matrix').eq('id', true).single();
  if (ps.error) throw ps.error;
  S.matrixBefore = ps.data.enforce_feature_matrix;
  const on = await service!.from('platform_settings').update({ enforce_feature_matrix: true }).eq('id', true);
  if (on.error) throw on.error;
  const pro = (S.pro = await makeOrg('pro', 'profesyonel'));
  const basic = (S.basic = await makeOrg('bas', 'baslangic'));
  await makeMember('owner', pro, 'owner', 'Deneme Satış Sahip');
  await makeMember('agent', pro, 'agent', 'Deneme Satış Danışman');
  await makeMember('basic', basic, 'owner', 'Deneme Başlangıç Sahip');
  const scope = await service!.from('crm_settings').update({ agent_scope: 'own' }).eq('organization_id', S.pro);
  if (scope.error) throw scope.error;
  const st = await service!.from('pipeline_stages').select('id, system_key').eq('organization_id', S.pro);
  for (const s of st.data ?? []) if (s.system_key) S.stages[s.system_key] = s.id;
  const bst = await service!.from('pipeline_stages').select('id, system_key').eq('organization_id', S.basic);
  for (const s of bst.data ?? []) if (s.system_key) S.stages[`b_${s.system_key}`] = s.id;

  await insert(
    'customers',
    {
      organization_id: S.pro!,
      full_name: 'Deneme Can Alıcı',
      phone: '0555 100 00 01',
    },
    'c1',
  );
  await insert(
    'customers',
    {
      organization_id: S.pro!,
      full_name: 'Deneme Derya Kiracı',
      phone: '0555 100 00 02',
    },
    'c2',
  );
  await insert(
    'customers',
    {
      organization_id: S.pro!,
      full_name: 'Deneme Ece Yatırımcı',
      phone: '0555 100 00 03',
      assigned_to: S.users.agent.id,
    },
    'c3',
  );
  await insert(
    'customers',
    {
      organization_id: S.pro!,
      full_name: 'Deneme Fikret Satıcı',
      phone: '0555 100 00 04',
    },
    'c4',
  );
  await insert(
    'leads',
    {
      organization_id: S.pro!,
      customer_id: S.ids.c1,
      message: 'Pano talebi 1',
      assigned_to: S.users.owner.id,
    },
    'l1',
  );
  await insert(
    'leads',
    {
      organization_id: S.pro!,
      customer_id: S.ids.c2,
      message: 'Pano talebi 2',
      assigned_to: S.users.owner.id,
    },
    'l2',
  );
  await insert(
    'leads',
    {
      organization_id: S.pro!,
      customer_id: S.ids.c3,
      message: 'Danışman talebi',
      assigned_to: S.users.agent.id,
    },
    'l3',
  );
  await insert(
    'leads',
    {
      organization_id: S.pro!,
      customer_id: S.ids.c4,
      message: 'Pano talebi 4',
      assigned_to: S.users.owner.id,
    },
    'l4',
  );
  await insert(
    'customers',
    {
      organization_id: S.basic!,
      full_name: 'Deneme Başlangıç Müşteri',
      phone: '0555 100 00 09',
    },
    'cb',
  );
  await insert(
    'leads',
    {
      organization_id: S.basic!,
      customer_id: S.ids.cb,
      message: 'Başlangıç talebi',
    },
    'lb',
  );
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
  await page.screenshot({
    path: `${SHOT_DIR}/${test.info().project.name}-${name}.png`,
    fullPage: true,
  });
}

const column = (page: Page, name: string) => page.locator('section[data-stage]').filter({ has: page.getByRole('heading', { name, exact: true }) });
const card = (page: Page, name: string) => page.locator('section[data-stage] article').filter({ hasText: name });

test('SPU-01 pano: seçimle, sürükle-bırakla ve klavyeyle taşıma; kayıp nedeni', async ({ page }) => {
  test.skip(!S.available, 'SP uygulanmamış');
  await login(page, 'owner');
  await page.goto('/admin/satis');
  await expect(page.getByRole('heading', { name: 'Satış panosu', level: 1 })).toBeVisible();
  await expect(column(page, 'Yeni').getByText('Deneme Can Alıcı', { exact: true })).toBeVisible();
  await expect(page.getByText('0555 100 00 01')).toHaveCount(0); // kartta telefon yok
  await shot(page, 'sp-pano');

  // 1) Kart üzerindeki seçim kutusu
  await card(page, 'Deneme Can Alıcı').getByLabel('Deneme Can Alıcı talebini aşamaya taşı').selectOption({ label: 'Görüşme' });
  await expect(column(page, 'Görüşme').getByText('Deneme Can Alıcı', { exact: true })).toBeVisible();
  await expect.poll(async () => (await lead(S.ids.l1)).status).toBe('meeting');
  expect((await lead(S.ids.l1)).stage_id).toBe(S.stages.meeting);

  // 2) Sürükle-bırak (görünen sütuna; sonra seçimle Pazarlık'a: durum karşılığı olmayan aşamada talep durumu korunur)
  await card(page, 'Deneme Derya Kiracı').dragTo(column(page, 'İletişim kuruldu'));
  await expect(
    column(page, 'İletişim kuruldu').getByText('Deneme Derya Kiracı', {
      exact: true,
    }),
  ).toBeVisible();
  await expect.poll(async () => (await lead(S.ids.l2)).stage_id).toBe(S.stages.contacted);
  expect((await lead(S.ids.l2)).status).toBe('contacted');
  await card(page, 'Deneme Derya Kiracı').getByLabel('Deneme Derya Kiracı talebini aşamaya taşı').selectOption({ label: 'Pazarlık / teklif' });
  await expect(
    column(page, 'Pazarlık / teklif').getByText('Deneme Derya Kiracı', {
      exact: true,
    }),
  ).toBeAttached();
  await expect.poll(async () => (await lead(S.ids.l2)).stage_id).toBe(S.stages.negotiation);
  expect((await lead(S.ids.l2)).status).toBe('contacted');

  // 3) Klavye: boşlukla seç, sağ okla hedef, Enter ile bırak
  const c4 = card(page, 'Deneme Fikret Satıcı');
  await c4.focus();
  await page.keyboard.press('Space');
  await expect(c4).toHaveAttribute('data-picked', 'true');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(
    column(page, 'İletişim kuruldu').getByText('Deneme Fikret Satıcı', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: /İletişim kuruldu aşamasına taşındı/ })).toBeAttached();
  await expect(column(page, 'İletişim kuruldu').locator('article').filter({ hasText: 'Deneme Fikret Satıcı' })).toBeFocused(); // odak kartta kalır
  await page.keyboard.press('Space');
  await page.keyboard.press('Shift+Tab'); // odak karttan çıkınca seçim iptal
  await expect(card(page, 'Deneme Fikret Satıcı')).not.toHaveAttribute('data-picked', 'true');
  await expect.poll(async () => (await lead(S.ids.l4)).status).toBe('contacted');

  // 4) Kaybedildi: neden zorunlu
  await card(page, 'Deneme Fikret Satıcı').getByLabel('Deneme Fikret Satıcı talebini aşamaya taşı').selectOption({ label: 'Kaybedildi' });
  const dialog = page.getByRole('dialog', { name: 'Satış kaybedildi' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Kaybedildi olarak kapat' })).toBeDisabled();
  await dialog.getByLabel('Neden').selectOption('price');
  await shot(page, 'sp-kayip');
  await dialog.getByRole('button', { name: 'Kaybedildi olarak kapat' }).click();
  await expect(
    column(page, 'Kaybedildi').getByText('Deneme Fikret Satıcı', {
      exact: true,
    }),
  ).toBeVisible();
  await expect.poll(async () => (await lead(S.ids.l4)).outcome).toBe('lost');
  const l4 = await lead(S.ids.l4);
  expect(l4.lost_reason).toBe('price');
  expect(l4.status).toBe('closed');

  // Geçmiş: her taşıma bir kayıt
  const ev = await service!.from('lead_stage_events').select('id').eq('lead_id', S.ids.l4);
  expect(ev.data?.length).toBe(2);
});

test('SPU-02 aşama yönetimi: ekle, adlandır, sırala, arşivle', async ({ page }) => {
  test.skip(!S.available, 'SP uygulanmamış');
  await login(page, 'owner');
  await page.goto('/admin/satis');
  await page.getByRole('link', { name: 'Aşamalar' }).click();
  await expect(page).toHaveURL(/\/admin\/satis\/asamalar/);
  await page.getByLabel('Yeni aşama adı').fill('Ekspertiz');
  await page.getByRole('button', { name: 'Ekle' }).click();
  await expect(page.getByText('Aşama eklendi.')).toBeVisible();
  const list = page.getByRole('list', { name: 'Açık aşamalar (sıralı)' });
  await expect(list.getByLabel('Ekspertiz aşamasının adı')).toBeVisible();

  // Aynı ad (büyük-küçük harf farkıyla) reddedilir
  await page.getByLabel('Yeni aşama adı').fill('ekspertiz');
  await page.getByRole('button', { name: 'Ekle' }).click();
  await expect(page.getByText('Bu adla bir aşama zaten var.')).toBeVisible();
  await page.getByLabel('Yeni aşama adı').fill('');

  await list.getByLabel('Ekspertiz aşamasının adı').fill('Ekspertiz ve tapu');
  await list.getByRole('button', { name: 'Adı kaydet' }).last().click();
  await expect(page.getByText('Aşama adı güncellendi.')).toBeVisible();

  await list.getByRole('button', { name: 'Ekspertiz ve tapu yukarı' }).click();
  await expect(page.getByText('Aşama sırası kaydedildi.')).toBeVisible();
  const order = async () => {
    const names = await list.locator('input').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
    return names.indexOf('Pazarlık / teklif') - names.indexOf('Ekspertiz ve tapu');
  };
  await expect.poll(order).toBe(1);

  // Açık talebi olan aşama arşivlenemez (Pazarlık / teklif'te Derya var)
  await expect(list.getByRole('button', { name: 'Pazarlık / teklif aşamasını arşivle' })).toBeDisabled();
  await list.getByRole('button', { name: 'Ekspertiz ve tapu aşamasını arşivle' }).click();
  await expect(page.getByText('Aşama arşivlendi.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Arşivlenmiş aşamalar' })).toBeVisible();
  await shot(page, 'sp-asamalar');
});

test('SPU-03 talep detayı satış bölümü ve müşteri zaman çizelgesi', async ({ page }) => {
  test.skip(!S.available, 'SP uygulanmamış');
  await login(page, 'owner');
  await page.goto(`/admin/talepler/${S.ids.l1}`);
  const sales = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Satış', exact: true }) });
  await expect(sales.getByLabel('Satış aşaması')).toHaveValue(S.stages.meeting);
  await expect(sales.getByText('Aşama geçmişi')).toBeVisible();
  await expect(sales.getByText(/← Yeni/)).toBeVisible();
  await sales.getByLabel('Tahmini işlem değeri (₺)').fill('4250000');
  await sales.getByLabel('Öncelik').selectOption('high');
  await sales.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByText('Satış bilgisi kaydedildi.')).toBeVisible();
  await expect.poll(async () => Number((await lead(S.ids.l1)).expected_value)).toBe(4250000);
  await page.reload(); // güncel sürümle (satış bilgisi kaydı sürümü artırır)
  await sales.getByRole('button', { name: 'Kazanıldı' }).click();
  await expect(page.getByText('Satış kazanıldı olarak kapatıldı.')).toBeVisible();
  await expect.poll(async () => (await lead(S.ids.l1)).outcome).toBe('won');
  expect(Number((await lead(S.ids.l1)).expected_value)).toBe(4250000);
  await shot(page, 'sp-talep');

  await page.goto(`/admin/musteriler/${S.ids.c1}?sekme=zaman`);
  const tl = page.getByRole('list', { name: 'Müşteri zaman çizelgesi' });
  await expect(tl.getByText('Görüşme → Kazanıldı')).toBeVisible();
  await expect(tl.getByText('Yeni → Görüşme')).toBeVisible();
  await expect(tl.getByText(/Talep oluşturuldu/)).toBeVisible();
  await shot(page, 'sp-zaman');
});

test('SPU-04 Başlangıç: pano yok, standart aşamalar talep detayında', async ({ page }) => {
  test.skip(!S.available, 'SP uygulanmamış');
  await login(page, 'basic');
  await page.goto('/admin/satis');
  await expect(page.getByText('Kanban satış panosu Profesyonel ve Kurumsal paketlerde')).toBeVisible();
  await expect(page.locator('section[data-stage]')).toHaveCount(0);
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Satış panosu' })).toHaveCount(0);
  await page.goto('/admin/satis/asamalar');
  await expect(page.getByText('Özelleştirilebilir aşamalar Profesyonel ve Kurumsal paketlerde')).toBeVisible();
  await expect(page.getByLabel('Yeni aşama adı')).toHaveCount(0);

  await page.goto(`/admin/talepler/${S.ids.lb}`);
  const sales = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Satış', exact: true }) });
  await sales.getByLabel('Satış aşaması').selectOption({ label: 'Randevu / gösterim' });
  await expect(page.getByText('Aşama güncellendi.')).toBeVisible();
  await expect.poll(async () => (await lead(S.ids.lb)).status).toBe('appointment');
  // Zaman çizelgesi sekmesi Başlangıç'ta yok
  await page.goto(`/admin/musteriler/${S.ids.cb}`);
  await expect(page.getByRole('navigation', { name: 'Müşteri bölümleri' }).getByRole('link', { name: 'Zaman çizelgesi' })).toHaveCount(0);
  await shot(page, 'sp-baslangic');
});

test('SPU-05 görünürlük: danışman yalnız kendi talebini görür', async ({ page }) => {
  test.skip(!S.available, 'SP uygulanmamış');
  await login(page, 'agent');
  await page.goto('/admin/satis');
  await expect(card(page, 'Deneme Ece Yatırımcı')).toBeVisible();
  for (const n of ['Deneme Can Alıcı', 'Deneme Derya Kiracı', 'Deneme Fikret Satıcı']) await expect(page.getByText(n, { exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Aşamalar' })).toHaveCount(0);
  await shot(page, 'sp-danisman');
});

test('SPU-06 mobil: aşama düğmeleri, liste, seçimle taşıma; kart görünür kalır ve odak korunur', async ({ page }) => {
  test.skip(!S.available, 'SP uygulanmamış');
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, 'owner');
  await page.goto('/admin/satis');
  const tabs = page.getByRole('group', { name: 'Satış aşamaları' });
  await expect(tabs.getByRole('button', { name: /^Yeni/ })).toHaveAttribute('aria-pressed', 'true');
  await tabs.getByRole('button', { name: /^Pazarlık/ }).click();
  const list = page.getByRole('list', { name: /aşamasındaki talepler$/ });
  await expect(list).toHaveAccessibleName('Pazarlık / teklif aşamasındaki talepler');
  await expect(list.getByText('Deneme Derya Kiracı', { exact: true })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await shot(page, 'sp-mobil');
  await list.getByLabel('Deneme Derya Kiracı talebini aşamaya taşı').selectOption({ label: 'Takipte' });
  // Taşınan kartın aşaması açılır; kart görünür ve odakta
  await expect(tabs.getByRole('button', { name: /^Takipte/ })).toHaveAttribute('aria-pressed', 'true');
  const moved = page.locator('article[data-card-id]').filter({ hasText: 'Deneme Derya Kiracı' }).first();
  await expect(moved).toBeVisible();
  await expect(moved).toBeFocused();
  await expect.poll(async () => (await lead(S.ids.l2)).stage_id).toBe(S.stages.follow_up);
});

test('SPU-07 erişilebilirlik: pano ve talep detayında axe bulgusu yok', async ({ page }) => {
  test.skip(!S.available, 'SP uygulanmamış');
  const { data: owner } = await service!.from('leads').select('customer_id').eq('id', S.ids.l1).single();
  const consent = await service!.from('customers').update({ kvkk_consent_at: new Date().toISOString() }).eq('id', owner!.customer_id);
  expect(consent.error).toBeNull();
  await login(page, 'owner');
  for (const path of ['/admin/satis', '/admin/satis?benim=1', `/admin/talepler/${S.ids.l1}`]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    if (path.includes('talepler')) await expect(page.getByText('Aydınlatma metnini okudu:')).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(' ')}`), path).toEqual([]);
  }
});
