'use client';

import { useRef, type ReactNode } from 'react';
import { useMotion } from '@/lib/motion/gsap';
import { MOTION, seconds } from '@/lib/motion/tokens';

/**
 * Hero sahnesi (APEX + SIGNATURE): sayfanın TEK büyük açılış anı. Sunucu çıktısı son halindedir; hareket yalnız istemcide ve
 * "hareketi azalt" yokken kurulur (useMotion → gsap.matchMedia). Choreograph skili: lider başlık (en çok yol alır), destek
 * metin ve düğmeler (daha az), ürün penceresi (ikinci lider), yüzen kartlar ve grafik çubukları (destek, kısa adımlarla).
 * Yalnız transform / SVG çizimi: metin hiçbir anda saydamlaşmaz (KARAY-28); bitince satır içi stiller temizlenir.
 * İnce imleçte pencere imlece doğru hafifçe eğilir (gsap.quickTo); imleç ayrılınca düzleşir.
 *
 * Ön-durum: [data-hero] parçaları hidratasyondan önce CSS ile birkaç piksel aşağıdadır (karay.css §18, yalnız <html data-motion>
 * hareketliyken); sahne başlarken data-hero-run yazılır ve ön-durum devreden çıkar. JavaScript çalışmazsa içerik tam görünür kalır.
 */
export function HeroScene({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useMotion(ref, ({ gsap, root }) => {
    const q = <T extends Element = HTMLElement>(sel: string) => Array.from(root.querySelectorAll<T>(sel));
    const step = MOTION.stagger.marketing;
    const scene = seconds('scene');
    // Sahne başladı: CSS ön-durumu (karay.css §18) devreden çıkar; başlangıç değerlerini artık GSAP yazar
    root.setAttribute('data-hero-run', '');
    const done = () => root.setAttribute('data-hero-done', '');
    const tl = gsap.timeline({ defaults: { ease: MOTION.gsapEase.scene, clearProps: 'transform' }, onComplete: done });

    // Lider: başlık satırları; destek: etiket, açıklama, düğmeler
    // Başlangıç kayması CSS ön-durumuyla aynı (PRE_Y): hidratasyonda sıçrama olmaz; lider satırlar ayrıca hafif döner
    const PRE_Y = 24;
    tl.fromTo(q('[data-hero="kicker"]'), { y: PRE_Y }, { y: 0, duration: scene * 0.8 }, 0)
      .fromTo(q('[data-hero="line"]'), { y: PRE_Y, rotate: 1.5 }, { y: 0, rotate: 0, duration: scene, stagger: step }, 0.05)
      .fromTo(q('[data-hero="support"]'), { y: PRE_Y }, { y: 0, duration: scene * 0.8, stagger: step * 0.8 }, 0.3);

    // Plan çizgileri kendini çizer (dekor, SVG)
    const paths = q<SVGGeometryElement>('[data-hero="draw"] :is(path, line, rect, circle)');
    for (const p of paths) {
      const len = typeof p.getTotalLength === 'function' ? p.getTotalLength() : 0;
      if (!len) continue;
      tl.fromTo(p, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: scene * 1.6, ease: MOTION.gsapEase.inOut, clearProps: 'strokeDasharray,strokeDashoffset' }, 0.1);
    }

    // İkinci lider: ürün penceresi; destek: KPI kartları, çubuklar, liste, yüzen kartlar
    tl.fromTo(q('[data-hero="window"]'), { y: 70, rotateX: 9, scale: 0.97, transformPerspective: 1400, transformOrigin: '50% 100%' }, { y: 0, rotateX: 0, scale: 1, duration: scene * 1.1 }, 0.18)
      .fromTo(q('[data-hero="kpi"]'), { y: 18 }, { y: 0, duration: seconds('enter'), stagger: 0.06 }, 0.5)
      .fromTo(q('[data-hero="bar"]'), { scaleY: 0, transformOrigin: '50% 100%' }, { scaleY: 1, duration: seconds('enter') * 1.4, stagger: 0.045, ease: MOTION.gsapEase.out }, 0.62)
      .fromTo(q('[data-hero="row"]'), { x: -16 }, { x: 0, duration: seconds('enter'), stagger: 0.07 }, 0.7)
      .fromTo(q('[data-hero="float"]'), { y: 36, scale: 0.94 }, { y: 0, scale: 1, duration: scene * 0.9, stagger: step * 1.2, ease: MOTION.gsapEase.spring }, 0.8);

    // Eşleşme noktası iki kez "atar": dikkati yeni bildirime çeker (sonlu; 5 sn altında)
    const ping = q('[data-hero="ping"]');
    if (ping.length) {
      tl.fromTo(ping, { scale: 1 }, { scale: 1.6, duration: 0.32, ease: 'power1.out', yoyo: true, repeat: 3 }, '>-0.2');
      // yoyo'lu tween'in son turu geri oynar: clearProps orada uygulanmaz, satır içi iz açıkça temizlenir
      tl.set(ping, { clearProps: 'transform' });
    }

    // İmleç eğimi: yalnız ince imleçte; pencere imlece doğru en çok ~4 derece döner
    const tilt = root.querySelector<HTMLElement>('[data-hero="tilt"]');
    const reset = () => {
      root.removeAttribute('data-hero-run');
      root.removeAttribute('data-hero-done');
    };
    if (!tilt || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return reset;
    gsap.set(tilt, { transformPerspective: 1600 });
    const rx = gsap.quickTo(tilt, 'rotationX', { duration: 0.6, ease: 'power3.out' });
    const ry = gsap.quickTo(tilt, 'rotationY', { duration: 0.6, ease: 'power3.out' });
    const onMove = (e: PointerEvent) => {
      const r = tilt.getBoundingClientRect();
      const nx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
      const ny = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
      ry(nx * 4);
      rx(-ny * 3);
    };
    const onLeave = () => {
      rx(0);
      ry(0);
    };
    tilt.addEventListener('pointermove', onMove);
    tilt.addEventListener('pointerleave', onLeave);
    return () => {
      tilt.removeEventListener('pointermove', onMove);
      tilt.removeEventListener('pointerleave', onLeave);
      reset();
    };
  });
  return (
    <div ref={ref} className="ky-hero__scene">
      {children}
    </div>
  );
}
