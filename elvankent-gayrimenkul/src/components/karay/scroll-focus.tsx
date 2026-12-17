'use client';

import { useEffect, useRef } from 'react';

/**
 * Yatay kaydırılan bölgeyi (galeri telefonda, paket tablosu dar ekranda) yalnız GERÇEKTEN kaydırılabilirken klavye odağına
 * açar (tabindex=0; WCAG 2.1.1). Kaydırma yokken işlevsiz bir sekme durağı bırakmaz (PR #85 D-5). Görünmez yardımcıdır:
 * bulunduğu öğenin ebeveynini yönetir.
 */
export function ScrollFocus() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const box = ref.current?.parentElement;
    if (!box) return;
    const sync = () => {
      if (box.scrollWidth - box.clientWidth > 1) box.setAttribute('tabindex', '0');
      else box.removeAttribute('tabindex');
    };
    sync();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(sync);
    ro?.observe(box);
    window.addEventListener('resize', sync);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', sync);
    };
  }, []);
  return <span ref={ref} hidden />;
}
