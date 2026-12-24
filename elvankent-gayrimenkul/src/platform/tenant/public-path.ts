import { dilYolu } from '@/i18n/yol';

/**
 * Kiracı sitesinin "dış" (ziyaretçinin gördüğü) yolu, dil öneki olmadan.
 *
 * Proxy, kiracı sayfalarını `/t/{anahtar}{yol}` iç rotasına yeniden yazar. ISR ile üretilen
 * sayfalarda (ilan, bölge ve blog detayı) sunucudaki `usePathname()` bu iç yolu, tarayıcıdaki
 * ise dış yolu (`/bolgeler/…`) döndürür. Yola bağlı her çizim kararı bu yardımcıdan geçmelidir;
 * aksi hâlde sunucu ve istemci farklı HTML üretir (React #418 hydration hatası).
 * İngilizcede iç yol `/t/en~{anahtar}/x`, dış yol `/en/x`; ikisi de `/x` verir.
 */
const TENANT_PREFIX = /^\/t\/([^/]+)(?=\/|$)/;

/** `/t/{anahtar}` iç önekini ve `/en` dil önekini kaldırır; önek yoksa yolu olduğu gibi döndürür. */
export function stripTenantPrefix(pathname: string): string {
  const m = TENANT_PREFIX.exec(pathname);
  const path = m ? pathname.slice(m[0].length) || '/' : pathname || '/';
  // Dil anahtarda ise yol zaten öneksizdir (iki kez ayıklanmaz)
  return m && decodeURIComponent(m[1]).startsWith('en~') ? path : dilYolu(path).path;
}
