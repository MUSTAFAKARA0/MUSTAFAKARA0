'use client';

import { useEffect } from 'react';
import { currentLevel } from '@/components/karay/motion-state';
import { pointerEffectsOn } from '@/lib/motion/level';

/**
 * Seviye 3 etkileri (yalnızca ince imleçli cihaz): hero'da imleçle kayan gün ışığı ve katman derinliği, manyetik düğme.
 * Görsel süstür; hiçbir işlev buna bağlı değildir. Seviye 3'ten düşünce tüm satır içi dönüşümler temizlenir. Dinleyiciler rAF ile
 * kısıtlıdır; seviye < 3 iken hiçbir iş yapılmaz.
 */
export function LevelEffects() {
  useEffect(() => {
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
    const on = () => pointerEffectsOn(currentLevel(), fine.matches);
    const cleanups: (() => void)[] = [];
    const reset = () => {
      document.querySelectorAll<HTMLElement>('[data-depth],[data-magnetic]').forEach((e) => (e.style.transform = ''));
    };

    for (const hero of document.querySelectorAll<HTMLElement>('[data-spot]')) {
      let frame = 0;
      const layers = [...hero.querySelectorAll<HTMLElement>('[data-depth]')];
      const move = (e: PointerEvent) => {
        if (!on() || frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          const r = hero.getBoundingClientRect();
          const x = (e.clientX - r.left) / r.width;
          const y = (e.clientY - r.top) / r.height;
          hero.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
          hero.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
          for (const l of layers) {
            const d = Number(l.dataset.depth);
            l.style.transform = `translate3d(${((x - 0.5) * d).toFixed(1)}px, ${((y - 0.5) * d).toFixed(1)}px, 0)`;
          }
        });
      };
      const leave = () => layers.forEach((l) => (l.style.transform = ''));
      hero.addEventListener('pointermove', move);
      hero.addEventListener('pointerleave', leave);
      cleanups.push(() => {
        hero.removeEventListener('pointermove', move);
        hero.removeEventListener('pointerleave', leave);
        cancelAnimationFrame(frame);
      });
    }

    for (const el of document.querySelectorAll<HTMLElement>('[data-magnetic]')) {
      const move = (e: PointerEvent) => {
        if (!on()) return;
        const r = el.getBoundingClientRect();
        el.style.transform = `translate(${((e.clientX - r.left - r.width / 2) * 0.16).toFixed(1)}px, ${((e.clientY - r.top - r.height / 2) * 0.22).toFixed(1)}px)`;
      };
      const leave = () => (el.style.transform = '');
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerleave', leave);
      cleanups.push(() => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerleave', leave);
      });
    }

    const mo = new MutationObserver(() => {
      if (!on()) reset();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
    return () => {
      mo.disconnect();
      cleanups.forEach((c) => c());
      reset();
    };
  }, []);
  return null;
}
