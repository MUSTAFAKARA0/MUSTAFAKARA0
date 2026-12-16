'use client';

import { useEffect } from 'react';
import { currentLevel } from '@/components/karay/motion-state';

/**
 * Kaydırmaya bağlı sahneler (GSAP + ScrollTrigger, 16.12.2026): ürün pencereleri sayfaya "yatık" girer ve okunur konuma
 * düzleşir; hero sahnesi aşağı kaydırılırken katmanlar farklı hızda yükselir (derinlik). Yalnızca transform kullanılır:
 * metin hiçbir anda saydamlaşmaz (KARAY-28), yerleşim kaymaz (CLS, KARAY-29).
 *
 * Kurallar (KARAYS_DESIGN_SYSTEM.md 2.3): seviye >= 2 ve "hareketi azalt" yokken çalışır (gsap.matchMedia); GSAP yalnızca
 * istemcide, ilk çizimden sonra dinamik içe aktarılır (ilk açılış betiğine girmez); sökülürken tüm tween ve tetikleyiciler
 * geri alınır, satır içi stiller temizlenir. Hedefler Reveal sarmalayıcılarının İÇİNDEKİ öğelerdir: Reveal'in kendi
 * dönüşümüyle çakışmaz.
 */
export function ScrollScenes() {
  useEffect(() => {
    if (currentLevel() < 2) return;
    let revert: (() => void) | undefined;
    let cancelled = false;
    (async () => {
      const [{ gsap }, { ScrollTrigger }] = await Promise.all([import('gsap'), import('gsap/ScrollTrigger')]);
      if (cancelled) return;
      gsap.registerPlugin(ScrollTrigger);
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        // Ürün pencereleri: 10° yatık ve biraz aşağıda başlar, ekranın ortasına gelince düz durur (kaydırmayla birlikte)
        for (const el of gsap.utils.toArray<HTMLElement>('.ky-shot__img, .ky-collage__panel, .ky-frame, .ky-cinema')) {
          gsap.fromTo(
            el,
            { rotateX: 10, y: 48, scale: 0.97, transformPerspective: 1400, transformOrigin: '50% 100%' },
            { rotateX: 0, y: 0, scale: 1, ease: 'none', scrollTrigger: { trigger: el, start: 'top bottom', end: 'top 55%', scrub: 0.6 } },
          );
        }
        // Hero derinliği: sayfa aşağı kayarken telefon pencereden, pencere arka plakadan hızlı yükselir
        const hero = document.querySelector<HTMLElement>('.ky-hero');
        if (hero) {
          const st = { trigger: hero, start: 'top top', end: 'bottom top', scrub: true };
          gsap.to('.ky-hero .ky-win--back', { yPercent: 6, ease: 'none', scrollTrigger: st });
          gsap.to('.ky-hero .ky-phone', { y: -70, ease: 'none', scrollTrigger: st });
          gsap.to('.ky-hero .ky-stage__karo', { y: -36, ease: 'none', scrollTrigger: st });
        }
      });
      revert = () => mm.revert();
    })();
    return () => {
      cancelled = true;
      revert?.();
    };
  }, []);
  return null;
}
