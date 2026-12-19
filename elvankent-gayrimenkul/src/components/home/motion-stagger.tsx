'use client';

import dynamic from 'next/dynamic';
import type { ReactNode } from 'react';

type Props = { as: 'ul' | 'ol'; className?: string; children: ReactNode };

/**
 * Ofis sitesi ana sayfası: bölüm listelerinin kaydırmada sıralı girişi (PR #87 O-2).
 * Ortak `Reveal` (dolayısıyla GSAP çekirdeği ve @gsap/react) AYRI bir parçadır ve yalnız bu bileşen çizildiğinde,
 * yani sitenin hareket dili açıkken istenir. Hareket dili "none" olan sitede bu bileşen hiç çizilmez
 * (sections.tsx › Stagger düz liste çizer): GSAP parçası ne ilk yüklemede ne sonra indirilir.
 *
 * Sunucu çıktısı aynıdır (SSR açık): içerik son halinde ve görünür. Hareket, giriş, zamanlama ve "hareketi azalt"
 * kapısı ortak Reveal'in kendisidir (değişmedi); ScrollTrigger yine yalnız kaydırmalı kurulumda kendi parçasından gelir.
 * Parça yüklenemezse `Still` çizilir: Reveal'in sunucu işaretlemesinin aynısı (hidrasyon uyumu), hareketsiz.
 */
function Still({ as: Tag, className, children }: Props) {
  return (
    <Tag className={className} data-ks-motion="rise">
      {children}
    </Tag>
  );
}

const MotionReveal = dynamic(() =>
  import('@/components/motion/reveal')
    .then(({ Reveal }) =>
      function StaggerReveal({ as, className, children }: Props) {
        return (
          <Reveal as={as} each tone="marketing" className={className}>
            {children}
          </Reveal>
        );
      },
    )
    .catch(() => Still),
);

export function MotionStagger(props: Props) {
  return <MotionReveal {...props} />;
}
