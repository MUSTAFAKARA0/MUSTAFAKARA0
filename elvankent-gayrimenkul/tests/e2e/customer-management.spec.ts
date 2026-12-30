import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * P2-A · Müşteri yönetimi ekranları (supabase/pending/20261209000001_customer_management.sql).
 *
 *  CMU-01  Sahip: liste filtreleri, profil (yaşam döngüsü), etiket, ek iletişim, kopya tespiti ve birleştirme.
 *  CMU-02  Danışman ('own_pool'): yalnız kendi müşterilerini görür; başkasının müşterisi 404; havuzdaki talebi "Üstlen" ile alır;
 *          atama seçimi görmez.
 *  CMU-03  Kişisel veri: sahip JSON indirir; anonimleştirme sonrası kişisel veri ekranda yok.
 *  CMU-05  Mobil (390 px): müşteri listesi, detay ve devir ekranında yatay taşma yok.
 *  CMU-04  Ayarlar › Danışman görünürlüğü ve Kullanıcılar › Kayıt devri: devirden sonra eski danışman müşteriyi açamaz.
 *
 * Kendi geçici kiracısını oluşturur ve siler; demo kiracısına dokunmaz. Yalnızca yerel sunucu. CM uygulanmamışsa atlanır.
 * SHOT_DIR tanımlıysa ekran görüntüleri yazılır (rapor için).
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const SHOT_DIR = process.env.SHOT_DIR;

test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Cmu-${randomBytes(6).toString('hex')}-7c`;
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
type Role = 'owner' | 'a' | 'b';
const S: { orgId?: string; available?: boolean; users: Record<string, { id: string; email: string }>; ids: Record<string, string> } = { users: {}, ids: {} };

async function makeMember(key: Role, role: 'owner' | 'agent', name: string) {
  const email = `cmu-${RUN}-${key}@example.test`;
  const { data, error } = await service!.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: name } });
  if (error) throw error;
  S.users[key] = { id: data.user.id, email };
  const m = await service!.from('organization_members').insert({ organization_id: S.orgId!, user_id: data.user.id, role, status: 'active' });
  if (m.error) throw m.error;
  await service!.from('profiles').update({ full_name: name }).eq('id', data.user.id);
}

async function insert<T extends string>(table: string, row: Record<string, unknown>, key: T) {
  const r = await service!.from(table).insert(row).select('id').single();
  if (r.error) throw r.error;
  S.ids[key] = (r.data as { id: string }).id;
}

test.beforeAll(async () => {
  const probe = await service!.from('crm_settings').select('organization_id').limit(1);
  S.available = !probe.error;
  if (!S.available) return;
  const org = await service!
    .from('organizations')
    .insert({ slug: `cmu-${RUN}`, name: `Müşteri ${RUN}`, reference_prefix: await freePrefix(service!, 'U'), status: 'active' })
    .select('id')
    .single();
  if (org.error) throw org.error;
  S.orgId = org.data.id;
  await service!.from('organization_settings').insert({ organization_id: S.orgId, display_name: `Müşteri Ofisi ${RUN}`, address_city: 'Ankara', service_area: 'Ankara' });
  const sub = await service!.from('subscriptions').insert({ organization_id: S.orgId, plan_id: 'profesyonel', status: 'active' });
  if (sub.error) throw sub.error;
  await makeMember('owner', 'owner', 'Deneme Sahip');
  await makeMember('a', 'agent', 'Deneme Danışman A');
  await makeMember('b', 'agent', 'Deneme Danışman B');
  const scope = await service!.from('crm_settings').update({ agent_scope: 'own_pool' }).eq('organization_id', S.orgId);
  if (scope.error) throw scope.error;
  const shared = `ortak-${RUN}@example.test`;
  await insert('customers', { organization_id: S.orgId, full_name: 'Deneme Ayşe Müşteri', phone: '0555 000 11 22', email: shared, assigned_to: S.users.a.id }, 'cA');
  await insert('customers', { organization_id: S.orgId, full_name: 'Deneme Ayşe Kopya', email: shared }, 'cDup');
  await insert('customers', { organization_id: S.orgId, full_name: 'Deneme Bora Müşteri', phone: '0555 000 33 44', assigned_to: S.users.b.id }, 'cB');
  await insert('customers', { organization_id: S.orgId, full_name: 'Deneme Havuz Müşteri', phone: '0555 000 55 66' }, 'cP');
  await insert('leads', { organization_id: S.orgId, customer_id: S.ids.cA, assigned_to: S.users.a.id, message: 'Deneme talep A' }, 'lA');
  await insert('leads', { organization_id: S.orgId, customer_id: S.ids.cP, message: 'Deneme havuz talebi' }, 'lP');
  await insert('leads', { organization_id: S.orgId, customer_id: S.ids.cDup, message: 'Kopya kaydın talebi' }, 'lDup');
});

test.afterAll(async () => {
  if (!service) return;
  if (S.orgId) await service.from('organizations').delete().eq('id', S.orgId);
  for (const u of Object.values(S.users)) await service.auth.admin.deleteUser(u.id);
});

async function login(page: Page, key: Role) {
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

test('CMU-01 sahip: filtre, profil, etiket, ek iletişim, kopya birleştirme', async ({ page }) => {
  test.skip(!S.available, 'CM uygulanmamış');
  await login(page, 'owner');
  await page.goto('/admin/musteriler');
  await expect(page.getByRole('heading', { name: 'Müşteriler', level: 1 })).toBeVisible();
  for (const name of ['Deneme Ayşe Müşteri', 'Deneme Bora Müşteri', 'Deneme Havuz Müşteri']) await expect(page.getByText(name)).toBeVisible();
  await page.getByLabel('Sorumlu danışman').selectOption('none');
  await page.getByRole('button', { name: 'Uygula' }).click();
  await expect(page).toHaveURL(/sorumlu=none/);
  await expect(page.getByText('Deneme Havuz Müşteri')).toBeVisible();
  await expect(page.getByText('Deneme Bora Müşteri')).toHaveCount(0);
  await shot(page, 'cm-liste');

  await page.goto(`/admin/musteriler/${S.ids.cA}`);
  await expect(page.getByRole('heading', { name: 'Deneme Ayşe Müşteri' })).toBeVisible();
  // P2-B: sekmeli detay — özet açılır, kopya uyarısı Yönetim sekmesine götürür
  await expect(page.getByRole('navigation', { name: 'Müşteri bölümleri' }).getByRole('link', { name: 'Özet' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('link', { name: 'Kopyaları incele' })).toBeVisible();
  await shot(page, 'cm-ozet');
  await page.getByRole('navigation', { name: 'Müşteri bölümleri' }).getByRole('link', { name: 'Profil' }).click();
  await expect(page).toHaveURL(/sekme=profil/);
  await page.getByLabel('Yaşam döngüsü').selectOption('active');
  await page.getByLabel('Müşteri tipi').selectOption('buyer');
  await page.getByRole('button', { name: 'Profili kaydet' }).click();
  await expect(page.getByText('Müşteri profili güncellendi.')).toBeVisible();
  await expect(page.getByText('Aktif görüşmede').first()).toBeVisible();

  await page.getByLabel('Etiket ekle').fill('Yatırımcı');
  await page.getByRole('button', { name: 'Etiketi ekle' }).click();
  await expect(page.getByRole('list', { name: 'Etiketler' }).getByText('Yatırımcı')).toBeVisible();

  await page.getByRole('button', { name: 'İletişim bilgisi ekle' }).click();
  await page.getByLabel('Numara / adres').fill('0555 000 77 88');
  await page.getByLabel('Açıklama').fill('İş telefonu');
  await page.getByRole('button', { name: 'Ekle', exact: true }).click();
  await expect(page.getByText('İletişim bilgisi eklendi.')).toBeVisible();
  await expect(page.getByRole('link', { name: /0555 000 77 88/ })).toBeVisible();

  await shot(page, 'cm-profil');
  await page.getByRole('navigation', { name: 'Müşteri bölümleri' }).getByRole('link', { name: 'Yönetim' }).click();
  await expect(page).toHaveURL(/sekme=yonetim/);
  const dup = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Olası kopya kayıtlar' }) });
  await expect(dup.getByText('Deneme Ayşe Kopya')).toBeVisible();
  await shot(page, 'cm-detay');
  await dup.getByRole('button', { name: 'Birleştir' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Birleştir' }).click();
  await expect(page.getByText(/Kayıtlar birleştirildi/)).toBeVisible();
  await expect(page.getByText('Olası kopya kayıtlar')).toHaveCount(0);
  const merged = await service!.from('leads').select('customer_id').eq('id', S.ids.lDup).single();
  expect(merged.data?.customer_id).toBe(S.ids.cA);
});

test('CMU-02 danışman: kendi kayıtları, başkasının kaydı 404, havuzdan üstlenme', async ({ page }) => {
  test.skip(!S.available, 'CM uygulanmamış');
  await login(page, 'a');
  await page.goto('/admin/musteriler');
  await expect(page.getByText('Deneme Ayşe Müşteri')).toBeVisible();
  await expect(page.getByText('Deneme Bora Müşteri')).toHaveCount(0);
  await expect(page.getByText(/size atanmış olanlar/)).toBeVisible();
  const res = await page.goto(`/admin/musteriler/${S.ids.cB}`);
  expect(res?.status()).toBe(404);

  await page.goto(`/admin/musteriler/${S.ids.cA}`);
  await expect(page.getByText(/size atandığı için görüyorsunuz/)).toBeVisible();
  await page.goto(`/admin/musteriler/${S.ids.cA}?sekme=profil`);
  await expect(page.getByRole('heading', { name: 'Etiketler' })).toBeVisible();
  await expect(page.getByText('Sorumlu danışman', { exact: true })).toHaveCount(0);
  await shot(page, 'cm-danisman-detay');

  await page.goto(`/admin/talepler/${S.ids.lP}`);
  await expect(page.getByText('Ortak havuz')).toBeVisible();
  await page.getByRole('button', { name: 'Üstlen' }).click();
  await expect(page.getByText('Talep size atandı.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Üstlen' })).toHaveCount(0);
  const l = await service!.from('leads').select('assigned_to').eq('id', S.ids.lP).single();
  expect(l.data?.assigned_to).toBe(S.users.a.id);
});

test('CMU-03 kişisel veri: indirme ve anonimleştirme', async ({ page }) => {
  test.skip(!S.available, 'CM uygulanmamış');
  await login(page, 'owner');
  await page.goto(`/admin/musteriler/${S.ids.cP}?sekme=yonetim`);
  const download = await page.request.get(`/api/admin/musteriler/${S.ids.cP}/kisisel-veri`);
  expect(download.status()).toBe(200);
  expect(download.headers()['content-disposition']).toMatch(/attachment; filename="kisisel-veri-/);
  const json = await download.json();
  expect(json.format).toBe('karays.customer.v1');
  expect(json.customer.full_name).toBe('Deneme Havuz Müşteri');
  // P2-F (KVKK kapsamı): P2-D / P2-C1 bölümleri ve pazarlama izni alanı dışa aktarımda (bekleyen dosyalar uygulanmış şema)
  expect(Array.isArray(json.search_criteria)).toBe(true);
  expect(Array.isArray(json.tasks)).toBe(true);
  expect(json).toHaveProperty('marketing_consent_at');
  // KV-EXP: talebin sonucu / notu, aşama geçmişi ve sunum bölümleri; aynı ofisteki diğer müşterilerin verisi yok
  expect(json.leads).toHaveLength(1);
  expect(json.leads[0]).toHaveProperty('lost_note');
  expect(Array.isArray(json.leads[0].stage_history)).toBe(true);
  expect(Array.isArray(json.presentation_link_feedback)).toBe(true);
  expect(Array.isArray(json.presentation_appointment_requests)).toBe(true);
  expect(JSON.stringify(json)).not.toMatch(/Deneme Ayşe|Deneme Bora|Deneme talep A/);
  await page.getByRole('button', { name: /Kişisel bilgileri sil \(KVKK\)/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Kişisel bilgileri sil' }).click();
  await expect(page.getByText(/tarihinde silindi/).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Anonim müşteri' })).toBeVisible();
  await expect(page.getByText('0555 000 55 66')).toHaveCount(0);
  await shot(page, 'cm-anonim');
});

test('CMU-04 görünürlük ayarı ve toplu devir', async ({ page }) => {
  test.skip(!S.available, 'CM uygulanmamış');
  await login(page, 'owner');
  await page.goto('/admin/ayarlar#danisman-gorunurlugu');
  const scope = page.locator('#danisman-gorunurlugu');
  await expect(scope.getByLabel(/kendi kayıtlarını ve ortak havuzu/)).toBeChecked();
  await shot(page, 'cm-ayar');

  await page.goto('/admin/kullanicilar');
  await page.getByLabel('Kimden').selectOption({ label: 'Deneme Danışman A' });
  await page.getByLabel('Kime').selectOption({ label: 'Deneme Danışman B' });
  await page.getByRole('button', { name: 'Kayıtları devret' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Devret' }).click();
  await expect(page.getByText(/müşteri, .* talep ve .* randevu devredildi/)).toBeVisible();
  await shot(page, 'cm-devir');

  await page.context().clearCookies();
  await login(page, 'a');
  const res = await page.goto(`/admin/musteriler/${S.ids.cA}`);
  expect(res?.status()).toBe(404);
});

test('CMU-06 sorumlu değişikliği (P2-F): müşteri ve açık talebi tek işlemde geçer', async ({ page }) => {
  test.skip(!S.available, 'CM uygulanmamış');
  // CMU-04'te Ayşe (cA) ve açık talebi (lA) Danışman B'ye devredildi; ekrandan yeniden Danışman A'ya atanır
  const before = await service!.from('customers').select('assigned_to').eq('id', S.ids.cA).single();
  expect(before.data?.assigned_to).toBe(S.users.b.id);
  await login(page, 'owner');
  await page.goto(`/admin/musteriler/${S.ids.cA}?sekme=profil`);
  await page.getByLabel('Sorumlu', { exact: true }).selectOption({ label: 'Deneme Danışman A' });
  await expect(page.getByText('Sorumlu danışman atandı.').first()).toBeVisible();
  const c = await service!.from('customers').select('assigned_to').eq('id', S.ids.cA).single();
  const l = await service!.from('leads').select('assigned_to').eq('id', S.ids.lA).single();
  expect(c.data?.assigned_to).toBe(S.users.a.id);
  expect(l.data?.assigned_to, 'açık talep de geçer').toBe(S.users.a.id);
});

test('CMU-05 mobil: liste ve müşteri detayında yatay taşma yok; düğmeler görünür ve erişilebilir (dokunmatik ekranda 44 px: pointer-coarse)', async ({ page }) => {
  test.skip(!S.available, 'CM uygulanmamış');
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, 'owner');
  for (const [path, name] of [['/admin/musteriler', 'mobil-liste'], [`/admin/musteriler/${S.ids.cA}`, 'mobil-detay'], [`/admin/musteriler/${S.ids.cA}?sekme=profil`, 'mobil-profil'], [`/admin/musteriler/${S.ids.cA}?sekme=yonetim`, 'mobil-yonetim'], ['/admin/kullanicilar', 'mobil-devir']] as const) {
    await page.goto(path);
    await expect(page.locator('#admin-icerik')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${path} yatay taşma`).toBeLessThanOrEqual(0);
    await shot(page, name);
  }
  await page.goto(`/admin/musteriler/${S.ids.cA}?sekme=profil`);
  for (const name of ['Profili kaydet', 'İletişim bilgisi ekle', 'Etiketi ekle']) {
    const box = await page.getByRole('button', { name }).boundingBox();
    expect(box && box.height >= 36, `${name} yüksekliği`).toBeTruthy();
  }
});
