import { NotFoundView } from '@/components/common/error-view';
import { RootNotFound } from '@/components/common/root-not-found';
import { kiraciBilinmiyor } from '@/site-config/load';

/**
 * Markalı 404 (site çerçevesi içinde). Bu adreste kiracı yoksa / askıdaysa kök düzen çerçevesizdir ve sade kök 404 çizilir.
 * İstek başlığı OKUNMAZ (ISR sayfalarını düşürür); karar düzenin istek belleğindedir (cozSiteTenant).
 */
export default function TenantNotFound() {
  return kiraciBilinmiyor() ? <RootNotFound /> : <NotFoundView />;
}
