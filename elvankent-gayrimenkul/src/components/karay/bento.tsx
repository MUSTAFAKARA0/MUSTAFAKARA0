import { FEATURES, WALK_STEPS, type FeatureKey } from '@/components/karay/content';
import { LineIcon, ParcelArt } from '@/components/karay/plan-drawings';
import { Reveal } from '@/components/karay/reveal';

/** Parsel yerleşimi (karay.css .ky-t-*): özellik anahtarından sınıf */
const SLOT: Record<FeatureKey, string> = { web: 'web', ilan: 'ilan', crm: 'crm', talep: 'talep', marka: 'marka', yayin: 'yayin', seo: 'seo', alan: 'alan', mobil: 'mobil', olcum: 'olcum', guvenlik: 'guv', surum: 'surum' };

/**
 * 12 özellik, 12 parsel (kesik köşeli kartlar). Metinler content.ts'teki gerçek özelliklerdir; "Parsel NN" yalnızca sıra numarasıdır.
 * Yayın parselindeki üç hap, ürün arayüzündeki gerçek durumlardır (Taslak, Önizleme, Canlı).
 */
export function Bento() {
  return (
    <ul className="ky-bento">
      {FEATURES.map((f, i) => (
        <Reveal as="li" key={f.key} i={i % 4} className={`ky-pc ky-t-${SLOT[f.key]}`}>
          <div className="ky-pc__in">
            <span className="ky-mono ky-lot">Parsel {String(i + 1).padStart(2, '0')}</span>
            <LineIcon name={f.key === 'guvenlik' ? 'guvenlik' : f.key} />
            <h3>{f.title}</h3>
            <p>{f.text}</p>
            {(f.key === 'web' || f.key === 'ilan' || f.key === 'olcum') && <ParcelArt kind={f.key} />}
            {f.key === 'yayin' && (
              <ol className="ky-flowchips" aria-hidden="true">
                {WALK_STEPS.slice(0, 3).map((s) => (
                  <li key={s.chip} className={s.chip === 'Canlı' ? 'live' : undefined}>
                    {s.chip}
                  </li>
                ))}
              </ol>
            )}
            {f.key === 'alan' && (
              <p className="ky-dns ky-mono" aria-hidden="true">
                sizin-alan-adiniz.com
              </p>
            )}
          </div>
        </Reveal>
      ))}
    </ul>
  );
}
