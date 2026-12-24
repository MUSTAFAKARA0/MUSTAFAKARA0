import type { Ceviri } from '@/i18n/cekirdek';
import type { GRAFIK } from '@/i18n/tr/panel/grafik';

const en = {
  bosBaslik: 'Not enough data yet',
  bosAciklama: 'The chart will appear here as your website receives visits and leads.',
  sonGun: { one: 'Last {n} day', other: 'Last {n} days' },
  sonGunTekil: { one: 'Last {n} day · unique counts are daily', other: 'Last {n} days · unique counts are daily' },
  ozet: { one: '{ad}: {n} day of data', other: '{ad}: {n} days of data' },
  ozetIki: { one: '{ad} and {ikinci}: {n} day of data', other: '{ad} and {ikinci}: {n} days of data' },
  gun: 'Day',
  donemBos: 'No data for this period.',
} satisfies Ceviri<typeof GRAFIK>;
export default en;
