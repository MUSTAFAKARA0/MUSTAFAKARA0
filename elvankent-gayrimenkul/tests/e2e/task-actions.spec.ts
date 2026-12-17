import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';
import { avoidIstanbulMidnight } from '../support/day-window.mjs';

/**
 * T-13 / T-14 · Görev işlemleri: rol × agent_scope × sorumlu (src/modules/crm/task-actions.ts; supabase/pending/20270308000001_task_scope.sql).
 *
 *  TKE-1  Danışman ('all'): sorumlusuz görevde "Düzenle" + "Üstlen"; "Üstlen" görevi kendine atar ve işlem kalkar;
 *         başkasının görevinde "Düzenle" var, "Üstlen" yok, düzenleyicide sorumlu salt okunur metin (diğer danışmanın adı)
 *  TKE-2  Danışman ('own_pool'): sorumlusuz görevi düzenleyicide "Ben (üstlen)" seçerek alır
 *  TKE-3  Danışman ('own'): sahibin sorumlusuz görevi listelenmez; kendi açtığı sorumlusuz görevi üstlenebilir
 *  TKE-4  "Görev size atanır" yalnız danışmanın yeni görevinde; düzenlemede "Siz"; sahipte sorumlu seçimi var
 *  TKE-5  İzleyici: görev listesi var, düzenle / tamamla / üstlen işlemi yok
 *  TKE-6  Takvim: 'all' danışman başkasının görevinde "Zamanı değiştir" görür; 'own' danışman o görevi hiç görmez
 *
 * Kendi geçici ofisini oluşturur ve siler. Saate bağlı değildir: görevlerin son tarihi bugün 12:00 (İstanbul) ya da yoktur.
 * Gerekli: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY (yerel)
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const localApp = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL);
if (process.env.CI && (!url || !anonKey || !serviceKey)) {
  throw new Error('CI: TKE testleri için Supabase anahtarları gerekli (sessizce atlanmaz)');
}
test.skip(!url || !anonKey || !serviceKey || !localApp, 'Supabase anahtarları ya da yerel sunucu yok');
test.describe.configure({ mode: 'serial' });

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Tke-${randomBytes(6).toString('hex')}-7c`;
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
type Key = 'owner' | 'agent' | 'other' | 'viewer';
type Scope = 'own' | 'own_pool' | 'all';
const NAMES: Record<Key, string> = {
  owner: 'Deneme Görev Sahip',
  agent: 'Deneme Görev Danışman',
  other: 'Deneme Görev Diğer Danışman',
  viewer: 'Deneme Görev İzleyici',
};
const S: { available?: boolean; org?: string; matrixBefore?: boolean; users: Record<string, { id: string; email: string }>; today: string } = {
  users: {},
  today: '',
};
const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' });

async function makeMember(key: Key, role: 'owner' | 'agent' | 'viewer') {
  const email = `tke-${RUN}-${key}@example.test`;
  const { data, error } = await service!.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: NAMES[key] } });
  if (error) throw error;
  S.users[key] = { id: data.user.id, email };
  const m = await service!.from('organization_members').insert({ organization_id: S.org, user_id: data.user.id, role, status: 'active' });
  if (m.error) throw m.error;
  await service!.from('profiles').update({ full_name: NAMES[key] }).eq('id', data.user.id);
}

async function setScope(scope: Scope) {
  const r = await service!.from('crm_settings').update({ agent_scope: scope }).eq('organization_id', S.org!).select('agent_scope');
  if (r.error) throw r.error;
  expect(r.data).toEqual([{ agent_scope: scope }]);
}

/** Görev ekler (sistem yolu); sorumlu ve oluşturan açıkça verilir */
async function addTask(title: string, assignedTo: Key | null, createdBy: Key, extra: Record<string, unknown> = {}) {
  const r = await service!
    .from('tasks')
    .insert({
      organization_id: S.org,
      title,
      assigned_to: assignedTo ? S.users[assignedTo].id : null,
      created_by: S.users[createdBy].id,
      ...extra,
    })
    .select('id')
    .single();
  if (r.error) throw r.error;
  return r.data.id as string;
}

const assignedOf = async (id: string) => (await service!.from('tasks').select('assigned_to').eq('id', id).single()).data?.assigned_to ?? null;

test.beforeAll(async ({}, testInfo) => {
  testInfo.setTimeout(testInfo.timeout + 180_000);
  await avoidIstanbulMidnight();
  S.today = ymd.format(new Date());
  const probe = await service!.from('tasks').select('id').limit(1);
  // Üstlenme kuralı (crm_save_task istisnası) task_scope migration'ındadır: yoksa bu dosya anlamsızdır
  const scoped = await service!.rpc('crm_task_visible_for', {
    p_org: '00000000-0000-0000-0000-000000000000',
    p_assigned: null,
    p_created: null,
    p_customer: null,
    p_uid: null,
    p_all_orgs: [],
    p_pool_orgs: [],
  });
  // Yalnız "fonksiyon yok" eksiklik sayılır (yetki hatası fonksiyonun var olduğunu gösterir)
  const scopeMissing = scoped.error?.code === 'PGRST202';
  if (process.env.CI && (probe.error || scopeMissing)) throw new Error("CI: görev tablosu ya da task_scope migration'ı yok");
  S.available = !probe.error && !scopeMissing;
  if (!S.available) return;
  const ps = await service!.from('platform_settings').select('enforce_feature_matrix').eq('id', true).single();
  S.matrixBefore = ps.data?.enforce_feature_matrix;
  await service!.from('platform_settings').update({ enforce_feature_matrix: true }).eq('id', true);
  const org = await service!
    .from('organizations')
    .insert({ slug: `tke-${RUN}`, name: `Görev İşlem ${RUN}`, reference_prefix: await freePrefix(service!, 'G'), status: 'active' })
    .select('id')
    .single();
  if (org.error) throw org.error;
  S.org = org.data.id;
  await service!
    .from('organization_settings')
    .insert({ organization_id: S.org, display_name: `Görev İşlem Ofisi ${RUN}`, address_city: 'Ankara', service_area: 'Ankara' });
  const sub = await service!.from('subscriptions').insert({ organization_id: S.org, plan_id: 'profesyonel', status: 'active' });
  if (sub.error) throw sub.error;
  await makeMember('owner', 'owner');
  await makeMember('agent', 'agent');
  await makeMember('other', 'agent');
  await makeMember('viewer', 'viewer');
});

test.afterAll(async () => {
  if (!service) return;
  if (S.matrixBefore !== undefined) await service.from('platform_settings').update({ enforce_feature_matrix: S.matrixBefore }).eq('id', true);
  if (S.org) await service.from('organizations').delete().eq('id', S.org);
  for (const u of Object.values(S.users)) await service.auth.admin.deleteUser(u.id);
});

async function login(page: Page, key: Key) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(S.users[key].email);
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/admin\/bugun(\?|$)/);
}

const dialog = (page: Page) => page.getByRole('dialog');
const openMenu = (page: Page, title: string) => page.getByRole('button', { name: `İşlemler: ${title}` }).click();
const taskList = (page: Page) => page.getByRole('list', { name: 'Görevler' });

test('TKE-1 danışman (all): sorumlusuz görevi üstlenir; başkasının görevinde yalnız düzenle', async ({ page }) => {
  test.skip(!S.available, 'T-13 uygulanmamış');
  await setScope('all');
  const free = `Deneme sorumlusuz iş ${RUN}`;
  const foreign = `Deneme diğer danışmanın işi ${RUN}`;
  const freeId = await addTask(free, null, 'owner');
  await addTask(foreign, 'other', 'owner');
  await login(page, 'agent');
  await page.goto('/admin/gorevler?durum=hepsi');
  await expect(taskList(page)).toContainText(free);

  await openMenu(page, free);
  await expect(page.getByRole('menuitem', { name: 'Düzenle' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Üstlen' })).toBeVisible();
  await page.getByRole('menuitem', { name: 'Üstlen' }).click();
  await expect.poll(() => assignedOf(freeId)).toBe(S.users.agent.id);
  // Üstlenilen görevde işlem kalkar, düzenle kalır
  await openMenu(page, free);
  await expect(page.getByRole('menuitem', { name: 'Düzenle' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Üstlen' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // Başkasının görevi: düzenle var, üstlen yok; düzenleyicide sorumlu salt okunur
  await openMenu(page, foreign);
  await expect(page.getByRole('menuitem', { name: 'Üstlen' })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Düzenle' }).click();
  const d = dialog(page);
  await expect(d.getByText(NAMES.other, { exact: true })).toBeVisible();
  await expect(d.getByLabel('Sorumlu')).toHaveCount(0);
  await expect(d.getByText('Sorumluyu yalnız ofis sahibi ya da yöneticisi değiştirebilir.')).toBeVisible();
  await expect(d.getByText('Görev size atanır')).toHaveCount(0);
});

test("TKE-2 danışman (own_pool): düzenleyicide 'Ben (üstlen)' ile sorumlusuz görevi alır", async ({ page }) => {
  test.skip(!S.available, 'T-13 uygulanmamış');
  await setScope('own_pool');
  const title = `Deneme havuz işi ${RUN}`;
  const id = await addTask(title, null, 'owner');
  await login(page, 'agent');
  await page.goto('/admin/gorevler?durum=hepsi');
  await expect(taskList(page)).toContainText(title);
  await openMenu(page, title);
  await page.getByRole('menuitem', { name: 'Düzenle' }).click();
  const d = dialog(page);
  const field = d.getByLabel('Sorumlu');
  await expect(field).toHaveValue('');
  await expect(field.getByRole('option', { name: 'Atanmamış (ortak)' })).toHaveCount(1);
  await field.selectOption({ label: 'Ben (üstlen)' });
  await d.getByRole('button', { name: 'Kaydet' }).click();
  await expect.poll(() => assignedOf(id)).toBe(S.users.agent.id);
  await expect(dialog(page)).toHaveCount(0);
});

test('TKE-3 danışman (own): sahibin sorumlusuz görevi yok; kendi açtığını üstlenir', async ({ page }) => {
  test.skip(!S.available, 'T-13 uygulanmamış');
  await setScope('own');
  const hidden = `Deneme sahibin sorumlusuz işi ${RUN}`;
  const mine = `Deneme kendi açtığım iş ${RUN}`;
  await addTask(hidden, null, 'owner');
  const mineId = await addTask(mine, null, 'agent');
  await login(page, 'agent');
  await page.goto('/admin/gorevler?durum=hepsi');
  await expect(taskList(page)).toContainText(mine);
  await expect(taskList(page)).not.toContainText(hidden);
  await openMenu(page, mine);
  await page.getByRole('menuitem', { name: 'Üstlen' }).click();
  await expect.poll(() => assignedOf(mineId)).toBe(S.users.agent.id);
});

test('TKE-4 "Görev size atanır" yalnız danışmanın yeni görevinde', async ({ browser }) => {
  test.skip(!S.available, 'T-14 uygulanmamış');
  await setScope('all');
  const own = `Deneme kendi görevim ${RUN}`;
  await addTask(own, 'agent', 'owner');

  const agentCtx = await browser.newContext();
  const agent = await agentCtx.newPage();
  await login(agent, 'agent');
  await agent.goto('/admin/gorevler?durum=hepsi');
  await agent.getByRole('button', { name: 'Yeni görev' }).first().click();
  await expect(dialog(agent).getByText('Görev size atanır')).toBeVisible();
  await expect(dialog(agent).getByLabel('Sorumlu')).toHaveCount(0);
  await dialog(agent).getByRole('button', { name: 'Vazgeç' }).click();
  await expect(dialog(agent)).toHaveCount(0);
  // Düzenleme: kendi görevi "Siz"; "Görev size atanır" yok
  await openMenu(agent, own);
  await agent.getByRole('menuitem', { name: 'Düzenle' }).click();
  await expect(dialog(agent).getByText('Siz', { exact: true })).toBeVisible();
  await expect(dialog(agent).getByText('Görev size atanır')).toHaveCount(0);
  await agentCtx.close();

  const ownerCtx = await browser.newContext();
  const owner = await ownerCtx.newPage();
  await login(owner, 'owner');
  await owner.goto('/admin/gorevler?durum=hepsi');
  await owner.getByRole('button', { name: 'Yeni görev' }).first().click();
  const select = dialog(owner).getByLabel('Sorumlu');
  await expect(select).toBeVisible();
  await expect(select.getByRole('option', { name: 'Atanmamış (ortak)' })).toHaveCount(1);
  await expect(select.getByRole('option', { name: NAMES.agent })).toHaveCount(1);
  await expect(dialog(owner).getByText('Görev size atanır')).toHaveCount(0);
  await ownerCtx.close();
});

test('TKE-5 izleyici: görevleri görür, işlem yapamaz', async ({ page }) => {
  test.skip(!S.available, 'T-13 uygulanmamış');
  await setScope('all');
  const free = `Deneme izleyici sorumlusuz ${RUN}`;
  const assigned = `Deneme izleyici atanmış ${RUN}`;
  await addTask(free, null, 'owner');
  await addTask(assigned, 'agent', 'owner');
  await login(page, 'viewer');
  await page.goto('/admin/gorevler?durum=hepsi');
  await expect(taskList(page)).toContainText(free);
  await expect(taskList(page)).toContainText(assigned);
  // Onay kutusu (tamamla) yok
  await expect(taskList(page).getByRole('checkbox')).toHaveCount(0);
  for (const title of [free, assigned]) {
    await openMenu(page, title);
    await expect(page.getByRole('menuitem', { name: 'İşlem geçmişi' })).toBeVisible();
    for (const name of ['Düzenle', 'Üstlen', 'İptal et', 'Yeniden aç']) await expect(page.getByRole('menuitem', { name })).toHaveCount(0);
    await page.keyboard.press('Escape');
  }
});

test("TKE-6 takvim: 'all' danışman başkasının görevinde 'Zamanı değiştir' görür; 'own' görmez", async ({ page }) => {
  test.skip(!S.available, 'T-13 uygulanmamış');
  const title = `Deneme takvim diğer işi ${RUN}`;
  await addTask(title, 'other', 'owner', { due_at: `${S.today}T12:00:00+03:00` });
  const eventRe = new RegExp(`^Görev, .*${title}`);
  const day = `/admin/takvim?gorunum=gun&tarih=${S.today}`;
  await login(page, 'agent');

  await setScope('all');
  await page.goto(day);
  await page.getByRole('button', { name: eventRe }).first().click();
  await expect(dialog(page).getByRole('button', { name: 'Zamanı değiştir' })).toBeVisible();
  await page.keyboard.press('Escape');

  await setScope('own');
  await page.goto(day);
  // 'own': başka danışmanın görevi hiç listelenmez; o gün danışmanın başka kaydı olmadığı için boş gün görünür
  await expect(page.getByText('Bu aralıkta kayıt yok')).toBeVisible();
  await expect(page.getByRole('button', { name: eventRe })).toHaveCount(0);
});
