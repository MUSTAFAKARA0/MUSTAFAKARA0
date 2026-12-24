import { modul } from '@/i18n/cekirdek';

/** Ziyaretçinin aşamalı arama talebi (forms/search-request-form); kriter alanları ortak/kriter-formu'nda */
export const ARAMA_TALEBI = modul('site/arama-talebi', {
  'adim.0': 'Ne arıyorsunuz?',
  'adim.1': 'Nerede, hangi bütçeyle?',
  'adim.2': 'İletişim bilgileriniz',
  formAdimlari: 'Form adımları',
  adimSirada: '{sira}. adım: {ad}',
  adimSimdi: '{sira}. adım: {ad} (şu an)',
  adimTamam: '{sira}. adım: {ad} (tamamlandı)',
  tamSayiOrnekli: 'Tam sayı girin (ör. 4.500.000).',
  tamSayi: 'Tam sayı girin.',
  gelismis: 'Gelişmiş tercihler (isteğe bağlı)',
  secili: '{n} seçili',
  /** {veya} kalın yazılır */
  ulasim: 'Size ulaşabilmemiz için telefon {veya} e-posta yazın (en az biri).',
  veya: 'veya',
  eklemek: 'Eklemek istedikleriniz',
  pazarlama:
    'Yeni ilan ve kampanyalardan haberdar olmak için benimle iletişime geçilmesine izin veriyorum. (İsteğe bağlı; talebimin yanıtlanması için gerekli değildir.)',
  bosBirak: 'Bilmediğiniz alanları boş bırakabilirsiniz.',
  baglantiYok: 'Bağlantı kurulamadı. Lütfen tekrar deneyin veya bizi arayın.',
  geri: 'Geri',
  ileri: 'İleri',
  talebiGonder: 'Talebi gönder',
});
