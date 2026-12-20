/**
 * Kiracı sitesinin "dış" (ziyaretçinin gördüğü) yolu.
 *
 * Proxy, kiracı sayfalarını `/t/{anahtar}{yol}` iç rotasına yeniden yazar. ISR ile üretilen
 * sayfalarda (ilan, bölge ve blog detayı) sunucudaki `usePathname()` bu iç yolu, tarayıcıdaki
 * ise dış yolu (`/bolgeler/…`) döndürür. Yola bağlı her çizim kararı bu yardımcıdan geçmelidir;
 * aksi hâlde sunucu ve istemci farklı HTML üretir (React #418 hydration hatası).
 */
const TENANT_PREFIX = /^\/t\/[^/]+(?=\/|$)/;

/** `/t/{anahtar}` iç önekini kaldırır; önek yoksa yolu olduğu gibi döndürür. */
export function stripTenantPrefix(pathname: string): string {
  return pathname.replace(TENANT_PREFIX, '') || '/';
}
