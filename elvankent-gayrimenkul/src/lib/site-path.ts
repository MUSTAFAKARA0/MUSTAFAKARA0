/**
 * Yönlendirme hedefi olarak yalnız aynı sitedeki yol: "/" ile başlar, ikinci karakter "/" ya da "\" değildir,
 * hiçbir yerinde ters bölü veya denetim karakteri yoktur (tarayıcı sekme ve satır sonunu adresten atar, yol
 * başka bir siteye dönüşebilir). Uymayan her değer ana sayfaya düşer.
 */
export function safeSitePath(value: string | null | undefined): string {
  return value && /^\/(?!\/)[^\\\u0000-\u001f\u007f]*$/.test(value) ? value : '/';
}
