'use client';

import { useRef, type ReactNode } from 'react';
import { useMotion } from '@/lib/motion/gsap';
import { MOTION, seconds, staggerDelay } from '@/lib/motion/tokens';

/**
 * Giriş ekranı dekoratif paneli için tek seferlik açılış sahnesi (APEX + SIGNATURE, 2027). Yalnız aria-hidden panelin
 * içinde çalışır: form ve başlık hiç beklemez (alanlar anında etkileşime açık). Plan çizgileri (`data-au-draw`, pathLength=1)
 * çizilir, panel öğeleri (`data-au-tile`) sırayla yerine oturur. Yalnız transform ve SVG çizgisi; metin saydamlaşmaz.
 * "Hareketi azalt"ta ve data-motion="off" iken hiçbir şey kurulmaz (useMotion); sunucu çıktısı son halidir.
 */
export function AuthScene({ className, children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useMotion(ref, ({ gsap, root }) => {
    const lines = Array.from(root.querySelectorAll<SVGPathElement>('[data-au-draw]'));
    const tiles = Array.from(root.querySelectorAll<HTMLElement>('[data-au-tile]'));
    if (lines.length) {
      gsap.fromTo(
        lines,
        { strokeDasharray: 1, strokeDashoffset: 1 },
        { strokeDashoffset: 0, duration: seconds('scene') * 1.4, ease: MOTION.gsapEase.scene, stagger: 0.09, clearProps: 'strokeDasharray,strokeDashoffset' },
      );
    }
    if (tiles.length) {
      gsap.from(tiles, { y: MOTION.distance.ui * 1.5, duration: seconds('enter'), ease: MOTION.gsapEase.out, delay: 0.12, stagger: (i: number) => staggerDelay(i, 'ui'), clearProps: 'transform' });
    }
  });
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
