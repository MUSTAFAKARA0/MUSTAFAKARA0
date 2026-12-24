import type { Modul } from '@/i18n/cekirdek';
import { KARAY_FORMU } from '@/i18n/tr/karay/form';
import { KARAY_MENU } from '@/i18n/tr/karay/menu';
import { KARAY_VITRIN } from '@/i18n/tr/karay/vitrin';
import { ARAYUZ } from '@/i18n/tr/ortak/arayuz';
import { DOGRULAMA } from '@/i18n/tr/ortak/dogrulama';
import { TEMA_ONIZLEME } from '@/i18n/tr/ortak/tema-onizleme';
import { BICIM } from '@/i18n/tr/ortak/bicim';
import { ARAMA } from '@/i18n/tr/site/arama';
import { BOS_DURUM } from '@/i18n/tr/site/bos-durum';
import { GALERI } from '@/i18n/tr/site/galeri';
import { HARITA } from '@/i18n/tr/site/harita';
import { ILAN_ALANLARI } from '@/i18n/tr/site/ilan-alanlari';
import { ILAN_ILETISIM } from '@/i18n/tr/site/ilan-iletisim';
import { ILAN_KARTI } from '@/i18n/tr/site/ilan-karti';
import { KARSILASTIR } from '@/i18n/tr/site/karsilastir';
import { ILAN } from '@/i18n/tr/taksonomi/ilan';
import { KATALOG } from '@/i18n/tr/taksonomi/katalog';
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

/** İlan arama ve ilan sayfası (S2) */
const ILAN_MODULLERI: readonly Modul[] = [BICIM, ARAMA, BOS_DURUM, GALERI, HARITA, ILAN_ALANLARI, ILAN_ILETISIM, ILAN_KARTI, KARSILASTIR, ILAN, KATALOG];

/**
 * İngilizce ofis sitesinde istemciye verilen modüller (kök düzendeki DilSaglayici). `useT` çağıran her 'use client'
 * dosyasının ve onun kullandığı ortak bileşen/kancanın modülü burada olmalıdır; eksikse birim testi düşer. Yalnız sunucuda
 * okunan modül eklenmez (sayfa verisini büyütür). Sunum gibi tek sayfalık metin kendi sağlayıcısıyla verilir.
 */
export const SITE_ISTEMCI_MODULLERI: readonly Modul[] = [
  DIL, ARAYUZ, DOGRULAMA,
  UST_CUBUK, CEREZ, HATA,
  ...ILAN_MODULLERI,
  ...FORM_MODULLERI,
];

/** karays.com İngilizce sayfası (app/karay/layout.tsx): dil seçici, üst menü, form, tema vitrini, çerez bildirimi */
export const KARAY_ISTEMCI_MODULLERI: readonly Modul[] = [DIL, ARAYUZ, CEREZ, KARAY_MENU, KARAY_FORMU, KARAY_VITRIN, TEMA_ONIZLEME];
