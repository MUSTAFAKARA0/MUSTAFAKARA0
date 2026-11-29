import { LEVEL_KEY, attrToLevel, levelToAttr, parseStored, resolveLevel, resolveMaxLevel, serializeLevel, type MotionEnv, type MotionLevel } from '@/lib/motion/level';

/**
 * Hareket seviyesinin (0-3) tek kaynağı: localStorage (ky:motion) + bellek yedeği. Depolama kapalı ya da hata verirse tercih
 * yalnızca bu oturumda bellekte tutulur; okuyan herkes aynı değeri görür. Seviye mantığı src/lib/motion/level.ts'te (saf).
 * data-motion özniteliği hem <html> (kaydırma davranışı) hem .karay-site (animasyonlar) üzerinde durur; seviye 0 "off" yazılır.
 */
export const MOTION_EVENT = 'ky:motion-change';

let memory: MotionLevel | null = null;

export function readEnv(): MotionEnv {
  return {
    reduce: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    width: window.innerWidth,
    cores: navigator.hardwareConcurrency || 8,
    finePointer: window.matchMedia('(hover: hover) and (pointer: fine)').matches,
  };
}

function readStored(): MotionLevel | null {
  if (memory !== null) return memory;
  try {
    return parseStored(localStorage.getItem(LEVEL_KEY));
  } catch {
    return null;
  }
}

/** Anlık görüntü: "etkin seviye:tavan:azalt" (kararlı dizge, useSyncExternalStore için) */
export function readSnapshot(): string {
  const env = readEnv();
  return `${resolveLevel(readStored(), env)}:${resolveMaxLevel(env)}:${env.reduce ? 1 : 0}`;
}

export function parseSnapshot(snap: string): { level: MotionLevel; max: MotionLevel; reduced: boolean } {
  const [l, m, r] = snap.split(':');
  return { level: Number(l) as MotionLevel, max: Number(m) as MotionLevel, reduced: r === '1' };
}

/** Sunucu çıktısı ve ilk hidratasyon: varsayılan seviye 2, tavan 3 (istemci hemen gerçek değeri okur) */
export const SERVER_SNAPSHOT = '2:3:0';

export function applyLevel(level: MotionLevel) {
  const attr = levelToAttr(level);
  for (const el of [document.documentElement, document.querySelector('.karay-site')]) {
    if (el && el.getAttribute('data-motion') !== attr) el.setAttribute('data-motion', attr);
  }
}

export function currentLevel(): MotionLevel {
  return attrToLevel(document.documentElement.getAttribute('data-motion'));
}

export function writeLevel(level: MotionLevel) {
  memory = level;
  try {
    localStorage.setItem(LEVEL_KEY, serializeLevel(level));
  } catch {
    /* depolama yok: bellek yedeği yeterli */
  }
  applyLevel(resolveLevel(level, readEnv()));
  window.dispatchEvent(new Event(MOTION_EVENT));
}

export function subscribeMotion(cb: () => void) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  window.addEventListener(MOTION_EVENT, cb);
  window.addEventListener('resize', cb);
  reduce.addEventListener('change', cb);
  return () => {
    window.removeEventListener(MOTION_EVENT, cb);
    window.removeEventListener('resize', cb);
    reduce.removeEventListener('change', cb);
  };
}
