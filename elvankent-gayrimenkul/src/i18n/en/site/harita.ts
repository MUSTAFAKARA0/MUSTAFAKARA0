import type { Ceviri } from '@/i18n/cekirdek';
import type { HARITA } from '@/i18n/tr/site/harita';

const en = {
  yuklenemiyor: 'The map cannot be loaded right now. The location marker is still correct.',
  ilanlarinHaritasi: 'Map of listings',
  fiyatSorunuz: 'Price on request',
  milyon: '{simge}{sayi}M',
  bin: '{simge}{sayi}K',
  sade: '{simge}{sayi}',
  yaklasikKonum: '{fiyat} · approximate location',
  gorunum: 'View',
  liste: 'List',
  haritaAdet: 'Map ({adet})',
  sonuclar: 'Results',
  haritadaYok: '· not on the map',
  konumYok: 'None of these results has a location that can be shown on the map.',
} satisfies Ceviri<typeof HARITA>;
export default en;
