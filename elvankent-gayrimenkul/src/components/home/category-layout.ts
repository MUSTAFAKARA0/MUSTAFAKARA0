/**
 * Kategori bento ızgarası (ana sayfa). Geniş ekranda 4 sütun × 2 satır: ilk karo 2×2. Kalan karolar boş hücre
 * bırakmayacak şekilde genişler: 3 karoda ikisi de 2 sütun; 4 karoda son karo 2 sütun. 2 karoda iki eşit sütun.
 * Saf işlev (tests/unit/office-site-redesign.test.mjs OSR-03).
 */
export interface TileSpan {
  cols: 1 | 2;
  rows: 1 | 2;
}

export function categoryGrid(n: number): { lgColumns: number; lgRows: number; span: (i: number) => TileSpan } {
  const lg = n >= 3;
  return {
    lgColumns: lg ? 4 : 0,
    lgRows: lg ? 2 : 0,
    span: (i) => {
      if (!lg) return { cols: 1, rows: 1 };
      if (i === 0) return { cols: 2, rows: 2 };
      if (n === 3 || (n === 4 && i === 3)) return { cols: 2, rows: 1 };
      return { cols: 1, rows: 1 };
    },
  };
}

/** Karonun geniş ekran sınıfları (Tailwind sınıfları sabit metindir; üretilmez) */
export function tileClass(s: TileSpan): string {
  return [s.cols === 2 ? 'lg:col-span-2' : '', s.rows === 2 ? 'lg:row-span-2' : ''].filter(Boolean).join(' ');
}
