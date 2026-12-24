/**
 * İngilizcesi hazır platform konsolu ekranları (tam yol). Dil seçimi YALNIZ bu ekranları etkiler: öteki konsol ekranları
 * kabuğu ve işlem iletileriyle birlikte bütünüyle Türkçedir. Listedeki her sayfa `konsolDili()` çağırır (i18n-konsol.test.mjs).
 */
export const KONSOL_CEVRILEN: ReadonlySet<string> = new Set([
  '/platform',
  '/platform/giris',
  '/platform/sifremi-unuttum',
  '/platform/sifre-yenile',
  '/platform/organizasyonlar',
  '/platform/organizasyonlar/yeni',
  '/platform/siteler',
  '/platform/siteler/yeni',
]);

export const konsolYoluCevrildi = (yol: string | null | undefined): boolean => KONSOL_CEVRILEN.has((yol ?? '').replace(/(?<=.)\/$/, ''));
