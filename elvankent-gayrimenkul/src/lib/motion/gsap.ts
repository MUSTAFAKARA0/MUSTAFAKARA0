'use client';

import { type RefObject } from 'react';
import { gsap } from 'gsap';
import type { ScrollTrigger as ScrollTriggerPlugin } from 'gsap/ScrollTrigger';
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
 * - ScrollTrigger ihtiyaç anında yüklenir: yalnız kaydırmaya bağlı hareket (`useMotion(..., { scroll: true })`) kurulurken ayrı
 *   bir parça olarak içe aktarılır (loadScrollTrigger). Açılışta-giriş (when="mount") kullanan ekranlar onu hiç indirmez.
 *   Parça gelene dek kurulum yapılmaz: içerik SON halinde durur; parça yüklenemezse hareketsiz ama tam görünür kalır.
 * - "Hareket 0-3" seçicisi yoktur (PR #68): düzey cihazdan türer (src/lib/motion/level.ts); burada yalnız "var / yok" okunur.
 */
let registered = false;

/** Eklentileri bir kez kaydeder ve varsayılan eğri/süreyi belirteçlerden alır (yalnız tarayıcıda). */
export function registerGsap(): void {
  if (registered || typeof window === 'undefined') return;
  registered = true;
  gsap.registerPlugin(useGSAP);
  gsap.defaults({ ease: MOTION.gsapEase.out, duration: seconds('enter') });
}

let scrollTriggerLoad: Promise<typeof ScrollTriggerPlugin> | null = null;

/**
 * ScrollTrigger'ı ayrı parçadan bir kez yükler ve kaydeder (yalnız tarayıcıda). Yükleme başarısız olursa önbellek
 * boşaltılır: sonraki kaydırmalı kurulum yeniden dener. Çağıran, hatada hareketsiz kalmalıdır (içerik zaten son halinde).
 */
export function loadScrollTrigger(): Promise<typeof ScrollTriggerPlugin> {
  if (typeof window === 'undefined') return Promise.reject(new Error('ScrollTrigger yalnız tarayıcıda yüklenir'));
  scrollTriggerLoad ??= import('gsap/ScrollTrigger')
    .then(({ ScrollTrigger }) => {
      registerGsap();
      gsap.registerPlugin(ScrollTrigger);
      // Yazı tipi/ görsel yüklenince sayfa boyu değişir: tetikleyici konumları yeniden ölçülür (tek seferlik)
      if (document.readyState !== 'complete') window.addEventListener('load', () => ScrollTrigger.refresh(), { once: true });
      return ScrollTrigger;
    })
    .catch((error: unknown) => {
      scrollTriggerLoad = null;
      throw error;
    });
  return scrollTriggerLoad;
}

/** Şu an hareket serbest mi: sistem tercihi + <html data-motion> (açılış betiği "hareketi azalt"ta "off" yazar) */
export function motionAllowed(): boolean {
  if (typeof window === 'undefined') return false;
  if (document.documentElement.getAttribute('data-motion') === 'off') return false;
  return window.matchMedia(MOTION_OK_QUERY).matches;
}

export interface MotionTools {
  gsap: typeof gsap;
  /** Yalnız `{ scroll: true }` ile kurulan harekette vardır (ayrı parçadan yüklenir); açılışta-giriş için tanımsızdır */
  ScrollTrigger?: typeof ScrollTriggerPlugin;
  /** Kapsam kökü (scope ref'inin öğesi); seçiciler bu kökle sınırlıdır */
  root: HTMLElement;
}
/** `{ scroll: true }` ile kurulan hareketin araçları: ScrollTrigger yüklenmiş ve kayıtlıdır */
export type ScrollMotionTools = MotionTools & { ScrollTrigger: typeof ScrollTriggerPlugin };
type Cleanup = void | (() => void);

/**
 * Bileşene hareket kurar. `setup` yalnız hareket serbestken çağrılır; içinde oluşturulan her tween ve ScrollTrigger
 * bağlam sökülünce ya da "hareketi azalt" açılınca geri alınır. `setup` bir temizlik işlevi döndürebilir
 * (ör. sayaç metnini son değerine almak, dinleyici kaldırmak).
 *
 *   const ref = useRef<HTMLDivElement>(null);
 *   useMotion(ref, ({ gsap, root }) => { gsap.from(root.querySelectorAll('[data-card]'), { y: 14, stagger: 0.05 }); });
 *
 * Kaydırmaya bağlı hareket `{ scroll: true }` ile kurulur; `setup` ScrollTrigger yüklendikten SONRA çağrılır:
 *   useMotion(ref, ({ gsap, ScrollTrigger, root }) => { ScrollTrigger.batch(...); }, [], { scroll: true });
 */
export function useMotion(scope: RefObject<HTMLElement | null>, setup: (tools: MotionTools) => Cleanup, dependencies?: unknown[], options?: { scroll?: false }): void;
export function useMotion(scope: RefObject<HTMLElement | null>, setup: (tools: ScrollMotionTools) => Cleanup, dependencies: unknown[], options: { scroll: true }): void;
export function useMotion(scope: RefObject<HTMLElement | null>, setup: (tools: MotionTools) => Cleanup, dependencies: unknown[], options: { scroll: boolean }): void;
export function useMotion(scope: RefObject<HTMLElement | null>, setup: (tools: ScrollMotionTools) => Cleanup, dependencies: unknown[] = [], options: { scroll?: boolean } = {}): void {
  const scroll = options.scroll === true;
  useGSAP(
    () => {
      const root = scope.current;
      if (!root) return;
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK_QUERY, (ctx) => {
        if (!motionAllowed()) return;
        if (!scroll) return (setup as (tools: MotionTools) => Cleanup)({ gsap, root }) ?? undefined;
        // Kaydırmalı hareket: ScrollTrigger gelene dek hiçbir şey kurulmaz (gizleme/öteleme yok, içerik son halinde).
        // Kurulum bu matchMedia bağlamına eklenir (ctx.add): tween'ler, tetikleyiciler ve setup'ın temizliği bağlamla
        // birlikte geri alınır. Yükleme bitmeden bağlam geri alınırsa (sökülme, bağımlılık değişimi, "hareketi azalt")
        // `cancelled` geç gelen kurulumu engeller: sızıntı ya da sökülmüş öğeye tween kalmaz.
        let cancelled = false;
        loadScrollTrigger().then(
          (ScrollTrigger) => {
            if (cancelled || !motionAllowed()) return;
            ctx.add(() => setup({ gsap, ScrollTrigger, root }));
          },
          // Parça yüklenemedi: hareketsiz kalınır, içerik zaten son halinde. (Yalnız yükleme hatası yutulur; setup hatası yutulmaz.)
          () => undefined,
        );
        return () => {
          cancelled = true;
        };
      });
      return () => mm.revert();
    },
    { scope, dependencies: [...dependencies, scroll], revertOnUpdate: true },
  );
}

// Modül yüklenince (yalnız tarayıcıda) kayıt: useGSAP çalışmadan önce eklentiler hazır olur (gsap-react skili)
registerGsap();

export { gsap, useGSAP };
