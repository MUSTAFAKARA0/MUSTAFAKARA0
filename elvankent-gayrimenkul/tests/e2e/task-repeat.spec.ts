import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';
import { avoidIstanbulMidnight } from '../support/day-window.mjs';

/**
 * Tekrarlayan görev (supabase/pending/20270625000001_task_repeat.sql) — ekran akışı.
 *
 *  TRE-1  Görevler: tekrar ve bitişle görev açma, form uyarıları, tamamlayınca tek yeni görev, "Geri al", işlem geçmişi
 *  TRE-2  Bugün ve Takvim: tamamlanan görev bugünden kalkar, sıradaki takvimde kendi gününde tek kayıttır
 *  TRE-3  telefon: alanlar ve liste taşmaz; düzenleyip tekrar eklenir, iptal tekrarı durdurur
 *  TRE-4  Son tarih klavyeyle tuş tuş değiştirilir: saat, hatırlatma, tekrar ve bitiş korunur; yarım tarih kaydedilmez;
 *         "Tarih yok" sonrası yarım kalmış saat kaydı engellemez
 *
 * Kendi geçici ofisini oluşturur ve siler. Son tarihler tüm gündür (saate bağlı değil).
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
if (process.env.CI && (!url || !serviceKey)) throw new Error('CI: TRE testleri için Supabase anahtarları gerekli (sessizce atlanmaz)');
test.skip(!url || !serviceKey || !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Supabase anahtarları ya da yerel sunucu yok');
test.describe.configure({ mode: 'serial' });

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Tre-${randomBytes(6).toString('hex')}-7c`;
const EMAIL = `tre-${RUN}@example.test`;
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const S: { ready?: boolean; org?: string; user?: string; matrixBefore?: boolean } = {};
const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' });
const gun = (n = 0) => ymd.format(new Date(Date.now() + n * 86_400_000));

test.beforeAll(async ({}, testInfo) => {
  testInfo.setTimeout(testInfo.timeout + 180_000);
  await avoidIstanbulMidnight();
  const probe = await service!.from('tasks').select('repeat_rule').limit(1);
  S.ready = !probe.error;
  if (!S.ready && process.env.CI) throw new Error('CI: bekleyen migration (task_repeat) uygulanmamış');
  if (!S.ready) return;
  S.matrixBefore = (await service!.from('platform_settings').select('enforce_feature_matrix').eq('id', true).single()).data?.enforce_feature_matrix;
  await service!.from('platform_settings').update({ enforce_feature_matrix: true }).eq('id', true);
  const org = await service!.from('organizations').insert({ slug: `tre-${RUN}`, name: `Tekrar ${RUN}`, reference_prefix: await freePrefix(service!, 'T'), status: 'active' }).select('id').single();
  if (org.error) throw org.error;
  S.org = org.data.id;
  const user = await service!.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'Deneme Tekrar Sahip' } });
  if (user.error) throw user.error;
  S.user = user.data.user.id;
  for (const r of [
    await service!.from('organization_settings').insert({ organization_id: S.org, display_name: `Tekrar Ofisi ${RUN}` }),
    await service!.from('subscriptions').insert({ organization_id: S.org, plan_id: 'profesyonel', status: 'active' }),
    await service!.from('organization_members').insert({ organization_id: S.org, user_id: S.user, role: 'owner', status: 'active' }),
  ])
    if (r.error) throw r.error;
});
test.afterAll(async () => {
  if (!service) return;
  if (S.matrixBefore !== undefined) await service.from('platform_settings').update({ enforce_feature_matrix: S.matrixBefore }).eq('id', true);
  if (S.org) await service.from('organizations').delete().eq('id', S.org);
  if (S.user) await service.auth.admin.deleteUser(S.user);
});
test.beforeEach(async ({ page }) => {
  test.skip(!S.ready, 'task_repeat uygulanmamış');
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(EMAIL);
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/admin\/bugun(\?|$)/);
});

const dialog = (page: Page) => page.getByRole('dialog');
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const kayit = async (title: string) => (await service!.from('tasks').select('id, status, due_at, repeat_rule, repeat_until').eq('organization_id', S.org!).eq('title', title).order('created_at')).data!;
const acikGunler = async (title: string) => (await kayit(title)).filter((t) => t.status === 'open').map((t) => ymd.format(new Date(t.due_at!)));

test('TRE-1 Görevler: tekrarlı görev açılır, tamamlanınca tek yeni görev gelir, geri alınır', async ({ page }) => {
  const title = 'Deneme haftalık ilan kontrolü';
  await page.goto('/admin/gorevler');
  await page.getByRole('button', { name: 'Yeni görev' }).first().click();
  const d = dialog(page);
  await d.getByLabel(/^Görev/).fill(title);
  // Son tarih olmadan tekrar seçilemez; tarih silinince tekrar da kalkar
  await d.getByRole('button', { name: 'Tarih yok' }).click();
  await expect(d.getByLabel('Tekrar', { exact: true })).toBeDisabled();
  await d.getByRole('button', { name: 'Bugün' }).click();
  await d.getByLabel('Tekrar', { exact: true }).selectOption({ label: 'Her hafta' });
  await d.getByLabel(/^Tekrar bitişi/).fill(gun(-1));
  await d.getByRole('button', { name: 'Kaydet' }).click();
  await expect(d.getByText('Tekrar bitişi: Bitiş, son tarihten önce olamaz.')).toBeVisible();
  await expect(d.getByLabel(/^Tekrar bitişi/)).toHaveAttribute('aria-invalid', 'true');
  await d.getByLabel(/^Tekrar bitişi/).fill(gun(30));
  await d.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByText('Görev eklendi.')).toBeVisible();
  expect(await kayit(title)).toMatchObject([{ status: 'open', repeat_rule: 'weekly', repeat_until: gun(30) }]);

  const list = page.getByRole('list', { name: 'Görevler' });
  const satir = list.getByRole('listitem').filter({ hasText: title });
  await expect(satir).toHaveCount(1);
  await expect(satir).toContainText('Her hafta');
  await satir.getByRole('checkbox').click();
  await expect(page.getByText(/Sıradaki görev açıldı: /)).toBeVisible();
  await expect.poll(() => acikGunler(title)).toEqual([gun(7)]);
  await expect(satir).toHaveCount(1);
  await expect(satir).not.toContainText('Bugün');
  // Yeni görevin geçmişi nereden geldiğini söyler
  await satir.getByRole('button', { name: `İşlemler: ${title}` }).click();
  await page.getByRole('menuitem', { name: 'İşlem geçmişi' }).click();
  await expect(dialog(page)).toContainText('Önceki görev tamamlanınca kendiliğinden açıldı.');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  // Tamamlananlardan yeniden açınca sıradaki geri alınır: tek görev, bugünkü
  await page.goto('/admin/gorevler?durum=tamamlanan');
  await satir.getByRole('checkbox').click();
  await expect(page.getByText('Görev yeniden açıldı.')).toBeVisible();
  await expect.poll(() => acikGunler(title)).toEqual([gun()]);
  expect(await kayit(title)).toHaveLength(1);
  // "Geri al" düğmesi de aynı yoldur
  await page.goto('/admin/gorevler');
  await satir.getByRole('checkbox').click();
  await expect.poll(() => acikGunler(title)).toEqual([gun(7)]);
  await page.getByRole('button', { name: 'Geri al' }).click();
  await expect.poll(() => acikGunler(title)).toEqual([gun()]);
  expect(await kayit(title)).toHaveLength(1);
});

test('TRE-2 Bugün ve Takvim: sıradaki görev yalnız kendi gününde', async ({ page }) => {
  const title = 'Deneme günlük arama';
  const r = await service!.from('tasks').insert({ organization_id: S.org, title, due_at: `${gun()}T00:00:00+03:00`, all_day: true, assigned_to: S.user, created_by: S.user, repeat_rule: 'daily' });
  expect(r.error).toBeNull();
  await page.goto('/admin/bugun');
  await page.getByRole('checkbox', { name: title }).click();
  await expect(page.getByText(/Sıradaki görev açıldı: Yarın/)).toBeVisible();
  await expect.poll(() => acikGunler(title)).toEqual([gun(1)]);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: title })).toHaveCount(0);
  await page.goto(`/admin/takvim?gorunum=gun&tarih=${gun(1)}`);
  await expect(page.getByRole('button', { name: new RegExp(title) })).toHaveCount(1);
  await page.goto(`/admin/takvim?gorunum=gun&tarih=${gun(2)}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Takvim' })).toBeVisible();
  await expect(page.getByRole('button', { name: new RegExp(title) })).toHaveCount(0);
});

test('TRE-3 telefon: tekrar eklenir, taşma yok, iptal tekrarı durdurur', async ({ page }) => {
  const title = 'Deneme aylık kira';
  // 31'i olan bir ay: kısa ay açıklaması görünür
  const due = `${Number(gun().slice(0, 4)) + 1}-01-31`;
  const r = await service!.from('tasks').insert({ organization_id: S.org, title, due_at: `${due}T00:00:00+03:00`, all_day: true, assigned_to: S.user, created_by: S.user });
  expect(r.error).toBeNull();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/admin/gorevler');
  const islem = page.getByRole('button', { name: `İşlemler: ${title}` });
  await islem.click();
  await page.getByRole('menuitem', { name: 'Düzenle' }).click();
  const d = dialog(page);
  await d.getByLabel('Tekrar', { exact: true }).selectOption({ label: 'Her ay' });
  await expect(d.getByText('Bu gün olmayan aylarda ayın son günü alınır.')).toBeVisible();
  await expect(d.getByLabel(/^Tekrar bitişi/)).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 700 });
    const kutu = await d.evaluate((el) => [el.scrollWidth, el.clientWidth]);
    expect(kutu[0], `${width} px`).toBeLessThanOrEqual(kutu[1]);
  }
  await d.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByText('Görev güncellendi.')).toBeVisible();
  const satir = page.getByRole('list', { name: 'Görevler' }).getByRole('listitem').filter({ hasText: title });
  await expect(satir).toContainText('Her ay');
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  // Tamamla: 31 Ocak → Şubat'ın son günü; sonra iptal: başka görev açılmaz
  await satir.getByRole('checkbox').click();
  await expect.poll(async () => (await acikGunler(title)).map((x) => x.slice(5, 8))).toEqual(['02-']);
  await expect(satir).toHaveCount(1);
  await expect(satir).toContainText('Şub');
  await islem.click();
  await page.getByRole('menuitem', { name: 'İptal et' }).click();
  await expect(page.getByText('Tekrar da durdu.')).toBeVisible();
  await expect.poll(() => acikGunler(title)).toEqual([]);
  expect(await kayit(title)).toHaveLength(2);
});

test('TRE-4 son tarih klavyeyle değişince tekrar korunur', async ({ page }) => {
  const title = 'Deneme klavyeyle erteleme';
  const yil = Number(gun().slice(0, 4)) + 1;
  const r = await service!.from('tasks').insert({
    organization_id: S.org, title, due_at: `${yil}-01-31T15:00:00+03:00`, all_day: false, remind_at: `${yil}-01-31T14:00:00+03:00`,
    assigned_to: S.user, created_by: S.user, repeat_rule: 'monthly', repeat_day: 31, repeat_until: `${yil + 1}-01-31`,
  });
  expect(r.error).toBeNull();
  await page.goto('/admin/gorevler');
  await page.getByRole('button', { name: `İşlemler: ${title}` }).click();
  await page.getByRole('menuitem', { name: 'Düzenle' }).click();
  const d = dialog(page);
  const tarih = d.getByLabel(/^Son tarih/);
  const tekrar = d.getByLabel('Tekrar', { exact: true });
  // İlk tuşta tarih geçersizdir, alan boş değer verir: tekrar kapalı görünür ama seçim durur
  await tarih.focus();
  await page.keyboard.type('0');
  await expect(tarih).toHaveValue('');
  await expect(tekrar).toBeDisabled();
  await expect(tekrar).toHaveValue('monthly');
  // Bölümü silinmiş (yarım) tarih "tarih yok" sayılıp kaydedilmez
  await page.keyboard.press('Backspace');
  await d.getByRole('button', { name: 'Kaydet' }).click();
  await expect(d.getByText('Son tarih: Eksik yazılmış; tamamlayın ya da silin.')).toBeVisible();
  await expect(tarih).toBeFocused();
  // Gün ve ay aynı: bölüm sırası (gün-ay ya da ay-gün) sonucu değiştirmez
  await tarih.blur();
  await tarih.focus();
  await page.keyboard.type(`0303${yil}`);
  await expect(tarih).toHaveValue(`${yil}-03-03`);
  await expect(tekrar).toBeEnabled();
  await expect(tekrar).toHaveValue('monthly');
  await expect(d.getByLabel(/^Tekrar bitişi/)).toHaveValue(`${yil + 1}-01-31`);
  await expect(d.getByLabel(/^Saat/)).toHaveValue('15:00');
  await d.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByText('Görev güncellendi.')).toBeVisible();
  const oku = async () => (await service!.from('tasks').select('due_at, remind_at, repeat_rule, repeat_until, repeat_day').eq('organization_id', S.org!).eq('title', title).single()).data!;
  const k = await oku();
  expect([new Date(k.due_at!).toISOString(), new Date(k.remind_at!).toISOString()]).toEqual([`${yil}-03-03T12:00:00.000Z`, `${yil}-03-03T11:00:00.000Z`]);
  expect(k).toMatchObject({ repeat_rule: 'monthly', repeat_until: `${yil + 1}-01-31`, repeat_day: 3 });
  // "Tarih yok" bilerek kaldırmadır: tekrar da kalkar
  await page.getByRole('button', { name: `İşlemler: ${title}` }).click();
  await page.getByRole('menuitem', { name: 'Düzenle' }).click();
  await d.getByRole('button', { name: 'Tarih yok' }).click();
  await expect(tekrar).toHaveValue('none');
  await d.getByRole('button', { name: 'Kaydet' }).click();
  await expect.poll(oku).toEqual({ due_at: null, remind_at: null, repeat_rule: null, repeat_until: null, repeat_day: null });
  // Yarım yazılmış saat tarih seçiliyken uyarı verir; "Tarih yok" alanı kapatınca kaydı engellemez
  await expect(d).toBeHidden();
  await page.getByRole('button', { name: `İşlemler: ${title}` }).click();
  await page.getByRole('menuitem', { name: 'Düzenle' }).click();
  await d.getByRole('button', { name: 'Yarın' }).click();
  const saat = d.getByLabel(/^Saat/);
  await saat.focus();
  await page.keyboard.type('10');
  await d.getByRole('button', { name: 'Kaydet' }).click();
  await expect(d.getByText('Saat: Eksik yazılmış; tamamlayın ya da silin.')).toBeVisible();
  await d.getByRole('button', { name: 'Tarih yok' }).click();
  await expect(saat).toBeDisabled();
  await d.getByLabel(/^Not/).fill('Tarihsiz kaydedildi');
  await d.getByRole('button', { name: 'Kaydet' }).click();
  await expect(d).toBeHidden();
  const son = await service!.from('tasks').select('notes, due_at, all_day').eq('organization_id', S.org!).eq('title', title).single();
  expect(son.data).toEqual({ notes: 'Tarihsiz kaydedildi', due_at: null, all_day: true });
});
