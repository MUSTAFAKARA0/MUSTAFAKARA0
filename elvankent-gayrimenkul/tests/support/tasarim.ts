import { expect, type Page } from '@playwright/test';

/**
 * Tasarım / hareket E2E yardımcıları (APEX + SIGNATURE, 2027). Yüzey testleri (karays.com, panel, ofis siteleri, konsol)
 * aynı ölçütleri buradan kullanır: yatay taşma yok, dokunma hedefi ≥ 44 px, hareket yerine oturur, "hareketi azalt"ta
 * GSAP izi yok. Kullanım örneği: tests/e2e/hareket.spec.ts.
 */

/** Çerez bandı görüntüyü/ölçümü kapatmasın (analitik reddedilmiş sayılır) */
export async function dismissConsent(page: Page) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('eg:consent', JSON.stringify({ v: 1, analytics: false, at: new Date().toISOString() }));
    } catch {}
  });
}

/** Sayfayı bir kez sonuna kadar kaydırıp başa döner: kaydırmayla giren bölümler (CSS reveal, ScrollTrigger) tetiklenir */
export async function scrollThrough(page: Page) {
  await page.evaluate(async () => {
    const height = () => Math.max(document.body.scrollHeight, document.documentElement.scrollHeight);
    for (let y = 0; y < height(); y += 500) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 70));
    }
    window.scrollTo(0, 0);
  });
}

/** Yatay taşma (px): 0 ya da negatif olmalı */
export const overflowX = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

export async function expectNoOverflow(page: Page, label = '') {
  expect(await overflowX(page), `yatay taşma ${label}`).toBeLessThanOrEqual(0);
}

/**
 * Dokunma hedefleri: verilen seçicideki görünür etkileşimli öğelerden en az 44 × 44 px olmayanların listesi
 * (satır içi metin bağlantıları hariç: WCAG 2.5.8 istisnası). Boş dizi beklenir.
 */
export function smallTargets(page: Page, scope = 'body', min = 44) {
  return page.evaluate(
    ([sel, m]) => {
      const out: string[] = [];
      const root = document.querySelector(sel as string);
      if (!root) return out;
      for (const el of root.querySelectorAll<HTMLElement>('a[href],button,[role="button"],input:not([type="hidden"]),select,textarea,summary')) {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || cs.display === 'inline') continue;
        if (el.closest('[aria-hidden="true"],[inert]')) continue;
        if (r.height < (m as number) - 0.5 || r.width < (m as number) - 0.5) out.push(`${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)}" ${Math.round(r.width)}×${Math.round(r.height)}`);
      }
      return out;
    },
    [scope, min] as const,
  );
}

/** <html data-motion>: 'off' | '1' | '2' | '3' (açılış betiği yazar; seçici yoktur, cihazdan türer) */
export const motionAttr = (page: Page) => page.evaluate(() => document.documentElement.getAttribute('data-motion'));

/**
 * Ortak hareket ilkel bileşenlerinin (data-ks-motion) durumu:
 *  - moving: dönüşümü birim matris olmayan giriş öğeleri (hareket bitince 0 olmalı)
 *  - inline: satır içi transform / clip-path taşıyan öğeler ("hareketi azalt"ta ve hareket bitince 0 olmalı)
 *  - pending: ön-durum işareti duran (data-ks-pre var, data-ks-done yok) öğeler. Yalnız bilgi: "hareketi azalt"ta ön-durum
 *    CSS'i hiç uygulanmadığı için işaret kalır ama öğe yerindedir; yerinde olmayan öğe `moving` ile yakalanır
 *  - counters: sayaçların o anki metni ve son değeri
 */
export function motionState(page: Page) {
  return page.evaluate(() => {
    const settled = (t: string) => {
      if (t === 'none') return true;
      const m = new DOMMatrix(t);
      return Math.abs(m.m41) < 0.5 && Math.abs(m.m42) < 0.5 && Math.abs(m.m11 - 1) < 0.001 && Math.abs(m.m22 - 1) < 0.001;
    };
    const roots = [...document.querySelectorAll<HTMLElement>('[data-ks-motion="rise"],[data-ks-motion="wipe"]')];
    const els = roots.flatMap((r) => [r, ...(Array.from(r.children) as HTMLElement[])]);
    return {
      total: roots.length,
      moving: els.filter((e) => !settled(getComputedStyle(e).transform)).length,
      inline: els.filter((e) => e.style.transform !== '' || e.style.clipPath !== '').length,
      pending: document.querySelectorAll('[data-ks-pre]:not([data-ks-done])').length,
      // CountUp görünen metni aria-hidden düğümünde, ekran okuyucu metni ayrı sr-only düğümünde (a0e5d04): görünen değer okunur
      counters: [...document.querySelectorAll<HTMLElement>('[data-ks-motion="count"]')].map((e) => ({ text: (e.querySelector('[aria-hidden="true"]') ?? e).textContent ?? '', final: e.dataset.ksFinal ?? '' })),
    };
  });
}

/** Hareket bitti: bütün giriş öğeleri yerinde, satır içi stil temizlendi, sayaçlar son değerinde */
export async function expectMotionSettled(page: Page, timeout = 8000) {
  await expect
    .poll(async () => {
      const s = await motionState(page);
      return s.moving + s.inline + s.counters.filter((c) => c.text !== c.final).length;
    }, { timeout })
    .toBe(0);
}

/** O an çalışan (bitmemiş) CSS animasyonu / geçişi ve Web Animations sayısı */
export const runningAnimations = (page: Page) => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);

/** GSAP'ın bıraktığı satır içi izler (transform, translate/rotate/scale, clip-path) taşıyan öğe sayısı */
export const gsapInlineCount = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll<HTMLElement>('body *')].filter((e) => /translate|rotate|scale|matrix/.test(e.style.transform) || e.style.translate || e.style.rotate || e.style.scale).length);

/**
 * Sayfanın indirdiği JavaScript parçalarında GSAP izleri (PR #87 O-2). Parça adı ve sayısı derlemeye göre değiştiği için
 * içerikten tanınır: çekirdek (GreenSockGlobals), @gsap/react (useGSAP'in contextSafe'i), ScrollTrigger eklentisi.
 * `watchGsapChunks(page)` sayfa açılmadan çağrılır; `result()` o ana dek gelen yanıtları okuyup özetler.
 */
export function watchGsapChunks(page: Page) {
  const bodies: Promise<{ url: string; body: string }>[] = [];
  page.on('response', (r) => {
    const url = r.url();
    if (r.request().resourceType() !== 'script' && !/\.js(\?|$)/.test(url)) return;
    if (!/\/_next\/static\//.test(url)) return;
    bodies.push(r.text().then((body) => ({ url, body }), () => ({ url, body: '' })));
  });
  return {
    async result() {
      const all = await Promise.all(bodies);
      const name = (u: string) => u.split('/').pop()!.split('?')[0];
      return {
        scripts: all.length,
        core: all.filter((b) => /GreenSockGlobals/.test(b.body)).map((b) => name(b.url)),
        react: all.filter((b) => /contextSafe/.test(b.body)).map((b) => name(b.url)),
        scrollTrigger: all.filter((b) => /_scrollers/.test(b.body) && /refreshPriority/.test(b.body)).map((b) => name(b.url)),
      };
    },
  };
}
