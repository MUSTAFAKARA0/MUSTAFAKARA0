import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * Yasal sayfalar: "yalnız site ve ilan" kipindeki metin, boş yerler ve ofis onayı. Geçici ofisler sonda silinir; yalnız yerel veritabanı.
 *
 *  YS-01  kipteki ofiste KVKK, gizlilik, çerez ve kullanım metni form ve sayaç anlatmaz; ziyaretçi köşeli parantez ve iç not görmez (masaüstü, telefon)
 *  YS-02  kip kapalı ofiste form bölümü eskisi gibi; boş yer düz ifadeyle yazılır, taslak uyarısı durur
 *  YS-03  panel: boş yer varken onay verilemez (sunucu da reddeder), doldurunca verilir, sitedeki uyarı kalkar; metin değişince onay düşer; onaylı kayıttaki boş yer listede görünür
 *  YS-04  kipten önce kaydedilmiş metin değişmez; panel uyarır ve hazır metne döndürür
 *  YS-05  güvenlik bildirim dosyası ofis adresinde ve ana adreste düz yazı olarak açılır
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const PORT = new URL(baseURL).port || '80';
test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Ys-${randomBytes(6).toString('hex')}-7d`;
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 844 }];
const PATHS = ['/kvkk', '/gizlilik-politikasi', '/cerez-politikasi', '/kullanim-kosullari'];
const DRAFT = 'Bu metin taslaktır.';
const O: Record<string, { org: string; host: string; email: string }> = {};
const users: string[] = [];
let mode = false;
test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined, args: [`--host-resolver-rules=MAP *-${RUN}.e2e.test 127.0.0.1`] } });
const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
function ok<T>(r: { data: T; error: unknown }): NonNullable<T> {
  if (r.error) throw r.error;
  return r.data as NonNullable<T>;
}
async function office(key: string, siteOnly: boolean, legalName: string | null) {
  const db = service!;
  const now = new Date().toISOString();
  const org = ok(await db.from('organizations').insert({ slug: `ys-${key}-${RUN}`, name: `Yasal ${key} ${RUN}`, reference_prefix: await freePrefix(db, 'Y'), status: 'active' }).select('id').single()).id as string;
  O[key] = { org, host: `ys-${key}-${RUN}.e2e.test`, email: `ys-${key}-${RUN}@example.test` };
  ok(await db.from('organization_settings').insert({ organization_id: org, display_name: `Yasal ${key} Gayrimenkul`, legal_name: legalName, phone: '+903120000000', email: 'bilgi@example.test', address_line: 'Örnek Sokak 1', address_district: 'Çankaya', address_city: 'Ankara', service_area: 'Ankara' }).select('organization_id'));
  ok(await db.from('subscriptions').insert({ organization_id: org, plan_id: 'kurumsal', status: 'active' }).select('id'));
  ok(await db.from('organization_domains').insert({ organization_id: org, hostname: O[key].host, is_primary: true, verified_at: now, status: 'active', activated_at: now }).select('id'));
  if (siteOnly) ok(await db.from('org_feature_grants').insert({ organization_id: org, feature_key: 'org.site_only', enabled: true, reason: 'Kip testi' }).select('organization_id'));
  const u = await db.auth.admin.createUser({ email: O[key].email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'Yasal Deneme' } });
  if (u.error) throw u.error;
  users.push(u.data.user.id);
  ok(await db.from('organization_members').insert({ organization_id: org, user_id: u.data.user.id, role: 'owner', status: 'active' }).select('organization_id'));
}
const site = (key: string, path: string) => `http://${O[key].host}:${PORT}${path}`;
const noOverflow = async (page: Page, where: string) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `yatay taşma ${where}`).toBeLessThanOrEqual(0);
async function login(page: Page, key: string) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(O[key].email);
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/admin(\/bugun)?(\?|$)/);
}
/** Ziyaretçinin okuduğu metin; köşeli parantez ve iç not hiçbir hâlde yoktur */
async function visitorText(page: Page, key: string, path: string) {
  expect((await page.goto(site(key, path)))?.status(), path).toBe(200);
  const text = await page.locator('main').innerText();
  expect(text, `${key} ${path}`).not.toMatch(/[[\]]|\{\{|hukuk danışman/i);
  return text;
}

test.beforeAll(async () => {
  test.setTimeout(90_000);
  mode = !(await service!.rpc('public_site_only', { p_org: '00000000-0000-0000-0000-000000000000' })).error;
  if (!mode && process.env.CI) throw new Error('CI: bekleyen migration (site_only) uygulanmamış');
  if (mode) await office('kip', true, 'Yasal Kip Ltd. Şti.');
  await office('acik', false, null);
});
test.afterAll(async () => {
  for (const o of Object.values(O)) await service!.from('organizations').delete().eq('id', o.org);
  for (const id of users) await service!.auth.admin.deleteUser(id);
});

test('YS-01 kipteki ofisin yasal metinleri', async ({ page }) => {
  test.skip(!mode, 'site_only (bekleyen migration) uygulanmamış');
  for (const size of SIZES) {
    await page.setViewportSize(size);
    for (const path of PATHS) {
      const text = await visitorText(page, 'kip', path);
      expect(text, path).not.toMatch(/\bform|randevu|değerleme|Resend|sözleşmeye dönüş/i);
      if (path !== '/kullanim-kosullari') expect(text, path).toContain('Bu sitede kişisel bilgi gireceğiniz bir alan yoktur');
      expect(text, path).toContain(DRAFT);
      await noOverflow(page, `${path} ${size.width}`);
    }
  }
});

test('YS-02 kip kapalı ofisin metni; boş yerler', async ({ page }) => {
  for (const size of SIZES) {
    await page.setViewportSize(size);
    const kvkk = await visitorText(page, 'acik', '/kvkk');
    expect(kvkk).toContain('formdaki kutu yalnızca bu metni okuduğunuzu belirtir');
    expect(kvkk).toContain('(ticari unvan henüz eklenmedi)');
    expect(kvkk).toContain('(henüz belirlenmedi)');
    expect(kvkk).toContain(DRAFT);
    for (const path of PATHS.slice(1)) expect(await visitorText(page, 'acik', path)).toContain(DRAFT);
    await noOverflow(page, `kvkk ${size.width}`);
  }
});

test('YS-03 boş yer varken onay verilemez; doldurunca sitedeki uyarı kalkar', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const visitor = await (await browser.newContext()).newPage();
  await login(page, 'acik');
  await page.goto('/admin/icerikler?sekme=sayfalar');
  await expect(page.getByText('4 yasal metin onayınızı bekliyor.')).toBeVisible();
  await page.goto('/admin/icerikler/sayfa/kvkk');
  const box = page.getByRole('checkbox', { name: /Metni okudum, ofisimin bilgilerine göre düzelttim ve yayımlanmasını onaylıyorum/ });
  const blanks = page.getByTestId('page-blanks');
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await expect(box).toBeDisabled();
    for (const b of ['Ticari unvan (Marka ve Görünüm)', '[2 yıl]', '[10 yıl]', '[90 gün]']) await expect(blanks).toContainText(b);
    await noOverflow(page, `onay ${size.width}`);
  }
  const body = page.locator('textarea').first();
  const text = (await body.inputValue()).replace('[2 yıl]', '2 yıl').replace('[10 yıl]', '10 yıl').replace('[90 gün]', '90 gün');
  await body.fill(text);
  await expect(blanks.getByRole('listitem')).toHaveText(['Ticari unvan (Marka ve Görünüm)']);
  await body.fill(text.replaceAll('{{unvan}}', 'Yasal Açık Ltd. Şti.'));
  await expect(blanks).toHaveCount(0);
  await box.check();
  await page.getByRole('button', { name: 'Kaydet ve yayınla' }).click();
  await expect(page.getByText('Sayfa kaydedildi ve sitede yayına alındı.')).toBeVisible();
  const row = async () => ok(await service!.from('pages').select('legal_reviewed, body').eq('organization_id', O.acik.org).eq('key', 'kvkk').single());
  expect((await row()).legal_reviewed).toBe(true);
  expect(await visitorText(visitor, 'acik', '/kvkk')).not.toContain(DRAFT);

  // Metin değişince onay düşer; onaylı kayıtta boş yer kalırsa sunucu yazmaz
  await body.fill(`${text}\n\nEk satır.`);
  await expect(box).not.toBeChecked();
  await expect(box).toBeDisabled();
  await box.evaluate((el) => {
    (el as HTMLInputElement).disabled = false;
    (el as HTMLInputElement).click();
  });
  await page.getByRole('button', { name: 'Kaydet ve yayınla' }).click();
  await expect(page.getByText(/Metin onaylanamaz; boş kalan yerler: Ticari unvan/)).toBeVisible();
  expect((await row()).body).not.toContain('Ek satır.');
  await page.goto('/admin/icerikler?sekme=sayfalar');
  await expect(page.getByText('3 yasal metin onayınızı bekliyor.')).toBeVisible();
  await expect(page.getByText('Ofis onayladı')).toHaveCount(1);
  await expect(page.getByText('Boş yeri var')).toHaveCount(0);
  // Önceden onaylanmış metinde boş yer kaldıysa liste de sitedeki uyarıyla aynı şeyi söyler
  ok(await service!.from('pages').update({ body: text }).eq('organization_id', O.acik.org).eq('key', 'kvkk').select('id'));
  await page.reload();
  await expect(page.getByText('4 yasal metin onayınızı bekliyor.')).toBeVisible();
  await expect(page.getByText('Boş yeri var')).toHaveCount(1);
  await visitor.context().close();
});

test('YS-04 kipten önce kaydedilmiş metin', async ({ page, browser }) => {
  test.skip(!mode, 'site_only (bekleyen migration) uygulanmamış');
  test.setTimeout(90_000);
  const eski = `Eski kayıtlı metin ${RUN}. Bilgileriniz web sitesindeki formlar üzerinden toplanır.`;
  ok(await service!.from('pages').upsert({ organization_id: O.kip.org, key: 'terms', title: 'Kullanım Koşulları', body: eski, legal_reviewed: true }, { onConflict: 'organization_id,key' }).select('id'));
  await login(page, 'kip');
  await page.goto('/admin/icerikler?sekme=sayfalar');
  await expect(page.getByText('Sitenizle uyuşmuyor')).toHaveCount(1);
  await page.goto('/admin/icerikler/sayfa/terms');
  const note = page.getByTestId('page-mode-mismatch');
  await expect(note).toContainText('sitede olmayan formu ya da sayacı anlatıyor');
  expect(ok(await service!.from('pages').select('body').eq('organization_id', O.kip.org).eq('key', 'terms').single()).body, 'metin kendiliğinden değişmez').toBe(eski);
  await note.getByRole('button', { name: 'Hazır metne dön' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Şablona dön' }).click();
  await expect(page.getByText('Bu sayfa henüz özelleştirilmedi')).toBeVisible();
  await expect(note).toHaveCount(0);
  const visitor = await (await browser.newContext()).newPage();
  expect(await visitorText(visitor, 'kip', '/kullanim-kosullari')).not.toContain(eski.slice(0, 20));
  await visitor.context().close();
});

test('YS-05 güvenlik bildirim dosyası düz yazı olarak açılır', async ({ page, request }) => {
  for (const res of [await page.goto(site(Object.keys(O)[0], '/.well-known/security.txt')), await request.get('/.well-known/security.txt')]) {
    expect(res!.status()).toBe(200);
    expect(res!.headers()['content-type']).toMatch(/^text\/plain/);
    expect(await res!.text()).toMatch(/^Contact: mailto:/m);
  }
});
