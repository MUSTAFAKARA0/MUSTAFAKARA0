import { PROBLEMS, SOLUTIONS } from '@/components/karay/content';
import { FloorPlan } from '@/components/karay/plan-drawings';
import { Reveal } from '@/components/karay/reveal';

/** "Dağınıklıktan tek plana": kat planı çizimi + sorun/çözüm defteri (içerik content.ts'teki gerçek dizilerden) */
export function Ledger() {
  return (
    <section className="ky-sec" id="sorun" aria-labelledby="karay-sorun">
      <div className="ky-wrap ky-ledger">
        <div className="ky-ledger__plan">
          <FloorPlan />
        </div>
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
