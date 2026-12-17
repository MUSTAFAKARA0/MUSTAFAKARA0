/*
 * KARAYS sayfası simgeleri: özellik ve kurulum adımlarındaki küçük çizgi simgeleri (24x24, aria-hidden) ve güvenlik haritasının
 * parsel anahtarları. Cephe şeridi, kat planı ve parsel çizimleri "Vitrin" yenilemesinde kaldırıldı (gerçek görseller kullanılır).
 */

/** Kadastro haritasındaki parsel anahtarları (yalnızca tür için; çizim kaldırıldı) */
export const FOOTPRINTS = {
  mine: 'M10 52V16h34v36M44 28h38v24H10M20 24h8M20 34h8M54 36h10M54 44h10',
  B: 'M8 36H72M16 36V14h22v22M38 22h26v14M22 20h8',
  C: 'M8 40V10h30v30zM8 24H38M20 10v24',
  D: 'M6 8H40V60H6zM6 30H40M18 8v22M28 30v30',
  E: 'M6 40V10h26v30zM32 22h24v18H32M12 16h8',
  F: 'M6 36V10h24v26zM6 22h24',
  G: 'M6 30H70M12 30V10h20v20M32 18h22v12',
} as const;

/** Küçük işaret simgeleri (24x24 çizgi) */
export const ICONS = {
  web: 'M3 5h18v14H3zM3 9h18M6 7h.01M9 7h.01M7 13h6M7 16h10',
  ilan: 'M5 21V4h9v17M14 9h5v12M8 8h3M8 12h3M8 16h3M3 21h18',
  crm: 'M9 8a3 3 0 1 0 0 .01M3 20c0-3.5 2.7-5.5 6-5.5s6 2 6 5.5M16 7.5a2.5 2.5 0 1 1 0 5M17 15c2.4.4 4 2 4 4.5',
  talep: 'M3 13l3-8h12l3 8v6H3zM3 13h5l1 2h6l1-2h5',
  marka: 'M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2s0-2 1.5-2h2a3 3 0 0 0 3-3c0-5-4-11-8-11zM7.5 11h.01M10 7.5h.01M14.5 7.5h.01',
  yayin: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 9.5a2.5 2.5 0 1 0 .01 0',
  seo: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L21 21',
  alan: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  mobil: 'M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM11 18h2',
  olcum: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  guvenlik: 'M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6zM8.5 12l2.5 2.5 4.5-5',
  surum: 'M6 3h8l4 4v14H6zM14 3v4h4M12 11v4l2.5 1.5',
  match: 'M9 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM15 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z',
  sunum: 'M3 4h18v12H3zM12 16v4M8 20h8M7 12l3-3 3 2 4-4',
  gorev: 'M4 5h16v15H4zM4 10h16M8 3v4M16 3v4M8 15l2 2 4-4',
  satis: 'M3 4h18l-7 8v6l-4 2v-8z',
  ekip: 'M8 8a3 3 0 1 0 0 .01M3 20c0-3 2.2-5 5-5s5 2 5 5M16 20v-6M20 20V10',
} as const;

export type IconName = keyof typeof ICONS;

export function LineIcon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg className={className ?? 'ky-ic'} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={ICONS[name]} />
    </svg>
  );
}
