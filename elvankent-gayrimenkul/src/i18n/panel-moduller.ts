import type { Modul } from '@/i18n/cekirdek';
import { ARAYUZ } from '@/i18n/tr/ortak/arayuz';
import { BICIM } from '@/i18n/tr/ortak/bicim';
import { DOGRULAMA } from '@/i18n/tr/ortak/dogrulama';
import { ILETISIM } from '@/i18n/tr/ortak/iletisim';
import { KRITER } from '@/i18n/tr/ortak/kriter';
import { KRITER_FORMU } from '@/i18n/tr/ortak/kriter-formu';
import { DAVET } from '@/i18n/tr/panel/davet';
import { IKI_ADIM } from '@/i18n/tr/panel/dogrulama';
import { IKI_ADIM_KURALI } from '@/i18n/tr/panel/dogrulama-kurali';
import { ESLESME_ISARETI } from '@/i18n/tr/panel/eslesme-isareti';
import { GIRIS } from '@/i18n/tr/panel/giris';
import { KABUK } from '@/i18n/tr/panel/kabuk';
import { KRITER_PANELI } from '@/i18n/tr/panel/kriter-paneli';
import { KURULUM } from '@/i18n/tr/panel/kurulum';
import { MUSTERI_FORMU } from '@/i18n/tr/panel/musteri-formu';
import { PANEL_ORTAK } from '@/i18n/tr/panel/ortak';
import { CRM } from '@/i18n/tr/taksonomi/crm';

/**
 * İngilizce panelde istemciye verilen modüller. Kabuk listesi HER panel sayfasına gider (kök düzen): yalnız kabuk ve her
 * yerde kullanılan ortak parçalar. Bir ekranın istemci metinleri kendi listesiyle, yalnız o ekranda verilir:
 *   <PanelSozluk moduller={…}>…</PanelSozluk>   (components/panel/panel-sozluk.tsx)
 * Yalnız sunucuda okunan modül eklenmez. Eksik modülü birim testi yakalar (i18n-panel.test.mjs).
 */
export const PANEL_KABUK_MODULLERI: readonly Modul[] = [ARAYUZ, DOGRULAMA, BICIM, PANEL_ORTAK, KABUK];
/** Giriş, şifre, davet ve doğrulama ekranları (AuthCard) */
export const GIRIS_MODULLERI: readonly Modul[] = [GIRIS, DAVET, IKI_ADIM];
/** Hesabım ve Kullanıcılar: şifre formu, iki adımlı doğrulama kuralı */
export const HESAP_MODULLERI: readonly Modul[] = [GIRIS, IKI_ADIM_KURALI];
export const KURULUM_MODULLERI: readonly Modul[] = [KURULUM];
/** Yeni müşteri penceresi; müşteri kartının Profil ve Yönetim sekmeleri */
export const MUSTERI_FORMU_MODULLERI: readonly Modul[] = [MUSTERI_FORMU, ILETISIM, CRM];
/** Arama kriteri listesi ve düzenleyicisi (müşteri kartı; talep ayrıntısı aynı düzenleyiciyi açar) */
export const KRITER_MODULLERI: readonly Modul[] = [KRITER_PANELI, KRITER, KRITER_FORMU, CRM];
/** "Müşteriye ilettim / İlgisiz" düğmeleri */
export const ESLESME_MODULLERI: readonly Modul[] = [ESLESME_ISARETI];
