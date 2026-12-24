import { modul } from '@/i18n/cekirdek';

/** Talep formlarının sunucu yanıtları (app/actions/public.ts). Yanıt süresi sözü verilmez. */
export const TALEP_SONUCU = modul('site/talep-sonucu', {
  'basari.contact': 'Mesajınız alındı. En kısa sürede size dönüş yapacağız.',
  'basari.listing': 'Talebiniz alındı. İlanla ilgili en kısa sürede sizi arayacağız.',
  'basari.appointment': 'Randevu talebiniz alındı. Uygunluk durumunu teyit etmek için sizinle iletişime geçeceğiz.',
  'basari.valuation': 'Değerleme talebiniz alındı. Bilgileri inceleyip sizinle iletişime geçeceğiz.',
  'basari.arama': 'Talebiniz alındı. Aradığınız özelliklere uygun gayrimenkuller için sizinle iletişime geçeceğiz.',
  'basari.aramaKisa': 'Talebiniz alındı. Uygun gayrimenkuller için sizinle iletişime geçeceğiz.',
  cokHizli: 'Form çok hızlı gönderildi. Lütfen birkaç saniye bekleyip tekrar deneyin.',
  isaretliAlanlar: 'Lütfen işaretli alanları kontrol edin.',
  yenileyin: 'Form gönderilemedi. Sayfayı yenileyip tekrar deneyin.',
  kullanilamiyor: 'Form şu anda kullanılamıyor. Lütfen telefon veya WhatsApp ile bize ulaşın.',
  kabulEtmiyor: 'Bu ofis şu anda çevrimiçi talep kabul etmiyor. Lütfen telefonla ulaşın.',
  randevuKapali: 'Online randevu şu anda kullanılamıyor. Lütfen bizi arayın.',
  cokSayida: 'Kısa süre içinde çok sayıda talep gönderdiniz. Lütfen daha sonra tekrar deneyin veya bizi arayın.',
  randevuZamani: 'Randevu için en az 1 saat sonrası ve en fazla 120 gün içinde bir zaman seçin.',
  gecerliTarih: 'Geçerli bir tarih seçin.',
  gonderilemedi: 'Talebiniz gönderilemedi. Lütfen tekrar deneyin veya bizi arayın.',
  aramaGecersiz: 'Arama bilgilerinden biri geçersiz. Lütfen kontrol edin.',
});
