import type { Ceviri } from '@/i18n/cekirdek';
import type { ICERIK } from '@/i18n/tr/site/icerik';

const en = {
  taslakUyarisi:
    '**Important:** This text is a draft for general information and is not legal advice. Before it is used on a live site it must be **checked by a legal adviser**, and the fields in square brackets must be filled in with the business details.',
  sonGuncelleme: 'Last updated: {tarih}',
  'yasal.kvkk': 'Personal data protection notice (KVKK)',
  'yasal.privacy': 'Privacy policy',
  'yasal.cookies': 'Cookie policy',
  'yasal.terms': 'Terms of use',
  resmiMetin: 'The official text is in Turkish and is shown below. No English translation is provided.',
  turkceSayfa: 'Open the Turkish page',
  metinTurkce: 'This text is in Turkish.',
} satisfies Ceviri<typeof ICERIK>;
export default en;
