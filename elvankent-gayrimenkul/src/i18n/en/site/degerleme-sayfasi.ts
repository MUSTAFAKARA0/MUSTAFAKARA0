import type { Ceviri } from '@/i18n/cekirdek';
import type { DEGERLEME_SAYFASI } from '@/i18n/tr/site/degerleme-sayfasi';

const en = {
  metaBaslik: 'Request a property valuation',
  metaAciklama: 'Share the details of the property you would like to sell or let; we will assess it against current market conditions in the area and get back to you.',
  mulkSahipleri: 'For property owners',
  baslik: 'Let’s work out what your property is worth',
  aciklama: 'Share the details of the property you would like to sell or let; we will look at it with an expert eye and get back to you.',
  nasilIsler: 'How it works',
  'adim.1': 'You share the location, area, number of rooms and age of the building.',
  'adim.2': 'We assess it together with similar listings and current market conditions in the area.',
  'adim.3': 'We get back to you with a realistic price range and marketing suggestions for selling or letting.',
  resmiRapor:
    'An official valuation report (e.g. for a mortgage) can only be prepared by valuers licensed by the Capital Markets Board of Turkey (SPK); we will refer you to one if needed.',
} satisfies Ceviri<typeof DEGERLEME_SAYFASI>;
export default en;
