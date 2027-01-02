import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test } from '@playwright/test';
import { CATALOG } from '../../src/site-factory/catalog';
import { compileManifest } from '../../src/site-factory/manifest';
import { parseSiteConfig } from '../../src/site-config/schema';
import { freePrefix } from '../support/org-prefix.mjs';

/**
 * ILT · Ofis sitesinin İletişim sayfası telefonda ekrana sığar.
 *
 *  ILT-01  Her tasarım ailesinde ve ailesiz sitede, 360 / 390 / 430 px'te "Bize yazın" kartı ve ofis kartı iki yanda eşit
 *          boşluk bırakır; içlerindeki hiçbir öğe ekranın dışına çıkmaz (iki talep türünde de).
 *          Taşan içerik telefonda yerleşim genişliğini (innerWidth) büyütür; bu yüzden ölçü, istenen genişliğe göredir.
 *
 *  ILT-02  Aynı sitelerin ana sayfası, alt bilgisi ve KVKK sayfası uzun e-posta ve bağlantıyla da 360 px'e sığar.
 *  ILT-04  Uzun ofis adında da telefonda menü düğmesi kendi yerinde kalır: dokununca menü açılır.
 *  ILT-03  Çerez tablosunda sözcükler ortadan bölünmez; sığmayan tablo kendi kutusunda kayar.
 *
 * Geçici ofisler test sonunda silinir. Yalnız yerel veritabanı.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
test.skip(!url || !serviceKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const PORT = new URL(baseURL).port || '80';
const WIDTHS = [360, 390, 430];
const SITES = [...CATALOG.map((f) => f.id), null].map((family, i) => ({ family, host: `ilt${i}-${RUN}.e2e.test`, orgId: '' }));

test.use({
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
    args: [`--host-resolver-rules=MAP *-${RUN}.e2e.test 127.0.0.1`],
  },
  isMobile: true,
  hasTouch: true,
  viewport: { width: 390, height: 844 },
});

const service = url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;

test.beforeAll(async () => {
  for (const [i, s] of SITES.entries()) {
    const org = await service!.from('organizations').insert({ slug: `ilt${i}-${RUN}`, name: `E2E İletişim ${i} ${RUN}`, reference_prefix: await freePrefix(service!, 'I'), status: 'active' }).select('id').single();
    if (org.error) throw org.error;
    s.orgId = org.data.id;
    const now = new Date().toISOString();
    const design = s.family ? compileManifest({ siteType: 'real-estate-office', designFamily: s.family, variants: {} }, parseSiteConfig({})).design : { theme: 'klasik' };
    for (const r of [
      await service!.from('organization_settings').insert({
        organization_id: s.orgId, display_name: 'Örnek Gayrimenkul Danışmanlık', tagline: 'Deneme ofisi', phone: '+903120000000', email: 'iletisim.bilgisi@ornekgayrimenkul.example',
        address_line: 'Örnek Mahallesi, Deneme Caddesi No: 1', address_city: 'Ankara', address_district: 'Çankaya', service_area: 'Ankara', working_hours_note: 'Randevu: https://ornekgayrimenkul.example/randevu-ve-gorusme-saatleri',
      }),
      await service!.from('subscriptions').insert({ organization_id: s.orgId, plan_id: 'kurumsal', status: 'active' }),
      await service!.from('organization_domains').insert({ organization_id: s.orgId, hostname: s.host, is_primary: true, verified_at: now, status: 'active', activated_at: now }),
      await service!.from('site_configs').upsert({ organization_id: s.orgId, published: design, draft: design, published_version: 1 }),
    ]) if (r.error) throw r.error;
  }
});

test.afterAll(async () => {
  for (const s of SITES) if (s.orgId) await service!.from('organizations').delete().eq('id', s.orgId);
});

test('ILT-01 iletişim kartları telefonda ekrana sığar (her tasarım ailesi, 360 / 390 / 430 px)', async ({ page }) => {
  test.setTimeout(300_000);
  for (const s of SITES) {
    const res = await page.goto(`http://${s.host}:${PORT}/iletisim`);
    expect(res?.status(), s.host).toBe(200);
    for (const mode of ['Mesaj gönder', 'Gayrimenkul arıyorum']) {
      const tab = page.getByRole('radio', { name: mode });
      await expect(tab, s.host).toBeVisible();
      await tab.click();
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 844 });
        const cards = await page.evaluate((width) => {
          const form = [...document.querySelectorAll('h2')].find((h) => h.textContent === 'Bize yazın')!.parentElement!;
          const office = document.querySelector('section[aria-label="İletişim bilgileri"]')!;
          return [form, office].map((el) => {
            const b = el.getBoundingClientRect();
            const out = [...el.querySelectorAll('*')]
              .filter((x) => { const r = x.getBoundingClientRect(); return r.width > 1 && r.height > 1 && !x.closest('[aria-hidden="true"]') && (r.right > width + 0.5 || r.left < -0.5); })
              .slice(0, 3)
              .map((x) => `${x.tagName.toLowerCase()} "${(x.textContent ?? '').trim().slice(0, 30)}"`);
            return { left: b.left, right: width - b.right, out };
          });
        }, width);
        expect.soft(await page.evaluate(() => innerWidth), `${s.family ?? 'ailesiz'} · ${mode} · ${width} px: sayfa genişliği`).toBe(width);
        for (const [i, c] of cards.entries()) {
          const where = `${s.family ?? 'ailesiz'} · ${mode} · ${width} px · ${i ? 'ofis' : 'form'} kartı`;
          expect.soft(Math.abs(c.left - c.right), `${where}: sol ${c.left.toFixed(1)}, sağ ${c.right.toFixed(1)}`).toBeLessThanOrEqual(1);
          expect.soft(c.left, `${where}: kenar boşluğu`).toBeGreaterThanOrEqual(12);
          expect.soft(c.out, `${where}: ekran dışına taşan öğe`).toEqual([]);
        }
      }
    }
  }
});

test('ILT-02 ana sayfa, alt bilgi ve KVKK sayfası 360 px ekrana sığar (her tasarım ailesi, uzun e-posta)', async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 360, height: 844 });
  for (const s of SITES) {
    for (const path of ['/', '/kvkk']) {
      const res = await page.goto(`http://${s.host}:${PORT}${path}`);
      expect(res?.status(), `${s.host}${path}`).toBe(200);
      expect.soft(await page.evaluate(() => innerWidth), `${s.family ?? 'ailesiz'} ${path}: sayfa genişliği`).toBe(360);
    }
  }
});

test('ILT-03 çerez tablosunda sözcük bölünmez, sayfa taşmaz (360 ve 1440 px)', async ({ page }) => {
  for (const width of [360, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const res = await page.goto(`http://${SITES[0].host}:${PORT}/cerez-politikasi`);
    expect(res?.status()).toBe(200);
    const { cells, split } = await page.evaluate(() => {
      const found = [...document.querySelectorAll('.prose-content :is(td, th)')];
      const broken: string[] = [];
      for (const cell of found) {
        const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          for (const m of (node.textContent ?? '').matchAll(/[\p{L}\p{N}_]+/gu)) {
            const range = document.createRange();
            range.setStart(node, m.index);
            range.setEnd(node, m.index + m[0].length);
            if (new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1) broken.push(m[0]);
          }
        }
      }
      return { cells: found.length, split: broken };
    });
    expect(cells, 'çerez tablosu').toBeGreaterThan(5);
    expect(split, `${width} px: bölünen sözcükler`).toEqual([]);
    expect(await page.evaluate(() => innerWidth)).toBe(width);
  }
});

test('ILT-04 uzun ofis adında menü düğmesi dokununca menüyü açar (her tasarım ailesi, 320 / 390 px)', async ({ page }) => {
  test.setTimeout(300_000);
  const ad = 'Uzun Adlı Örnek Gayrimenkul Danışmanlık';
  for (const s of SITES) {
    const r = await service!.from('organization_settings').update({ display_name: ad }).eq('organization_id', s.orgId);
    if (r.error) throw r.error;
  }
  for (const s of SITES) {
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(`http://${s.host}:${PORT}/iletisim?w=${width}`);
      const where = `${s.family ?? 'ailesiz'} · ${width} px`;
      const ust = await page.getByRole('button', { name: 'Menüyü aç' }).evaluate((el) => {
        const b = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2));
      });
      expect.soft(ust, `${where}: düğmenin ortasında başka öğe var`).toBe(true);
      if (!ust) continue;
      await page.getByRole('button', { name: 'Menüyü aç' }).tap();
      await expect(page.getByRole('dialog'), where).toBeVisible();
    }
  }
});
