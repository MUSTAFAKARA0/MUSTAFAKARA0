import { PROBLEMS, SOLUTIONS } from '@/components/karay/content';
import Image from 'next/image';
import mobileShot from '@/app/karay/_images/ofis-sitesi-mobil.webp';
import panelShot from '@/app/karay/_images/panel-dashboard.webp';
import { Reveal } from '@/components/karay/reveal';

/** "Dağınıklıktan tek düzene": gerçek ekran görüntüsü kolajı (panel + telefondaki site) + sorun/çözüm defteri (content.ts'teki gerçek diziler) */
export function Ledger() {
  return (
    <section className="ky-sec" id="sorun" aria-labelledby="karay-sorun">
      <div className="ky-wrap ky-ledger">
        <figure className="ky-ledger__plan ky-collage">
          <div className="ky-collage__panel">
            <Image src={panelShot} alt="Ofis paneli: kurulum listesi, ilan ve talep ölçümü" sizes="(min-width: 1000px) 34vw, 90vw" loading="lazy" />
          </div>
          <div className="ky-collage__phone">
            <Image src={mobileShot} alt="Aynı ofisin telefondaki sitesi" sizes="160px" loading="lazy" />
          </div>
          <figcaption className="ky-collage__cap">
            <span className="ky-collage__chip">
              <i aria-hidden="true" />
              Tek panel, tek marka
            </span>
            <small>Gerçek ekran görüntüleri · örnek ofis verisi</small>
          </figcaption>
        </figure>
        <div>
          <Reveal>
            <p className="ky-eyebrow">
              01 <b>/ neden</b>
            </p>
            <h2 id="karay-sorun">
              Dağınık işler, <em>tek düzenli plan.</em>
            </h2>
            <p className="ky-sec__lead">Ofis günlük işi ilan, müşteri ve talep arasında koşturarak geçiriyor. KARAYS bunları tek bir yerde, ofisin kendi markasıyla toplar.</p>
          </Reveal>
          <ol className="ky-rows">
            {PROBLEMS.map((problem, i) => (
              <Reveal as="li" key={problem} i={i}>
                <span className="ky-n ky-mono">{String(i + 1).padStart(2, '0')}</span>
                <p className="ky-pro">{problem}</p>
                <p className="ky-sol">
                  <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                    <path d="M4 10.5l4 4 8-9" />
                  </svg>
                  {SOLUTIONS[i]}
                </p>
              </Reveal>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
