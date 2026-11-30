'use client';

import { useSyncExternalStore } from 'react';
import { PLATFORM_LEVEL_KEY, attrToLevel, levelToAttr, resolveMaxLevel, serializeLevel, type MotionLevel } from '@/lib/motion/level';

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
 * Konsol hareket seviyesi (0-3, WCAG 2.2.2). "Hareketi azalt" sistem tercihi 0'a sabitler; dar ekran / dokunmatik / az çekirdekte
 * en çok 2. Tercih ky:platform-motion anahtarında saklanır (karay ve ofis paneli tercihleri ayrıdır).
 */
export function PlatformMotionSelect() {
  const level = useSyncExternalStore(subscribe, readLevel, (): MotionLevel => 2);
  const max = useSyncExternalStore(noop, readMax, (): MotionLevel => 3);
  return (
    <div className="k-pop__sec">
      <span id="k-motion-label" className="k-mono">
        Hareket
      </span>
      <div role="group" aria-labelledby="k-motion-label" className="k-seg">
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
                localStorage.setItem(PLATFORM_LEVEL_KEY, serializeLevel(l));
              } catch {
                /* depolama kapalı */
              }
            }}
          >
            {l}
          </button>
        ))}
      </div>
      <p className="k-hint">{HINTS[level]}</p>
    </div>
  );
}
