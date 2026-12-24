import type { Ceviri } from '@/i18n/cekirdek';
import type { PANEL_ARAMA } from '@/i18n/tr/panel/arama';

const en = {
  baslik: 'Search',
  sonuclar: 'Results for “{q}”',
  aciklama: 'Search by listing number, title, client name, phone or email.',
  kisa: 'Type at least 2 characters to search',
  bos: 'No results found',
  bosAciklama: 'Try another word or a listing number.',
  ilanlar: 'Listings ({n})',
  ilanYok: 'No matching listings',
  musteriler: 'Clients ({n})',
  musteriYok: 'No matching clients',
} satisfies Ceviri<typeof PANEL_ARAMA>;
export default en;
