/**
 * Sağ alttaki WhatsApp kısayolunun görünürlük kararı (saf fonksiyon; birim testli).
 *
 * Proxy, kiracı sayfalarını `/t/{anahtar}{yol}` iç rotasına yeniden yazar. ISR ile üretilen
 * sayfalarda (ör. ilan detayı) sunucudaki `usePathname()` bu iç yolu, tarayıcıdaki ise dış
 * yolu (`/ilan/…`) döndürebilir. Karar iç önek ayıklanarak verilir; böylece sunucu ve
 * istemci aynı sonucu üretir (aksi hâlde React #418 hydration hatası oluşur).
 */
const TENANT_PREFIX = /^\/t\/[^/]+(?=\/|$)/;

/** `/t/{anahtar}` iç önekini kaldırır; önek yoksa yolu olduğu gibi döndürür. */
export function stripTenantPrefix(pathname: string): string {
  return pathname.replace(TENANT_PREFIX, '') || '/';
}

/** İlan detayında (alt iletişim çubuğu var) ve karşılaştırma sayfasında kısayol gizlenir. */
export function showFloatingWhatsApp(pathname: string): boolean {
  const path = stripTenantPrefix(pathname);
  return !path.startsWith('/ilan/') && !path.startsWith('/karsilastir');
}
