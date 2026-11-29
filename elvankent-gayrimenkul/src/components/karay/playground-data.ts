/*
 * Oyun alanı verisi (beyaz etiket mini sitesi). Paletler gerçek tema ailelerinin SADELEŞTİRİLMİŞ örnekleridir ("yaklaşık
 * önizleme"); katalogdan (site-factory) içe aktarma yoktur, karay katman sınırı gereği veri burada tutulur. Bu dosya
 * istemci paketine girer: ağır bağımlılık içe aktarmaz.
 */
export type Palette = { id: string; name: string; bg: string; surf: string; ink: string; ink2: string; pri: string; on: string; acc: string; line: string };

export const PALETTES: readonly Palette[] = [
  { id: 'zumrut', name: 'Zümrüt', bg: '#f4f8f5', surf: '#ffffff', ink: '#0f2a21', ink2: '#44594f', pri: '#0b5d44', on: '#ffffff', acc: '#d49a2c', line: '#cfe0d6' },
  { id: 'lacivert', name: 'Lacivert', bg: '#f3f6fc', surf: '#ffffff', ink: '#0e1d3d', ink2: '#44547a', pri: '#1c3f8f', on: '#ffffff', acc: '#e0a526', line: '#cdd8ee' },
  { id: 'bordo', name: 'Bordo', bg: '#fbf5f4', surf: '#ffffff', ink: '#2c1215', ink2: '#6b4a4d', pri: '#8b1e2d', on: '#ffffff', acc: '#c78a3a', line: '#ecd5d3' },
  { id: 'komur', name: 'Kömür', bg: '#f4f4f5', surf: '#ffffff', ink: '#17181c', ink2: '#55575f', pri: '#26272d', on: '#ffffff', acc: '#d9822b', line: '#dcdce0' },
  { id: 'okyanus', name: 'Okyanus', bg: '#f1f9fb', surf: '#ffffff', ink: '#08303a', ink2: '#41666f', pri: '#0a7d94', on: '#ffffff', acc: '#f0a640', line: '#c9e4ea' },
  { id: 'kum', name: 'Kum', bg: '#fbf7ef', surf: '#ffffff', ink: '#2b2214', ink2: '#6a5d46', pri: '#8a6a2b', on: '#ffffff', acc: '#3fa68f', line: '#e8dcc2' },
];

export const LAYOUTS = [
  { id: 'klasik', name: 'Klasik' },
  { id: 'galeri', name: 'Galeri' },
  { id: 'vitrin', name: 'Vitrin' },
] as const;
export type LayoutId = (typeof LAYOUTS)[number]['id'];

/** Mini sitedeki örnek ilanlar: gerçek ilan değildir (önizleme içeriği) */
export const SAMPLE_LISTINGS = [
  { title: "Eryaman'da 1+1 Daire", price: '₺16.500 / ay' },
  { title: "Elvankent'te 3+1 Daire", price: '₺4.250.000' },
  { title: "Eryaman'da 5+2 Villa", price: '₺18.500.000' },
] as const;

export const DEFAULT_OFFICE = 'Örnek Emlak';
export const MAX_OFFICE = 22;

const TR: Record<string, string> = { ğ: 'g', ü: 'u', ş: 's', ı: 'i', ö: 'o', ç: 'c' };

/** Ofis adından örnek alan adı: Türkçe karakterler sadeleşir, harf/rakam dışı tireye döner */
export function officeSlug(name: string): string {
  const s = name
    .toLocaleLowerCase('tr')
    .replace(/[ğüşıöç]/g, (c) => TR[c] ?? c)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return s || 'ofisiniz';
}

/** Ad işareti: ilk harf (büyük, Türkçe kurallı); boşsa "O" */
export function officeMark(name: string): string {
  const first = Array.from(name.trim())[0];
  return first ? first.toLocaleUpperCase('tr') : 'O';
}
