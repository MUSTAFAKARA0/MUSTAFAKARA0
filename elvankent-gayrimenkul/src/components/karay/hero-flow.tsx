'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Hero "bir ilanın yolculuğu" (APEX, 2027): ürünün gerçek akışı dört adımda. Her adım sahnedeki ilgili parçayı
 * (panel penceresi, "İlan yayında" + telefon, "Yeni talep", "Bugünün işleri") öne çıkarır; animasyon süs değil,
 * ziyaretçiyi sırayla yönlendirir.
 * - Sunucu çıktısında hiçbir adım etkin değil; sayfa JS'siz de tam okunur (adım metinleri her zaman görünür).
 * - Açılıştan sonra adımlar BİR KEZ sırayla ilerler ve son adımda durur; ziyaretçi bir adıma dokunduğunda,
 *   üzerine geldiğinde ya da klavyeyle odaklandığında otomatik ilerleme hemen durur (WCAG 2.2.2).
 * - "Hareketi azalt" tercihinde otomatik ilerleme yok; adımlar yalnız dokununca değişir.
 * - Yalnız data-flow-active özniteliği değişir; vurgu CSS'tedir (dönüşüm ve halka, metin saydamlaşmaz: KARAY-28).
 */
const STEPS = [
  { title: 'İlanı panele girin', text: 'Fotoğraf, fiyat ve konum tek formda' },
  { title: 'Sitenizde yayında', text: 'Aynı anda kendi alan adınızda' },
  { title: 'Talep panele düşer', text: 'Web, WhatsApp ve telefon tek listede' },
  { title: 'Ekibiniz takip eder', text: 'Görev, randevu ve geri dönüş' },
] as const;

const FIRST_DELAY = 2200;
const STEP_MS = 2300;

export function HeroFlow() {
  const [active, setActive] = useState<number | null>(null);
  const auto = useRef(true);
  const timer = useRef<number | undefined>(undefined);

  // Etkin adımı sahneye (hero bölümüne) yansıt: CSS [data-flow-active] ile ilgili parçayı öne çıkarır
  useEffect(() => {
    const hero = document.querySelector<HTMLElement>('.ky-hero');
    if (!hero) return;
    if (active === null) hero.removeAttribute('data-flow-active');
    else hero.setAttribute('data-flow-active', String(active + 1));
  }, [active]);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let i = 0;
    const tick = () => {
      if (!auto.current) return;
      setActive(i);
      i += 1;
      if (i < STEPS.length) timer.current = window.setTimeout(tick, STEP_MS);
    };
    timer.current = window.setTimeout(tick, FIRST_DELAY);
    return () => window.clearTimeout(timer.current);
  }, []);

  const stopAuto = () => {
    auto.current = false;
    window.clearTimeout(timer.current);
  };

  return (
    <ol className="ky-flow" aria-label="Bir ilanın platformdaki yolculuğu" onPointerEnter={stopAuto} onFocus={stopAuto}>
      {STEPS.map((s, i) => (
        <li key={s.title} data-state={active === null ? undefined : i < active ? 'done' : i === active ? 'active' : undefined}>
          <button
            type="button"
            aria-pressed={active === i}
            onClick={() => {
              stopAuto();
              setActive(i);
            }}
          >
            <span className="ky-flow__n numeric" aria-hidden="true">
              {i + 1}
            </span>
            <span className="ky-flow__t">
              <b>{s.title}</b>
              <small>{s.text}</small>
            </span>
          </button>
        </li>
      ))}
    </ol>
  );
}
