'use client';

import { useEffect, useState } from 'react';
import { currentLevel } from '@/components/karay/motion-state';

const scroller = () => document.querySelector<HTMLElement>('.ky-marquee');
const cards = (box: HTMLElement) => [...box.querySelectorAll<HTMLElement>('.ky-track > li:not(.ky-copy)')];
/** Kartın şerit içindeki yatay konumu (kaydırmadan bağımsız: ilk karta göre fark) */
const positions = (list: HTMLElement[]) => list.map((c) => c.offsetLeft - list[0].offsetLeft);
const nearest = (box: HTMLElement) => {
  const pos = positions(cards(box));
  let best = 0;
  pos.forEach((p, i) => {
    if (Math.abs(p - box.scrollLeft) < Math.abs(pos[best] - box.scrollLeft)) best = i;
  });
  return best;
};

/**
 * Tasarım şeridi denetimleri. Şerit hareket etmiyorsa (hareket seviyesi < 2, "hareketi azalt" ya da dokunmatik cihaz) yatay
 * kaydırılan bir galeridir: sayaç, önceki/sonraki düğmeleri ve klavye (ok tuşları) burada çalışır. Kendiliğinden akarken
 * (seviye >= 2 + fare) bu denetimler gizlenir ve yerine "Şeridi duraklat" düğmesi görünür (karay.css). WCAG 2.2.2.
 */
export function GalleryControls({ names }: { names: readonly string[] }) {
  const [index, setIndex] = useState(0);

  const step = (d: number) => {
    const box = scroller();
    if (!box) return;
    const pos = positions(cards(box));
    const i = Math.max(0, Math.min(pos.length - 1, nearest(box) + d));
    box.scrollTo({ left: pos[i], behavior: currentLevel() > 0 ? 'smooth' : 'auto' });
  };

  useEffect(() => {
    const box = scroller();
    if (!box) return;
    let t = 0;
    const onScroll = () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => setIndex(nearest(box)), 80);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      step(e.key === 'ArrowRight' ? 1 : -1);
    };
    box.addEventListener('scroll', onScroll, { passive: true });
    box.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      box.removeEventListener('scroll', onScroll);
      box.removeEventListener('keydown', onKey);
    };
  }, []);

  return (
    <div className="ky-gal__nav">
      <p className="ky-mono" aria-live="polite">
        Aile {index + 1}/{names.length} · <span lang="en">{names[index]}</span>
      </p>
      <span className="ky-ctl">
        <button type="button" className="ky-ib ky-ib--l" aria-label="Önceki aile" onClick={() => step(-1)}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M12 4l-6 6 6 6" />
          </svg>
        </button>
        <button type="button" className="ky-ib ky-ib--l" aria-label="Sonraki aile" onClick={() => step(1)}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M8 4l6 6-6 6" />
          </svg>
        </button>
      </span>
    </div>
  );
}
