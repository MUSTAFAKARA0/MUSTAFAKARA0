'use client';

import { useRef, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { useMotion } from '@/lib/motion/gsap';
import { MOTION, seconds, staggerDelay, type MotionTone } from '@/lib/motion/tokens';

/**
 * Giriş hareketi (ortak ilkel): içerik yerine oturur. Sunucu çıktısı son halindedir; hareket yalnız istemcide ve yalnız
 * "hareketi azalt" yokken kurulur (useMotion). Metin saydamlaşmaz: yalnız transform (rise) ya da clip-path (wipe).
 *
 *   effect   rise  → aşağıdan yerine oturur (kart, satır, başlık)
 *            wipe  → soldan sağa açılır (grafik, ilerleme çubuğu, görsel)
 *   when     scroll → görünüm alanına girince, bir kez (ScrollTrigger; tanıtım ve uzun sayfalar). ScrollTrigger yalnız bu
 *                     durumda, ayrı parça olarak yüklenir; yüklenene dek öğe son halinde durur
 *            mount  → sayfa açılır açılmaz (panel/konsol gibi her gün kullanılan ekranlar: kaydırmaya bağlı efekt yok)
 *   each     true ise doğrudan çocuklar sırayla girer (toplam gecikme sınırlı: staggerDelay)
 *   tone     ui (küçük, hızlı) | marketing (belirgin, yavaş)
 *   pre      ilk ekrandaki öğe için: CSS ön-durumu (yalnız konum kayması, src/styles/karays-motion.css) hidratasyondan önce
 *            uygulanır, hareket oradan başlar: içerik "yerinde belirip sonra zıplamaz". JavaScript çalışmazsa içerik
 *            birkaç piksel aşağıda ama tam görünür kalır. Ön-durum yalnız <html data-motion> yazan sayfalarda uygulanır
 *            (açılış betiği: src/lib/motion/level.ts MOTION_BOOT_SCRIPT); betik yoksa hareket yine çalışır, ön-durum olmaz.
 */
export function Reveal({
  children,
  as: Tag = 'div',
  effect = 'rise',
  when = 'scroll',
  each = false,
  tone = 'ui',
  delay = 0,
  pre = false,
  className,
  style,
}: {
  children: ReactNode;
  as?: 'div' | 'section' | 'ul' | 'ol' | 'li' | 'article' | 'header' | 'span';
  effect?: 'rise' | 'wipe';
  when?: 'scroll' | 'mount';
  each?: boolean;
  tone?: MotionTone;
  delay?: number;
  pre?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLElement>(null);
  useMotion(
    ref,
    ({ gsap, ScrollTrigger, root }) => {
      const targets: HTMLElement[] = each ? (Array.from(root.children) as HTMLElement[]) : [root];
      if (!targets.length) return;
      const y = MOTION.distance[tone];
      const duration = seconds(tone === 'ui' ? 'enter' : 'scene') * (effect === 'wipe' ? 1.2 : 1);
      const done = () => root.setAttribute('data-ks-done', '');
      const play = (els: HTMLElement[]) => {
        const vars = { duration, ease: effect === 'wipe' ? MOTION.gsapEase.inOut : MOTION.gsapEase.out, delay, stagger: (i: number) => staggerDelay(i, tone), overwrite: true, onComplete: done };
        if (effect === 'wipe') return gsap.fromTo(els, { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', clearProps: 'clipPath', ...vars });
        // pre: CSS ön-durumundan (translateY) 0'a; değilse GSAP başlangıcı kendisi yazar
        return pre ? gsap.fromTo(els, { y }, { y: 0, clearProps: 'transform', ...vars }) : gsap.from(els, { y, clearProps: 'transform', ...vars });
      };
      if (when === 'mount') {
        play(targets);
        return;
      }
      // Kaydırmalı dal: useMotion { scroll: true } ile kurulur, setup ScrollTrigger parçası yüklendikten sonra çağrılır.
      // O ana dek (ve parça hiç gelmezse) öğe son halindedir: aşağıdaki gizleme/öteleme yalnız ScrollTrigger hazırken kurulur.
      if (!ScrollTrigger) return;
      if (effect === 'rise') {
        gsap.set(targets, { y });
        ScrollTrigger.batch(targets, { start: MOTION.scrollStart, once: true, onEnter: (batch) => play(batch as HTMLElement[]) });
        return;
      }
      // wipe: clip-path içeriği tamamen gizler → hiçbir koşulda kalıcı gizli kalmamalı. Sayfanın en altındaki kısa öğe
      // tetik noktasına (top 88%) hiç ulaşamayabilir; bu yüzden (1) kurulumda/refresh sonrasında zaten görünümdeyse hemen,
      // (2) sayfa sonuna ulaşılınca (end: 'bottom bottom') ya da tetik atlanınca (onLeave) oynar. Her öğe bir kez oynar.
      gsap.set(targets, { clipPath: 'inset(0 100% 0 0)' });
      const triggers = targets.map((el) => {
        let played = false;
        const once = () => {
          if (played) return;
          played = true;
          play([el]);
        };
        const st = ScrollTrigger.create({ trigger: el, start: MOTION.scrollStart, end: 'bottom bottom', once: true, onEnter: once, onLeave: once });
        const check = () => {
          if (!played && (ScrollTrigger.isInViewport(el) || st.progress >= 1)) once();
        };
        ScrollTrigger.addEventListener('refresh', check);
        // Kurulumda zaten görünüm alanındaysa hemen oynat
        check();
        return { st, check };
      });
      return () => {
        for (const { st, check } of triggers) {
          ScrollTrigger.removeEventListener('refresh', check);
          st.kill();
        }
        // Kesintide öğe gizli kalmasın
        gsap.set(targets, { clearProps: 'clipPath' });
      };
    },
    [effect, when, each, tone, delay, pre],
    { scroll: when === 'scroll' },
  );
  const preStyle = pre ? ({ '--ks-pre-y': `${MOTION.distance[tone]}px`, ...style } as CSSProperties) : style;
  // Etiket adı dinamik: JSX için tek bir öğe türüne daraltılır (ref türü yalnız HTMLElement gerektirir)
  const Comp = Tag as 'div';
  return (
    <Comp ref={ref as RefObject<HTMLDivElement | null>} className={className} style={preStyle} data-ks-motion={effect} data-ks-pre={pre ? (each ? 'each' : '') : undefined}>
      {children}
    </Comp>
  );
}
