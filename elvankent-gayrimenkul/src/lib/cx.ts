/**
 * Hafif sınıf birleştirici (tailwind-merge yok). Çakışan Tailwind sınıfı ÇÖZMEZ: yalnızca çakışması olmayan,
 * istemci paketine girdiği için küçük kalması gereken bileşenlerde (KARAYS sayfasının marka görselleri) kullanılır.
 */
export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}
