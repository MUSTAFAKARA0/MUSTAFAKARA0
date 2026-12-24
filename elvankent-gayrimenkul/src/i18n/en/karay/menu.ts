import type { Ceviri } from '@/i18n/cekirdek';
import type { KARAY_MENU } from '@/i18n/tr/karay/menu';

const en = {
  'bolum.yolculuk': 'How it works',
  'bolum.ozellikler': 'Features',
  'bolum.siteler': 'Agency websites',
  'bolum.paketler': 'Plans',
  'bolum.guvenlik': 'Security',
  'bolum.sss': 'FAQ',
  'bolum.tanitim': 'Product tour',
  anaSayfa: '{marka} home page',
  menusu: '{marka} menu',
  mobilMenu: '{marka} mobile menu',
  musteriGirisi: 'Customer sign-in',
  bilgiAl: 'Contact us',
  menuyuAc: 'Open menu',
  menuyuKapat: 'Close menu',
  menu: 'Menu',
  kapat: 'Close',
} satisfies Ceviri<typeof KARAY_MENU>;
export default en;
