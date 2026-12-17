import { attrToLevel, levelToAttr, resolveLevel, resolveMaxLevel, type MotionEnv, type MotionLevel } from '@/lib/motion/level';

/**
 * Hareket seviyesinin (0-3) istemci tarafı: seviye yalnızca cihazdan ve "hareketi azalt" ayarından türer (seçici 16.12.2026'da
 * kaldırıldı; saklanan tercih okunmaz). Seviye mantığı src/lib/motion/level.ts'te (saf). data-motion özniteliği hem <html>
 * (kaydırma davranışı) hem .karay-site (animasyonlar) üzerinde durur; seviye 0 "off" yazılır. İlk değeri açılış betiği yazar;
 * ekran genişliği ya da "hareketi azalt" ayarı sonradan değişirse dinleyici özniteliği günceller.
 */
export function readEnv(): MotionEnv {
  return {
    reduce: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    width: window.innerWidth,
    cores: navigator.hardwareConcurrency || 8,
    finePointer: window.matchMedia('(hover: hover) and (pointer: fine)').matches,
  };
}

/** Anlık görüntü: "etkin seviye:tavan:azalt" (kararlı dizge, useSyncExternalStore için) */
export function readSnapshot(): string {
  const env = readEnv();
  return `${resolveLevel(env)}:${resolveMaxLevel(env)}:${env.reduce ? 1 : 0}`;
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

/** Ekran ya da "hareketi azalt" değişince özniteliği günceller ve aboneye haber verir */
export function subscribeMotion(cb: () => void) {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const onChange = () => {
    applyLevel(resolveLevel(readEnv()));
    cb();
  };
  window.addEventListener('resize', onChange);
  reduce.addEventListener('change', onChange);
  return () => {
    window.removeEventListener('resize', onChange);
    reduce.removeEventListener('change', onChange);
  };
}
