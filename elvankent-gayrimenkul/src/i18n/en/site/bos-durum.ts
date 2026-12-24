import type { Ceviri } from '@/i18n/cekirdek';
import type { BOS_DURUM } from '@/i18n/tr/site/bos-durum';

const en = {
  'baslik.filtered': 'No listings found',
  'aciklama.filtered': 'No current listing matches everything you selected. You can widen the filters or tell us what you are looking for.',
  'baslik.no-listings': 'No listings at the moment',
  'aciklama.no-listings': 'New listings will appear on this page when they are published. If you are looking for a property, you can tell us what you need.',
  'baslik.no-photos': 'No photos have been added to this listing yet.',
  'aciklama.no-photos': 'You can write to our office for photos or more information.',
  'baslik.favorites': 'You have no favourites yet',
  'aciklama.favorites': 'Tap the heart on any listing you like to add it to your favourites and find it here later.',
  'baslik.no-region-listings': 'There are no listings in this area at the moment.',
  'aciklama.no-region-listings': 'You can tell us what you are looking for in this area.',
  oneriKelime: 'Shorten your search or try a more general word.',
  oneriFiyat: 'Widen the price range.',
  oneriOda: 'Select fewer room options.',
  oneriMahalle: 'Look at the whole district instead of one neighbourhood.',
  oneriIlce: 'Remove the district and look at the whole area.',
  oneriM2: 'Widen the size range (m²).',
  oneriOzellik: 'Remove some of the feature filters.',
  oneriler: 'Suggestions',
  filtreleriTemizle: 'Clear filters',
  ilanlariKesfedin: 'Explore listings',
  aradigimiBildir: 'Tell us what you need',
  talebiniziIletin: 'Send an enquiry',
} satisfies Ceviri<typeof BOS_DURUM>;
export default en;
