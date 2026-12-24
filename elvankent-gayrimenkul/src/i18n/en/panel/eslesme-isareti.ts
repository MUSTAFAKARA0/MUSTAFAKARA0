import type { Ceviri } from '@/i18n/cekirdek';
import type { ESLESME_ISARETI } from '@/i18n/tr/panel/eslesme-isareti';

const en = {
  iletildi: 'Marked as passed on (reported by you).',
  ilgisizOldu: 'Marked as not relevant.',
  kaldirildi: 'The mark has been removed.',
  baglanti: 'The server could not be reached. Check your connection and try again.',
  ilettim: 'I passed this on',
  ilgisiz: 'Not relevant',
  kaldir: 'Remove the mark',
} satisfies Ceviri<typeof ESLESME_ISARETI>;
export default en;
