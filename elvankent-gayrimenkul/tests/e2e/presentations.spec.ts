import { execFileSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * P4-1 · Akıllı Sunum: panelde bağlantı yaşam döngüsü (veritabanında yalnız anahtar özeti tutulur).
 *   PU-01  seçki oluşturma: süresiz seçenek yok (en fazla 180 gün); bağlantı oluşturulurken BİR KEZ gösterilir, sayfada kalınır
 *   PU-05  listede "Bağlantıyı kopyala" yerine "Yeni bağlantı üret": onaydan sonra yeni bağlantı gösterilir, eskisi hemen geçersiz
 *   PU-06  dar ekranda (390 px) yeni bağlantı kutusu yatay taşma yapmaz
 * Bağlantının çalıştığı, uyum fonksiyonu (get_public_collection) ile ziyaretçi anahtarıyla doğrulanır. Ziyaretçi sayfası P4-2'dedir.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';

test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey || !anonKey || !dbUrl, 'Supabase anahtarları ya da DB_URL tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');
test.skip(!!dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl), 'DB_URL yerel değil');

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Psu-${randomBytes(6).toString('hex')}-7d`;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const service = url && serviceKey ? createClient(url, serviceKey, opts) : null;
const anon = url && anonKey ? createClient(url, anonKey, opts) : null;
const S: { available?: boolean; org?: string; user?: { id: string; email: string }; matrixBefore?: boolean; first?: string; second?: string } = {};
const TITLE = `Deneme Sunum ${RUN}`;
const PROP = `Deneme Sunum Dairesi ${RUN}`;
const psql = (sql: string) => execFileSync('psql', [dbUrl!, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' }).trim();
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const tokenOf = (text: string) => text.match(/\/s#([A-Za-z0-9_-]{43})(?![A-Za-z0-9_-])/)?.[1];
const publicStatus = async (token: string) => (await anon!.rpc('get_public_collection', { p_token: token })).data?.status;

test.beforeAll(async () => {
  const probe = await service!.rpc('present_purge', { p_days: 180 });
  S.available = !(probe.error && /PGRST202|Could not find/.test(`${probe.error.code} ${probe.error.message}`));
  if (!S.available) return;
  const ps = await service!.from('platform_settings').select('enforce_feature_matrix').eq('id', true).single();
  S.matrixBefore = ps.data?.enforce_feature_matrix;
  await service!.from('platform_settings').update({ enforce_feature_matrix: true }).eq('id', true);
  const org = await service!
    .from('organizations')
    .insert({ slug: `psu-${RUN}`, name: `Sunum ${RUN}`, reference_prefix: await freePrefix(service!, 'U'), status: 'active' })
    .select('id')
    .single();
  if (org.error) throw org.error;
  S.org = org.data.id;
  await service!.from('organization_settings').insert({ organization_id: S.org, display_name: `Sunum Ofisi ${RUN}` });
  // Paylaşım bağlantısı yalnız ofisin kendi adresi varken üretilir (adressiz durum: office-address.spec.ts)
  const now = new Date().toISOString();
  const domain = await service!.from('organization_domains').insert({ organization_id: S.org, hostname: `psu-${RUN}.e2e.test`, is_primary: true, verified_at: now, status: 'active', activated_at: now });
  if (domain.error) throw domain.error;
  const sub = await service!.from('subscriptions').insert({ organization_id: S.org, plan_id: 'profesyonel', status: 'active' });
  if (sub.error) throw sub.error;
  const email = `psu-${RUN}-owner@example.test`;
  const { data, error } = await service!.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: 'Deneme Sunum Sahip' },
  });
  if (error) throw error;
  S.user = { id: data.user.id, email };
  const m = await service!.from('organization_members').insert({ organization_id: S.org, user_id: data.user.id, role: 'owner', status: 'active' });
  if (m.error) throw m.error;
  psql(`begin; set local session_replication_role = replica;
    insert into public.properties (id, organization_id, slug, title, description, reference_no, listing_type, category, property_type_id, status, price, currency,
        city_id, district_id, gross_m2, net_m2, room_count, living_room_count, published_at)
      select '${randomUUID()}', '${S.org}', 'psu-${RUN}-p1', '${PROP}', 'Sunum uçtan uca testi için sentetik ilan açıklaması; gerçek kayıt değildir.',
        'PSU-2027-0001${parseInt(RUN, 16) % 10000}', 'sale', 'konut', 1, 'published', 3000000, 'TRY', d.city_id, d.id, 120, 100, 3, 1, now()
        from public.districts d order by d.id limit 1;
    commit;`);
});

test.afterAll(async () => {
  if (!service || !S.available) return;
  if (S.matrixBefore !== undefined) await service.from('platform_settings').update({ enforce_feature_matrix: S.matrixBefore }).eq('id', true);
  if (S.org) await service.from('organizations').delete().eq('id', S.org);
  if (S.user) await service.auth.admin.deleteUser(S.user.id);
});

async function login(page: Page) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(S.user!.email);
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/admin\/bugun(\?|$)/);
}

test('PU-01 seçki oluşturma: süresiz yok; bağlantı bir kez gösterilir; veritabanında düz anahtar yok', async ({ page }) => {
  test.skip(!S.available, 'P4-1 (presentations) uygulanmamış');
  await login(page);
  await page.goto('/admin/koleksiyonlar/yeni');
  const expiry = page.getByLabel('Bağlantı geçerliliği');
  await expect(expiry.locator('option')).toHaveText(['7 gün', '14 gün', '30 gün', '90 gün', '180 gün']);
  await expect(expiry).toHaveValue('30');
  await page.getByLabel('İlan ara').fill(PROP);
  await page.getByRole('button', { name: new RegExp(PROP) }).click();
  await page.getByLabel('Başlık').fill(TITLE);
  await page.getByRole('button', { name: 'Seçkiyi oluştur' }).click();
  const box = page.getByRole('status').filter({ hasText: 'Paylaşım bağlantısı hazır' });
  await expect(box).toBeVisible();
  await expect(box).toContainText('Bu bağlantı yalnız şimdi gösterilir');
  await expect(page).toHaveURL(/\/admin\/koleksiyonlar\/yeni$/);
  await expect(page.getByRole('button', { name: 'Seçkiyi oluştur' })).toHaveCount(0);
  const token = tokenOf((await box.textContent()) ?? '');
  expect(token, 'bağlantı 43 karakterlik anahtar içerir').toBeTruthy();
  S.first = token!;
  const row = psql(`select coalesce(token, 'NULL') || '|' || encode(token_hash, 'hex') || '|' || round(extract(epoch from (expires_at - now())) / 86400)
                      from public.collections where organization_id = '${S.org}' and title = '${TITLE}'`);
  expect(row).toBe(`NULL|${sha(S.first)}|30`);
  expect(await publicStatus(S.first)).toBe('ok');
});

test('PU-05 / PU-06 liste: yeni bağlantı üret → yeni bağlantı gösterilir, eskisi geçersiz; dar ekranda taşma yok', async ({ page }) => {
  test.skip(!S.available || !S.first, 'P4-1 (presentations) uygulanmamış');
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.goto('/admin/koleksiyonlar');
  const item = page.getByRole('listitem').filter({ hasText: TITLE });
  await expect(item.getByText('Aktif')).toBeVisible();
  await expect(item.getByRole('button', { name: 'Bağlantıyı kopyala' })).toHaveCount(0);
  await item.getByRole('button', { name: 'Yeni bağlantı üret' }).click();
  const dialog = page.getByRole('alertdialog').or(page.getByRole('dialog'));
  await expect(dialog).toContainText('Önceki bağlantı hemen geçersiz olur');
  await dialog.getByRole('button', { name: 'Üret' }).click();
  const status = item.getByRole('status');
  await expect(status).toContainText('/s#');
  const token = tokenOf((await status.textContent()) ?? '');
  expect(token).toBeTruthy();
  expect(token).not.toBe(S.first);
  S.second = token!;
  expect(await publicStatus(S.first!)).toBe('not_found');
  expect(await publicStatus(S.second)).toBe('ok');
  expect(psql(`select count(*) from public.collections where organization_id = '${S.org}' and token is not null`)).toBe('0');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  // Sayfa yenilenince bağlantı yeniden gösterilmez (okunamaz); düğme yerinde
  await page.reload();
  await expect(page.getByText(S.second)).toHaveCount(0);
  await expect(page.getByRole('listitem').filter({ hasText: TITLE }).getByRole('button', { name: 'Yeni bağlantı üret' })).toBeVisible();
});
