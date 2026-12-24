import type { Modul } from '@/i18n/cekirdek';
import { ARAYUZ } from '@/i18n/tr/ortak/arayuz';
import { DOGRULAMA } from '@/i18n/tr/ortak/dogrulama';
import { ILETISIM } from '@/i18n/tr/ortak/iletisim';
import { KRITER } from '@/i18n/tr/ortak/kriter';
import { KRITER_FORMU } from '@/i18n/tr/ortak/kriter-formu';
import { ARAMA_TALEBI } from '@/i18n/tr/site/arama-talebi';
import { DIL } from '@/i18n/tr/site/dil';
import { CEREZ } from '@/i18n/tr/site/cerez';
import { HATA } from '@/i18n/tr/site/hata';
import { TALEP_FORMU } from '@/i18n/tr/site/talep-formu';
import { UST_CUBUK } from '@/i18n/tr/site/ust-cubuk';
import { DEGERLEME } from '@/i18n/tr/taksonomi/degerleme';

/** Talep formları (S3) */
const FORM_MODULLERI: readonly Modul[] = [ILETISIM, KRITER, KRITER_FORMU, ARAMA_TALEBI, TALEP_FORMU, DEGERLEME];

/**
 * İngilizce ofis sitesinde istemciye verilen modüller (kök düzendeki DilSaglayici). `useT` çağıran her 'use client'
 * dosyasının ve onun kullandığı ortak bileşen/kancanın modülü burada olmalıdır; eksikse birim testi düşer. Yalnız sunucuda
 * okunan modül eklenmez (sayfa verisini büyütür). Sunum gibi tek sayfalık metin kendi sağlayıcısıyla verilir.
 */
export const SITE_ISTEMCI_MODULLERI: readonly Modul[] = [
  DIL, ARAYUZ, DOGRULAMA,
  UST_CUBUK, CEREZ, HATA,
  ...FORM_MODULLERI,
];
