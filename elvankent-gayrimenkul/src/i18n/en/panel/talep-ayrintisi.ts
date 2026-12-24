import type { Ceviri } from '@/i18n/cekirdek';
import type { TALEP_AYRINTISI } from '@/i18n/tr/panel/talep-ayrintisi';

const en = {
  ziyaretciDili: 'Visitor\'s language',
  'ziyaretciDili.en': 'English',
  degerlemeKonumu: 'Property location',
  brutAlan: 'Gross area (m²)',
  oda: 'Rooms',
  binaYasi: 'Building age',
  durum: 'Condition',
  istenenRandevu: 'Requested appointment',
  pazarlamaIzni: 'Marketing consent',
  pazarlamaIzniIstendi: 'Requested on the form; confirm with the person before you record it',
} satisfies Ceviri<typeof TALEP_AYRINTISI>;
export default en;
