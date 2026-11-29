'use client';

import { useSyncExternalStore } from 'react';
import { ADMIN_LEVEL_KEY, attrToLevel, levelToAttr, resolveMaxLevel, serializeLevel, type MotionLevel } from '@/lib/motion/level';

const LEVELS: MotionLevel[] = [0, 1, 2, 3];
const HINTS: Record<MotionLevel, string> = {
  0: 'Hareket yok',
  1: 'Yalnızca geçişler',
  2: 'Giriş ve çizim hareketleri',
  3: 'İmleç etkileri (yalnızca ince imleçli cihazlarda)',
};

function subscribe(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
  return () => mo.disconnect();
}
const readLevel = (): MotionLevel => attrToLevel(document.documentElement.getAttribute('data-motion'));
const readMax = (): MotionLevel =>
  resolveMaxLevel({
    reduce: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    width: window.innerWidth,
    cores: navigator.hardwareConcurrency || 8,
    finePointer: window.matchMedia('(hover: hover) and (pointer: fine)').matches,
  });
const noop = () => () => {};

/**
 * Panel hareket seviyesi (0-3, WCAG 2.2.2): 0 tüm animasyon ve geçişleri kapatır. "Hareketi azalt" sistem tercihi 0'a
 * sabitler; dar ekran / dokunmatik / az çekirdekte en çok 2. Tercih ky:admin-motion anahtarında (karay'dan ayrı) saklanır.
 */
export function MotionSelect() {
  const level = useSyncExternalStore(subscribe, readLevel, (): MotionLevel => 2);
  const max = useSyncExternalStore(noop, readMax, (): MotionLevel => 3);
  return (
    <div className="flex items-center justify-between gap-2">
      <span id="pn-motion-label" className="pn-side-title">
        Hareket
      </span>
      <div role="group" aria-labelledby="pn-motion-label" className="pn-seg">
        {LEVELS.map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={level === l}
            aria-label={`Hareket seviyesi ${l}`}
            title={HINTS[l]}
            disabled={l > max}
            onClick={() => {
              document.documentElement.setAttribute('data-motion', levelToAttr(l));
              try {
                localStorage.setItem(ADMIN_LEVEL_KEY, serializeLevel(l));
              } catch {
                /* depolama kapalı */
              }
            }}
          >
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}
