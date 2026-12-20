/**
 * Sağ alttaki WhatsApp kısayolunun görünürlük kararı (saf fonksiyon; birim testli).
 *
 * Karar kiracı iç öneki (`/t/{anahtar}`) ayıklanmış yolla verilir; böylece ISR sunucusu ve
 * istemci aynı sonucu üretir (bkz. `@/platform/tenant/public-path`).
 */
import { stripTenantPrefix } from '@/platform/tenant/public-path';

export { stripTenantPrefix };

/** İlan detayında (alt iletişim çubuğu var) ve karşılaştırma sayfasında kısayol gizlenir. */
export function showFloatingWhatsApp(pathname: string): boolean {
  const path = stripTenantPrefix(pathname);
  return !path.startsWith('/ilan/') && !path.startsWith('/karsilastir');
}
