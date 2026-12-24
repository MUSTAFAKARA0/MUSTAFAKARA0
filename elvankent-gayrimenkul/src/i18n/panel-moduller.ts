import type { Modul } from '@/i18n/cekirdek';
import { ARAYUZ } from '@/i18n/tr/ortak/arayuz';
import { BICIM } from '@/i18n/tr/ortak/bicim';
import { DOGRULAMA } from '@/i18n/tr/ortak/dogrulama';
import { DAVET } from '@/i18n/tr/panel/davet';
import { IKI_ADIM } from '@/i18n/tr/panel/dogrulama';
import { IKI_ADIM_KURALI } from '@/i18n/tr/panel/dogrulama-kurali';
import { GIRIS } from '@/i18n/tr/panel/giris';
import { KABUK } from '@/i18n/tr/panel/kabuk';
import { KURULUM } from '@/i18n/tr/panel/kurulum';
import { PANEL_ORTAK } from '@/i18n/tr/panel/ortak';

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
