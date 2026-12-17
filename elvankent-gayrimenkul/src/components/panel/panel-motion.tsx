'use client';

import { useRef } from 'react';
import { gsap } from 'gsap';
import { useGSAP } from '@gsap/react';

gsap.registerPlugin(useGSAP);

/**
 * Genel bakış sayfasının açılış hareketi (APEX, 17.12.2026):
 * 1) KPI kartları sırayla yükselerek gelir, 2) KPI sayıları 0'dan gerçek değere sayar,
 * 3) grafik ve liste bölümleri kısa bir gecikmeyle sırayla gelir.
 * Yalnız ilk açılışta çalışır; sayfa terk edilince useGSAP bağlamı temizlenir.
 * Sistem "hareketi azalt" diyorsa hiçbir şey hareket etmez: içerik sunucudan son hâliyle gelir ve öyle kalır.
 */
export function PanelMotion() {
  const ref = useRef<HTMLSpanElement>(null);
  useGSAP(
    () => {
      const root = ref.current?.parentElement;
      if (!root) return;
      const mm = gsap.matchMedia();
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const finals = new Map<HTMLElement, string | null>();
        const cards = root.querySelectorAll('[data-hero-kpis] > *');
        if (cards.length) {
          gsap.from(cards, { y: 18, opacity: 0, duration: 0.45, ease: 'power3.out', stagger: 0.07, clearProps: 'transform,opacity' });
        }
        root.querySelectorAll<HTMLElement>('[data-count]').forEach((el) => {
          const to = Number(el.dataset.count);
          if (!Number.isFinite(to) || to <= 0) return;
          const prefix = el.dataset.countPrefix ?? '';
          finals.set(el, el.textContent);
          const o = { v: 0 };
          el.textContent = `${prefix}0`;
          gsap.to(o, {
            v: to,
            duration: 0.9,
            delay: 0.12,
            ease: 'power2.out',
            onUpdate: () => {
              el.textContent = `${prefix}${Math.round(o.v).toLocaleString('tr-TR')}`;
            },
            onComplete: () => {
              el.textContent = finals.get(el) ?? el.textContent;
            },
          });
        });
        const sections = root.querySelectorAll('[data-overview-section]');
        if (sections.length) {
          gsap.from(sections, { y: 22, opacity: 0, duration: 0.6, ease: 'power3.out', stagger: 0.06, delay: 0.18, clearProps: 'transform,opacity' });
        }
        // Kesintide (sayfadan çıkış, tercih değişimi) sayılar son değerine döner
        return () => finals.forEach((text, el) => (el.textContent = text));
      });
      return () => mm.revert();
    },
    { scope: ref },
  );
  return <span ref={ref} hidden aria-hidden />;
}
