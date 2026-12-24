/**
 * Sayısı ayrı biçimlenen cümle ("**12** ilan"): cümle sözlükte bütündür ('{n} ilan'), sayı kalın/büyük çizilir, geri kalanı
 * buradan alınır. Sayı iki dilde de cümlenin başındadır (tests/unit/i18n-cerceve.test.mjs denetler).
 */
export function sayidanSonra(metin: string, sayi: string | number): string {
  const s = String(sayi);
  return metin.startsWith(s) ? metin.slice(s.length) : metin;
}
