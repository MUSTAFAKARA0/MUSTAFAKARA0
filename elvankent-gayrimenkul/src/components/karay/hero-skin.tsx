'use client';

import Image, { type StaticImageData } from 'next/image';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { parseSnapshot, readSnapshot, SERVER_SNAPSHOT, subscribeMotion } from '@/components/karay/motion-state';

export type Skin = { src: StaticImageData; name: string };

/** Otomatik geçiş aralığı ve bir turdaki adım sayısı: tur bitince geçiş kendiliğinden durur (WCAG 2.2.2: sonsuz otomatik güncelleme yok) */
const STEP_MS = 3600;

/**
 * Hero'daki beyaz etiket "yeniden giydirme" penceresi: aynı site, 5 gerçek tema ailesi (ekran görüntüleri). Seviye < 2'de durağan;
 * seviye >= 2'de bir tur (aile sayısı kadar adım) kendiliğinden döner ve durur. Duraklat/oynat, önceki ve sonraki düğmeleri
 * her zaman vardır; elle gezinmek otomatik geçişi durdurur. Sekme gizliyken geçiş ilerlemez.
 */
export function HeroSkin({ skins }: { skins: readonly Skin[] }) {
  const snap = useSyncExternalStore(subscribeMotion, readSnapshot, () => SERVER_SNAPSHOT);
  const { level } = parseSnapshot(snap);
  const [cur, setCur] = useState(0);
  const [paused, setPaused] = useState(false);
  const [touched, setTouched] = useState(false);
  const n = skins.length;
  const auto = !paused && level >= 2;
  /** Diğer 4 aile görseli (~42 KB) sayfa yüklenip boşa çıkana dek indirilmez: ilk açılışta yalnızca ilk görsel (LCP) iner */
  const [warm, setWarm] = useState(false);
  useEffect(() => {
    let t = 0;
    const arm = () => {
      t = window.setTimeout(() => setWarm(true), 1200);
    };
    if (document.readyState === 'complete') arm();
    else window.addEventListener('load', arm, { once: true });
    return () => {
      window.removeEventListener('load', arm);
      window.clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    if (!auto) return;
    let steps = 0;
    const id = window.setInterval(() => {
      if (document.hidden) return;
      steps += 1;
      setCur((c) => (c + 1) % n);
      if (steps >= n) {
        window.clearInterval(id);
        setPaused(true);
      }
    }, STEP_MS);
    return () => window.clearInterval(id);
  }, [auto, n]);

  const go = (d: number) => {
    setCur((c) => (c + d + n) % n);
    setPaused(true);
    setTouched(true);
  };
  return (
    <figure className="ky-win ky-win--main" aria-label="Aynı panel, farklı ofis markaları: tema ailesi örnekleri">
      <div className="ky-win__bar">
        <span className="ky-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className="ky-url ky-mono">sizin-alan-adiniz.com</span>
        <span className="ky-badge-live">
          <i />
          Canlı
        </span>
      </div>
      <div className="ky-win__view" data-cold={warm ? undefined : ''}>
        {skins.map((s, i) => (
          <Image key={s.name} src={s.src} alt={`${s.name} tema ailesi, örnek ofis sitesi`} fill sizes="(min-width: 1080px) 560px, 92vw" priority={i === 0} fetchPriority={i === 0 ? 'high' : 'low'} loading={i === 0 ? 'eager' : 'lazy'} className={i === cur ? 'on' : undefined} />
        ))}
      </div>
      <figcaption className="ky-win__cap">
        <span className="ky-mono" aria-live={touched ? 'polite' : 'off'}>
          Aile {cur + 1}/{n} · {skins[cur].name}
        </span>
        <span className="ky-ctl">
          <button type="button" className="ky-ib" aria-label="Önceki aile" onClick={() => go(-1)}>
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M12 4l-6 6 6 6" />
            </svg>
          </button>
          <button
            type="button"
            className="ky-ib"
            aria-pressed={!auto}
            aria-label={auto ? 'Otomatik geçişi duraklat' : 'Otomatik geçişi başlat'}
            disabled={level < 2}
            title={level < 2 ? 'Otomatik geçiş hareket seviyesi 2 ve üzerinde çalışır' : undefined}
            onClick={() => setPaused(auto)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={auto ? 'M8 5v14M16 5v14' : 'M8 5l11 7-11 7z'} />
            </svg>
          </button>
          <button type="button" className="ky-ib" aria-label="Sonraki aile" onClick={() => go(1)}>
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M8 4l6 6-6 6" />
            </svg>
          </button>
        </span>
      </figcaption>
    </figure>
  );
}
