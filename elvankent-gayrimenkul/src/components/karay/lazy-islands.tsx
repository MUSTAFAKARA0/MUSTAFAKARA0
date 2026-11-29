'use client';

import dynamic from 'next/dynamic';

/**
 * Sayfa ortasındaki etkileşimli adalar ayrı JS parçası olarak yüklenir (ilk açılışın ana betiğinden çıkar: TBT/LCP).
 * Sunucu çıktısı tam HTML'dir (ssr açık): içerik, SEO ve JavaScript'siz görünüm değişmez; etkileşim parça gelince hidrate olur.
 */
export const LazyPlayground = dynamic(() => import('@/components/karay/playground').then((m) => m.Playground));
export const LazyPublishSlider = dynamic(() => import('@/components/karay/publish-slider').then((m) => m.PublishSlider));
export const LazyCadastreMap = dynamic(() => import('@/components/karay/cadastre-map').then((m) => m.CadastreMap));
