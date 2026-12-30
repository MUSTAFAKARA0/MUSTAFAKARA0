import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';
import { avoidIstanbulMidnight } from '../support/day-window.mjs';

/**
 * P2-C2 · Takvim ve sabah özeti (supabase/pending/20270105000001_calendar_digest.sql; takvim yeni tablo kullanmaz).
 *
 *  CD-01  Takvim: hafta (varsayılan), ay, gün, liste; randevu ve görev ayrı görünür; Bugün / önceki / sonraki; tarihe git
 *  CD-02  Ayrıntı penceresi (müşteri / talep bağlantısı) + "Zamanı değiştir": görev (sürüm artar, hatırlatma aynı farkla kayar);
 *         randevu (çakışan randevu uyarısı)
 *  CD-03  Eşzamanlı değişiklik: pencere açıkken kayıt başka yerden değişirse "değişti" uyarısı, veri ezilmez
 *  CD-04  Başlangıç: Takvim menüde yok, sayfa "paketinizde yok" + Randevulara bağlantı; sabah özeti açılamaz
 *  CD-05  Sabah özeti aç / kapat (Profesyonel; varsayılan kapalı; veritabanında kullanıcı + ofis satırı)
 *  CD-06  Danışman ('own'): takvimde yalnız kendi randevu ve görevleri
 *  CD-07  Zamanlanmış gönderim uç noktası: yetkisiz 401; yetkiliyken MORNING_DIGEST_ENABLED yoksa hiçbir şey göndermez
 *  CD-08  Mobil (390 / 320 px): taşma yok; ay görünümü telefonda listeye döner
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const SHOT_DIR = process.env.SHOT_DIR;

test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Cdg-${randomBytes(6).toString('hex')}-7c`;
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
type Key = 'owner' | 'agent' | 'basic';
const S: {
  available?: boolean;
  orgs: string[];
  users: Record<string, { id: string; email: string }>;
  ids: Record<string, string>;
  matrixBefore?: boolean;
  pro?: string;
} = {
  orgs: [],
  users: {},
  ids: {},
};
const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' });
// P2-F: "bugün" dosya yüklenirken değil, veri kurulurken (beforeAll) hesaplanır; gece yarısına yakınsa gün dönmesi beklenir
let TODAY = '';
const plusDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
let TOMORROW = '';
const at = (day: string, hm: string) => new Date(`${day}T${hm}:00+03:00`).toISOString();

async function makeOrg(tag: string, plan: 'profesyonel' | 'baslangic') {
  const org = await service!
    .from('organizations')
    .insert({ slug: `cdg-${tag}-${RUN}`, name: `Takvim ${tag} ${RUN}`, reference_prefix: await freePrefix(service!, 'K'), status: 'active' })
    .select('id')
    .single();
  if (org.error) throw org.error;
  S.orgs.push(org.data.id);
  await service!
    .from('organization_settings')
    .insert({ organization_id: org.data.id, display_name: `Takvim Ofisi ${tag} ${RUN}`, address_city: 'Ankara', service_area: 'Ankara' });
  const sub = await service!.from('subscriptions').insert({ organization_id: org.data.id, plan_id: plan, status: 'active' });
  if (sub.error) throw sub.error;
  return org.data.id as string;
}

async function makeMember(key: Key, orgId: string, role: 'owner' | 'agent', name: string) {
  const email = `cdg-${RUN}-${key}@example.test`;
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

test.beforeAll(async ({}, testInfo) => {
  // P2-F: kurulum ve doğrulama aynı İstanbul gününde kalsın (gece yarısına 2 dk'dan az kaldıysa gün dönmesi beklenir)
  testInfo.setTimeout(testInfo.timeout + 180_000);
  await avoidIstanbulMidnight();
  TODAY = ymd.format(new Date());
  TOMORROW = plusDays(TODAY, 1);
  const probe = await service!.from('digest_runs').select('id').limit(1);
  S.available = !probe.error;
  if (!S.available) return;
  const ps = await service!.from('platform_settings').select('enforce_feature_matrix').eq('id', true).single();
  S.matrixBefore = ps.data?.enforce_feature_matrix;
  await service!.from('platform_settings').update({ enforce_feature_matrix: true }).eq('id', true);
  const pro = await makeOrg('pro', 'profesyonel');
  S.pro = pro;
  const basic = await makeOrg('bas', 'baslangic');
  await makeMember('owner', pro, 'owner', 'Deneme Takvim Sahip');
  await makeMember('agent', pro, 'agent', 'Deneme Takvim Danışman');
  await makeMember('basic', basic, 'owner', 'Deneme Başlangıç Sahip');
  await service!.from('crm_settings').update({ agent_scope: 'own' }).eq('organization_id', pro);
  await insert('customers', { organization_id: pro, full_name: 'Deneme Ayşe Alıcı', phone: '0555 400 00 01', assigned_to: S.users.owner.id }, 'c1');
  await insert('leads', { organization_id: pro, customer_id: S.ids.c1, intent: 'buy', assigned_to: S.users.owner.id }, 'l1');
  await insert(
    'appointments',
    {
      organization_id: pro,
      customer_id: S.ids.c1,
      lead_id: S.ids.l1,
      assigned_to: S.users.owner.id,
      scheduled_at: at(TODAY, '10:00'),
      duration_minutes: 60,
      status: 'confirmed',
    },
    'a1',
  );
  // Yarın 11:15 sahibin başka randevusu → a1 yarın 11:00'e alınınca çakışma uyarısı
  await insert(
    'appointments',
    {
      organization_id: pro,
      customer_id: S.ids.c1,
      assigned_to: S.users.owner.id,
      scheduled_at: at(TOMORROW, '11:15'),
      duration_minutes: 30,
      status: 'confirmed',
    },
    'a2',
  );
  await insert(
    'tasks',
    {
      organization_id: pro,
      title: 'Deneme tapu evrakı',
      due_at: at(TODAY, '15:00'),
      remind_at: at(TODAY, '14:00'),
      assigned_to: S.users.owner.id,
      customer_id: S.ids.c1,
      created_by: S.users.owner.id,
    },
    't1',
  );
  await insert('customers', { organization_id: pro, full_name: 'Deneme Danışman Müşterisi', phone: '0555 400 00 02', assigned_to: S.users.agent.id }, 'c2');
  await insert(
    'tasks',
    { organization_id: pro, title: 'Deneme danışman işi', due_at: at(TODAY, '16:00'), assigned_to: S.users.agent.id, created_by: S.users.agent.id },
    't2',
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
  await expect(page).toHaveURL(/\/admin\/bugun(\?|$)/);
}

async function shot(page: Page, name: string) {
  if (!SHOT_DIR) return;
  await page.screenshot({ path: `${SHOT_DIR}/${test.info().project.name}-${name}.png`, fullPage: true });
}

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const dialog = (page: Page) => page.getByRole('dialog');
const ev = (page: Page, re: RegExp) => page.getByRole('button', { name: re }).first();

test('CD-01 görünümler ve gezinme', async ({ page }) => {
  test.skip(!S.available, 'CD uygulanmamış');
  await login(page, 'owner');
  await page.getByRole('link', { name: 'Takvim' }).first().click();
  await expect(page).toHaveURL(/\/admin\/takvim/);
  const week = page.getByRole('list', { name: 'Hafta görünümü' });
  await expect(week.getByRole('button', { name: /^Randevu, 10:00, Randevu · Deneme Ayşe Alıcı/ })).toBeVisible();
  await expect(week.getByRole('button', { name: /^Görev, 15:00, Deneme tapu evrakı/ })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Gösterim' })).toContainText('Randevu');
  await shot(page, 'cd-hafta');
  await page.getByRole('navigation', { name: 'Görünüm' }).getByRole('link', { name: 'Ay' }).click();
  await expect(page).toHaveURL(/gorunum=ay/);
  await expect(page.getByRole('list', { name: 'Ay görünümü' }).getByRole('button', { name: /Deneme tapu evrakı/ })).toBeVisible();
  await shot(page, 'cd-ay');
  await page.getByRole('navigation', { name: 'Görünüm' }).getByRole('link', { name: 'Gün' }).click();
  await expect(page.getByRole('list', { name: 'Gün görünümü' })).toContainText('Deneme tapu evrakı');
  await page.getByRole('navigation', { name: 'Takvim gezinme' }).getByRole('link', { name: 'Sonraki' }).click();
  await expect(page).toHaveURL(new RegExp(`tarih=${TOMORROW}`));
  await page.getByRole('navigation', { name: 'Takvim gezinme' }).getByRole('link', { name: 'Bugün' }).click();
  await expect(page).toHaveURL(new RegExp(`tarih=${TODAY}`));
  await page.getByRole('navigation', { name: 'Görünüm' }).getByRole('link', { name: 'Liste' }).click();
  await expect(page.getByRole('list', { name: 'Liste görünümü' })).toContainText('Randevu · Deneme Ayşe Alıcı');
  // Süzgeç: yalnız görev
  await page.locator('select[name="tur"]').selectOption('gorev');
  await page.getByRole('button', { name: 'Uygula' }).click();
  await expect(page).toHaveURL(/tur=gorev/);
  await expect(page.getByRole('list', { name: 'Liste görünümü' })).not.toContainText('Randevu · Deneme');
  await expect(page.getByRole('list', { name: 'Liste görünümü' })).toContainText('Deneme tapu evrakı');
});

test('CD-02 ayrıntı ve zamanı değiştir', async ({ page }) => {
  test.skip(!S.available, 'CD uygulanmamış');
  await login(page, 'owner');
  await page.goto(`/admin/takvim?gorunum=gun&tarih=${TODAY}`);
  await ev(page, /Deneme tapu evrakı/).click();
  await expect(dialog(page).getByRole('link', { name: 'Deneme Ayşe Alıcı' })).toHaveAttribute('href', `/admin/musteriler/${S.ids.c1}`);
  await dialog(page).getByRole('button', { name: 'Zamanı değiştir' }).click();
  await dialog(page).getByLabel('Tarih').fill(TOMORROW);
  await dialog(page).getByLabel(/^Saat/).fill('16:30');
  await shot(page, 'cd-zamani-degistir');
  await dialog(page).getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByText('Görevin zamanı değiştirildi.')).toBeVisible();
  const t = await service!.from('tasks').select('due_at, remind_at, version').eq('id', S.ids.t1).single();
  expect(new Date(t.data!.due_at!).toISOString()).toBe(at(TOMORROW, '16:30'));
  expect(new Date(t.data!.due_at!).getTime() - new Date(t.data!.remind_at!).getTime()).toBe(3_600_000);
  expect(t.data!.version).toBe(2);
  // Randevu: yarın 11:00'e → 11:15'teki randevuyla çakışma uyarısı
  await ev(page, /^Randevu, 10:00/).click();
  await dialog(page).getByRole('button', { name: 'Zamanı değiştir' }).click();
  await dialog(page).getByLabel('Tarih').fill(TOMORROW);
  await dialog(page).getByLabel('Saat').fill('11:00');
  await dialog(page).getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByText(/Danışmanın bu saatte 1 başka randevusu var/)).toBeVisible();
  const a = await service!.from('appointments').select('scheduled_at').eq('id', S.ids.a1).single();
  expect(new Date(a.data!.scheduled_at).toISOString()).toBe(at(TOMORROW, '11:00'));
  await page.goto(`/admin/takvim?gorunum=gun&tarih=${TOMORROW}`);
  await expect(page.getByRole('note').filter({ hasText: 'çakışıyor' })).toBeVisible();
  await expect(ev(page, /^Randevu, 11:00, .*çakışma var/)).toBeVisible();
});

test('CD-03 eşzamanlı değişiklik', async ({ page }) => {
  test.skip(!S.available, 'CD uygulanmamış');
  await login(page, 'owner');
  await page.goto(`/admin/takvim?gorunum=gun&tarih=${TOMORROW}`);
  await ev(page, /Deneme tapu evrakı/).click();
  await dialog(page).getByRole('button', { name: 'Zamanı değiştir' }).click();
  // Pencere açıkken başka bir kullanıcı görevi değiştirir (sürüm artar)
  const cur = await service!.from('tasks').select('version').eq('id', S.ids.t1).single();
  await service!.from('tasks').update({ priority: 'high' }).eq('id', S.ids.t1);
  await dialog(page).getByLabel(/^Saat/).fill('09:00');
  await dialog(page).getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByText(/değişti/).first()).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
  const after = await service!.from('tasks').select('due_at, version').eq('id', S.ids.t1).single();
  expect(after.data!.version).toBe(cur.data!.version + 1);
  expect(new Date(after.data!.due_at!).toISOString()).toBe(at(TOMORROW, '16:30'));
});

test('CD-04 Başlangıç paketi', async ({ page }) => {
  test.skip(!S.available, 'CD uygulanmamış');
  await login(page, 'basic');
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Takvim', exact: true })).toHaveCount(0);
  await page.goto('/admin/takvim');
  await expect(page.getByText('Gelişmiş takvim paketinizde yok')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Randevulara git' })).toHaveAttribute('href', '/admin/randevular');
  await page.goto('/admin/hesap');
  const sw = page.getByRole('switch', { name: /Sabah özeti/ });
  await expect(sw).toBeDisabled();
  await expect(page.getByText('Sabah özeti Profesyonel ve Kurumsal paketlerde.')).toBeVisible();
  await shot(page, 'cd-baslangic-hesap');
});

test('CD-05 sabah özeti aç / kapat', async ({ page }) => {
  test.skip(!S.available, 'CD uygulanmamış');
  await login(page, 'agent');
  await page.goto('/admin/hesap#bildirim');
  const sw = page.getByRole('switch', { name: /Sabah özeti/ });
  await expect(sw).toHaveAttribute('aria-checked', 'false');
  if (process.env.MORNING_DIGEST_ENABLED === '1') {
    await sw.click();
    await expect(page.getByText('Sabah özeti açıldı.')).toBeVisible();
  } else {
    // Gönderim kapalı: "her sabah gönderilir" denmez ve açılamaz; önceden açılmış tercih görünür ve kapatılabilir
    await expect(sw).toBeDisabled();
    await expect(page.getByText('Yakında. Şu anda sabah özeti gönderilmiyor.')).toBeVisible();
    await expect(page.getByText(/Her sabah/)).toHaveCount(0);
    const pref = await service!.from('digest_prefs').insert({ user_id: S.users.agent.id, organization_id: S.pro!, morning_digest: true });
    expect(pref.error).toBeNull();
    await page.reload();
    await expect(page.getByText(/Her sabah/)).toHaveCount(0);
  }
  await expect(sw).toHaveAttribute('aria-checked', 'true');
  const on = await service!.from('digest_prefs').select('morning_digest').eq('user_id', S.users.agent.id).eq('organization_id', S.pro!).single();
  expect(on.data!.morning_digest).toBe(true);
  await shot(page, 'cd-hesap-bildirim');
  await sw.click();
  await expect(page.getByText('Sabah özeti kapatıldı.')).toBeVisible();
  // Kapatma satırı siler (yeniden açılmadıkça kapalı)
  const off = await service!.from('digest_prefs').select('morning_digest').eq('user_id', S.users.agent.id).eq('organization_id', S.pro!);
  expect(off.data ?? []).toHaveLength(0);
});

test("CD-06 danışman ('own') yalnız kendi kayıtları", async ({ page }) => {
  test.skip(!S.available, 'CD uygulanmamış');
  await login(page, 'agent');
  await page.goto(`/admin/takvim?gorunum=liste&tarih=${TODAY}&durum=hepsi`);
  const list = page.getByRole('list', { name: 'Liste görünümü' });
  await expect(list).toContainText('Deneme danışman işi');
  await expect(list).not.toContainText('Deneme tapu evrakı');
  await expect(list).not.toContainText('Deneme Ayşe Alıcı');
});

test('CD-07 zamanlanmış gönderim uç noktası korunur', async ({ request }) => {
  test.skip(!S.available, 'CD uygulanmamış');
  expect((await request.get('/api/cron/morning-digest')).status()).toBe(401);
  expect((await request.get('/api/cron/morning-digest', { headers: { authorization: 'Bearer yanlis' } })).status()).toBe(401);
  const secret = process.env.CRON_SECRET;
  test.skip(!secret, 'CRON_SECRET yok');
  const r = await request.get('/api/cron/morning-digest', { headers: { authorization: `Bearer ${secret}` } });
  expect(r.status()).toBe(200);
  const body = await r.json();
  if (process.env.MORNING_DIGEST_ENABLED !== '1') expect(body).toEqual({ ok: true, disabled: true });
});

test('CD-08 mobil', async ({ page }) => {
  test.skip(!S.available, 'CD uygulanmamış');
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, 'owner');
  await page.goto(`/admin/takvim?gorunum=hafta&tarih=${TOMORROW}`);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await shot(page, 'cd-mobil-hafta');
  await page.goto(`/admin/takvim?gorunum=ay&tarih=${TOMORROW}`);
  await expect(page.getByRole('list', { name: 'Ay görünümü' })).toBeHidden();
  await expect(page.getByRole('list', { name: 'Liste görünümü' })).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await ev(page, /Deneme tapu evrakı/).click();
  await expect(dialog(page)).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await shot(page, 'cd-mobil-ayrinti');
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(`/admin/takvim?gorunum=gun&tarih=${TOMORROW}`);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});
