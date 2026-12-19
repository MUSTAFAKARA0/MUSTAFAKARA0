'use client';

import { useRef } from 'react';
import { useMotion } from '@/lib/motion/gsap';
import { MOTION } from '@/lib/motion/tokens';

export interface JourneyStep {
  tag: string;
  title: string;
  text: string;
  /** Paket notu (ör. "Profesyonel ve Kurumsal"); yoksa her pakette */
  plan?: string;
}

/**
 * "Bir talebin yolu": gerçek bir sıra olduğu için numaralıdır (frontend-design: numara yalnız sıralı içerikte).
 * Kaydırmaya bağlı tek hareket: dikey ilerleme çizgisi okuma konumunu izler (ScrollTrigger scrub) ve geçilen adım
 * vurgulanır (yalnız renk). Sunucu çıktısında ve "hareketi azalt"ta çizgi dolu, bütün adımlar vurgulu: içerik eksiksizdir.
 * Vurgusuz adımın metni de AA kontrastındadır (karay-light-contrast).
 */
export function Journey({ steps }: { steps: readonly JourneyStep[] }) {
  const ref = useRef<HTMLOListElement>(null);
  useMotion(ref, ({ gsap, ScrollTrigger, root }) => {
    const fill = root.parentElement?.querySelector<HTMLElement>('[data-journey="fill"]');
    const items = Array.from(root.children) as HTMLElement[];
    root.setAttribute('data-live', '');
    if (fill) {
      gsap.fromTo(fill, { scaleY: 0 }, { scaleY: 1, ease: MOTION.gsapEase.linear, transformOrigin: '50% 0%', scrollTrigger: { trigger: root, start: 'top 62%', end: 'bottom 62%', scrub: 0.5 } });
    }
    const triggers = items.map((el) =>
      ScrollTrigger.create({
        trigger: el,
        start: 'top 62%',
        onEnter: () => el.setAttribute('data-on', ''),
        onLeaveBack: () => el.removeAttribute('data-on'),
      }),
    );
    for (const el of items) gsap.fromTo(el.querySelector('[data-journey="card"]'), { x: 28 }, { x: 0, duration: 0.9, ease: MOTION.gsapEase.out, clearProps: 'transform', scrollTrigger: { trigger: el, start: MOTION.scrollStart, once: true } });
    return () => {
      triggers.forEach((t) => t.kill());
      root.removeAttribute('data-live');
      for (const el of items) el.removeAttribute('data-on');
    };
    // Kaydırmaya bağlı hareket: ScrollTrigger ayrı parçadan, kurulum anında yüklenir
  }, [], { scroll: true });
  return (
    <div className="ky-jr">
      <span className="ky-jr__rail" aria-hidden="true">
        <i data-journey="fill" />
      </span>
      <ol ref={ref} className="ky-jr__list">
        {steps.map((s, i) => (
          <li key={s.tag} className="ky-jr__step">
            <span className="ky-jr__dot" aria-hidden="true">
              {i + 1}
            </span>
            <div className="ky-jr__card" data-journey="card">
              <p className="ky-jr__tag">
                <span>{s.tag}</span>
                {s.plan && <small>{s.plan}</small>}
              </p>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
