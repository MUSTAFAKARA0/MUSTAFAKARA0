import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { devices, expect, test, type Page } from '@playwright/test';
import { konumListesi, konumSec } from '../support/konum-sec';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * TK · Yedi bölgeden 14 ilçe: ilan formu, site adresi, süzgeç ve harita. Masaüstü ve telefon boyutunda aynı tur.
 *
 *  TK-01 / TK-02  İlan formunda il → ilçe (varsa mahalle) yazarak seçilir ve kaydedilir
 *  TK-03 / TK-04  Yayındaki ilan yalnız kendi ilçesinin sayfasında ve süzgecinde çıkar; aynı adlı ilçeler (Merkez, Yenişehir)
 *                 karışmaz; haritada ilçe merkezi ve "Yaklaşık" yazısı görünür
 *
 * Mahalle listesi yalnız kaydı olan ilçelerde sınanır (ülke listesi yüklüyse hepsinde). KV uygulanmamışsa atlanır.
 * Kendi geçici kiracısını oluşturur ve siler.
 */
const YERLER = [
  ['İstanbul', 'Kadıköy'], ['Bursa', 'Yenişehir'], // Marmara
  ['İzmir', 'Konak'], ['Muğla', 'Bodrum'], // Ege
  ['Antalya', 'Alanya'], ['Adana', 'Seyhan'], // Akdeniz
  ['Ankara', 'Etimesgut'], ['Ankara', 'Sincan'], // İç Anadolu
  ['Trabzon', 'Of'], ['Bolu', 'Merkez'], // Karadeniz
  ['Van', 'Erciş'], ['Bitlis', 'Merkez'], // Doğu Anadolu
  ['Gaziantep', 'Şahinbey'], ['Diyarbakır', 'Yenişehir'], // Güneydoğu Anadolu
] as const;

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const SHOT_DIR = process.env.SHOT_DIR;
test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey || !dbUrl, 'Supabase anahtarları ya da DB_URL tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');
test.skip(!!dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl), 'DB_URL yerel değil');

const RUN = randomBytes(3).toString('hex');
const HOST = `tk-${RUN}.e2e.test`;
const SITE = `http://${HOST}:${new URL(baseURL).port || '80'}`;
const PASSWORD = `Tk-${randomBytes(6).toString('hex')}-7c`;
const EMAIL = `tk-${RUN}@example.test`;
test.use({ launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined, args: [`--host-resolver-rules=MAP ${HOST} 127.0.0.1`] } });

const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const psql = (sql: string) => execFileSync('psql', [dbUrl!, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' }).trim();
function ok<T>(r: { data: T; error: unknown }): NonNullable<T> {
  if (r.error) throw r.error;
  return r.data as NonNullable<T>;
}
interface Yer { il: string; ilce: string; city: number; district: number; ilSlug: string; ilceSlug: string; mahalle?: string; ilan?: string }
const S: { applied?: boolean; org?: string; user?: string; form?: string; yerler: Yer[] } = { yerler: [] };
const baslik = (y: Yer) => `${y.il} ${y.ilce} turu ${RUN}`;

test.beforeAll(async () => {
  S.applied = psql("select to_regclass('public.location_data_log') is not null") === 't';
  if (!S.applied) return;
  const db = service!;
  S.org = ok(await db.from('organizations').insert({ slug: `tk-${RUN}`, name: `Tur ${RUN}`, reference_prefix: await freePrefix(db, 'T'), status: 'active' }).select('id').single()).id as string;
  ok(await db.from('organization_settings').insert({ organization_id: S.org, display_name: `Tur ${RUN}` }).select('organization_id'));
  ok(await db.from('subscriptions').insert({ organization_id: S.org, plan_id: 'profesyonel', status: 'active' }).select('id'));
  const now = new Date().toISOString();
  ok(await db.from('organization_domains').insert({ organization_id: S.org, hostname: HOST, is_primary: true, verified_at: now, status: 'active', activated_at: now }).select('id'));
  const u = await db.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true, user_metadata: { full_name: 'Tur Deneme' } });
  if (u.error) throw u.error;
  S.user = u.data.user.id;
  ok(await db.from('organization_members').insert({ organization_id: S.org, user_id: S.user, role: 'owner', status: 'active' }).select('organization_id'));
  const tip = ok(await db.from('property_types').select('id').eq('slug', 'daire').single()).id as number;
  const satir = (title: string) => ({ organization_id: S.org, title, listing_type: 'sale', property_type_id: tip, category: 'konut', slug: '', reference_no: '', status: 'draft', price: 1500000, currency: 'TRY', gross_m2: 100, description: 'Sentetik konum denemesi ilanı açıklaması. '.repeat(4) });
  S.form = ok(await db.from('properties').insert(satir(`Form turu ${RUN}`)).select('id').single()).id as string;
  for (const [il, ilce] of YERLER) {
    const d = ok(await db.from('districts').select('id, slug, city:cities!inner(id, slug, name)').eq('name', ilce).eq('city.name', il).single()) as unknown as { id: number; slug: string; city: { id: number; slug: string } };
    // İlçenin seçilebilir ilk mahallesi (kaydı yoksa ilan mahallesizdir)
    const m = psql(`select name from public.neighborhoods where district_id = ${d.id} order by slug limit 1`) || undefined;
    const y: Yer = { il, ilce, city: d.city.id, district: d.id, ilSlug: d.city.slug, ilceSlug: d.slug, mahalle: m };
    y.ilan = ok(await db.from('properties').insert({ ...satir(baslik(y)), city_id: y.city, district_id: y.district }).select('id').single()).id as string;
    ok(await db.from('property_locations').upsert({ property_id: y.ilan, organization_id: S.org, precision: 'neighborhood' }, { onConflict: 'property_id' }).select('property_id'));
    S.yerler.push(y);
  }
  psql(`begin; set local session_replication_role = replica;
    insert into public.media_assets (organization_id, property_id, kind, status, public_base, variant_widths, width, height, sort_order, is_cover)
      select '${S.org}', id, 'property_photo', 'ready', '/demo/living-room', '{320,640,960,1440,1920}', 1920, 1280, 0, true from public.properties where organization_id = '${S.org}'; commit;`);
  for (const y of S.yerler) ok(await db.from('properties').update({ status: 'published' }).eq('id', y.ilan!).select('id'));
});

test.afterAll(async () => {
  if (!service || !S.applied) return;
  if (S.org) await service.from('organizations').delete().eq('id', S.org);
  if (S.user) await service.auth.admin.deleteUser(S.user);
});

const tasmaYok = async (page: Page, ad: string) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${ad}: yatay taşma`).toBeLessThanOrEqual(0);
const shot = async (page: Page, ad: string) => {
  if (SHOT_DIR) await page.screenshot({ path: `${SHOT_DIR}/${ad}.png` });
};

async function formTuru(page: Page, cihaz: string) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(EMAIL);
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/admin\/bugun(\?|$)/);
  await page.goto(`/admin/ilanlar/${S.form}?adim=konum`);
  const alan = (ad: string) => page.getByRole('combobox', { name: new RegExp(`^${ad}(\\s|\\*|$)`) });
  for (const y of S.yerler) {
    if ((await alan('İl').inputValue()) !== y.il) await konumSec(alan('İl'), y.il);
    await konumSec(alan('İlçe'), y.ilce);
    if (y.mahalle) {
      expect((await konumListesi(alan('Mahalle'))).toplam, `${y.il} ${y.ilce}`).toBe(Number(psql(`select count(*) from public.neighborhoods where district_id = ${y.district}`)));
      await konumSec(alan('Mahalle'), y.mahalle);
    }
    await expect
      .poll(() => psql(`select concat_ws('|', p.city_id, p.district_id, coalesce(n.name, '-')) from public.properties p left join public.neighborhoods n on n.id = p.neighborhood_id where p.id = '${S.form}'`), { timeout: 15_000, message: `${y.il} ${y.ilce}` })
      .toBe(`${y.city}|${y.district}|${y.mahalle ?? '-'}`);
    await tasmaYok(page, `${y.il} ${y.ilce}`);
  }
  await shot(page, `tk-form-${cihaz}`);
}

async function siteTuru(page: Page, cihaz: string) {
  const hatalar: string[] = [];
  page.on('pageerror', (e) => hatalar.push(e.message));
  await page.addInitScript(() => localStorage.setItem('eg:consent', JSON.stringify({ v: 1, analytics: false, at: new Date().toISOString() })));
  for (const [i, y] of S.yerler.entries()) {
    const ad = `${y.il} ${y.ilce}`;
    for (const adres of [`/${y.ilSlug}-${y.ilceSlug}`, `/satilik?il=${y.ilSlug}&ilce=${y.ilceSlug}`]) {
      await page.goto(`${SITE}${adres}`);
      await expect(page.getByText(baslik(y)).first(), adres).toBeVisible();
      await expect(page.getByText(new RegExp(`turu ${RUN}`)).filter({ hasNotText: baslik(y) }), `${adres}: başka ilçenin ilanı`).toHaveCount(0);
      await tasmaYok(page, adres);
    }
    await page.goto(`${SITE}/ilan/${psql(`select slug from public.properties where id = '${y.ilan}'`)}`);
    const not = page.getByText(/Yaklaşık: ilçe merkezi/).first();
    await not.scrollIntoViewIfNeeded();
    await expect(not, ad).toBeVisible();
    await tasmaYok(page, `${ad} ilan`);
    if (i % 5 === 0) await shot(page, `tk-ilan-${cihaz}-${y.ilSlug}`);
  }
  // Süzgeçte aynı adlı ilçeler il adıyla ayrılır
  await page.goto(`${SITE}/ilanlar`);
  await page.getByRole('button', { name: /^(Filtreler|Tüm filtreler)/ }).click();
  const panel = page.getByRole('dialog', { name: 'Filtreler' });
  const ilce = panel.getByRole('combobox', { name: 'İlçe' });
  await ilce.click();
  await ilce.fill('MERKEZ');
  await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(2);
  await shot(page, `tk-suzgec-${cihaz}`);
  await page.getByRole('listbox').getByRole('option', { name: /^Merkez, Bitlis/ }).click();
  await panel.getByRole('button', { name: 'Sonuçları göster' }).click();
  await expect(page).toHaveURL(/[?&]il=bitlis&ilce=merkez(&|$)/);
  // İlsiz eski adres: tek ile çözülemez, il sorulur
  await page.goto(`${SITE}/ilanlar?ilce=merkez`);
  await expect(page.getByText('Hangi ildeki ilçe?')).toBeVisible();
  expect(hatalar).toEqual([]);
}

const cihazlar = [['masaustu', {}], ['telefon', devices['Pixel 7']]] as const;
for (const [i, [cihaz, ayar]] of cihazlar.entries()) {
  test(`TK-0${i + 1} ilan formu, 14 ilçe · ${cihaz}`, async ({ browser }) => {
    test.skip(!S.applied, 'KV uygulanmamış');
    test.setTimeout(240_000);
    const ctx = await browser.newContext({ ...ayar, baseURL, locale: 'tr-TR' });
    await formTuru(await ctx.newPage(), cihaz);
    await ctx.close();
  });
  test(`TK-0${i + 3} site ve harita, 14 ilçe · ${cihaz}`, async ({ browser }) => {
    test.skip(!S.applied, 'KV uygulanmamış');
    test.setTimeout(240_000);
    const ctx = await browser.newContext({ ...ayar, baseURL, locale: 'tr-TR' });
    await siteTuru(await ctx.newPage(), cihaz);
    await ctx.close();
  });
}
