import type { Ceviri } from '@/i18n/cekirdek';
import type { KARAY_PAKET } from '@/i18n/tr/karay/paket';

const en = {
  'paket.baslangic': 'Starter',
  'paket.profesyonel': 'Professional',
  'paket.kurumsal': 'Enterprise',
  tumPaketler: 'All plans',
  veIle: '{ilk} and {son}',
  var: 'included',
  yok: 'not included',
  paketler: 'Plans',
  oncekininUstune: 'Everything in {paket}, plus:',
  herPakette: 'Included in every plan:',
  tabloAdi: 'Plan comparison table',
  tabloAciklamasi: 'Which feature is in which plan',
  ozellik: 'Feature',
} satisfies Ceviri<typeof KARAY_PAKET>;
export default en;
