'use client';

import Image, { type StaticImageData } from 'next/image';
import { useEffect, useId, useRef, useState } from 'react';
import { currentLevel } from '@/components/karay/motion-state';

export type PublishStep = { chip: string; title: string; text: string };

/** Ziyaretçinin gördüğü rozet: ürün akışındaki gerçek durum (yayından önce eski tasarım, canlıda yeni, geri alınca önceki sürüm) */
const VISITOR = ['Eski tasarım', 'Eski tasarım', 'Yeni tasarım', 'Önceki sürüm'] as const;

/** Kendiliğinden gösterim: bölüm ilk kez göründüğünde Taslak → Önizleme → Canlı adımları bu aralıkla bir kez oynar */
const DEMO_MS = 1700;

/**
 * Taslak -> Önizleme -> Canlı -> Önceki sürüm: aynı değişikliğin ziyaretçiye ve size nasıl göründüğünü gösterir. Kaydırıcı ve
 * dört durak düğmesi klavyeyle çalışır (ok tuşları, Home/End); metin aria-live ile okunur. Görseller iki farklı tema ailesinin
 * gerçek ekran görüntüleridir (eski/yeni tasarım yerine kullanılmıştır; altyazı bunu söyler).
 * Hareket seviyesi >= 2 iken bölüm ilk kez ekrana gelince akış bir kez kendiliğinden Canlı adımına kadar oynar (~3,4 sn, WCAG 2.2.2
 * için 5 sn altında, sonlu); kullanıcı kaydırıcıya ya da bir durağa dokunduğu an durur ve kontrol tamamen ona geçer. Kendiliğinden
 * oynarken metin ekran okuyucuya duyurulmaz (aria-live kapalı), kullanıcı değiştirince duyurulur.
 */
export function PublishSlider({ steps, oldShot, newShot }: { steps: readonly PublishStep[]; oldShot: StaticImageData; newShot: StaticImageData }) {
  const [step, setStep] = useState(0);
  const [demo, setDemo] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const touched = useRef(false);
  const id = useId();
  useEffect(() => {
    const el = root.current;
    if (!el || currentLevel() < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let timer = 0;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting || touched.current) return;
        io.disconnect();
        setDemo(true);
        let i = 0;
        timer = window.setInterval(() => {
          i += 1;
          if (touched.current || i > 2) {
            window.clearInterval(timer);
            setDemo(false);
            return;
          }
          setStep(i);
        }, DEMO_MS);
      },
      { threshold: 0.55 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      window.clearInterval(timer);
    };
  }, []);
  /** Kullanıcı dokununca kendiliğinden gösterim kalıcı olarak durur */
  const pick = (i: number) => {
    touched.current = true;
    setDemo(false);
    setStep(i);
  };
  const cur = steps[step];
  // Yeni tasarım görseli üstte durur (karay.css): görünürken eskisi, görünmezken kendisi ekran okuyuculardan gizlenir
  const view = (who: 'vis' | 'me', alt: string) => {
    const newOn = who === 'vis' ? step === 2 : step <= 2;
    return (
      <div className="ky-pv__win">
        <Image className="old" src={oldShot} alt={`${alt}: ${who === 'vis' ? 'eski tasarım' : 'önceki sürüm'}`} aria-hidden={newOn || undefined} sizes="(min-width: 1300px) 360px, (min-width: 560px) 46vw, 92vw" loading="lazy" />
        <Image className="new" src={newShot} alt={`${alt}: yeni tasarım`} aria-hidden={!newOn || undefined} sizes="(min-width: 1300px) 360px, (min-width: 560px) 46vw, 92vw" loading="lazy" />
      </div>
    );
  };
  return (
    <div ref={root} className="ky-pub" data-step={step}>
      <div className="ky-pub__ctl ky-pc">
        <div className="ky-pc__in">
          <label className="ky-mono ky-pub__lab" htmlFor={`${id}-r`}>
            Yayın adımı{' '}
            <b>
              {step + 1}/{steps.length}
            </b>
          </label>
          <input
            id={`${id}-r`}
            className="ky-rng"
            type="range"
            min={0}
            max={steps.length - 1}
            step={1}
            value={step}
            aria-valuetext={cur.chip}
            style={{ '--v': step } as React.CSSProperties}
            onChange={(e) => pick(Number(e.target.value))}
          />
          <ol className="ky-pub__stops" aria-label="Yayın adımları">
            {steps.map((s, i) => (
              <li key={s.chip}>
                <button type="button" aria-pressed={i === step} onClick={() => pick(i)}>
                  <span className="ky-mono">{s.chip}</span>
                </button>
              </li>
            ))}
          </ol>
          {/* Yükseklik sabit: tüm adımların metni görünmez ölçü katmanlarında durur, en uzunu kutuyu belirler.
              Kendiliğinden ilerleyen tanıtım adım değiştirince alttaki bölümler kaymaz (KARAY-29). */}
          <div className="ky-pub__txt">
            {steps.map((s) => (
              <div key={s.chip} className="ky-pub__sizer" data-title={s.title} data-text={s.text} aria-hidden />
            ))}
            <div className="ky-pub__now" aria-live={demo ? 'off' : 'polite'}>
              <h3>{cur.title}</h3>
              <p>{cur.text}</p>
            </div>
          </div>
        </div>
      </div>
      <div className="ky-pub__views">
        <figure className="ky-pv ky-pv--vis">
          <figcaption className="ky-mono">
            <span>Ziyaretçi görür</span>
            <b className="ky-bd">{VISITOR[step] ?? VISITOR[0]}</b>
          </figcaption>
          {view('vis', 'Ziyaretçinin gördüğü site')}
        </figure>
        <figure className="ky-pv ky-pv--me">
          <figcaption className="ky-mono">
            <span>Siz görürsünüz</span>
            <b className="ky-bd">{cur.chip}</b>
          </figcaption>
          {view('me', 'Sizin gördüğünüz site')}
        </figure>
      </div>
    </div>
  );
}
