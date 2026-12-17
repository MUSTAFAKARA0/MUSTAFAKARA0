import { STEPS } from '@/components/karay/content';
import { LineIcon, type IconName } from '@/components/karay/plan-drawings';

const STEP_ICONS: readonly IconName[] = ['marka', 'crm', 'yayin'];

/**
 * Nasıl çalışır (APEX, 2027): üç aşama, lacivert sahne. Geniş ekranda sahne sabitlenir ve aşamalar kaydırmayla sırayla
 * öne çıkar, ilerleme çizgisi dolar (scroll-scenes.tsx, GSAP ScrollTrigger; "hareketi azalt"ta kapalı). Sunucu çıktısında
 * ve JavaScript'siz üç aşama da eksiksiz, okunur ve sıralıdır (gerçek bir sıra olduğu için numaralıdır).
 */
export function SetupSteps() {
  return (
    <div className="ky-how">
      <div className="ky-how__track" aria-hidden="true">
        <i className="ky-how__fill" />
      </div>
      <ol className="ky-how__list">
        {STEPS.map((s, i) => (
          <li key={s.title} className="ky-how__step" data-step={i}>
            <span className="ky-how__num" aria-hidden="true">
              {i + 1}
            </span>
            <span className="ky-how__ico" aria-hidden="true">
              <LineIcon name={STEP_ICONS[i] ?? 'yayin'} />
            </span>
            <h3>
              <span className="sr-only">Adım {i + 1}: </span>
              {s.title}
            </h3>
            <p>{s.text}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
