/**
 * Yönlendirme hedefi olarak yalnız aynı sitedeki yol: "/" ile başlar, ikinci karakter "/" ya da "\" değildir,
 * hiçbir yerinde ters bölü veya denetim karakteri yoktur (tarayıcı sekme ve satır sonunu adresten atar, yol
 * başka bir siteye dönüşebilir). Uymayan her değer ana sayfaya düşer.
 * ASCII dışı karakterler ve boşluk yüzde kodlanır: Location başlığı bunları kabul etmez (sayfa 500 verir).
 */
export function safeSitePath(value: string | null | undefined): string {
  if (!value || !/^\/(?!\/)[^\\\u0000-\u001f\u007f]*$/.test(value)) return '/';
  return value.replace(/[^\u0021-\u007e]+/g, encodeURIComponent);
}
