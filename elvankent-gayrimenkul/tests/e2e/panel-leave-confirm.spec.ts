import { expect, test, type Page } from '@playwright/test';

/**
 * Otomatik kaydı olmayan panel formlarından bağlantıyla çıkış:
 *   - PL-01 kirli formda onay çıkar; vazgeçince değer durur ve ilerleme çizgisi takılmaz, onaylayınca çıkılır
 *   - PL-02 temiz formda onay çıkmaz
 *   - PL-03 / PL-04 yeni sekme, sayfa içi çapa ve bulunulan sayfa sorulmaz
 *   - PL-05 telefonda menüden çıkışta da sorulur
 *   - PL-06 site formunda kayıttan sonra sayfa tazelenirken sorulmaz; o sırada yeni yazılan için sorulur
 *   - PL-07 KARAYS konsolunun "Çıkış" düğmesi de sorar
 *   - PL-08 kaydedilen menü taslağı geri alınınca form silinen düzeni kayıtlı saymaz
 */
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;
test.skip(!email || !password, 'E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD tanımlı değil');

const FORMS = [
  { name: 'yazı', path: '/admin/icerikler/yeni', label: /^Başlık/ },
  { name: 'bölge', path: '/admin/bolgeler/yeni', label: /^Bölge adı/ },
  { name: 'sayfa', path: '/admin/icerikler/sayfa/about', label: /^Sayfa başlığı/ },
  { name: 'şirket', path: '/admin/sirket', label: /^Şirket adı/ },
  { name: 'site düzenleyici', path: '/admin/site/iletisim', label: /^Adres/ },
];
const field = (page: Page, label: RegExp) => page.locator('main').getByLabel(label).first();
const menu = (page: Page) => page.getByRole('navigation', { name: 'Yönetim menüsü' }).getByRole('link', { name: 'Medya', exact: true });
const line = (page: Page) => page.getByRole('progressbar', { name: 'Sayfa yükleniyor' });

/** Çıkan onay pencerelerini sayar ve verilen yanıtı verir */
function answers(page: Page) {
  const state = { count: 0, accept: false };
  page.on('dialog', (d) => {
    state.count += 1;
    void (state.accept ? d.accept() : d.dismiss());
  });
  return state;
}

test.beforeEach(async ({ page }) => {
  await page.goto('/admin/giris?next=%2Fadmin%2Fmedya');
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await page.waitForURL((u) => u.pathname === '/admin/medya');
});

for (const f of FORMS) {
  test(`PL-01 ${f.name}: vazgeçince değer durur, onaylayınca çıkar`, async ({ page }) => {
    await page.goto(f.path);
    const dialogs = answers(page);
    await field(page, f.label).fill('Kaydedilmemiş deneme değeri');
    await menu(page).click();
    await expect.poll(() => dialogs.count).toBe(1);
    await expect(line(page)).toHaveCount(0);
    await expect(field(page, f.label)).toHaveValue('Kaydedilmemiş deneme değeri');
    await menu(page).press('Enter');
    await expect.poll(() => dialogs.count).toBe(2);
    await expect(page).toHaveURL(new RegExp(`${f.path}$`));
    dialogs.accept = true;
    await menu(page).click();
    await expect(page).toHaveURL(/\/admin\/medya$/);
    expect(dialogs.count).toBe(3);
  });
}

test('PL-02 temiz formda onay çıkmaz', async ({ page }) => {
  const dialogs = answers(page);
  for (const f of FORMS) {
    await page.goto(f.path);
    await expect(field(page, f.label)).toBeVisible();
    await menu(page).click();
    await expect(page).toHaveURL(/\/admin\/medya$/);
  }
  // Yazılıp geri alınan değer de temizdir
  await page.goto('/admin/icerikler/yeni');
  await field(page, /^Başlık/).fill('Geri alınacak');
  await field(page, /^Başlık/).fill('');
  await menu(page).click();
  await expect(page).toHaveURL(/\/admin\/medya$/);
  expect(dialogs.count).toBe(0);
});

test('PL-03 yeni sekme ve sayfa içi çapa sorulmaz', async ({ page, context }) => {
  await page.goto('/admin/icerikler/yeni');
  const dialogs = answers(page);
  await field(page, /^Başlık/).fill('Kaydedilmemiş deneme değeri');
  for (const how of [{ modifiers: ['ControlOrMeta'] as const }, { button: 'middle' as const }]) {
    const opened = context.waitForEvent('page');
    await menu(page).click(how as Parameters<ReturnType<typeof menu>['click']>[0]);
    await (await opened).close();
  }
  await page.locator('a[href="#admin-icerik"]').focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/admin\/icerikler\/yeni#admin-icerik$/);
  expect(dialogs.count).toBe(0);
  await expect(field(page, /^Başlık/)).toHaveValue('Kaydedilmemiş deneme değeri');
});

test('PL-04 bulunulan sayfanın bağlantısı sorulmaz, yazılan durur', async ({ page }) => {
  await page.goto('/admin/site/iletisim');
  const dialogs = answers(page);
  await field(page, /^Adres/).fill('Kaydedilmemiş deneme değeri');
  await page.getByRole('navigation', { name: 'Site ayarları' }).locator('a[aria-current="page"]').click();
  await expect(line(page)).toHaveCount(0);
  await expect(field(page, /^Adres/)).toHaveValue('Kaydedilmemiş deneme değeri');
  expect(dialogs.count).toBe(0);
});

test('PL-05 telefonda menüden çıkışta da sorulur', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/admin/icerikler/yeni');
  const dialogs = answers(page);
  await field(page, /^Başlık/).fill('Kaydedilmemiş deneme değeri');
  const item = page.getByRole('dialog').getByRole('link', { name: 'Medya', exact: true });
  await page.getByRole('button', { name: 'Menüyü aç' }).click();
  await item.click();
  await expect.poll(() => dialogs.count).toBe(1);
  await expect(field(page, /^Başlık/)).toHaveValue('Kaydedilmemiş deneme değeri');
  dialogs.accept = true;
  await page.getByRole('button', { name: 'Menüyü aç' }).click();
  await item.click();
  await expect(page).toHaveURL(/\/admin\/medya$/);
  expect(dialogs.count).toBe(2);
});

test('PL-06 kayıttan sonra sayfa tazelenirken sorulmaz, yeni yazılan için sorulur', async ({ page }) => {
  await page.goto('/admin/site/iletisim');
  const dialogs = answers(page);
  const address = field(page, /^Adres/);
  const save = page.getByRole('button', { name: 'Taslağa kaydet' });
  const before = await address.inputValue();
  // Kayıttan sonraki tazeleme bekletilir
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  let holding = true;
  await page.route(
    (u) => u.pathname === '/admin/site/iletisim',
    async (route) => {
      if (holding && route.request().method() === 'GET') await held;
      await route.continue().catch(() => undefined); // sayfadan çıkılmış olabilir
    },
  );
  try {
    await address.fill('Tazelenirken denenen adres');
    const refresh = page.waitForRequest((r) => r.method() === 'GET' && new URL(r.url()).pathname === '/admin/site/iletisim');
    await save.click();
    await refresh;
    await address.fill('Tazelenirken yazılan yeni adres');
    await menu(page).click();
    await expect.poll(() => dialogs.count).toBe(1);
    await expect(address).toHaveValue('Tazelenirken yazılan yeni adres');
    await address.fill('Tazelenirken denenen adres');
    await menu(page).click();
    expect(dialogs.count).toBe(1); // onay tıklamayla aynı anda çıkardı
    release();
    await expect(page).toHaveURL(/\/admin\/medya$/);
  } finally {
    holding = false;
    release();
    dialogs.accept = true;
    await page.goto('/admin/site/iletisim');
    await address.fill(before);
    await save.click();
    await expect(page.getByText('Kaydedilmemiş değişiklikler var', { exact: false })).toHaveCount(0);
  }
});

test('PL-07 KARAYS konsolunun "Çıkış" düğmesi de sorar', async ({ page }) => {
  await page.context().clearCookies();
  await page.goto('/platform/giris');
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/platform$/);
  await page.getByRole('navigation', { name: 'Platform menüsü' }).getByRole('link', { name: 'KARAYS ayarları' }).click();
  const dialogs = answers(page);
  const company = page.locator('#kp-company_name');
  await company.fill('Kaydedilmemiş deneme değeri');
  await page.getByRole('button', { name: 'Çıkış' }).click();
  await expect.poll(() => dialogs.count).toBe(1);
  await expect(company).toHaveValue('Kaydedilmemiş deneme değeri');
  dialogs.accept = true;
  await page.getByRole('button', { name: 'Çıkış' }).click();
  await expect(page).toHaveURL(/\/platform\/giris/);
  expect(dialogs.count).toBe(2);
});

test('PL-08 taslak geri alınınca form silinen düzeni kayıtlı saymaz', async ({ page }) => {
  await page.goto('/admin/site/menu');
  const label = page.locator('main ol li').first().getByRole('textbox').first();
  // Düğme yalnız yayınlanmamış taslak varken çizilir
  const discard = page.getByRole('button', { name: 'Taslağı geri al' });
  const revert = async () => {
    const confirm = page.getByRole('alertdialog').getByRole('button', { name: 'Geri al' });
    await expect(async () => {
      if (!(await confirm.isVisible())) await discard.click();
      await expect(confirm).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 15_000 }); // sayfa etkinleşmeden basılan düğme yanıt vermez
    await confirm.click();
    await expect(discard).toHaveCount(0);
  };
  await expect(label).toBeVisible();
  if (await discard.isVisible()) {
    await revert();
    await page.reload();
  }
  const before = await label.inputValue();
  await label.fill('Denenen menü adı');
  await page.getByRole('button', { name: 'Taslağa kaydet' }).click();
  await expect(discard).toBeVisible();
  await revert();
  await expect(page.getByText('Kaydedilmemiş değişiklikler var — taslağa kaydedin.')).toBeVisible();
  await page.getByRole('button', { name: 'Vazgeç' }).click();
  await expect(label).toHaveValue(before);
});
