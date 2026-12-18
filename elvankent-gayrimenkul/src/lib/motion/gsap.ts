'use client';

import { type RefObject } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import { MOTION, MOTION_OK_QUERY, seconds } from '@/lib/motion/tokens';

/**
 * KARAYS ortak hareket altyapısı (APEX + SIGNATURE, 2027): GSAP 3 + useGSAP + ScrollTrigger için TEK giriş noktası.
 * Bileşenler `gsap`, `gsap/ScrollTrigger` ya da `@gsap/react`'i doğrudan içe aktarmaz; hepsi buradan alır
 * (tests/unit/motion-infra.test.mjs MI-02). Böylece eklenti kaydı, varsayılanlar ve "hareketi azalt" kapısı tek yerdedir.
 *
 * Kurallar:
 * - Sunucu çıktısı ve JavaScript'siz sayfa SON halindedir; hareket yalnız istemcide, içerik çizildikten sonra kurulur.
 * - "Hareketi azalt" (prefers-reduced-motion: reduce) ya da <html data-motion="off"> iken hiçbir tween/tetikleyici
 *   KURULMAZ: içerik tam görünür kalır. Tercih sonradan değişirse gsap.matchMedia kurulanı geri alır.
 * - Temizlik: useGSAP bağlamı sökülürken bütün tween'ler, ScrollTrigger'lar ve satır içi stiller geri alınır.
 * - Yalnız transform / clip-path / SVG çizimi; metin saydamlaştırılmaz (KARAY-28), yerleşim kaymaz (KARAY-29).
 * - "Hareket 0-3" seçicisi yoktur (PR #68): düzey cihazdan türer (src/lib/motion/level.ts); burada yalnız "var / yok" okunur.
 */
let registered = false;

/** Eklentileri bir kez kaydeder ve varsayılan eğri/süreyi belirteçlerden alır (yalnız tarayıcıda). */
export function registerGsap(): void {
  if (registered || typeof window === 'undefined') return;
  registered = true;
  gsap.registerPlugin(useGSAP, ScrollTrigger);
  gsap.defaults({ ease: MOTION.gsapEase.out, duration: seconds('enter') });
  // Yazı tipi/ görsel yüklenince sayfa boyu değişir: tetikleyici konumları yeniden ölçülür (tek seferlik)
  if (document.readyState !== 'complete') window.addEventListener('load', () => ScrollTrigger.refresh(), { once: true });
}

/** Şu an hareket serbest mi: sistem tercihi + <html data-motion> (açılış betiği "hareketi azalt"ta "off" yazar) */
export function motionAllowed(): boolean {
  if (typeof window === 'undefined') return false;
  if (document.documentElement.getAttribute('data-motion') === 'off') return false;
  return window.matchMedia(MOTION_OK_QUERY).matches;
}

export interface MotionTools {
  gsap: typeof gsap;
  ScrollTrigger: typeof ScrollTrigger;
  /** Kapsam kökü (scope ref'inin öğesi); seçiciler bu kökle sınırlıdır */
  root: HTMLElement;
}

/**
 * Bileşene hareket kurar. `setup` yalnız hareket serbestken çağrılır; içinde oluşturulan her tween ve ScrollTrigger
 * bağlam sökülünce ya da "hareketi azalt" açılınca geri alınır. `setup` bir temizlik işlevi döndürebilir
 * (ör. sayaç metnini son değerine almak, dinleyici kaldırmak).
 *
 *   const ref = useRef<HTMLDivElement>(null);
 *   useMotion(ref, ({ gsap, root }) => { gsap.from(root.querySelectorAll('[data-card]'), { y: 14, stagger: 0.05 }); });
 */
export function useMotion(scope: RefObject<HTMLElement | null>, setup: (tools: MotionTools) => void | (() => void), dependencies: unknown[] = []): void {
  useGSAP(
    () => {
      const root = scope.current;
      if (!root) return;
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK_QUERY, () => {
        if (!motionAllowed()) return;
        return setup({ gsap, ScrollTrigger, root }) ?? undefined;
      });
      return () => mm.revert();
    },
    { scope, dependencies, revertOnUpdate: true },
  );
}

// Modül yüklenince (yalnız tarayıcıda) kayıt: useGSAP çalışmadan önce eklentiler hazır olur (gsap-react skili)
registerGsap();

export { gsap, ScrollTrigger, useGSAP };
