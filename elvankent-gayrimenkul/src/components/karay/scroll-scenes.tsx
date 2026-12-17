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
        // Gece (17.12.2026): hero sahnesi açılışta aşağıdan, yatık ve küçük gelir; ışığın önünde düzleşir
        gsap.from('.ky-hero .ky-win--main', { y: 110, rotateX: 16, scale: 0.92, transformPerspective: 1600, transformOrigin: '50% 100%', duration: 1.5, ease: 'power3.out', delay: 0.25 });
        gsap.from('.ky-hero .ky-phone', { y: 140, rotate: 6, duration: 1.4, ease: 'power3.out', delay: 0.55 });
        // Kartlar ve adımlar: ekrana girerken aşağıdan, hafif yatık ve küçük gelip sırayla oturur (yalnız transform; metin hep okunur)
        const cards = gsap.utils.toArray<HTMLElement>('.ky-bento > *, .ky-steps li, .ky-roles li, .ky-faq details, .ky-rows li, .ky-art');
        gsap.set(cards, { transformPerspective: 1200, transformOrigin: '50% 100%' });
        ScrollTrigger.batch(cards, {
          start: 'top 92%',
          once: true,
          onEnter: (batch) => gsap.fromTo(batch, { y: 64, rotateX: 9, scale: 0.96 }, { y: 0, rotateX: 0, scale: 1, duration: 0.9, ease: 'power3.out', stagger: 0.08, overwrite: true }),
        });
      });
      // Fareyle hero penceresi hafifçe imleci izler (yalnız ince işaretçili, geniş ekranda)
      mm.add('(prefers-reduced-motion: no-preference) and (pointer: fine) and (min-width: 1080px)', () => {
        const stage = document.querySelector<HTMLElement>('.ky-hero .ky-stage');
        const win = document.querySelector<HTMLElement>('.ky-hero .ky-win--main');
        if (!stage || !win) return;
        gsap.set(win, { transformPerspective: 1600 });
        const rx = gsap.quickTo(win, 'rotationX', { duration: 0.8, ease: 'power3.out' });
        const ry = gsap.quickTo(win, 'rotationY', { duration: 0.8, ease: 'power3.out' });
        const move = (e: PointerEvent) => {
          const r = stage.getBoundingClientRect();
          ry(((e.clientX - r.left) / r.width - 0.5) * 6);
          rx(-((e.clientY - r.top) / r.height - 0.5) * 5);
        };
        const leave = () => {
          rx(0);
          ry(0);
        };
        stage.addEventListener('pointermove', move);
        stage.addEventListener('pointerleave', leave);
        return () => {
          stage.removeEventListener('pointermove', move);
          stage.removeEventListener('pointerleave', leave);
        };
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
