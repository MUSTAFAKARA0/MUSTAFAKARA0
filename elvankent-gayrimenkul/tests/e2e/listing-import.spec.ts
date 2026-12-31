import { randomBytes } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';
import { csvYaz, ILAN_BASLIK, ilanSatiri, xlsxYaz } from '../support/xlsx-yaz.mjs';

/**
 * Panelden Excel / CSV ile ilan alma ekranı. Geçici ofisler test sonunda silinir; yalnız yerel veritabanı. Uç: tests/security/ilan-aktar-panel.test.mjs
 *
 *  LI-01  masaüstü: listeden açılır; yükle → önizleme (kayıt yok) → hatalıları atla → onay → taslaklar; aynı dosya yeniden eklenmez
 *  LI-02  telefon: önizleme ve onay taşmadan çalışır, düğmeler dokunma boyutunda, erişilebilirlik ihlali yok
 *  LI-03  mahalle seçeneği yeniden denetler; bozuk dosya açık hata verir ve eski önizleme kalmaz
 *  LI-04  izleyici: düğme yok, adres ve uç kapalı
 *  LI-05  "yalnız site ve ilan" kipinde ekran açıktır, açık adresli satır hatalıdır
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Li-${randomBytes(6).toString('hex')}-7d`;
const PHONE = { width: 390, height: 844 };
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const O: Record<string, { org: string; emails: Record<string, string> }> = {};
const users: string[] = [];
test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined } });

function ok<T>(r: { data: T; error: unknown }): NonNullable<T> {
  if (r.error) throw r.error;
  return r.data as NonNullable<T>;
}
async function office(key: string, roles: string[], siteOnly = false) {
  const db = service!;
  const org = ok(await db.from('organizations').insert({ slug: `li-${key}-${RUN}`, name: `Aktarma ${key} ${RUN}`, reference_prefix: await freePrefix(db, 'L'), status: 'active' }).select('id').single()).id as string;
  O[key] = { org, emails: {} };
  ok(await db.from('organization_settings').insert({ organization_id: org, display_name: `Aktarma ${key}` }).select('organization_id'));
  ok(await db.from('subscriptions').insert({ organization_id: org, plan_id: 'profesyonel', status: 'active' }).select('id'));
  if (siteOnly) ok(await db.from('org_feature_grants').insert({ organization_id: org, feature_key: 'org.site_only', enabled: true, reason: 'Aktarma testi' }).select('organization_id'));
  for (const role of roles) {
    const email = `li-${key}-${role}-${RUN}@example.test`;
    const u = await db.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'Aktarma Deneme' } });
    if (u.error) throw u.error;
    users.push(u.data.user.id);
    ok(await db.from('organization_members').insert({ organization_id: org, user_id: u.data.user.id, role, status: 'active' }).select('organization_id'));
    O[key].emails[role] = email;
  }
}
const listings = async (key: string) => ok(await service!.from('properties').select('title, status').eq('organization_id', O[key].org).order('title'));
async function login(page: Page, email: string) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(email);
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).not.toHaveURL(/giris/);
}
async function upload(page: Page, name: string, buffer: Buffer) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /^(Dosya seç|Başka dosya seç)$/ }).click();
  await (await chooser).setFiles({ name, mimeType: 'application/octet-stream', buffer });
}
const book = (...rows: unknown[][]) => xlsxYaz({ 'İlanlar': [ILAN_BASLIK, ...rows] }) as Buffer;
const row = (page: Page, no: number) => page.getByTestId(`import-row-${no}`);
const noOverflow = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 'yatay taşma').toBeLessThanOrEqual(0);

test.beforeAll(async () => {
  await office('a', ['owner', 'agent', 'viewer']);
  await office('kip', ['owner'], true);
});
test.afterAll(async () => {
  for (const o of Object.values(O)) await service!.from('organizations').delete().eq('id', o.org);
  for (const id of users) await service!.auth.admin.deleteUser(id);
});

test('LI-01 yükle, kontrol et, onayla; aynı dosya yeniden eklenmez', async ({ page }) => {
  await login(page, O.a.emails.owner);
  await page.goto('/admin/ilanlar');
  await page.getByRole('link', { name: "Excel'den al" }).click();
  await expect(page.getByRole('heading', { level: 1, name: "Excel'den ilan al" })).toBeVisible();
  const file = book(ilanSatiri('P-1'), ilanSatiri('P-2', { Fiyat: '4,5 milyon' }), ilanSatiri('P-3', { Durum: 'Satıldı' }), ilanSatiri('P-4'), ilanSatiri('P-4'));
  await upload(page, 'liste.xlsx', file);
  await expect(page.getByTestId('import-preview')).toBeVisible();
  await expect(page.getByTestId('import-preview')).toBeFocused();
  for (const [no, result] of [[2, 'yeni'], [3, 'hata'], [4, 'atlandi'], [5, 'yeni'], [6, 'dosyada']] as const) await expect(row(page, no)).toHaveAttribute('data-result', result);
  await expect(row(page, 3)).toContainText('Fiyat:');
  await expect(page.getByTestId('import-count-yeni')).toContainText('2');
  await expect(page.getByText('Henüz hiçbir ilan eklenmedi.')).toBeVisible();
  expect(await listings('a')).toEqual([]);

  const approve = page.getByRole('button', { name: '2 ilanı taslak olarak ekle' });
  await expect(approve).toBeDisabled();
  await page.getByRole('checkbox', { name: /1 hatalı satırı atla/ }).check();
  await approve.click();
  await expect(page.getByTestId('import-done')).toContainText('2 ilan taslak olarak eklendi');
  await expect(page.getByTestId('import-preview')).toHaveCount(0);
  expect(await listings('a')).toEqual([{ title: 'Kurgusal satılık daire P-1', status: 'draft' }, { title: 'Kurgusal satılık daire P-4', status: 'draft' }]);
  await page.getByRole('link', { name: 'Taslakları gör' }).click();
  await expect(page.getByText('Kurgusal satılık daire P-4').first()).toBeVisible();

  await page.goto('/admin/ilanlar/aktar');
  await upload(page, 'liste.xlsx', file);
  await expect(row(page, 2)).toHaveAttribute('data-result', 'ofiste');
  await expect(page.getByRole('button', { name: 'Eklenecek yeni ilan yok' })).toBeDisabled();
  expect(await listings('a')).toHaveLength(2);
  await page.goto('/admin/guvenlik');
  await expect(page.getByText('Excel / CSV dosyasından 2 taslak ilan ekledi').first()).toBeVisible();
});

test('LI-02 telefonda danışman CSV yükler', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await login(page, O.a.emails.agent);
  await page.goto('/admin/ilanlar/aktar');
  await noOverflow(page);
  const long = 'çokuzunbaşlık'.repeat(9);
  await upload(page, `${'uzun-dosya-adı'.repeat(8)}.csv`, csvYaz([ILAN_BASLIK, ilanSatiri('T-1'), ilanSatiri('T'.repeat(60), { Başlık: long, İlçe: long })]));
  await expect(row(page, 3)).toHaveAttribute('data-result', 'hata');
  await noOverflow(page);
  const issues = page.getByRole('button', { name: /Yalnız açıklaması olanlar/ });
  await issues.click();
  await expect(row(page, 2)).toHaveCount(0);
  await issues.click();
  const { violations } = await new AxeBuilder({ page }).include('main').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
  await page.getByRole('checkbox', { name: /1 hatalı satırı atla/ }).check();
  const approve = page.getByRole('button', { name: '1 ilanı taslak olarak ekle' });
  expect((await approve.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await approve.click();
  await expect(page.getByTestId('import-done')).toBeVisible();
  await noOverflow(page);
  expect(await listings('a')).toHaveLength(3);
});

test('LI-03 mahalle seçeneği ve bozuk dosya', async ({ page }) => {
  await login(page, O.a.emails.owner);
  await page.goto('/admin/ilanlar/aktar');
  await upload(page, 'm.xlsx', book(ilanSatiri('M-1', { Mahalle: 'Olmayan Mahalle' })));
  await expect(row(page, 2)).toHaveAttribute('data-result', 'hata');
  await page.getByRole('checkbox', { name: /Listede olmayan mahalleyi boş bırak/ }).check();
  await expect(row(page, 2)).toHaveAttribute('data-result', 'yeni');
  await expect(page.getByRole('button', { name: '1 ilanı taslak olarak ekle' })).toBeEnabled();
  await upload(page, 'bozuk.xlsx', book(ilanSatiri('M-1')).subarray(0, 900));
  await expect(page.locator('main').getByRole('alert')).toContainText('Dosya alınamadı');
  await expect(page.getByTestId('import-preview')).toHaveCount(0);
  await upload(page, 'buyuk.csv', Buffer.alloc((4 << 20) + 1, 97));
  await expect(page.locator('main').getByRole('alert')).toContainText('en fazla 4 MB');
});

test('LI-04 izleyicide kapalı', async ({ page }) => {
  await login(page, O.a.emails.viewer);
  await page.goto('/admin/ilanlar');
  await expect(page.getByRole('heading', { level: 1, name: 'İlanlar' })).toBeVisible();
  await expect(page.getByRole('link', { name: "Excel'den al" })).toHaveCount(0);
  await page.goto('/admin/ilanlar/aktar');
  await expect(page).toHaveURL(/\/admin\/yetkisiz/);
  expect((await page.request.get('/api/admin/ilan-aktar')).status()).toBe(403);
  const status = await page.evaluate(async () => {
    const form = new FormData();
    form.set('file', new Blob(['a;b']), 'x.csv');
    return (await fetch('/api/admin/ilan-aktar', { method: 'POST', body: form })).status;
  });
  expect(status).toBe(403);
});

test('LI-05 yalnız site ve ilan kipinde açık, açık adres alınmaz', async ({ page }) => {
  await login(page, O.kip.emails.owner);
  await page.goto('/admin/ilanlar/aktar');
  await expect(page.getByText('Açık adres alınmaz; o sütunu boş bırakın.')).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/müşteri|talep|randevu/i);
  await upload(page, 'k.xlsx', book(ilanSatiri('K-1'), ilanSatiri('K-2', { 'Açık Adres (gizli)': null })));
  await expect(row(page, 2)).toHaveAttribute('data-result', 'hata');
  await expect(row(page, 3)).toHaveAttribute('data-result', 'yeni');
  await page.getByRole('checkbox', { name: /1 hatalı satırı atla/ }).check();
  await page.getByRole('button', { name: '1 ilanı taslak olarak ekle' }).click();
  await expect(page.getByTestId('import-done')).toBeVisible();
  expect(await listings('kip')).toHaveLength(1);
});
