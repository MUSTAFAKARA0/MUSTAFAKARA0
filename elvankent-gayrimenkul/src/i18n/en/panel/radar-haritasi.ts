import type { Ceviri } from '@/i18n/cekirdek';
import type { RADAR_HARITASI } from '@/i18n/tr/panel/radar-haritasi';

const en = {
  bos: 'No areas to show on the map: only areas with at least 5 unique clients are drawn.',
  etiket: 'Demand map by {duzey} ({sayi} shown); the same figures are in the table',
  not: 'The area of each circle is proportional to the number of clients (capped for large values); areas with <5 or 0 are not drawn.',
  konumsuz: 'Areas with no position on the map ({n})',
  daire: { one: '{ad}: {n} client', other: '{ad}: {n} clients' },
  yuklenemedi: 'The map image cannot be loaded right now. The circles and the table are still correct.',
} satisfies Ceviri<typeof RADAR_HARITASI>;
export default en;
