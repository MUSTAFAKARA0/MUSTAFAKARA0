'use client';

import { useEffect } from 'react';
import { currentLevel } from '@/components/karay/motion-state';

/**
 * Sahne koreografisi (APEX, 2027; GSAP 3 + ScrollTrigger). Kurallar:
 * - Yalnız seviye >= 2 ve "hareketi azalt" yokken (gsap.matchMedia). Sunucu çıktısı ve JavaScript'siz sayfa SON halindedir.
 * - Yalnız transform (ve SVG çizimi): metin hiçbir anda saydamlaşmaz (KARAY-28), yerleşim kaymaz (KARAY-29).
 * - GSAP ilk çizimden sonra dinamik içe aktarılır; sökülürken bütün tween ve tetikleyiciler geri alınır (mm.revert()).
 *
 * Sıra (tek açılış anı): ürün penceresi yatık ve aşağıdan gelir → özet kartlarının sayıları sayar, grafik çizilir, donut dolar →
 * durum kartları sırayla yerine oturur. Kaydırmada: modül kutuları sırayla yükselir ve çizimleri tamamlanır; "Nasıl çalışır"
 * ilerleme çizgisi kaydırmayla dolar ve etkin adım öne çıkar; paket kartları yükselir.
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
      const q = <T extends Element = HTMLElement>(s: string) => gsap.utils.toArray<T>(s);

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        // ---- Hero açılışı (expo.out büyük sahne, power3.out girişler)
        const tl = gsap.timeline({ defaults: { ease: 'power3.out' }, delay: 0.15 });
        tl.from('.ky-hero .ky-win--main', { y: 90, rotateX: 14, scale: 0.94, transformPerspective: 1800, transformOrigin: '50% 100%', duration: 1.1, ease: 'expo.out' });
        // Özet kartı sayıları: gerçek değer sunucu çıktısında; burada 0'dan sayar
        for (const n of q('.ky-pm__n')) {
          const to = Number(n.dataset.to ?? n.textContent ?? 0);
          const box = { v: 0 };
          tl.to(box, { v: to, duration: 0.9, ease: 'power2.out', onUpdate: () => (n.textContent = String(Math.round(box.v))) }, 0.45);
        }
        tl.from('.ky-pm__kpis > li', { y: 14, scale: 0.96, duration: 0.45, stagger: 0.06 }, 0.4)
          .fromTo('.ky-pm__chart', { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: 1, ease: 'power2.out' }, 0.6)
          .from('.ky-pm__seg', { strokeDasharray: '0 100', duration: 0.9, ease: 'power2.out', stagger: 0.08 }, 0.7)
          .from('.ky-hero .ky-float', { y: 26, scale: 0.9, duration: 0.6, stagger: 0.12, ease: 'back.out(1.4)' }, 0.85)
          .from('.ky-hero .ky-phone', { y: 90, rotate: 5, duration: 0.9 }, 0.7);

        // Kaydırırken sahne derinliği: durum kartları ve telefon pencereden farklı hızda yükselir
        const hero = document.querySelector('.ky-hero');
        if (hero) {
          const st = { trigger: hero, start: 'top top', end: 'bottom top', scrub: 0.6 };
          gsap.to('.ky-hero .ky-float--a', { y: -60, ease: 'none', scrollTrigger: st });
          gsap.to('.ky-hero .ky-float--b', { y: -36, ease: 'none', scrollTrigger: st });
          gsap.to('.ky-hero .ky-float--c', { y: -80, ease: 'none', scrollTrigger: st });
          gsap.to('.ky-hero .ky-phone', { y: -50, ease: 'none', scrollTrigger: st });
        }

        // ---- Kutular, kartlar ve adımlar: ekrana girince sırayla yükselir (bir kez)
        const cards = q('.ky-mod, .ky-trio__card, .ky-plan, .ky-faq details, .ky-roles li');
        gsap.set(cards, { transformPerspective: 1200, transformOrigin: '50% 100%' });
        ScrollTrigger.batch(cards, {
          start: 'top 90%',
          once: true,
          onEnter: (batch) => gsap.from(batch, { y: 48, rotateX: 6, scale: 0.97, duration: 0.7, ease: 'power3.out', stagger: 0.08, overwrite: true }),
        });
        // Modül çizimleri: grafik çizilir, kanban kartı yerine kayar, görevler işaretlenir
        for (const svg of q('.ky-mv--chart svg, .ky-mv--match svg')) {
          gsap.fromTo(svg, { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: 1.1, ease: 'power2.out', scrollTrigger: { trigger: svg, start: 'top 85%', once: true } });
        }
        for (const card of q('.ky-mv__card--move')) {
          gsap.from(card, { x: -46, rotate: 0, duration: 0.9, ease: 'power3.inOut', scrollTrigger: { trigger: card, start: 'top 80%', once: true } });
        }

        // ---- Nasıl çalışır: geniş ekranda ilerleme çizgisi kaydırmayla dolar; etkin adım öne çıkar
        const how = document.querySelector('.ky-how');
        if (how) {
          gsap.fromTo('.ky-how__fill', { scaleY: 0 }, { scaleY: 1, ease: 'none', scrollTrigger: { trigger: how, start: 'top 70%', end: 'bottom 60%', scrub: 0.5 } });
          for (const step of q('.ky-how__step')) {
            ScrollTrigger.create({ trigger: step, start: 'top 65%', end: 'bottom 45%', onToggle: (s) => step.toggleAttribute('data-active', s.isActive) });
            gsap.from(step.querySelector('.ky-how__num'), { scale: 0.6, duration: 0.6, ease: 'back.out(2)', scrollTrigger: { trigger: step, start: 'top 75%', once: true } });
          }
        }
        return () => {
          for (const n of q('.ky-pm__n')) n.textContent = n.dataset.to ?? n.textContent;
          for (const s of q('.ky-how__step')) s.removeAttribute('data-active');
        };
      });

      // Fareyle ürün penceresi imleci hafifçe izler (yalnız ince işaretçi, geniş ekran)
      mm.add('(prefers-reduced-motion: no-preference) and (pointer: fine) and (min-width: 1080px)', () => {
        const stage = document.querySelector<HTMLElement>('.ky-hero .ky-stage');
        const win = document.querySelector<HTMLElement>('.ky-hero .ky-win--main');
        if (!stage || !win) return;
        gsap.set(win, { transformPerspective: 1800 });
        const rx = gsap.quickTo(win, 'rotationX', { duration: 0.8, ease: 'power3.out' });
        const ry = gsap.quickTo(win, 'rotationY', { duration: 0.8, ease: 'power3.out' });
        const move = (e: PointerEvent) => {
          const r = stage.getBoundingClientRect();
          ry(((e.clientX - r.left) / r.width - 0.5) * 5);
          rx(-((e.clientY - r.top) / r.height - 0.5) * 4);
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
