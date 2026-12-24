import type { Modul } from '@/i18n/cekirdek';
import { ARAYUZ } from '@/i18n/tr/ortak/arayuz';
import { DOGRULAMA } from '@/i18n/tr/ortak/dogrulama';
import { DIL } from '@/i18n/tr/site/dil';
import { CEREZ } from '@/i18n/tr/site/cerez';
import { HATA } from '@/i18n/tr/site/hata';
import { UST_CUBUK } from '@/i18n/tr/site/ust-cubuk';

/**
 * İngilizce ofis sitesinde istemciye verilen modüller (kök düzendeki DilSaglayici). `useT` çağıran her 'use client'
 * dosyasının ve onun kullandığı ortak bileşen/kancanın modülü burada olmalıdır; eksikse birim testi düşer. Yalnız sunucuda
 * okunan modül eklenmez (sayfa verisini büyütür). Sunum gibi tek sayfalık metin kendi sağlayıcısıyla verilir.
 */
export const SITE_ISTEMCI_MODULLERI: readonly Modul[] = [
  DIL, ARAYUZ, DOGRULAMA,
  UST_CUBUK, CEREZ, HATA,
];
