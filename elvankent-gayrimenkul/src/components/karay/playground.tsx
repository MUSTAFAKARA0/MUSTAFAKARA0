'use client';

import { useId, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { HOUSE_PATH } from '@/components/karay/plan-drawings';
import { DEFAULT_OFFICE, LAYOUTS, MAX_OFFICE, PALETTES, SAMPLE_LISTINGS, officeMark, officeSlug, type LayoutId } from '@/components/karay/playground-data';

/** Radyo grubunda ok tuşlarıyla gezinti (roving tabindex): seçim odakla birlikte değişir */
function arrowNav(e: KeyboardEvent<HTMLElement>, count: number, current: number, pick: (i: number) => void) {
  const delta = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!delta) return;
  e.preventDefault();
  const next = (current + delta + count) % count;
  pick(next);
  requestAnimationFrame(() => (e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[next] as HTMLElement | undefined)?.focus());
}

/**
 * Oyun alanı: ofis adı, palet (6) ve düzen (3) seçilir; mini ofis sitesi anında değişir. Ad düz metin olarak çizilir (HTML
 * yorumlanmaz), en çok MAX_OFFICE karakter; boşsa "Ofisiniz". Paletler ve düzenler gerçek temaların sadeleştirilmiş örneğidir.
 */
export function Playground() {
  const id = useId();
  const [name, setName] = useState(DEFAULT_OFFICE);
  const [pal, setPal] = useState(0);
  const [lay, setLay] = useState<LayoutId>('klasik');
  const p = PALETTES[pal];
  const shown = name.trim() || 'Ofisiniz';
  const vars = { '--m-bg': p.bg, '--m-surf': p.surf, '--m-ink': p.ink, '--m-ink2': p.ink2, '--m-pri': p.pri, '--m-on': p.on, '--m-acc': p.acc, '--m-line': p.line } as CSSProperties;
  const layIdx = LAYOUTS.findIndex((l) => l.id === lay);
  return (
    <div className="ky-pg" data-lay={lay} style={vars}>
      <form className="ky-pg__ctl ky-pc" onSubmit={(e) => e.preventDefault()}>
        <div className="ky-pc__in">
          <fieldset>
            <legend className="ky-mono">
              <label htmlFor={`${id}-name`}>Ofis adı</label>
            </legend>
            <input id={`${id}-name`} className="ky-pg__name" type="text" value={name} maxLength={MAX_OFFICE} autoComplete="off" onChange={(e) => setName(e.target.value)} />
          </fieldset>
          <fieldset>
            <legend className="ky-mono">
              Palet <b>{p.name}</b>
            </legend>
            <div className="ky-pals" role="radiogroup" aria-label="Palet" onKeyDown={(e) => arrowNav(e, PALETTES.length, pal, setPal)}>
              {PALETTES.map((x, i) => (
                <button
                  key={x.id}
                  type="button"
                  role="radio"
                  aria-checked={i === pal}
                  aria-label={x.name}
                  tabIndex={i === pal ? 0 : -1}
                  style={{ '--m-pri': x.pri, '--m-acc': x.acc } as CSSProperties}
                  onClick={() => setPal(i)}
                >
                  <i />
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="ky-mono">Düzen</legend>
            <div className="ky-seg" role="radiogroup" aria-label="Düzen" onKeyDown={(e) => arrowNav(e, LAYOUTS.length, layIdx, (i) => setLay(LAYOUTS[i].id))}>
              {LAYOUTS.map((l) => (
                <button key={l.id} type="button" role="radio" aria-checked={l.id === lay} tabIndex={l.id === lay ? 0 : -1} onClick={() => setLay(l.id)}>
                  {l.name}
                </button>
              ))}
            </div>
          </fieldset>
          <p className="ky-pg__hint">Paletler ve düzenler, gerçek tema ailelerinin sadeleştirilmiş örneğidir (yaklaşık önizleme).</p>
        </div>
      </form>

      <div className="ky-ms" role="group" aria-label="Mini ofis sitesi önizlemesi">
        <div className="ky-ms__bar">
          <span className="ky-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className="ky-url ky-mono">{officeSlug(shown)}.com</span>
        </div>
        <div className="ky-ms__head">
          <span className="ky-ms__mark" aria-hidden="true">
            {officeMark(shown)}
          </span>
          <b>{shown}</b>
          <span className="ky-ms__nav" aria-hidden="true">
            <i>Satılık</i>
            <i>Kiralık</i>
            <i>Bölgeler</i>
            <i className="ky-ms__cta">Bize ulaşın</i>
          </span>
        </div>
        <div className="ky-ms__hero">
          <div className="ky-ms__txt">
            <small>ÖRNEK EMLAK OFİSİ</small>
            <h3>Size uygun gayrimenkulü bulun.</h3>
            <p>Ankara&apos;da satılık ve kiralık gayrimenkulü güvenle bulun.</p>
            <span className="ky-ms__search" aria-hidden="true">
              <i>Konum</i>
              <i>Tür</i>
              <i className="go">Ara</i>
            </span>
          </div>
          <svg className="ky-ms__art" viewBox="0 0 160 96" aria-hidden="true" focusable="false">
            <path d={HOUSE_PATH} />
          </svg>
        </div>
        <ul className="ky-ms__list" aria-hidden="true">
          {SAMPLE_LISTINGS.map((l) => (
            <li key={l.title}>
              <svg viewBox="0 0 160 96">
                <path d={HOUSE_PATH} />
              </svg>
              <b>{l.title}</b>
              <span>{l.price}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
