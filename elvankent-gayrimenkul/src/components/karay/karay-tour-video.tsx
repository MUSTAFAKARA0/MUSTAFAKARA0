'use client';

import { useT } from '#i18n';
import { useEffect, useRef, useState } from 'react';
import { DIL_ADLARI } from '@/i18n/cekirdek';
import { KARAY_VITRIN } from '@/i18n/tr/karay/vitrin';
import { PLATFORM_BRAND } from '@/platform/branding/platform-brand';

/**
 * KARAYS ürün tanıtım videosu. Kendiliğinden oynamaz (hareket azaltma tercihi olan ziyaretçi dahil kimse için);
 * ziyaretçi oynat'a basana kadar video dosyası indirilmez (preload="none", yalnızca poster yüklenir). Oran sabittir
 * (16:9, width/height + aspect-video): yüklenirken sayfa kaymaz. Ses: Türkçe seslendirme ve hafif müzik;
 * oynat'a basınca duyulur (otomatik oynatma olmadığından sessiz başlatma gerekmez). Konuşmanın Türkçe altyazısı
 * metin izi (VTT) olarak verilir. Tek kaynak MP4'tür (H.264 + AAC). Dosyalar public/brand/karays/video/ altındadır (proxy önekleri dışında).
 * Poster (~63 KB) sayfa açılırken inmez: video ekrana ~800 px kala (ya da odak/oynatma etkileşimiyle) yüklenir; ilk açılış baytları ve LCP korunur.
 */
export function KarayTourVideo() {
  const t = useT(KARAY_VITRIN);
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
        aria-label={t('videoAdi', { marka: PLATFORM_BRAND.name })}
        className="block aspect-video h-auto w-full"
      >
        <source src={v.mp4} type="video/mp4" />
        <track kind="captions" src={v.captions} srcLang="tr" label={DIL_ADLARI.tr.ad} />
        {t('videoYok')}{' '}
        <a href={v.mp4} className="underline">
          {t('videoIndir')}
        </a>
        .
      </video>
    </div>
  );
}
