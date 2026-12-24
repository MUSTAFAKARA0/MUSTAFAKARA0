/**
 * Platform konsolunun bütün ekranlarının İngilizcesi hazırdır: konsol adresi olan her yol çevrilmiş sayılır. Dil seçimi ofis
 * paneline ve sitelere geçmez. Her konsol sayfası `konsolDili()` çağırır (i18n-konsol.test.mjs).
 */
export const konsolYoluCevrildi = (yol: string | null | undefined): boolean => /^\/platform(\/[\w-]+)*\/?$/.test(yol ?? '');
