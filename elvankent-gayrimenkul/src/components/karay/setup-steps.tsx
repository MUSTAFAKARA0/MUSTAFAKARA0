import { STEPS } from '@/components/karay/content';
import { LineIcon, type IconName } from '@/components/karay/plan-drawings';
import { Reveal } from '@/components/karay/reveal';

const STEP_ICONS: readonly IconName[] = ['crm', 'marka', 'alan', 'yayin'];

/** Kurulum: formdan yayına dört adım; plan çizgisi kaydırmayla uzar (yalnızca CSS, seviye >= 2) */
export function SetupSteps() {
  return (
    <div className="ky-steps">
      <div className="ky-steps__line" aria-hidden="true">
        <i />
      </div>
      <ol>
        {STEPS.map((s, i) => (
          <Reveal as="li" key={s.title} i={i}>
            <LineIcon name={STEP_ICONS[i] ?? 'yayin'} />
            <span className="ky-mono">
              Adım {i + 1}/{STEPS.length}
            </span>
            <h3>{s.title}</h3>
            <p>{s.text}</p>
          </Reveal>
        ))}
      </ol>
    </div>
  );
}
