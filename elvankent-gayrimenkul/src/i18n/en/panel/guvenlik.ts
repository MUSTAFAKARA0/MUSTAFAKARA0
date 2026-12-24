import type { Ceviri } from '@/i18n/cekirdek';
import type { GUVENLIK } from '@/i18n/tr/panel/guvenlik';

const en = {
  baslik: 'Security and activity log',
  aciklama: 'Who did what, when and in which record. Entries cannot be changed; passwords and session details are not recorded. Entries are kept for 2 years.',
  suzgecler: 'Log filters',
  ara: 'Search the log',
  araOrnek: 'Listing, person or content name',
  kategori: 'Category',
  tumIslemler: 'All actions',
  kisi: 'Person',
  tumKisiler: 'Everyone',
  kullanici: 'User',
  tarih: 'Date',
  tumZamanlar: 'Any time',
  son24: 'Last 24 hours',
  sonGun: { one: 'Last {n} day', other: 'Last {n} days' },
  filtrele: 'Filter',
  temizle: 'Clear',
  bosSuzgec: 'No entries match these filters',
  bos: 'No entries yet',
  kayitSayisi: { one: '{n} entry', other: '{n} entries' },
} satisfies Ceviri<typeof GUVENLIK>;
export default en;
