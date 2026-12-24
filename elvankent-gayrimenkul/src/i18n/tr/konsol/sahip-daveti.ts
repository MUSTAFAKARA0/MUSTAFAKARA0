import { modul } from '@/i18n/cekirdek';

/** Sahip hesabı ve davet durumu kartı */
export const SAHIP_DAVETI = modul('konsol/sahip-daveti', {
  'durum.pending': 'Davet bekliyor',
  'durum.expired': 'Süresi doldu',
  'durum.accepted': 'Aktif',
  'durum.revoked': 'İptal edildi',
  sahip: 'Sahip',
  kabul: 'Davet e-postası {tarih} tarihinde e-posta sağlayıcısı tarafından kabul edildi.',
  gecerli: 'Bağlantı {tarih} tarihine kadar geçerli.',
  hazir: 'Davet gönderilmeye hazır.',
  baskaYol: 'Sahip hesabı başka yoldan etkinleştirilmiş (ör. şifre sıfırlama); bu davet kullanılamaz ve gerekmez.',
  etkinlestirildi: 'Hesap {tarih} tarihinde etkinleştirildi.',
  doldu: 'Bağlantının süresi doldu; yeni davet önceki bağlantıları geçersiz kılar.',
  iptalEdildi: 'Davet iptal edildi; eski bağlantı çalışmaz. Hesap ve organizasyon silinmedi.',
  kayitYok: 'Davet kaydı yok; sahip mevcut hesabıyla giriş yapar. Hesabı hiç etkinleştirilmediyse davet gönderebilirsiniz.',
  tekrarGonder: 'Daveti tekrar gönder',
  gonder: 'Davet gönder',
  yeniGonder: 'Yeni davet gönder',
  yeni: 'Yeni davet',
  iptalBaslik: 'Davet iptal edilsin mi?',
  iptalVazgec: 'Vazgeç',
  iptalAciklama: 'Davet bağlantısı hemen geçersiz olur. Hesap ve organizasyon silinmez; daha sonra yeni davet gönderebilirsiniz.',
  iptalEt: 'Daveti iptal et',
  ilkGonderildi: 'Aktivasyon daveti {eposta} adresine gönderildi: e-posta sağlayıcısı tarafından kabul edildi (gelen kutusuna teslim garantisi değildir).',
  ilkGonderilemedi: 'Organizasyon açıldı ancak davet e-postası gönderilemedi: {hata} Davet bekliyor; aşağıdan yeniden gönderebilirsiniz.',
});
