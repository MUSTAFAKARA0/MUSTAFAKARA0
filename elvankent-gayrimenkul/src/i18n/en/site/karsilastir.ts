import type { Ceviri } from '@/i18n/cekirdek';
import type { KARSILASTIR } from '@/i18n/tr/site/karsilastir';

const en = {
  yukleniyor: 'Loading',
  yukleniyorNokta: 'Loading…',
  ilanlarYukleniyor: 'Loading listings',
  favorilerYukleniyor: 'Loading saved listings',
  karsilastirmaYuklenemedi: 'The comparison could not be loaded',
  favorilerYuklenemedi: 'Your saved listings could not be loaded',
  baglantiKontrol: 'Check your connection and try refreshing the page.',
  sayfayiYenile: 'Refresh page',
  bosBaslik: 'Your comparison list is empty',
  bosAciklama: 'Use the “Compare” button on the listing cards to add up to 4 listings.',
  ilanlaraGoz: 'Browse listings',
  karsilastiriliyor: { one: 'Comparing {n} listing', other: 'Comparing {n} listings' },
  birTaneDaha: ' · add at least one more listing to compare',
  listeyiTemizle: 'Clear list',
  tablo: 'Listing comparison table',
  ilan: 'Listing',
  cikar: 'Remove {baslik} from the comparison',
  enYeni: 'Newest',
  enUygun: 'Lowest',
  enGenis: 'Largest',
  vurguNotu: 'Highlights are worked out automatically from the values in the table only; they are not an assessment or a recommendation.',
  favoriAdet: { one: '{n} saved listing', other: '{n} saved listings' },
  yayindaDegil: { one: '({n} listing is no longer available)', other: '({n} listings are no longer available)' },
  tumunuTemizle: 'Clear all',
} satisfies Ceviri<typeof KARSILASTIR>;
export default en;
