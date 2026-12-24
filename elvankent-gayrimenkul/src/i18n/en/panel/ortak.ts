import type { Ceviri } from '@/i18n/cekirdek';
import type { PANEL_ORTAK } from '@/i18n/tr/panel/ortak';

const en = {
  islemTamam: 'Done.',
  kaydedildi: 'Saved.',
  secilmedi: 'Not selected',
  secin: 'Select',
  tumu: 'View all',
  hepsi: 'All',
  tekrarDene: 'Try again',
  paneleDon: 'Back to the panel',
  suzgecBos: 'No records match these filters',
  suzgecBosAciklama: 'Try changing or clearing the filters.',
  suzgecTemizle: 'Clear filters',
  sayfaBolumleri: 'Sections on this page',
  sayfaYolu: 'Breadcrumb',
  copKutusunda: 'In the bin',
  veriYetersiz: 'Not enough data yet',
  grafikOzeti: '{adet} points; lowest {enAz}, highest {enCok}, latest {son}',
  yuzde: '{oran}%',
  hataBaslik: 'This screen could not be loaded',
  hataAciklama: 'A temporary problem occurred. Your saved data is not affected. You can try again or go back to the main screen.',
  hataKodu: 'Error code: {kod}',
} satisfies Ceviri<typeof PANEL_ORTAK>;
export default en;
