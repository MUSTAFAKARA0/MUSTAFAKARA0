import { modul } from '@/i18n/cekirdek';

/** Ofise giden hazır WhatsApp iletisi ve serbest metin alanı uyarıları */
export const ILETISIM = modul('ortak/iletisim', {
  whatsappIlan: 'Merhaba, "{baslik}" ilanı hakkında bilgi almak istiyorum.\nİlan no: {no}',
  ozelVeriZiyaretci: 'Lütfen sağlık, din, etnik köken gibi özel nitelikli bilgilerinizi bu alana yazmayınız.',
  ozelVeriEkip: 'Sağlık, din, etnik köken, ceza mahkûmiyeti gibi özel nitelikli kişisel verileri bu alana yazmayınız (KVKK md.6).',
});
