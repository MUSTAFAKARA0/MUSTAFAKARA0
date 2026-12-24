import type { Ceviri } from '@/i18n/cekirdek';
import type { ESLESME_ISARETI } from '@/i18n/tr/panel/eslesme-isareti';

const en = {
  iletildi: 'Marked as passed on (reported by you).',
  ilgisizOldu: 'Marked as not relevant.',
  kaldirildi: 'The status has been cleared.',
  baglanti: 'The server could not be reached. Check your connection and try again.',
  ilettim: 'Mark as passed on',
  ilgisiz: 'Not relevant',
  kaldir: 'Clear status',
} satisfies Ceviri<typeof ESLESME_ISARETI>;
export default en;
