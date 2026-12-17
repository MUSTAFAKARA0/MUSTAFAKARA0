'use client';

import { useRef } from 'react';
import { sameKarayPage } from '@/components/karay/anchor-path';
import { useMotion } from '@/lib/motion/gsap';
import { MOTION } from '@/lib/motion/tokens';

/**
 * Sayfa içi bağlantılar (menü, "Bilgi al", "Paketler"…) hedef bölüme GSAP ile kayar. Sayfanın kendi kaydırması anlıktır
 * (karay.css: scroll-behavior: auto); böylece kaydırmaya bağlı tetikleyiciler programlı kaydırmada da doğru çalışır ve
 * "hareketi azalt"ta bağlantı tarayıcının olağan anlık atlamasıyla açılır (bu bileşen hiçbir şey kurmaz).
 * Erişilebilirlik: kayma bitince adres çubuğundaki # güncellenir ve odak hedef bölüme taşınır (klavyeyle devam edilebilir).
 * Yalnız aynı sayfadaki, var olan hedefler; başka sayfaya giden bağlantıya dokunulmaz. `/karay#x` ve ayrılmış alan adındaki
 * `/#x` aynı sayfadır (anchor-path.ts); kayma sonunda adres çubuğuna yalnız parça (#x) yazılır, yol değişmez.
 */
export function AnchorGlide() {
  const ref = useRef<HTMLSpanElement>(null);
  useMotion(ref, ({ gsap }) => {
    let active: gsap.core.Tween | null = null;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href*="#"]') as HTMLAnchorElement | null;
      if (!a || a.target) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || !sameKarayPage(url.pathname, location.pathname) || !url.hash) return;
      const target = document.getElementById(decodeURIComponent(url.hash.slice(1)));
      if (!target) return;
      e.preventDefault();
      const pad = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      const to = Math.max(0, Math.min(target.getBoundingClientRect().top + window.scrollY - pad, document.documentElement.scrollHeight - window.innerHeight));
      const box = { y: window.scrollY };
      const distance = Math.abs(to - box.y);
      active?.kill();
      active = gsap.to(box, {
        y: to,
        duration: Math.min(1.1, 0.45 + distance / 4000),
        ease: MOTION.gsapEase.inOut,
        onUpdate: () => window.scrollTo(0, box.y),
        onComplete: () => {
          history.pushState(null, '', url.hash);
          // Görünmez çapa (#bilgi, #demo) yerine bölümün kendisi odak alır
          const focusEl = target.getClientRects().length && target.offsetHeight > 1 ? target : (target.closest('section') ?? target);
          if (!focusEl.hasAttribute('tabindex')) focusEl.setAttribute('tabindex', '-1');
          focusEl.focus({ preventScroll: true });
        },
      });
    };
    // Kullanıcı tekerlek/dokunma ile araya girerse kayma durur
    const stop = () => active?.kill();
    document.addEventListener('click', onClick);
    window.addEventListener('wheel', stop, { passive: true });
    window.addEventListener('touchstart', stop, { passive: true });
    return () => {
      active?.kill();
      document.removeEventListener('click', onClick);
      window.removeEventListener('wheel', stop);
      window.removeEventListener('touchstart', stop);
    };
  });
  return <span ref={ref} hidden />;
}
