import type { CSSProperties } from 'react';

export type Fact = { value: number; label: string };

/**
 * Dürüst "rakamlar" şeridi (cetvel): değerler içerik dizilerinin uzunluğundan türetilir (page.tsx), burada elle yazılmaz.
 * Sayı sunucu çıktısında gerçek metindir; kaydırmayla sayma yalnızca CSS'te (@property, seviye >= 2) ve dekoratiftir.
 */
export function FactsBand({ items }: { items: readonly Fact[] }) {
  return (
    <section className="ky-facts" aria-label="KARAYS rakamlarla">
      <div className="ky-wrap">
        <ul className="ky-facts__row">
          {items.map((f) => (
            <li key={f.label}>
              <b className="ky-fact-num">
                <span className="ky-fact-real">{f.value}</span>
                <span aria-hidden className="ky-fact-count" style={{ '--ky-c': f.value } as CSSProperties} />
              </b>
              <span className="ky-fact-label">{f.label}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
