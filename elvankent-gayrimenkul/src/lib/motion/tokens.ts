/**
 * Hareket değerleri (APEX + SIGNATURE, 2027): süre, eğri, sıralı giriş adımı, giriş kayması. Saf sabitler (DOM/React bilmez);
 * hem CSS belirteçleri (src/platform/branding/design-tokens.ts → --ks-dur-*, --ks-ease-*) hem GSAP (src/lib/motion/gsap.ts)
 * buradan okur. CSS değerleri mevcut `--dur-1..4` / `--ease-*` (globals.css) ile AYNIDIR: ikinci bir hareket sistemi
 * açılmaz (animate skili: "extend the codebase's tokens, don't fork them"); eşitliği birim testi doğrular.
 *
 *   press  140 ms  basma/hover geri bildirimi
 *   swap   260 ms  aç/kapa, sekme, açılır
 *   enter  520 ms  içeriğin girişi (kart, satır)
 *   scene 1100 ms  sahne/çizim (yalnız tanıtım ve ilk açılış anları)
 */
export const MOTION = {
  duration: { press: 140, swap: 260, enter: 520, scene: 1100 },
  /** CSS eğrileri */
  ease: {
    out: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
    inOut: 'cubic-bezier(0.65, 0, 0.35, 1)',
    spring: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
  },
  /** Aynı karakterin GSAP adları */
  gsapEase: { out: 'power3.out', inOut: 'power2.inOut', scene: 'expo.out', spring: 'back.out(1.4)', linear: 'none' },
  /** Sıralı giriş adımı (sn): ürün arayüzü 30-80 ms (toplam ≤ 300 ms), tanıtım 100-150 ms (choreograph skili) */
  stagger: { ui: 0.05, marketing: 0.11 },
  /** Giriş kayması (px): ürün arayüzünde küçük, tanıtımda belirgin */
  distance: { ui: 14, marketing: 44 },
  /** ScrollTrigger başlangıcı: öğenin üstü görünüm yüksekliğinin %88'ine gelince */
  scrollStart: 'top 88%',
} as const;

export type MotionTone = keyof typeof MOTION.stagger;

/** Hareket yalnız bu ortam sorgusu tutarken kurulur ("hareketi azalt" varken GSAP hiç çalışmaz) */
export const MOTION_OK_QUERY = '(prefers-reduced-motion: no-preference)';

/** GSAP süresi (sn) */
export const seconds = (key: keyof typeof MOTION.duration): number => MOTION.duration[key] / 1000;

/**
 * Sıralı girişte toplam gecikme sınırı: uzun listede yalnız ilk öğeler sıraya girer, kalanı son adımla birlikte gelir
 * ("item 20 never waits 20× the delay"). Dönen değer öğenin gecikmesidir (sn).
 */
export function staggerDelay(index: number, tone: MotionTone = 'ui'): number {
  const step = MOTION.stagger[tone];
  const maxSteps = tone === 'ui' ? 6 : 8;
  return +(Math.min(Math.max(0, index), maxSteps) * step).toFixed(3);
}

/** Sayaç: 0 → hedef arası tamsayı değer (ilerleme 0..1); hedef tamsayı değilse ondalık basamağı korunur */
export function countValue(target: number, progress: number, decimals = 0): number {
  if (!Number.isFinite(target)) return 0;
  const p = Math.min(1, Math.max(0, progress));
  const f = 10 ** decimals;
  return p >= 1 ? target : Math.round(target * p * f) / f;
}
