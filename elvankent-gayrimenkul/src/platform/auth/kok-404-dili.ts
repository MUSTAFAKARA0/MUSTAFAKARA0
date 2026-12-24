import 'server-only';
import { cache } from 'react';
import { cookies, headers } from 'next/headers';
import type { Locale } from '@/i18n/cekirdek';
import { karayDiliAcik } from '@/i18n/karay-dil';
import { setLocale } from '@/i18n/sunucu';
import { KONSOL_DIL_CEREZI, konsolDili, PANEL_DIL_CEREZI, panelDili, panelDiliAcik } from '@/platform/auth/panel-dili';
import { SITE_LOCALE_HEADER } from '@/platform/tenant/dil-anahtari';

/**
 * Hiçbir rotayla eşleşmeyen adresin (app/global-not-found.tsx) dili. karays.com'da dil adresten gelir (/en/…; başlığı proxy yazar),
 * ofis panelinde ve platform konsolunda kullanıcının seçiminden (çerezler yalnız /admin ve yalnız /platform altında gönderilir);
 * başka her yerde Türkçedir.
 *
 * İki anahtar da (PANEL_DIL, KARAY_DIL) kapalıyken istek OKUNMAZ: sayfa bugünkü gibi derlemede üretilir. Biri derlemede açıksa
 * yalnız bu 404 sayfası istek anında çizilir. Anahtar derlemeden sonra açılırsa sayfa bir sonraki derlemeye kadar Türkçe kalır.
 */
export const kok404Dili = cache(async (): Promise<{ dil: Locale; panel: boolean }> => {
  if (!panelDiliAcik() && !karayDiliAcik()) return { dil: 'tr', panel: false };
  if ((await headers()).get(SITE_LOCALE_HEADER) === 'en') {
    setLocale('en');
    return { dil: 'en', panel: false };
  }
  const cerezler = await cookies();
  if (cerezler.has(KONSOL_DIL_CEREZI)) return { dil: await konsolDili(), panel: true };
  const panel = cerezler.has(PANEL_DIL_CEREZI);
  return { dil: panel ? await panelDili() : 'tr', panel };
});
