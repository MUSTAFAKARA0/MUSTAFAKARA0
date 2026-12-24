import type { Ceviri } from '@/i18n/cekirdek';
import type { UST_CUBUK } from '@/i18n/tr/site/ust-cubuk';

const en = {
  anaMenu: 'Main menu',
  karsilastirmaListesi: { one: 'Comparison list ({n} listing)', other: 'Comparison list ({n} listings)' },
  favorilerim: 'Saved listings',
  favorilerimSayili: 'Saved listings ({n})',
  arayin: 'Call us',
  whatsapptanYazin: 'Message us on WhatsApp',
  whatsappIleYazin: 'Message us on WhatsApp',
  bizeUlasin: 'Contact us',
  menuyuAc: 'Open menu',
  siteMenusu: 'Site menu',
  mobilMenu: 'Mobile menu',
  karsilastir: 'Compare',
  karsilastirmada: { one: '{n} listing to compare', other: '{n} listings to compare' },
  enFazla: '(up to 4)',
  listeyiTemizle: 'Clear the comparison list',
} satisfies Ceviri<typeof UST_CUBUK>;
export default en;
