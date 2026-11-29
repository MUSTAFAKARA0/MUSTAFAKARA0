'use client';

import { useEffect, useRef, useState } from 'react';
import { PLATFORM_BRAND } from '@/platform/branding/platform-brand';

/**
 * KARAYS ürün tanıtım videosu. Kendiliğinden oynamaz (hareket azaltma tercihi olan ziyaretçi dahil kimse için);
 * ziyaretçi oynat'a basana kadar video dosyası indirilmez (preload="none", yalnızca poster yüklenir). Oran sabittir
 * (16:9, width/height + aspect-video): yüklenirken sayfa kaymaz. Ses: KARAYS için sentezlenmiş özgün, telifsiz arka plan müziği
 * (konuşma yok); oynat'a basınca duyulur (otomatik oynatma olmadığından sessiz başlatma gerekmez). Ekran yazıları videoda,
 * Türkçe altyazı ayrıca metin izi (VTT) olarak verilir. Dosyalar public/brand/karays/video/ altındadır (proxy önekleri dışında).
 * Poster (~33 KB) sayfa açılırken inmez: video ekrana ~800 px kala (ya da odak/oynatma etkileşimiyle) yüklenir; ilk açılış baytları ve LCP korunur.
 */
export function KarayTourVideo() {
  const v = PLATFORM_BRAND.video;
  const ref = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      const t = window.setTimeout(() => setNear(true), 0);
      return () => window.clearTimeout(t);
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: '800px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div className="ky-cinema">
      <video
        ref={ref}
        controls
        playsInline
        preload="none"
        poster={near ? v.poster : undefined}
        width={v.width}
        height={v.height}
        aria-label={`${PLATFORM_BRAND.name} ürün tanıtımı: platform konsolu, ofis paneli, mobil site ve temalar`}
        className="block aspect-video h-auto w-full"
      >
        <source src={v.webm} type="video/webm" />
        <source src={v.mp4} type="video/mp4" />
        <track kind="captions" src={v.captions} srcLang="tr" label="Türkçe" />
        Tarayıcınız video oynatmayı desteklemiyor.{' '}
        <a href={v.mp4} className="underline">
          Videoyu indirin
        </a>
        .
      </video>
    </div>
  );
}
