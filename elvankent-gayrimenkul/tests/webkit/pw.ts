/**
 * tests/e2e-https kopyalarının '@playwright/test' yerine kullandığı sarmalayıcı. YALNIZ WebKit'te, yalnız Playwright/WebKit araç
 * farklarını giderir; ürün davranışını gizlemez, her müdahaleyi günlüğe "WK-..." satırı olarak yazar:
 *  - route.fulfill 3xx WebKit'te desteklenmez → aynı adrese giden küçük HTML sayfası
 *  - 'clipboard-write' izni WebKit'te yoktur → yalnız 'clipboard-read' istenir
 *  - gezinme isteği iptal edince WebKit "due to access control checks" iletisi üretir (Chromium üretmez) → hata sayılmaz
 *  - yarım kalan RSC yenilemesi page.goto'yu keserse gezinme bir kez yinelenir (WK-ARA)
 *  - öğe henüz hidrate olmadan etkileşim: beklenir ve bildirilir (WK-HIDRASYON)
 */
import { test as base, type BrowserContext, type Locator, type Page, type Route } from '@playwright/test';
export * from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
const IPTAL = /due to access control checks/;
let yamali = false;

function yama(page: Page, context: BrowserContext) {
  if (yamali) return;
  yamali = true;
  const P = Object.getPrototypeOf(page) as any;
  const C = Object.getPrototypeOf(context) as any;
  const L = Object.getPrototypeOf(page.locator('body')) as any;

  const sar = new WeakMap<object, any>();
  const on = P.on;
  P.on = function (ev: string, fn: any) {
    if (ev !== 'pageerror' && ev !== 'console') return on.call(this, ev, fn);
    const w = (x: any) => {
      const text = ev === 'pageerror' ? x.message : x.text();
      if (!IPTAL.test(text)) fn(x);
    };
    sar.set(fn, w);
    return on.call(this, ev, w);
  };
  const off = P.off;
  P.off = function (ev: string, fn: any) {
    return off.call(this, ev, sar.get(fn) ?? fn);
  };

  const goto = P.goto;
  P.goto = async function (url: string, o: any) {
    try {
      return await goto.call(this, url, o);
    } catch (e) {
      if (!/interrupted by another navigation/.test(String(e))) throw e;
      console.log(`WK-ARA ${String((e as Error).message).split('\n')[0].slice(0, 260)}`);
      await this.waitForLoadState('load').catch(() => {});
      return goto.call(this, url, o);
    }
  };

  const grant = C.grantPermissions;
  C.grantPermissions = function (list: string[], o: any) {
    return grant.call(this, list.filter((x) => x !== 'clipboard-write'), o);
  };

  for (const T of [P, C]) {
    const route = T.route;
    T.route = function (m: any, fn: any, o: any) {
      return route.call(
        this,
        m,
        (r: Route, q: any) => {
          const R = Object.getPrototypeOf(r) as any;
          if (!R.__wk) {
            R.__wk = true;
            const fulfill = R.fulfill;
            R.fulfill = function (a: any) {
              const to = a?.headers?.location;
              if (to && a.status >= 300 && a.status < 400) return fulfill.call(this, { status: 200, contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(to)})</script>` });
              return fulfill.call(this, a);
            };
          }
          return fn(r, q);
        },
        o,
      );
    };
  }

  const react = (l: Locator) => l.evaluate((el) => Object.keys(el).some((k) => k.startsWith('__react')), undefined, { timeout: 10_000 });
  for (const m of ['fill', 'click', 'selectOption', 'check', 'setInputFiles']) {
    const eski = L[m];
    L[m] = async function (...a: any[]) {
      if ((await react(this).catch(() => true)) === false) {
        const t = Date.now();
        while (Date.now() - t < 5_000 && (await react(this).catch(() => true)) === false) await new Promise((r) => setTimeout(r, 50));
        console.log(`WK-HIDRASYON ${m} ${new URL(this.page().url()).pathname} ${String(this).slice(0, 90)} +${Date.now() - t} ms`);
      }
      return eski.apply(this, a);
    };
  }
}

export const test = base.extend<{ wk: void }>({
  wk: [
    async ({ browser, browserName }, use) => {
      if (browserName === 'webkit' && !yamali) {
        const c = await browser.newContext();
        yama(await c.newPage(), c);
        await c.close();
      }
      await use();
    },
    { auto: true },
  ],
  page: async ({ page }, use) => {
    page.on('crash', () => console.log('WK-COKME', page.url()));
    await use(page);
  },
});
