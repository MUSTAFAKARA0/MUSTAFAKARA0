import { Fragment, type CSSProperties } from 'react';

/**
 * Başlığı kelime kelime maske içinde sarar (yalnızca CSS animasyonuyla, seviye >= 2'de aşağıdan yukarı kayar; metin hiç
 * saydamlaşmaz). Sunucu çıktısı düz, eksiksiz metindir; sözcükler arasında gerçek boşluk korunur (ekran okuyucu ve kopyalama).
 */
export function SplitWords({ text, start = 0 }: { text: string; start?: number }) {
  const words = text.split(' ');
  return (
    <>
      {words.map((w, i) => (
        <Fragment key={`${i}-${w}`}>
          <span className="ky-w">
            <span style={{ '--i': start + i } as CSSProperties}>{w}</span>
          </span>
          {i < words.length - 1 ? ' ' : null}
        </Fragment>
      ))}
    </>
  );
}
