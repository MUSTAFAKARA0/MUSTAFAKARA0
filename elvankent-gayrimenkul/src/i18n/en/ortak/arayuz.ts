import type { Ceviri } from '@/i18n/cekirdek';
import type { ARAYUZ } from '@/i18n/tr/ortak/arayuz';

const en = {
  onayla: 'Confirm',
  vazgec: 'Cancel',
  kapat: 'Close',
  geriAlinamaz: 'You may not be able to undo this. Please check before you continue.',
  istegeBagli: '(optional)',
  anaSayfa: 'Home',
  kaydedilmemis: 'You have unsaved changes',
} satisfies Ceviri<typeof ARAYUZ>;
export default en;
