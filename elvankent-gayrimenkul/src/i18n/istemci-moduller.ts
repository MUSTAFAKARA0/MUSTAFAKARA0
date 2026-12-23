import type { Modul } from '@/i18n/cekirdek';
import { DIL } from '@/i18n/tr/site/dil';

/**
 * İngilizce ofis sitesinde istemciye verilen modüller (kök düzendeki DilSaglayici). `useT` çağıran her 'use client'
 * dosyasının modülü burada olmalıdır; eksikse birim testi düşer. Sunum gibi tek sayfalık metin kendi sağlayıcısıyla verilir.
 */
export const SITE_ISTEMCI_MODULLERI: readonly Modul[] = [DIL];
