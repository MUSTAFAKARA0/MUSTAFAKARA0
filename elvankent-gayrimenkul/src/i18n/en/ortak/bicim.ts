import type { Ceviri } from '@/i18n/cekirdek';
import type { BICIM } from '@/i18n/tr/ortak/bicim';

const en = {
  fiyatIcinArayin: 'Price on request',
  aylikFiyat: '{fiyat} / month',
  bugun: 'Today',
  dun: 'Yesterday',
  gunOnce: { one: '{n} day ago', other: '{n} days ago' },
  haftaOnce: { one: '{n} week ago', other: '{n} weeks ago' },
  ayOnce: { one: '{n} month ago', other: '{n} months ago' },
  evet: 'Yes',
  hayir: 'No',
  'oda.tam': '{yatak} + {salon}',
  'oda.yatak': { one: '{n}{arti} bedroom', other: '{n}{arti} bedrooms' },
  'oda.salon': { one: '{n} living room', other: '{n} living rooms' },
  'oda.yatakDar': '{n}{arti} bed',
  'oda.salonDar': '{n} living',
  'oda.studyo': 'Studio',
} satisfies Ceviri<typeof BICIM>;
export default en;
