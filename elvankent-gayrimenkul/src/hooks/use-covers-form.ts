'use client';

import { useEffect, useState, type RefObject } from 'react';

/** Yazı yazılan ya da seçim yapılan alan (işaret kutusu ve düğme değil) */
const FIELD = 'textarea, select, input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="range"])';
const SEARCH_BUTTON = 'form[role="search"] button[type="submit"]';

/**
 * Köşede sabit duran öğe, arama düğmesini ya da odaktaki form alanını örtüyor mu? Çağıran öğeyi `invisible` yapar: yeri
 * korunduğu için ölçüm sürer, alan açılınca geri gelir. `key` değişince (sayfa, öğenin görünmesi) yeniden ölçülür.
 */
export function useCoversForm(ref: RefObject<HTMLElement | null>, key: string): boolean {
  const [covers, setCovers] = useState(false);
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const own = ref.current;
      const box = own?.getBoundingClientRect();
      if (!own || !box) return setCovers(false);
      const focused = document.activeElement;
      const targets = [...document.querySelectorAll(SEARCH_BUTTON), ...(focused?.matches(FIELD) ? [focused] : [])];
      setCovers(
        targets.some((t) => {
          const r = t.getBoundingClientRect();
          return !own.contains(t) && r.width > 0 && r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top;
        }),
      );
    };
    const schedule = () => {
      frame ||= requestAnimationFrame(measure);
    };
    schedule();
    const sizes = new ResizeObserver(schedule);
    sizes.observe(document.body);
    window.addEventListener('scroll', schedule, { passive: true, capture: true });
    window.addEventListener('resize', schedule);
    document.addEventListener('focusin', schedule);
    document.addEventListener('focusout', schedule);
    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      window.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('resize', schedule);
      document.removeEventListener('focusin', schedule);
      document.removeEventListener('focusout', schedule);
    };
  }, [ref, key]);
  return covers;
}
