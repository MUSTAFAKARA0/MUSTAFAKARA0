import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * Konsolda yanlış görünen iki bilgi. Yönetici hiçbir ofisin üyesi DEĞİLDİR (gerçek kullanım).
 *   KGO-01  Web Sitesi › Özellikler: etkin aboneliğin planı görünür; aboneliksiz ofiste "Plan yok" kalır
 *   KGO-02  Organizasyonlar: "İlk ofis" etiketi yalnız platformun en eski ofisindedir; arama ve durum süzgecinde kaymaz
 * Geçici ofis ve hesaplar sonda silinir. Yalnız yerel DB.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';

test.skip(!url || !serviceKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const EMAIL = `kgo-${RUN}@example.test`;
const PASSWORD = `Kgo-${randomBytes(6).toString('hex')}-4k`;
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const S = { yonetici: '', planli: '', plansiz: '', ilk: '' };

test.beforeAll(async () => {
  const db = service!;
  const ofis = async (ad: string) => {
    const r = await db.from('organizations').insert({ slug: `kgo-${ad}-${RUN}`, name: `Gösterim ${ad} ${RUN}`, reference_prefix: await freePrefix(db, 'G'), status: 'active' }).select('id').single();
    if (r.error) throw r.error;
    for (const [tablo, satir] of [['organization_settings', { display_name: `Gösterim ${ad} ${RUN}` }], ['site_configs', { site_status: 'draft' }]] as const) {
      const { error } = await db.from(tablo).upsert({ organization_id: r.data.id, ...satir });
      if (error) throw error;
    }
    return r.data.id as string;
  };
  S.planli = await ofis('planli');
  S.plansiz = await ofis('plansiz');
  const abonelik = await db.from('subscriptions').insert({ organization_id: S.planli, plan_id: 'kurumsal', status: 'active' });
  if (abonelik.error) throw abonelik.error;
  const ilk = await db.from('organizations').select('name').order('created_at').limit(1).single();
  if (ilk.error) throw ilk.error;
  S.ilk = ilk.data.name;
  const u = await db.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true });
  if (u.error) throw u.error;
  S.yonetici = u.data.user.id;
  const yetki = await db.from('profiles').update({ full_name: 'Gösterim Yönetici', is_super_admin: true }).eq('id', S.yonetici);
  if (yetki.error) throw yetki.error;
});

test.afterAll(async () => {
  if (!service) return;
  for (const id of [S.planli, S.plansiz]) if (id) await service.from('organizations').delete().eq('id', id);
  if (S.yonetici) await service.auth.admin.deleteUser(S.yonetici);
});

test.beforeEach(async ({ page }) => {
  await page.goto('/platform/giris');
  await page.locator('#email').fill(EMAIL);
  await page.locator('#password').fill(PASSWORD);
  await page.locator('#password').press('Enter');
  await expect(page).not.toHaveURL(/\/giris/);
});

test('KGO-01 Özellikler ekranı etkin aboneliğin planını gösterir', async ({ page }) => {
  // İlk dört özellik (CRM, analitik, PDF, alan adı) plana bağlıdır: varsayılan seçenek planı ve etkisini yazar
  const planSecenekleri = page.locator('main').getByRole('radio', { name: /^Plan/ });
  await page.goto(`/platform/siteler/${S.planli}/ozellikler`);
  await expect(planSecenekleri).toHaveText(Array(4).fill('Plan: Kurumsal (açık)'));
  await page.goto(`/platform/siteler/${S.plansiz}/ozellikler`);
  await expect(planSecenekleri).toHaveText(Array(4).fill('Plan yok (kapalı)'));
});

test('KGO-02 "İlk ofis" etiketi aramada başka ofise kaymaz', async ({ page }) => {
  const tablo = page.locator('table');
  const etiket = tablo.getByText('İlk ofis', { exact: true });
  await page.goto('/platform/organizasyonlar');
  await expect(etiket).toHaveCount(1);
  await expect(tablo.locator('tr', { has: page.getByText('İlk ofis', { exact: true }) })).toContainText(S.ilk);
  await page.goto(`/platform/organizasyonlar?q=${RUN}`);
  await expect(tablo).toContainText(`Gösterim planli ${RUN}`);
  await expect(etiket).toHaveCount(0);
  await page.goto(`/platform/organizasyonlar?q=${encodeURIComponent(S.ilk)}`);
  await expect(etiket).toHaveCount(1);
  await expect(tablo.locator('tr', { has: page.getByText('İlk ofis', { exact: true }) })).toContainText(S.ilk);
});
