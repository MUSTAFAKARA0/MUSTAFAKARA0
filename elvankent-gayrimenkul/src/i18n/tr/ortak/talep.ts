import { modul } from '@/i18n/cekirdek';

/** Web sitesi talep formlarının doğrulama iletileri (modules/crm/validation.ts) */
export const TALEP_DOGRULAMA = modul('ortak/talep', {
  enFazlaKarakter: 'En fazla {n} karakter olabilir.',
  telefon: 'Geçerli bir telefon numarası girin (ör. 0532 123 45 67).',
  eposta: 'Geçerli bir e-posta adresi girin.',
  adSoyad: 'Adınızı ve soyadınızı yazın.',
  adSoyadUzun: 'Ad soyad çok uzun.',
  kvkk: 'Devam etmek için KVKK aydınlatma metnini onaylayın.',
  ulasim: 'Size ulaşabilmemiz için telefon veya e-posta girin.',
  mesaj: 'Mesajınızı yazın (en az 5 karakter).',
  tarih: 'Bir tarih seçin.',
  saat: 'Bir saat seçin.',
  konum: 'Gayrimenkulün konumunu yazın (mahalle / ilçe).',
});
