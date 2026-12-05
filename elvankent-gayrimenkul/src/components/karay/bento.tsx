import Image from 'next/image';
import { FEATURES, WALK_STEPS, type FeatureKey } from '@/components/karay/content';
import { GALLERY_FAMILIES } from '@/components/karay/design-gallery';
import { LineIcon } from '@/components/karay/plan-drawings';
import { Reveal } from '@/components/karay/reveal';

/** Parsel yerleşimi (karay.css .ky-t-*): özellik anahtarından sınıf */
const SLOT: Record<FeatureKey, string> = { web: 'web', ilan: 'ilan', crm: 'crm', talep: 'talep', marka: 'marka', yayin: 'yayin', seo: 'seo', alan: 'alan', mobil: 'mobil', olcum: 'olcum', guvenlik: 'guv', surum: 'surum' };

/** Web sitesi kartındaki gerçek tema ekran görüntüsü */
const WEB_SHOT = GALLERY_FAMILIES.find((g) => g.id === 'deniz-kiyisi');

/**
 * 12 özellik kartı. Metinler content.ts'teki gerçek özelliklerdir; "NN" yalnızca sıra numarasıdır.
 * Yayın parselindeki üç hap, ürün arayüzündeki gerçek durumlardır (Taslak, Önizleme, Canlı).
 */
export function Bento() {
  return (
    <ul className="ky-bento">
      {FEATURES.map((f, i) => (
        <Reveal as="li" key={f.key} i={i % 4} className={`ky-pc ky-t-${SLOT[f.key]}`}>
          <div className="ky-pc__in">
            <span className="ky-mono ky-lot">{String(i + 1).padStart(2, '0')}</span>
            <span className="ky-icbox">
              <LineIcon name={f.key === 'guvenlik' ? 'guvenlik' : f.key} />
            </span>
            <h3>{f.title}</h3>
            <p>{f.text}</p>
            {f.key === 'web' && WEB_SHOT && (
              <span className="ky-webshot">
                <Image src={WEB_SHOT.shot} alt={`Örnek ofis sitesi, ${WEB_SHOT.name} tasarım ailesi (gerçek ekran görüntüsü)`} sizes="(min-width: 1100px) 36vw, 90vw" loading="lazy" />
              </span>
            )}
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
