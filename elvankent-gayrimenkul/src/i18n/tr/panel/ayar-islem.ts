import { modul } from '@/i18n/cekirdek';

/** Ayarlar eylemlerinin iletileri (site ayarı, demo ilanlar, bildirimler, sabah özeti); yalnız sunucuda okunur */
export const AYAR_ISLEM = modul('panel/ayar-islem', {
  ayarYok: 'Ayarlar bulunamadı.',
  siteKaydedildi: 'Ana sayfa metinleri taslağa kaydedildi; yayınlayınca sitede görünür. İlan ayarı kaydedildi.',
  demoKismen: '{tasinan} demo ilan taşındı; {n} ilan taşınamadı.',
  demoTasindi: 'Demo ilanlar çöp kutusuna taşındı.',
  adresSiniri: 'En fazla 5 e-posta adresi ekleyebilirsiniz.',
  adresGecersiz: 'Geçerli e-posta adresleri girin.',
  bildirimKaydedildi: 'Bildirim ayarları kaydedildi.',
  yapilandirmaEksik: 'Sunucu yapılandırması eksik.',
  testSiniri: 'Bir dakika içinde yalnızca bir test e-postası gönderilebilir.',
  adresYok: 'Önce bildirim alacak bir e-posta adresi kaydedin.',
  epostaKapali: 'E-posta gönderimi yapılandırılmamış (EMAIL_PROVIDER, RESEND_API_KEY, EMAIL_FROM).',
  testGitmedi: 'Test e-postası gönderilemedi. Sağlayıcı ayarlarını ve gönderici alan adı doğrulamasını kontrol edin.',
  testGitti: 'Test e-postası gönderildi.',
  ozetAcildi: 'Sabah özeti açıldı.',
  ozetKapatildi: 'Sabah özeti kapatıldı.',
});
