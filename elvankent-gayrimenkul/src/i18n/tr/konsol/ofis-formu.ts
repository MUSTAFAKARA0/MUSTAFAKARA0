import { modul } from '@/i18n/cekirdek';

/** Yeni ofis formu; alan adları ve sahip hesabı metinlerini site sihirbazı da kullanır */
export const OFIS_FORMU = modul('konsol/ofis-formu', {
  olusturuldu: 'Organizasyon oluşturuldu.',
  sahipSifresi: 'Sahip şifresini davet e-postasındaki tek kullanımlık bağlantıyla kendisi belirler; şifre kimseye gösterilmez.',
  mevcutHesap: '{eposta} adresli mevcut hesap sahip olarak eklendi; mevcut şifresiyle giriş yapar. Hesabına ve şifresine dokunulmadı; davet e-postası gönderilmedi.',
  ofiseGit: 'Organizasyona git',
  ad: 'Organizasyon adı',
  adIpucu: 'ör. Örnek Gayrimenkul',
  kisaAd: 'Kısa ad (alt alan adı)',
  kisaAdOrnek: 'ornek',
  kisaAdIpucu: 'ornek → ornek.platformadresi.com',
  onek: 'İlan no öneki',
  onekIpucu: '2–5 harf; ilan numaraları ABC-2026-0001 biçiminde üretilir.',
  plan: 'Plan',
  planIpucu: 'Yeni organizasyon 14 günlük deneme süresiyle başlar.',
  sahipAdi: 'Sahip adı soyadı',
  sahipEposta: 'Sahip e-postası',
  sahipEpostaIpucu: 'Hesap yoksa oluşturulur ve sahibe şifresini kendisinin belirleyeceği aktivasyon daveti açılışla birlikte otomatik gönderilir.',
  olustur: 'Organizasyonu oluştur',
});
