import type { Ceviri } from '@/i18n/cekirdek';
import type { TALEP_DOGRULAMA } from '@/i18n/tr/ortak/talep';

const en = {
  enFazlaKarakter: { one: 'This can be up to {n} character long.', other: 'This can be up to {n} characters long.' },
  telefon: 'Enter a valid phone number, with the country code if it is not Turkish (e.g. +44 7700 900123).',
  eposta: 'Enter a valid email address.',
  adSoyad: 'Enter your full name.',
  adSoyadUzun: 'That name is too long.',
  kvkk: 'To continue, please tick the box for the personal data protection notice (KVKK).',
  ulasim: 'Enter a phone number or an email address so that we can get back to you.',
  mesaj: 'Write your message (at least 5 characters).',
  tarih: 'Choose a date.',
  saat: 'Choose a time.',
  konum: 'Enter where the property is (neighbourhood / district).',
} satisfies Ceviri<typeof TALEP_DOGRULAMA>;
export default en;
