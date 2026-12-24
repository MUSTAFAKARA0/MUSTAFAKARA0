import type { Ceviri } from '@/i18n/cekirdek';
import type { DEGERLEME } from '@/i18n/tr/taksonomi/degerleme';

const en = {
  'durum.yeni': 'New / never lived in',
  'durum.iyi': 'Well maintained',
  'durum.orta': 'Fair (may need minor work)',
  'durum.tadilat': 'Needs renovation',
} satisfies Ceviri<typeof DEGERLEME>;
export default en;
