import { expect, test, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { buildPanelTheme, panelThemeCss } from '../../src/platform/branding/panel-theme';

/**
 * PR-3 (UI-08): ofis paneli ofisin renginde. Yan menü (ray) rengi --pn-side-bg'den gelir (KARAYS mavisi yok), panel
 * <html data-surface="panel">, tema anahtarı (ky:admin-theme) varsayılan açık / isteğe bağlı koyu, hareket seçicisi yok.
 * Gerekli: E2E_ADMIN_EMAIL, E2E_ADMIN_PASSWORD (ofis sahibi)
 */
const email = process.env.E2E_ADMIN_EMAIL;
const password = process.env.E2E_ADMIN_PASSWORD;
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

async function login(page: Page) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  // P2-C1: next yoksa varsayılan açılış Bugün ekranı (genel bakış /admin'de kalır)
  await expect(page).toHaveURL(/\/admin\/bugun(\?|$)/);
}

test('PT-1: panel ofis renginde: yan menü --pn-side-bg, KARAYS mavisi yok, varsayılan açık tema', async ({ page }) => {
  test.skip(!email || !password, 'E2E_ADMIN_* tanımlı değil');
  await login(page);
  await expect(page.locator('html')).toHaveAttribute('data-surface', 'panel');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  const r = await page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.background = 'var(--pn-side-bg)';
    document.querySelector('[data-org-theme]')!.appendChild(probe);
    const side = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const blue = [...document.querySelectorAll('body *')].filter((el) => /rgb\(0, 76, 250\)/.test(`${getComputedStyle(el).color}${getComputedStyle(el).backgroundColor}${getComputedStyle(el).borderTopColor}`)).length;
    const aside = document.querySelector('aside.pn-side');
    return { side, asideBg: aside ? getComputedStyle(aside).backgroundColor : null, blue, font: getComputedStyle(document.body).fontFamily };
  });
  expect(r.blue).toBe(0);
  // APEX + SIGNATURE (2027): panel gövdesi tasarım sisteminin Inter'i (system-fonts; next/font/local adı ApexInter)
  expect(r.font).toMatch(/^["']?ApexInter["']?,/);
  if ((page.viewportSize()?.width ?? 0) >= 1024) expect(r.asideBg).toBe(r.side);
  await expect(page.getByText('KARAYS altyapısıyla çalışır').first()).toBeAttached();
});

test('PT-2: koyu tema anahtarı kalıcı (ky:admin-theme), hareket seçicisi yok', async ({ page }) => {
  test.skip(!email || !password, 'E2E_ADMIN_* tanımlı değil');
  await login(page);
  const toggle = page.getByRole('button', { name: 'Koyu tema' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(await page.evaluate(() => localStorage.getItem('ky:admin-theme'))).toBe('dark');
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).not.toBe('rgb(255, 255, 255)');
  // açık temaya dön
  await page.getByRole('button', { name: 'Koyu tema' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  // hareket: seçici kaldırıldı (16.12.2026); seviye cihazdan türer
  await expect(page.getByRole('button', { name: /Hareket seviyesi/ })).toHaveCount(0);
  await page.evaluate(() => localStorage.removeItem('ky:admin-theme'));
});

test('PT-3: platform konsolu ve KARAY data-theme/data-surface=panel yazmaz', async ({ page }) => {
  await page.goto('/platform/giris');
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
  await expect(page.locator('html')).not.toHaveAttribute('data-surface', 'panel');
  await page.goto('/karay');
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', /.+/);
  await expect(page.locator('html')).not.toHaveAttribute('data-surface', 'panel');
});

/** Hesaplanmış renk çiftinin kontrastı (rgb/rgba → WCAG) */
function contrastOf(fg: string, bg: string) {
  const parse = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
  const lum = (c: number[]) => {
    const [r, g, b] = c.map((v) => {
      const x = v / 255;
      return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [a, b] = [lum(parse(fg)), lum(parse(bg))].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

test('PT-4: başlık şeridindeki durum etiketleri (ks-pill) her ofis renginde ve koyu temada AA (≥ 4,5:1)', async ({ page }) => {
  test.skip(!email || !password || !supabaseUrl || !serviceKey, 'E2E_ADMIN_* veya Supabase service anahtarı tanımlı değil');
  // Test kendi verisini kurar (CI veritabanında talep olmayabilir): varsayılan ofiste geçici müşteri + talep, sonda silinir
  const service = createClient(supabaseUrl!, serviceKey!, { auth: { persistSession: false, autoRefreshToken: false } });
  const org = (await service.from('organizations').select('id').eq('is_default', true).single()).data!;
  const customer = (await service.from('customers').insert({ organization_id: org.id, full_name: `PT-4 Şerit ${Date.now().toString(36)}`, phone: '05320004444' }).select('id').single()).data!;
  const lead = (await service.from('leads').insert({ organization_id: org.id, customer_id: customer.id, status: 'meeting', source: 'manual' }).select('id').single()).data!;
  try {
    await login(page);
    const cases = [
      ['yesil', '#0e4d45', '#b5813a', 'light'],
      ['bordo', '#8b2232', '#c9962b', 'light'],
      ['sari', '#f2c230', '#2c5f2d', 'light'],
      ['yesil-koyu', '#0e4d45', '#b5813a', 'dark'],
      ['bordo-koyu', '#8b2232', '#c9962b', 'dark'],
    ] as const;
    for (const [tag, primary, accent, mode] of cases) {
      await page.evaluate((m) => localStorage.setItem('ky:admin-theme', m), mode);
      await page.goto(`/admin/talepler/${lead.id}`);
      await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
      // Kapsam html önekisiz: panelThemeCss koyu bloğun önüne html[data-theme='dark'] ekler (D1)
      await page.addStyleTag({ content: panelThemeCss(primary, accent, 'body [data-org-theme],body:has([data-org-theme])') });
      // Enjekte edilen ofis rengi gerçekten etkin: şeridin zemin belirteci beklenen tona eşit
      const expected = buildPanelTheme(primary, accent, mode).sideBg;
      const sideBg = await page.locator('[data-org-theme]').first().evaluate((root) => {
        const probe = document.createElement('div');
        probe.style.background = 'var(--pn-side-bg)';
        (root.querySelector('.pn-mast') ?? root).appendChild(probe);
        const c = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return c;
      });
      const rgb = `rgb(${[1, 3, 5].map((i) => parseInt(expected.slice(i, i + 2), 16)).join(', ')})`;
      expect(sideBg, `${tag}: enjekte edilen şerit rengi`).toBe(rgb);
      // Sayfadaki gerçek durum etiketine (Görüşme) ek olarak her ton bir kez şeride konur: bütün tonlar denetlenir
      await expect(page.locator('.pn-mast .ks-pill').first()).toBeVisible();
      await page.locator('.pn-mast').first().evaluate((el) =>
        el.insertAdjacentHTML('beforeend', ['neutral', 'accent', 'success', 'warning', 'danger', 'info'].map((t) => `<span class="ks-pill" data-tone="${t}" data-test-pill>${t}</span>`).join('')),
      );
      const pills = await page.locator('.pn-mast .ks-pill').evaluateAll((els) => els.map((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor, (e.textContent ?? '').trim()]));
      expect(pills.length, `${tag}: şeritte durum etiketi`).toBeGreaterThan(6);
      for (const [fg, bg, text] of pills) expect(contrastOf(fg, bg), `${tag} ${text}: ${fg} / ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
    await page.evaluate(() => localStorage.removeItem('ky:admin-theme'));
  } finally {
    await service.from('leads').delete().eq('id', lead.id);
    await service.from('customers').delete().eq('id', customer.id);
  }
});

test('PT-5: platform konsolu ortak başlıkları (AdminPageHeader, Panel) stilli: h1 ≥ 24 px ve ≥ 600, kart başlığı ≥ 600', async ({ page }) => {
  test.skip(!email || !password, 'E2E_ADMIN_* tanımlı değil');
  await page.goto('/platform/giris');
  await page.getByLabel('E-posta').fill(email!);
  await page.getByLabel('Şifre', { exact: true }).fill(password!);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/platform$/);
  for (const url of ['/platform', '/platform/organizasyonlar']) {
    await page.goto(url);
    const h1 = await page.locator('main h1').first().evaluate((e) => ({ size: parseFloat(getComputedStyle(e).fontSize), weight: Number(getComputedStyle(e).fontWeight) }));
    expect(h1.size, `${url} h1 font-size`).toBeGreaterThanOrEqual(24);
    expect(h1.weight, `${url} h1 font-weight`).toBeGreaterThanOrEqual(600);
  }
  await page.goto('/platform');
  const h2 = await page.locator('main section h2').first().evaluate((e) => ({ size: parseFloat(getComputedStyle(e).fontSize), weight: Number(getComputedStyle(e).fontWeight) }));
  expect(h2.size).toBeGreaterThanOrEqual(15);
  expect(h2.weight).toBeGreaterThanOrEqual(600);
});
