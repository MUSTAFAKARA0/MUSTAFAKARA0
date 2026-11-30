/**
 * Hareket seviyesi çekirdeği (D "Gün Işığı" hareket motoru, saf mantık: React ve DOM bilmez).
 *
 *   0  hareket yok: tüm metin ve son durum görünür (data-motion="off")
 *   1  yalnızca geçişler (hover, odak, aç/kapa)
 *   2  kaydırmayla giriş, plan çizimi, sayaç, hero yeniden giydirme
 *   3  imleç ışığı / derinlik, manyetik düğme (yalnızca ince imleçli cihaz)
 *
 * Tavan: "hareketi azalt" -> 0; dar ekran (< MOBILE_MAX) ya da <= LOW_CORES çekirdek ya da dokunmatik -> en çok 2.
 * Depolama anahtarı yüzeye özgüdür (karay: ky:motion): bir yüzeydeki tercih diğerini etkilemez.
 */
export type MotionLevel = 0 | 1 | 2 | 3;

export const LEVEL_KEY = 'ky:motion';
/** Ofis paneli (admin) kendi anahtarını kullanır: karay tercihi panele, panel tercihi karay'a geçmez */
export const ADMIN_LEVEL_KEY = 'ky:admin-motion';
/** KARAYS platform konsolu da kendi anahtarını kullanır (ky:platform-motion): diğer yüzeylerin tercihi etkilenmez */
export const PLATFORM_LEVEL_KEY = 'ky:platform-motion';
export const MOBILE_MAX = 768;
export const LOW_CORES = 4;
export const DEFAULT_LEVEL: MotionLevel = 2;

export type MotionEnv = { reduce: boolean; width: number; cores: number; finePointer: boolean };

/** Herhangi bir sayıyı 0..3 tamsayı aralığına sıkıştırır (NaN -> 0) */
export function clamp(n: number): MotionLevel {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(3, Math.trunc(n))) as MotionLevel;
}

/** Saklanan değeri okur: 'off' ve '0'..'3' geçerlidir; bilinmeyen/eski ('on') değerler null (varsayılan) */
export function parseStored(raw: string | null | undefined): MotionLevel | null {
  if (raw === 'off') return 0;
  if (raw === '0' || raw === '1' || raw === '2' || raw === '3') return Number(raw) as MotionLevel;
  return null;
}

/** Saklanacak değer: 0 eski anahtarla uyumlu 'off' olarak yazılır */
export function serializeLevel(level: MotionLevel): string {
  return level === 0 ? 'off' : String(level);
}

export function resolveMaxLevel(env: MotionEnv): MotionLevel {
  if (env.reduce) return 0;
  if (env.width < MOBILE_MAX || env.cores <= LOW_CORES || !env.finePointer) return 2;
  return 3;
}

/** Etkin seviye = saklanan (yoksa varsayılan), tavanla sınırlı */
export function resolveLevel(stored: MotionLevel | null, env: MotionEnv): MotionLevel {
  return Math.min(stored ?? DEFAULT_LEVEL, resolveMaxLevel(env)) as MotionLevel;
}

/** data-motion özniteliği: seviye 0 "off" (eski durdurma anahtarıyla uyumlu), diğerleri sayı */
export function levelToAttr(level: MotionLevel): 'off' | '1' | '2' | '3' {
  return level === 0 ? 'off' : (String(level) as '1' | '2' | '3');
}

export function attrToLevel(attr: string | null | undefined): MotionLevel {
  if (attr === '1' || attr === '2' || attr === '3') return Number(attr) as MotionLevel;
  return attr === 'off' ? 0 : DEFAULT_LEVEL;
}

/** Seviye 3 etkileri (imleç ışığı, manyetik düğme) yalnızca seviye 3 + ince imleçle çalışır */
export function pointerEffectsOn(level: MotionLevel, finePointer: boolean): boolean {
  return level === 3 && finePointer;
}

/**
 * Sayfa açılırken hidratasyondan ÖNCE çalışan satır içi betik (CSP script-src 'unsafe-inline' izin verir): seçilen seviye
 * <html> ve .karay-site üzerine yazılır; hareket bir an bile yanlış seviyede oynamaz. Mantık resolveLevel ile aynıdır
 * (birim testi betiği ve işlevi aynı girdilerle karşılaştırır).
 */
export function motionBootScript(key: string = LEVEL_KEY): string {
  return `try{var d=document.documentElement,w=window,s=null,r=w.matchMedia('(prefers-reduced-motion: reduce)').matches,f=w.matchMedia('(hover: hover) and (pointer: fine)').matches;try{s=localStorage.getItem('${key}')}catch(e){}var l=s==='off'?0:(s==='0'||s==='1'||s==='2'||s==='3')?+s:${DEFAULT_LEVEL},m=r?0:(w.innerWidth<${MOBILE_MAX}||(navigator.hardwareConcurrency||8)<=${LOW_CORES}||!f)?2:3;if(l>m)l=m;var a=l===0?'off':''+l;d.setAttribute('data-motion',a);var k=document.querySelector('.karay-site');if(k)k.setAttribute('data-motion',a)}catch(e){}`;
}

export const MOTION_BOOT_SCRIPT = motionBootScript();
