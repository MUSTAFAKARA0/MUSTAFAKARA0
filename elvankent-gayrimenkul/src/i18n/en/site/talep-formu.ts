import type { Ceviri } from '@/i18n/cekirdek';
import type { TALEP_FORMU } from '@/i18n/tr/site/talep-formu';

const en = {
  talepTuru: 'Type of enquiry',
  mesajGonder: 'Send a message',
  gayrimenkulAriyorum: 'I am looking for a property',
  tesekkurler: 'Thank you!',
  'gonder.contact': 'Send message',
  'gonder.listing': 'Request details',
  'gonder.appointment': 'Request a viewing',
  'gonder.valuation': 'Request a valuation',
  gonderiliyor: 'Sending…',
  ilanMesaji: 'Hello, I would like more information about the property "{baslik}".',
  webSiteniz: 'Your website',
  neYapmak: 'What would you like to do with the property?',
  satmak: 'Sell it',
  kirayaVermek: 'Let it',
  mulkKonumu: 'Where is the property?',
  mulkKonumuOrnek: 'e.g. neighbourhood and district',
  brutAlan: 'Gross area (m²)',
  odaSayisi: 'Rooms',
  binaYasi: 'Age of the building',
  durumu: 'Condition',
  secin: 'Choose',
  adSoyad: 'Full name',
  telefon: 'Phone',
  telefonOrnek: '+44 7700 900123',
  eposta: 'Email',
  epostaOrnek: 'name@example.com',
  tarih: 'Date',
  saat: 'Time',
  mesajiniz: 'Your message',
  notunuz: 'Your note',
  randevuNotuOrnek: 'e.g. Weekday evenings suit me best.',
  degerlemeNotuOrnek: 'Anything you would like to add about your property',
  // Onay/rıza dili yok: yalnız okunduğu bildirilir. Resmî metin Türkçedir (hukukçu listesi)
  kvkkOkudum: 'I have read the {belge}, which explains how my personal data is processed to answer my enquiry. The official text is in Turkish.',
  kvkkBelge: 'KVKK privacy notice',
  degerlemeNotu:
    'This form does not calculate a price automatically. Once we have reviewed your details, we assess them together with current listings and market conditions in the area and get back to you.',
} satisfies Ceviri<typeof TALEP_FORMU>;
export default en;
