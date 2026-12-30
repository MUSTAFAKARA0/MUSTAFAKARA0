import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';
import { avoidIstanbulMidnight } from '../support/day-window.mjs';
import { expectMotionSettled, gsapInlineCount, motionAttr } from '../support/tasarim';

/**
 * P2-C1 · Bugün ekranı, görevler ve uygulama içi bildirimler (supabase/pending/20261229000001_tasks_today.sql).
 *
 *  TT-01  Girişten sonra Bugün açılır (next yok); geciken / bugünkü görevler; klavyeyle tamamla + "Geri al"; doğrudan geçişler
 *  TT-02  Görevler sayfası: yeni görev (müşteri araması, öncelik, sorumlu), süzgeç (geciken), işlem geçmişi
 *  TT-02b/c/d  KT-13: müşteri arama seçicisi (yavaş eski yanıt, süre dolumu, geçici listeden seçim yok; page.route ile)
 *  TT-03  Bildirim: sahip danışmana görev atar → danışmanın zilinde okunmamış; tıklayınca göreve gider, okundu olur
 *  TT-04  Başlangıç paketi: Bugün görev bölümü olmadan açılır; Görevler menüde yok, sayfa "paketinizde yok"
 *  TT-05  Danışman ('own'): başkasının görevini görmez; sorumlu alanı yok (kendine atanır)
 *  TT-06  Mobil (390 px): Bugün ve görev düzenleyici taşmasız; dokunma hedefleri
 *  TT-08  KT-12: tamamlanan / ileri alınan görevin gecikme bildirimi zilde ve rozette görünmez (Bugün ile aynı)
 *
 * Kendi geçici kiracılarını oluşturur ve siler; demo kiracısına dokunmaz. CT uygulanmamışsa atlanır.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const SHOT_DIR = process.env.SHOT_DIR;

test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Ttd-${randomBytes(6).toString('hex')}-7c`;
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
const HOUR = 3_600_000;

async function makeOrg(tag: string, plan: 'profesyonel' | 'baslangic') {
  const org = await service!
    .from('organizations')
    .insert({ slug: `ttd-${tag}-${RUN}`, name: `Görev ${tag} ${RUN}`, reference_prefix: await freePrefix(service!, 'T'), status: 'active' })
    .select('id')
    .single();
  if (org.error) throw org.error;
  S.orgs.push(org.data.id);
  await service!
    .from('organization_settings')
    .insert({ organization_id: org.data.id, display_name: `Görev Ofisi ${tag} ${RUN}`, address_city: 'Ankara', service_area: 'Ankara' });
  const sub = await service!.from('subscriptions').insert({ organization_id: org.data.id, plan_id: plan, status: 'active' });
  if (sub.error) throw sub.error;
  return org.data.id as string;
}

async function makeMember(key: Key, orgId: string, role: 'owner' | 'agent', name: string) {
  const email = `ttd-${RUN}-${key}@example.test`;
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
  const probe = await service!.from('tasks').select('id').limit(1);
  S.available = !probe.error;
  if (!S.available) return;
  const ps = await service!.from('platform_settings').select('enforce_feature_matrix').eq('id', true).single();
  S.matrixBefore = ps.data?.enforce_feature_matrix;
  await service!.from('platform_settings').update({ enforce_feature_matrix: true }).eq('id', true);
  const pro = await makeOrg('pro', 'profesyonel');
  S.pro = pro;
  const basic = await makeOrg('bas', 'baslangic');
  await makeMember('owner', pro, 'owner', 'Deneme Görev Sahip');
  await makeMember('agent', pro, 'agent', 'Deneme Görev Danışman');
  await makeMember('basic', basic, 'owner', 'Deneme Başlangıç Sahip');
  await service!.from('crm_settings').update({ agent_scope: 'own' }).eq('organization_id', pro);
  await insert('customers', { organization_id: pro, full_name: 'Deneme Selin Alıcı', phone: '0555 300 00 01' }, 'c1');
  await insert('leads', { organization_id: pro, customer_id: S.ids.c1, intent: 'buy', assigned_to: S.users.owner.id }, 'l1');
  await insert(
    'tasks',
    {
      organization_id: pro,
      title: 'Deneme geciken arama',
      due_at: new Date(Date.now() - 3 * HOUR).toISOString(),
      assigned_to: S.users.owner.id,
      customer_id: S.ids.c1,
      priority: 'high',
    },
    't1',
  );
  await insert(
    'tasks',
    {
      organization_id: pro,
      title: 'Deneme bugünkü belge takibi',
      // Tüm gün, bugün (İstanbul): saatli "şimdi + 2 sa" yerel 22:00'den sonra ertesi güne düşüyordu (CI 12.12, 22:20)
      due_at: `${new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(new Date())}T12:00:00+03:00`,
      all_day: true,
      assigned_to: S.users.owner.id,
      lead_id: S.ids.l1,
    },
    't2',
  );
  await insert('tasks', { organization_id: pro, title: 'Deneme danışmanın görmeyeceği iş', assigned_to: S.users.owner.id }, 't3');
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

const dialog = (page: Page) => page.getByRole('dialog');
/** Düğme çubuğu pencerenin dibinde mi (kesirli piksel dışında): altında boşluk kalırsa kaydırılan yazı oradan görünür */
const underBar = (page: Page) => dialog(page).evaluate((d) => {
  const bar = d.querySelector('button[type="submit"]')!.parentElement!;
  const flush = () => Math.abs(d.getBoundingClientRect().bottom - bar.getBoundingClientRect().bottom) <= 1;
  d.scrollTop = 0;
  const top = flush();
  d.scrollTop = d.scrollHeight;
  return { scrolls: d.scrollHeight > d.clientHeight, top, end: flush() };
});
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/**
 * Bugün özet kartlarının açılış girişi (<Reveal as="ul" each when="mount">, src/components/motion/reveal.tsx; kapı:
 * src/lib/motion/gsap.ts useMotion). Sözleşme:
 *  - hareket serbest: tween bitince (onComplete) ul'a data-ks-done YAZILIR → zorunlu beklenir, hata yutulmaz
 *  - "hareketi azalt": <html data-motion="off">, tween kurulmaz → data-ks-done HİÇ yazılmaz
 * Her iki durumda kartlar sonunda dönüşümsüzdür (computed transform none ya da kimlik matrisi) ve satır içi GSAP izi kalmaz.
 * Kehanet uygulamadan bağımsız okunur (matchMedia): uygulama hareketi yanlışlıkla kapatırsa test bunu "azalt" diye geçirmez.
 */
async function expectEntryMotion(page: Page, list: Locator, timeout = 5000) {
  const reduce = await page.evaluate(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const level = (await motionAttr(page)) ?? '';
  if (reduce) {
    expect(level, 'hareketi azalt: data-motion="off" bekleniyordu').toBe('off');
    await expect(list, 'hareketi azalt: giriş hareketi kurulmamalı (data-ks-done yazılmamalı)').not.toHaveAttribute('data-ks-done');
  } else {
    expect(level, 'hareket serbest: data-motion 1-3 bekleniyordu').toMatch(/^[123]$/);
    // Yutma yok: işaret gelmezse (hareket kurulmadı, takıldı ya da onComplete çağrılmadı) test burada kırmızı olur
    await expect(list, 'Reveal data-ks-done yazmadı: giriş hareketi başlamadı ya da tamamlanmadı').toHaveAttribute('data-ks-done', '', { timeout });
  }
  await expectMotionSettled(page, 3000);
  expect(await gsapInlineCount(page), 'GSAP satır içi dönüşüm kalıntısı').toBe(0);
  const moved = await list.evaluate((ul) =>
    [...ul.children]
      .map((li) => getComputedStyle(li).transform)
      .filter((t) => {
        if (t === 'none') return false;
        const m = new DOMMatrix(t);
        return Math.abs(m.m41) > 0.5 || Math.abs(m.m42) > 0.5 || Math.abs(m.m11 - 1) > 0.001 || Math.abs(m.m22 - 1) > 0.001;
      }),
  );
  expect(moved, 'giriş bittikten sonra dönüşümlü kart kaldı').toEqual([]);
}

test('TT-01 Bugün: varsayılan açılış, geciken / bugünkü görevler, klavyeyle tamamla ve geri al', async ({ page }) => {
  test.skip(!S.available, 'CT uygulanmamış');
  await login(page, 'owner');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/Günaydın|İyi günler|İyi akşamlar|İyi geceler/);
  const summary = page.getByRole('navigation', { name: 'Bugünün özeti' });
  await expect(summary.getByRole('link', { name: /1\s*Geciken görev/ })).toBeVisible();
  const overdue = page.getByRole('list', { name: 'Geciken görevler' });
  await expect(overdue).toContainText('Deneme geciken arama');
  await expect(overdue).toContainText('Gecikti');
  await expect(overdue).toContainText('Yüksek öncelik');
  await expect(page.getByRole('list', { name: 'Bugünkü görevler' })).toContainText('Deneme bugünkü belge takibi');
  await expect(page.getByRole('progressbar', { name: /Bugünkü ilerleme/ })).toBeVisible();
  await shot(page, 'tt-bugun');
  // Özet ızgarası (PR #86 incelemesi D4): kart sayısı veriye ve pakete göre 1–6 arasında değişir (CI'da eşleşme şeması yoksa
  // "Yeni eşleşme" kartı çizilmez). Veriye bağlı kalmamak için gerçek kartlar DOM'da çoğaltılıp/çıkarılarak her sayı (1–6) ve
  // her genişlikte (390, 640, 800, 1024, 1100, 1440) son satırın sağda boşluk bırakmadığı ölçülür. Son satır, dönüşümsüz
  // yerleşim konumuyla (offsetTop) seçilir: açılış hareketi sürerken bile satırlar karışmaz.
  const viewport = page.viewportSize();
  const list = summary.locator('ul');
  await expectEntryMotion(page, list);
  const original = await list.evaluate((ul) => ul.innerHTML);
  for (let n = 1; n <= 6; n++) {
    await list.evaluate((ul, [html, count]) => {
      ul.innerHTML = html as string;
      const items = [...ul.children];
      while (ul.children.length < (count as number)) ul.appendChild(items[ul.children.length % items.length].cloneNode(true));
      while (ul.children.length > (count as number)) ul.lastElementChild!.remove();
    }, [original, n] as const);
    for (const width of [390, 640, 800, 1024, 1100, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const m = await list.evaluate((ul) => {
        // offset* değerleri ul'a göre olsun (yerleşimi değiştirmez)
        ul.style.position = 'relative';
        const items = [...ul.children] as HTMLElement[];
        const lastTop = Math.max(...items.map((li) => li.offsetTop));
        const row = items.filter((li) => li.offsetTop === lastTop);
        const right = Math.max(...row.map((li) => li.offsetLeft + li.offsetWidth));
        return { gap: ul.clientWidth - right, rows: new Set(items.map((li) => li.offsetTop)).size, widths: items.map((li) => li.offsetWidth) };
      });
      expect(m.gap, `${n} kart, ${width} px: son satır sağda boşluk ${JSON.stringify(m)}`).toBeLessThanOrEqual(2);
    }
  }
  await list.evaluate((ul, html) => (ul.innerHTML = html), original);
  if (viewport) await page.setViewportSize(viewport);
  // Doğrudan geçiş: müşteri
  await expect(overdue.getByRole('link', { name: 'Deneme Selin Alıcı' })).toHaveAttribute('href', `/admin/musteriler/${S.ids.c1}`);
  // Klavye ile tamamla (Space) → bildirim + Geri al
  const check = page.getByRole('checkbox', { name: 'Deneme geciken arama' });
  await check.focus();
  await page.keyboard.press('Space');
  await expect(page.getByText('Tamamlandı: Deneme geciken arama')).toBeVisible();
  await page.getByRole('button', { name: 'Geri al' }).click();
  await expect(page.getByText('Görev yeniden açıldı.')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Geciken görevler' })).toContainText('Deneme geciken arama');
  const t1 = await service!.from('tasks').select('status, version').eq('id', S.ids.t1).single();
  expect(t1.data).toMatchObject({ status: 'open', version: 3 });
  // Genel bakış menüde ve başlıkta kalır
  await page.getByRole('link', { name: 'Genel bakış' }).first().click();
  await expect(page).toHaveURL(/\/admin$/);
});

test('TT-01b Bugün: giriş hareketi gerçekten oynar ve makul sürede biter', async ({ page }) => {
  test.skip(!S.available, 'CT uygulanmamış');
  // Her karede özet kartlarının dönüşümü örneklenir: hareket gerçekten oynadı mı (kart kaydı mı), işaret ne zaman geldi
  await page.addInitScript(() => {
    const w = window as unknown as { __ks?: { first: number; done: number; maxTy: number } };
    if (w.__ks) return;
    const ks = (w.__ks = { first: 0, done: 0, maxTy: 0 });
    const tick = () => {
      const ul = document.querySelector('nav[aria-label="Bugünün özeti"] ul');
      if (ul) {
        if (!ks.first) ks.first = performance.now();
        for (const li of Array.from(ul.children)) {
          const t = getComputedStyle(li).transform;
          if (t !== 'none') ks.maxTy = Math.max(ks.maxTy, Math.abs(new DOMMatrix(t).m42));
        }
        if (ul.hasAttribute('data-ks-done')) ks.done = performance.now();
      }
      if (!ks.done) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await login(page, 'owner');
  const read = () => page.evaluate(() => (window as unknown as { __ks: { first: number; done: number; maxTy: number } }).__ks);
  await expect.poll(async () => (await read()).done, { timeout: 6000, message: 'data-ks-done hiç yazılmadı' }).toBeGreaterThan(0);
  const k = await read();
  expect(k.maxTy, 'giriş hareketi hiç oynamadı (kartlar kaymadı)').toBeGreaterThan(0.5);
  expect(k.done - k.first, 'giriş hareketi çok uzun sürdü (takılma?)').toBeLessThan(4000);
});

test.describe('TT-01c hareketi azalt', () => {
  test.use({ reducedMotion: 'reduce' });
  test('Bugün: giriş hareketi kurulmaz, işaret yazılmaz, kartlar baştan son halinde', async ({ page }) => {
    test.skip(!S.available, 'CT uygulanmamış');
    await login(page, 'owner');
    const list = page.getByRole('navigation', { name: 'Bugünün özeti' }).locator('ul');
    await expect(list).toBeVisible();
    // Yanlışlıkla kurulan bir giriş hareketinin (≈ 0,8 sn) başlayıp bitmesine yetecek süre: olumsuz kanıt
    await page.waitForTimeout(1500);
    await expectEntryMotion(page, list);
  });
});

test('TT-02 Görevler: yeni görev, süzgeç ve işlem geçmişi', async ({ page }) => {
  test.skip(!S.available, 'CT uygulanmamış');
  await login(page, 'owner');
  await page.goto('/admin/gorevler');
  await page.getByRole('button', { name: 'Yeni görev' }).first().click();
  const d = dialog(page);
  await d.getByLabel(/^Görev/).fill('Deneme tapu randevusu teyidi');
  await d.getByRole('button', { name: 'Yarın' }).click();
  await d.getByLabel(/^Saat/).fill('10:30');
  await d.getByLabel('Hatırlatma').selectOption('60');
  await d.getByRole('radio', { name: 'Yüksek' }).click();
  await d.getByLabel(/^Müşteri/).fill('Selin');
  await d.getByRole('button', { name: 'Deneme Selin Alıcı' }).click();
  await expect(d.getByText('Deneme Selin Alıcı')).toBeVisible();
  await shot(page, 'tt-duzenleyici');
  const wide = page.viewportSize()!;
  for (const size of [{ width: 1280, height: 600 }, { width: 390, height: 640 }]) {
    await page.setViewportSize(size);
    expect(await underBar(page), `${size.width} px`).toEqual({ scrolls: true, top: true, end: true });
  }
  await page.setViewportSize(wide);
  await d.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByText('Görev eklendi.')).toBeVisible();
  const row = await service!.from('tasks').select('id, priority, customer_id, remind_at, due_at, all_day').eq('title', 'Deneme tapu randevusu teyidi').single();
  expect(row.data).toMatchObject({ priority: 'high', customer_id: S.ids.c1, all_day: false });
  expect(new Date(row.data!.due_at!).getTime() - new Date(row.data!.remind_at!).getTime()).toBe(HOUR);
  // Süzgeç: geciken
  await page.locator('select[name="zaman"]').selectOption('gecikmis');
  await page.getByRole('button', { name: 'Uygula' }).click();
  await expect(page).toHaveURL(/zaman=gecikmis/);
  const list = page.getByRole('list', { name: 'Görevler' });
  await expect(list).toContainText('Deneme geciken arama');
  await expect(list).not.toContainText('Deneme tapu randevusu teyidi');
  await shot(page, 'tt-gorevler');
  // İşlem geçmişi (başlık ve not metni geçmişte yok; yalnız işlem)
  await page.getByRole('button', { name: 'İşlemler: Deneme geciken arama' }).click();
  await page.getByRole('menuitem', { name: 'İşlem geçmişi' }).click();
  await expect(dialog(page).getByText('Yeniden açıldı')).toBeVisible();
  await expect(dialog(page).getByText('Tamamlandı')).toBeVisible();
  await shot(page, 'tt-gecmis');
});

/**
 * KT-13 · müşteri araması (TargetPicker): uç noktanın yanıtı page.route ile denetlenir (gecikme, sıra, sayaç).
 * Gerçek sunucu sorgusu TT-02'de sınanır; burada istemci davranışı kanıtlanır.
 */
const PICKER = '**/api/admin/gorev-hedef**';
const searchDialog = async (page: Page) => {
  await login(page, 'owner');
  await page.goto('/admin/gorevler');
  await page.getByRole('button', { name: 'Yeni görev' }).first().click();
  const d = dialog(page);
  return { d, input: d.getByLabel(/^Müşteri/), list: d.locator('ul[id$="-list"]') };
};
const termOf = (url: string) => new URL(url).searchParams.get('q');

test('TT-02b KT-13: yavaş eski yanıt yeni terimin sonucunu ezmez; geçici sonuç boşalmaz', async ({ page }) => {
  test.skip(!S.available, 'CT uygulanmamış');
  const seen: string[] = [];
  let releaseSe: () => void = () => {};
  const held = new Promise<void>((r) => (releaseSe = r));
  await page.route(PICKER, async (route) => {
    const q = termOf(route.request().url());
    seen.push(String(q));
    if (q === 'Se') {
      await held;
      return route.fulfill({ json: { items: [{ id: '00000000-0000-4000-8000-000000000001', label: 'Eski Cevap' }] } }).catch(() => {});
    }
    return route.fulfill({ json: { items: [{ id: '00000000-0000-4000-8000-000000000002', label: 'Selin Yeni' }] } });
  });
  const { input, list } = await searchDialog(page);
  await input.fill('Se');
  await expect.poll(() => seen.includes('Se')).toBe(true);
  await input.fill('Sel');
  await expect(list.getByRole('button', { name: 'Selin Yeni' })).toBeVisible();
  releaseSe(); // eski ('Se') yanıtı şimdi gelse de görünmez
  await page.waitForTimeout(600);
  await expect(list.getByText('Eski Cevap')).toHaveCount(0);
  await expect(list.getByRole('button', { name: 'Selin Yeni' })).toBeVisible();
});

test('TT-02c KT-13: yanıtın süresi dolunca terim yeniden istenir (takılı "Aranıyor…" kalmaz); süre dolmadan aynı terim istek atmaz', async ({ page }) => {
  test.skip(!S.available, 'CT uygulanmamış');
  let count = 0;
  await page.route(PICKER, (route) => {
    count++;
    return route.fulfill({ json: { items: [{ id: '00000000-0000-4000-8000-000000000003', label: `Selin Yanıt ${count}` }] } });
  });
  const { input, list } = await searchDialog(page);
  await page.clock.install();
  await input.fill('Sel');
  await expect(list.getByRole('button', { name: 'Selin Yanıt 1' })).toBeVisible();
  // silip yeniden yaz: önbellekten, yeni istek yok
  await input.fill('');
  await input.fill('Sel');
  await expect(list.getByRole('button', { name: 'Selin Yanıt 1' })).toBeVisible();
  await page.waitForTimeout(500);
  expect(count).toBe(1);
  // süre dolar: kayıt düşer, açık terim kendiliğinden yeniden getirilir
  await page.clock.fastForward(61_000);
  await expect(list.getByRole('button', { name: 'Selin Yanıt 2' })).toBeVisible();
  await expect(list.getByText('Aranıyor…')).toHaveCount(0);
  expect(count).toBe(2);
});

test('TT-02d KT-13: kesin sonuç gelmeden geçici listeden tıklama müşteri seçmez', async ({ page }) => {
  test.skip(!S.available, 'CT uygulanmamış');
  let releaseSel: () => void = () => {};
  const held = new Promise<void>((r) => (releaseSel = r));
  await page.route(PICKER, async (route) => {
    const q = termOf(route.request().url());
    if (q === 'Sel') {
      await held;
      return route.fulfill({ json: { items: [{ id: '00000000-0000-4000-8000-000000000004', label: 'Selin Kesin' }] } }).catch(() => {});
    }
    return route.fulfill({ json: { items: [{ id: '00000000-0000-4000-8000-000000000005', label: 'Selin Geçici' }] } });
  });
  const { d, input, list } = await searchDialog(page);
  await input.fill('Se');
  await expect(list.getByRole('button', { name: 'Selin Geçici' })).toBeVisible();
  await input.fill('Sel'); // 'Sel' yanıtı bekletilir; liste 'Se' yanıtından süzülmüş geçici sonucu gösterir
  const temp = list.getByRole('button', { name: 'Selin Geçici' });
  await expect(temp).toHaveAttribute('aria-disabled', 'true');
  await temp.click({ force: true }); // aria-disabled düğme Playwright'ta "etkin değil" sayılır; kullanıcı yine de tıklayabilir
  await expect(input).toBeVisible(); // seçilmedi: arama kutusu yerinde, bağlantı çipi yok
  await expect(d.getByRole('button', { name: /bağlantısını kaldır/ })).toHaveCount(0);
  releaseSel();
  const sure = list.getByRole('button', { name: 'Selin Kesin' });
  await expect(sure).toBeVisible();
  await expect(sure).not.toHaveAttribute('aria-disabled', 'true');
  await sure.click();
  await expect(d.getByText('Selin Kesin')).toBeVisible();
});

test('TT-03 Bildirim: atanan görev zilde, tıklayınca göreve gider ve okundu olur', async ({ page, browser }) => {
  test.skip(!S.available, 'CT uygulanmamış');
  // Sahip danışmana görev atar (arayüzden)
  const ctx = await browser.newContext();
  const owner = await ctx.newPage();
  await login(owner, 'owner');
  await owner.goto('/admin/gorevler');
  await owner.getByRole('button', { name: 'Yeni görev' }).first().click();
  await dialog(owner)
    .getByLabel(/^Görev/)
    .fill('Deneme danışmana atanan iş');
  await dialog(owner).getByLabel('Sorumlu').selectOption({ label: 'Deneme Görev Danışman' });
  await dialog(owner).getByRole('button', { name: 'Kaydet' }).click();
  await expect(owner.getByText('Görev eklendi.')).toBeVisible();
  await ctx.close();

  await login(page, 'agent');
  const bell = page.getByRole('button', { name: /Bildirimler, \d+ okunmamış/ });
  await expect(bell).toBeVisible({ timeout: 15_000 });
  await bell.click();
  const item = page.getByRole('list', { name: 'Son bildirimler' }).getByRole('button', { name: /Size görev atandı/ });
  await expect(item).toContainText('Deneme danışmana atanan iş');
  await shot(page, 'tt-bildirim');
  await item.click();
  await expect(page).toHaveURL(/\/admin\/gorevler\?gorev=/);
  await expect(dialog(page).getByText('İşlem geçmişi')).toBeVisible();
  const n = await service!.from('notifications').select('read_at').eq('user_id', S.users.agent.id).eq('kind', 'task_assigned').single();
  expect(n.data?.read_at).toBeTruthy();
});

test('TT-04 Başlangıç: görev bölümü yok, Görevler menüde yok', async ({ page }) => {
  test.skip(!S.available, 'CT uygulanmamış');
  await login(page, 'basic');
  await expect(page.getByText('Görev ve hatırlatma')).toBeVisible();
  await expect(page.getByText('Profesyonel ve Kurumsal paketlerde', { exact: false }).first()).toBeVisible();
  await expect(page.getByRole('list', { name: 'Bugünkü görevler' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Görevler', exact: true })).toHaveCount(0);
  await page.goto('/admin/gorevler');
  await expect(page.getByText('Görev yönetimi paketinizde yok')).toBeVisible();
  await shot(page, 'tt-baslangic');
});

test("TT-05 Danışman ('own'): yalnız kendi görevleri; sorumlu alanı yok", async ({ page }) => {
  test.skip(!S.available, 'CT uygulanmamış');
  await login(page, 'agent');
  await page.goto('/admin/gorevler?durum=hepsi');
  const list = page.getByRole('list', { name: 'Görevler' });
  await expect(list).toContainText('Deneme danışmana atanan iş');
  await expect(list).not.toContainText('Deneme danışmanın görmeyeceği iş');
  await expect(list).not.toContainText('Deneme geciken arama');
  await page.getByRole('button', { name: 'Yeni görev' }).first().click();
  await expect(dialog(page).getByText('Görev size atanır')).toBeVisible();
  await expect(dialog(page).getByLabel('Sorumlu')).toHaveCount(0);
  await dialog(page).getByRole('button', { name: 'Vazgeç' }).click();
});

test('TT-06 mobil: Bugün ve düzenleyici taşmasız', async ({ page }) => {
  test.skip(!S.available, 'CT uygulanmamış');
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, 'owner');
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  const check = page.getByRole('checkbox').first();
  const box = await check.boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(24);
  await shot(page, 'tt-mobil-bugun');
  await page.getByRole('button', { name: 'Yeni görev' }).first().click();
  await expect(dialog(page)).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await shot(page, 'tt-mobil-duzenleyici');
  await dialog(page).getByRole('button', { name: 'Vazgeç' }).click();
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/admin/gorevler');
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await shot(page, 'tt-mobil-gorevler');
});

test('TT-07 G-6: müşterisi devredilen görevin bildirimi danışmanın zilinden kalkar', async ({ page }) => {
  test.skip(!S.available, 'CT uygulanmamış');
  const notifyScope = await service!.rpc('digest_task_visible', { p_org: null, p_customer: null, p_user: null, p_all: false, p_pool: false });
  // Yardımcı istemciye kapalıdır: "fonksiyon yok" (PGRST202) ise G-6 migration'ı uygulanmamıştır
  test.skip(notifyScope.error?.code === 'PGRST202', 'TN (task_notify_scope) uygulanmamış');
  await insert('customers', { organization_id: S.pro, full_name: 'Deneme Devir Müşteri', phone: '0555 300 00 07', assigned_to: S.users.agent.id }, 'c7');
  await insert('leads', { organization_id: S.pro, customer_id: S.ids.c7, intent: 'buy', assigned_to: S.users.agent.id }, 'l7');
  await insert(
    'tasks',
    {
      organization_id: S.pro,
      title: 'Deneme devredilen müşteri işi',
      due_at: new Date(Date.now() - 3 * HOUR).toISOString(),
      assigned_to: S.users.agent.id,
      customer_id: S.ids.c7,
      lead_id: S.ids.l7,
    },
    't7',
  );
  const rows = async () => (await service!.from('notifications').select('kind').eq('user_id', S.users.agent.id).eq('entity_id', S.ids.t7)).data ?? [];
  const list = page.getByRole('list', { name: 'Son bildirimler' });

  // Devirden önce: danışman gecikme bildirimini görev başlığıyla görür
  await login(page, 'agent');
  await page.getByRole('button', { name: /^Bildirimler/ }).click();
  await expect(list.getByRole('button', { name: /Geciken görev/ })).toContainText('Deneme devredilen müşteri işi');
  expect((await rows()).map((r) => r.kind)).toContain('task_overdue');

  // Müşteri ve talebi sahibe devredilir; görev danışmanda sorumlu olarak kalır
  await service!.from('customers').update({ assigned_to: S.users.owner.id }).eq('id', S.ids.c7);
  await service!.from('leads').update({ assigned_to: S.users.owner.id }).eq('id', S.ids.l7);

  await page.goto('/admin/bugun');
  await expect(page.getByRole('main')).not.toContainText('Deneme devredilen müşteri işi');
  // Satırları zilin tam isteği siler: yanıt gelmeden zil hâlâ yükleniyordur ve veritabanı eskidir
  const synced = page.waitForResponse((r) => r.url().endsWith('/api/admin/bildirimler?tam=1'));
  await page.getByRole('button', { name: /^Bildirimler/ }).click();
  expect((await synced).ok()).toBe(true);
  await expect(page.getByRole('dialog', { name: 'Bildirimler' }).or(page.getByLabel('Bildirimler', { exact: true }).last())).toBeVisible();
  await expect(list.getByRole('button', { name: /Geciken görev/ })).toHaveCount(0);
  await expect(page.getByText('Deneme devredilen müşteri işi')).toHaveCount(0);
  await shot(page, 'tt-bildirim-devir-sonrasi');
  expect(await rows()).toEqual([]);
  // Görev durur; yalnız bildirim kalkar
  const t = await service!.from('tasks').select('status, assigned_to').eq('id', S.ids.t7).single();
  expect(t.data).toEqual({ status: 'open', assigned_to: S.users.agent.id });
});

test('TT-08 KT-12: tamamlanan / ileri alınan görevin gecikme bildirimi zilde ve rozette kalmaz; Bugün ile aynı', async ({ page }) => {
  test.skip(!S.available, 'CT uygulanmamış');
  const late = new Date(Date.now() - 3 * HOUR).toISOString();
  const base = {
    organization_id: S.pro,
    due_at: late,
    assigned_to: S.users.agent.id,
    created_by: S.users.agent.id,
  };
  await insert('tasks', { ...base, title: 'Deneme KT12 gerçek gecikme' }, 't8');
  await insert('tasks', { ...base, title: 'Deneme KT12 tamamlanacak' }, 't9');
  await insert('tasks', { ...base, title: 'Deneme KT12 ileri alınacak' }, 't10');
  type Feed = {
    ok: boolean;
    unread: number;
    items: { kind: string; detail: string | null; read: boolean }[];
  };
  const feed = async () => (await (await page.request.get('/api/admin/bildirimler?tam=1')).json()) as Feed;
  const overdueTitles = (f: Feed) =>
    f.items
      .filter((i) => i.kind === 'task_overdue')
      .map((i) => i.detail)
      .filter((d) => d?.startsWith('Deneme KT12'))
      .sort();
  const list = page.getByRole('list', { name: 'Son bildirimler' });

  // Önce: üç görev de gerçekten gecikmiş; zil üçünü de gösterir
  await login(page, 'agent');
  const f0 = await feed();
  expect(overdueTitles(f0)).toEqual(['Deneme KT12 gerçek gecikme', 'Deneme KT12 ileri alınacak', 'Deneme KT12 tamamlanacak']);

  // Görev tamamlanır, diğerinin son tarihi ileri alınır (bildirim satırları veritabanında kalır)
  await service!.from('tasks').update({ status: 'done' }).eq('id', S.ids.t9);
  await service!
    .from('tasks')
    .update({ due_at: new Date(Date.now() + 72 * HOUR).toISOString() })
    .eq('id', S.ids.t10);
  const stale = await service!
    .from('notifications')
    .select('read_at')
    .eq('user_id', S.users.agent.id)
    .eq('kind', 'task_overdue')
    .in('entity_id', [S.ids.t9, S.ids.t10]);
  expect(stale.data?.map((r) => r.read_at)).toEqual([null, null]);

  // Sonra: zil yalnız gerçek gecikmeyi gösterir; rozet iki bayat satırı saymaz
  const f1 = await feed();
  expect(overdueTitles(f1)).toEqual(['Deneme KT12 gerçek gecikme']);
  expect(f1.unread).toBe(f0.unread - 2);
  await page.goto('/admin/bugun');
  const main = page.getByRole('main');
  await expect(main).toContainText('Deneme KT12 gerçek gecikme');
  await expect(main).not.toContainText('Deneme KT12 tamamlanacak');
  const bell = page.getByRole('button', {
    name: f1.unread > 0 ? `Bildirimler, ${f1.unread} okunmamış` : 'Bildirimler',
    exact: true,
  });
  await expect(bell).toBeVisible();
  await bell.click();
  const overdueItem = (title: string) => list.getByRole('button', { name: /Geciken görev/ }).filter({ hasText: title });
  await expect(overdueItem('Deneme KT12 gerçek gecikme')).toHaveCount(1);
  // Gecikme bildirimi kalkar; atama bildirimi ("Size görev atandı") bu düzeltmenin kapsamında değildir, kalır
  await expect(overdueItem('Deneme KT12 tamamlanacak')).toHaveCount(0);
  await expect(overdueItem('Deneme KT12 ileri alınacak')).toHaveCount(0);
  await expect(list.getByRole('button', { name: /Size görev atandı/ }).filter({ hasText: 'Deneme KT12 tamamlanacak' })).toHaveCount(1);
  await shot(page, 'tt-kt12-bayat-gecikme');
});
