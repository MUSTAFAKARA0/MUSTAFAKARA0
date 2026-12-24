import { modul } from '@/i18n/cekirdek';

/** Talep formu (forms/lead-form, form-success, contact-forms); arama talebi formunun iletişim adımı da kullanır. Ofisin adı geçmez. */
export const TALEP_FORMU = modul('site/talep-formu', {
  talepTuru: 'Talep türü',
  mesajGonder: 'Mesaj gönder',
  gayrimenkulAriyorum: 'Gayrimenkul arıyorum',
  tesekkurler: 'Teşekkürler!',
  'gonder.contact': 'Mesajı gönder',
  'gonder.listing': 'Bilgi al',
  'gonder.appointment': 'Randevu talep et',
  'gonder.valuation': 'Değerleme talebi gönder',
  gonderiliyor: 'Gönderiliyor…',
  /** Ziyaretçinin ofise göndereceği hazır mesaj */
  ilanMesaji: 'Merhaba, "{baslik}" ilanı hakkında bilgi almak istiyorum.',
  webSiteniz: 'Web siteniz',
  neYapmak: 'Gayrimenkulü ne yapmak istiyorsunuz?',
  satmak: 'Satmak',
  kirayaVermek: 'Kiraya vermek',
  mulkKonumu: 'Gayrimenkulün konumu',
  mulkKonumuOrnek: 'ör. mahalle ve ilçe',
  brutAlan: 'Brüt alan (m²)',
  odaSayisi: 'Oda sayısı',
  binaYasi: 'Bina yaşı',
  durumu: 'Durumu',
  secin: 'Seçin',
  adSoyad: 'Ad soyad',
  telefon: 'Telefon',
  telefonOrnek: '05XX XXX XX XX',
  eposta: 'E-posta',
  epostaOrnek: 'ornek@eposta.com',
  tarih: 'Tarih',
  saat: 'Saat',
  mesajiniz: 'Mesajınız',
  notunuz: 'Notunuz',
  randevuNotuOrnek: 'ör. Hafta içi akşam saatleri daha uygun.',
  degerlemeNotuOrnek: 'Mülkünüzle ilgili eklemek istedikleriniz',
  /** Kutu yalnız metnin OKUNDUĞUNU bildirir; onay ya da açık rıza dili kullanılmaz (her dilde). {belge}: bağlantı metni */
  kvkkOkudum: "Talebimin yanıtlanması amacıyla kişisel verilerimin işlenmesine ilişkin {belge}'ni okudum.",
  kvkkBelge: 'KVKK Aydınlatma Metni',
  degerlemeNotu:
    'Bu form otomatik bir fiyat hesaplamaz. Bilgilerinizi inceledikten sonra bölgedeki güncel ilanlar ve piyasa koşullarıyla birlikte değerlendirip size dönüş yapılır.',
});
