import type { Ceviri } from '@/i18n/cekirdek';
import type { TASARIM_SUZGECI } from '@/i18n/tr/konsol/tasarim-suzgeci';

const en = {
  filtreler: 'Design family filters',
  segment: 'Segment',
  tumu: 'All',
  ara: 'Search design families',
  araIpucu: 'Name, description or best for',
  sirala: 'Sort',
  koyuTema: 'Dark theme',
  temizle: 'Clear filters',
  sonucYok: 'No matching families',
  sonucTumu: { one: 'Showing {n} family', other: 'Showing {n} families' },
  sonucKismi: 'Showing {gosterilen} of {toplam} families',
  'bolum.konut': 'Residential',
  'bolum.villa-luks': 'Villa and luxury',
  'bolum.sahil-yazlik': 'Coastal and holiday',
  'bolum.proje': 'New developments',
  'bolum.ticari': 'Commercial',
  'bolum.arsa': 'Land and farmland',
  'bolum.kiralik': 'Rentals',
  'bolum.kurumsal': 'Corporate',
  'bolum.butik': 'Boutique',
  'bolum.miras': 'Historic',
  'bolum.koyu': 'Dark theme',
} satisfies Ceviri<typeof TASARIM_SUZGECI>;
export default en;
