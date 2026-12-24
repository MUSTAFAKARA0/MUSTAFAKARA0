import type { Modul } from '@/i18n/cekirdek';
import { ARAYUZ } from '@/i18n/tr/ortak/arayuz';
import { BICIM } from '@/i18n/tr/ortak/bicim';
import { DOGRULAMA } from '@/i18n/tr/ortak/dogrulama';
import { ILETISIM } from '@/i18n/tr/ortak/iletisim';
import { KRITER } from '@/i18n/tr/ortak/kriter';
import { KRITER_FORMU } from '@/i18n/tr/ortak/kriter-formu';
import { TEMA_ONIZLEME } from '@/i18n/tr/ortak/tema-onizleme';
import { KONSOL_KABUK } from '@/i18n/tr/konsol/kabuk';
import { ABONELIK_KURALI } from '@/i18n/tr/konsol/abonelik-kurali';
import { KARAYS_FORMLARI } from '@/i18n/tr/konsol/karays-formlari';
import { OFIS_FORMLARI } from '@/i18n/tr/konsol/ofis-formlari';
import { OFIS_FORMU } from '@/i18n/tr/konsol/ofis-formu';
import { PLAN_FORMU } from '@/i18n/tr/konsol/plan-formu';
import { SITE_AYAR_FORMLARI } from '@/i18n/tr/konsol/site-ayar-formlari';
import { SAHIP_DAVETI } from '@/i18n/tr/konsol/sahip-daveti';
import { SITE_BILGISI } from '@/i18n/tr/konsol/site-bilgisi';
import { SITE_MENUSU } from '@/i18n/tr/konsol/site-menusu';
import { SITE_SIHIRBAZI } from '@/i18n/tr/konsol/site-sihirbazi';
import { TASARIM_SUZGECI } from '@/i18n/tr/konsol/tasarim-suzgeci';
import { ALAN_ADI } from '@/i18n/tr/panel/alan-adi';
import { ASAMA_YONETIMI } from '@/i18n/tr/panel/asama-yonetimi';
import { AYAR_FORMLARI } from '@/i18n/tr/panel/ayar-formlari';
import { BROSUR } from '@/i18n/tr/panel/brosur';
import { DAVET } from '@/i18n/tr/panel/davet';
import { IKI_ADIM } from '@/i18n/tr/panel/dogrulama';
import { IKI_ADIM_KURALI } from '@/i18n/tr/panel/dogrulama-kurali';
import { ESLESME_ISARETI } from '@/i18n/tr/panel/eslesme-isareti';
import { FATURA_BILGISI } from '@/i18n/tr/panel/fatura-bilgisi';
import { FOTOGRAF_HATASI } from '@/i18n/tr/panel/fotograf-hatasi';
import { FOTOGRAFLAR } from '@/i18n/tr/panel/fotograflar';
import { GIRIS } from '@/i18n/tr/panel/giris';
import { GOREV } from '@/i18n/tr/panel/gorev';
import { ICERIK_DUZENLEYICI } from '@/i18n/tr/panel/icerik-duzenleyici';
import { ILAN_DOGRULAMA } from '@/i18n/tr/panel/ilan-dogrulama';
import { ILAN_DUZENLEYICI } from '@/i18n/tr/panel/ilan-duzenleyici';
import { ILAN_LISTESI } from '@/i18n/tr/panel/ilan-listesi';
import { INGILIZCE_METIN } from '@/i18n/tr/panel/ingilizce-metin';
import { KABUK } from '@/i18n/tr/panel/kabuk';
import { KAYIT_DEVRI } from '@/i18n/tr/panel/kayit-devri';
import { KRITER_PANELI } from '@/i18n/tr/panel/kriter-paneli';
import { KURULUM } from '@/i18n/tr/panel/kurulum';
import { MARKA_FORMU } from '@/i18n/tr/panel/marka-formu';
import { MARKA_GORSELI } from '@/i18n/tr/panel/marka-gorseli';
import { MUSTERI_FORMU } from '@/i18n/tr/panel/musteri-formu';
import { PANEL_ORTAK } from '@/i18n/tr/panel/ortak';
import { RADAR_HARITASI } from '@/i18n/tr/panel/radar-haritasi';
import { RANDEVU_FORMU } from '@/i18n/tr/panel/randevu-formu';
import { SATIS_PANOSU } from '@/i18n/tr/panel/satis-panosu';
import { SECKI_FORMU } from '@/i18n/tr/panel/secki-formu';
import { SEO_FORMU } from '@/i18n/tr/panel/seo-formu';
import { SITE_ADRESI } from '@/i18n/tr/panel/site-adresi';
import { SITE_CUBUGU } from '@/i18n/tr/panel/site-cubugu';
import { SITE_FORMLARI } from '@/i18n/tr/panel/site-formlari';
import { SITE_TASARIMI } from '@/i18n/tr/panel/site-tasarimi';
import { TAKVIM_KAYDI } from '@/i18n/tr/panel/takvim-kaydi';
import { TALEP_EKRANI } from '@/i18n/tr/panel/talep-ekrani';
import { TALEP_FORMU } from '@/i18n/tr/panel/talep-formu';
import { UYE_FORMU } from '@/i18n/tr/panel/uye-formu';
import { ROLLER } from '@/i18n/tr/panel/roller';
import { HARITA } from '@/i18n/tr/site/harita';
import { SAATLER } from '@/i18n/tr/site/saatler';
import { CRM } from '@/i18n/tr/taksonomi/crm';
import { ILAN } from '@/i18n/tr/taksonomi/ilan';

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
/** Ayarlar ve Hesabım formları: ana sayfa metni, bildirimler, sabah özeti, kişisel bilgiler */
export const AYAR_FORMU_MODULLERI: readonly Modul[] = [AYAR_FORMLARI];
/** Ayarlar › Ana sayfa görseli */
export const MARKA_GORSELI_MODULLERI: readonly Modul[] = [MARKA_GORSELI];
/** Kullanıcılar: yeni kullanıcı penceresi, üye menüsü, bekleyen davet düğmeleri */
export const UYE_MODULLERI: readonly Modul[] = [UYE_FORMU, ROLLER];
/** Abonelik › Fatura bilgisi */
export const FATURA_MODULLERI: readonly Modul[] = [FATURA_BILGISI];
/** Alan adı ekranı (ofis paneli; konsol aynı bileşeni kullanır) */
export const ALAN_ADI_MODULLERI: readonly Modul[] = [ALAN_ADI];
export const KURULUM_MODULLERI: readonly Modul[] = [KURULUM, TEMA_ONIZLEME];
/** Talepler listesi: yeni talep penceresi */
export const YENI_TALEP_MODULLERI: readonly Modul[] = [TALEP_FORMU, CRM, ILETISIM];
/** Görev satırları, düzenleyicisi ve "Yeni görev" düğmesi: Bugün, Görevler, müşteri kartının Görevler sekmesi */
export const GOREV_MODULLERI: readonly Modul[] = [GOREV];
/** Takvimdeki kayıtlar ve zaman değiştirme penceresi */
export const TAKVIM_MODULLERI: readonly Modul[] = [TAKVIM_KAYDI];
/** Randevular: yeni randevu penceresi ve satır düğmeleri; öteki modüller aynı dosyadaki (lead-controls.tsx) talep bileşenlerinindir */
export const RANDEVU_MODULLERI: readonly Modul[] = [RANDEVU_FORMU, TALEP_EKRANI, CRM, ILETISIM];
/** Talep sayfası; pano modülü "Satış kaybedildi" penceresi içindir */
export const TALEP_MODULLERI: readonly Modul[] = [TALEP_EKRANI, RANDEVU_FORMU, SATIS_PANOSU, CRM, ILETISIM, KRITER, KRITER_FORMU, KRITER_PANELI, ...GOREV_MODULLERI];
export const SATIS_MODULLERI: readonly Modul[] = [SATIS_PANOSU, CRM];
/** Analitik › Talep Radar haritası (öteki analitik metinleri yalnız sunucudadır) */
export const RADAR_MODULLERI: readonly Modul[] = [RADAR_HARITASI];
export const ASAMA_MODULLERI: readonly Modul[] = [ASAMA_YONETIMI];
/** Kullanıcılar › Kayıt devri, Ayarlar › Danışman görünürlüğü */
export const KAYIT_DEVRI_MODULLERI: readonly Modul[] = [KAYIT_DEVRI, CRM];
/** Yeni müşteri penceresi; müşteri kartının Profil ve Yönetim sekmeleri */
export const MUSTERI_FORMU_MODULLERI: readonly Modul[] = [MUSTERI_FORMU, ILETISIM, CRM];
/** Arama kriteri listesi ve düzenleyicisi (müşteri kartı; talep ayrıntısı aynı düzenleyiciyi açar) */
export const KRITER_MODULLERI: readonly Modul[] = [KRITER_PANELI, KRITER, KRITER_FORMU, CRM];
/** "Müşteriye ilettim / İlgisiz" düğmeleri */
export const ESLESME_MODULLERI: readonly Modul[] = [ESLESME_ISARETI];
/** İlan listesi: tablo, satır menüsü, süzgeçler */
export const ILAN_LISTESI_MODULLERI: readonly Modul[] = [ILAN_LISTESI, SITE_ADRESI, ILAN];
export const YENI_ILAN_MODULLERI: readonly Modul[] = [ILAN_DUZENLEYICI, ILAN];
/** İlan düzenleyicisi; altındaki "Uygun müşteriler" listesinin düğmeleri de buradadır */
export const ILAN_DUZENLEME_MODULLERI: readonly Modul[] = [ILAN_DUZENLEYICI, ILAN_DOGRULAMA, FOTOGRAFLAR, FOTOGRAF_HATASI, SITE_ADRESI, HARITA, ILAN, ...ESLESME_MODULLERI];
/** Koleksiyonlar: seçki formu ve bağlantı düğmeleri */
export const SECKI_MODULLERI: readonly Modul[] = [SECKI_FORMU, SITE_ADRESI];
/** Yazı, sayfa ve bölge düzenleyicileri */
export const ICERIK_MODULLERI: readonly Modul[] = [ICERIK_DUZENLEYICI];
/** SEO: site geneli ayarlar ve yönlendirme penceresi */
export const SEO_MODULLERI: readonly Modul[] = [SEO_FORMU, ICERIK_DUZENLEYICI, MARKA_GORSELI, SITE_CUBUGU];
/** İlan broşürünün araç çubuğu */
export const BROSUR_MODULLERI: readonly Modul[] = [BROSUR];
/** İlan ve içerik ekranlarının altındaki isteğe bağlı İngilizce bölümü */
export const INGILIZCE_METIN_MODULLERI: readonly Modul[] = [INGILIZCE_METIN];

/** Site düzenleyicisinin ortak düğmeleri (önizle, yayınla, geri al, kaydetme çubuğu) ve sekmeleri */
export const SITE_CUBUGU_MODULLERI: readonly Modul[] = [SITE_CUBUGU];
/** Site yönetimi › header, menü, ana sayfa, footer, sayfalar, SEO */
export const SITE_FORMU_MODULLERI: readonly Modul[] = [SITE_FORMLARI, SITE_TASARIMI, TEMA_ONIZLEME, ...SITE_CUBUGU_MODULLERI];
/** Site yönetimi › Tasarım */
export const SITE_TASARIMI_MODULLERI: readonly Modul[] = [SITE_TASARIMI, TASARIM_SUZGECI, TEMA_ONIZLEME, ...SITE_CUBUGU_MODULLERI];
/** Site yönetimi › Genel ve İletişim; Marka ve Görünüm */
export const MARKA_MODULLERI: readonly Modul[] = [MARKA_FORMU, MARKA_GORSELI, SITE_TASARIMI, TEMA_ONIZLEME, SAATLER, HARITA, ILAN, ...SITE_CUBUGU_MODULLERI];

/** Platform konsolu: İngilizcesi hazır ekranların kabuğu (app/platform/layout.tsx) ve o ekranların kendi istemci metinleri */
export const KONSOL_KABUK_MODULLERI: readonly Modul[] = [ARAYUZ, DOGRULAMA, BICIM, PANEL_ORTAK, KONSOL_KABUK];
const OFIS_ACILISI: readonly Modul[] = [OFIS_FORMU, SAHIP_DAVETI];
/** Yeni ofis; plan formu aynı dosyadadır (org-controls.tsx) */
export const YENI_OFIS_MODULLERI: readonly Modul[] = [...OFIS_ACILISI, OFIS_FORMLARI, ABONELIK_KURALI];
export const SITE_LISTESI_MODULLERI: readonly Modul[] = [SITE_MENUSU, SITE_CUBUGU];
export const SITE_SIHIRBAZI_MODULLERI: readonly Modul[] = [SITE_SIHIRBAZI, SITE_BILGISI, TASARIM_SUZGECI, ...OFIS_ACILISI];
/** Konsol › ofis sayfası: plan, dönem uzatma, davet, ilk kurulum, notlar (alan adı kartı kendi listesini verir) */
export const OFIS_SAYFASI_MODULLERI: readonly Modul[] = [OFIS_FORMLARI, ABONELIK_KURALI, KARAYS_FORMLARI, SITE_CUBUGU, ...OFIS_ACILISI];
export const KARAYS_TALEP_MODULLERI: readonly Modul[] = [KARAYS_FORMLARI, SITE_CUBUGU];
/** Konsol › KARAYS ayarları; kaydetme çubuğu site düzenleyicisiyle ortaktır */
export const KARAYS_AYARLARI_MODULLERI: readonly Modul[] = [KARAYS_FORMLARI, SITE_CUBUGU];
export const PLAN_FORMU_MODULLERI: readonly Modul[] = [PLAN_FORMU];
/** Site Kontrol Merkezi › Genel (site durumu) ve Özellikler */
export const SITE_AYAR_MODULLERI: readonly Modul[] = [SITE_AYAR_FORMLARI, SITE_CUBUGU];
export const TASARIM_KATALOGU_MODULLERI: readonly Modul[] = [SITE_AYAR_FORMLARI, TASARIM_SUZGECI];
/** Site Kontrol Merkezi › Tema: aile seçici, ofisin izinleri, tema formu */
export const SITE_TEMA_MODULLERI: readonly Modul[] = [SITE_AYAR_FORMLARI, ...SITE_TASARIMI_MODULLERI];
