import type { Ceviri } from '@/i18n/cekirdek';
import type { TALEP_FORMU } from '@/i18n/tr/panel/talep-formu';

const en = {
  yeniTalep: 'New lead',
  aciklama: 'Record a lead that came in by phone, on WhatsApp or at the office.',
  musteri: 'Client',
  yeniMusteri: 'New client',
  kayitliMusteri: 'Existing client',
  musteriSecin: 'Choose a client.',
  secin: 'Choose',
  adSoyad: 'Full name',
  telefon: 'Phone',
  eposta: 'Email',
  kaynak: 'Lead source',
  tur: 'Lead type',
  ilgilendigiIlan: 'Listing of interest',
  ilanSecilmedi: 'No listing selected',
  butceEnAz: 'Budget (minimum)',
  butceEnCok: 'Budget (maximum)',
  istenenBolge: 'Preferred area',
  bolgeIpucu: 'e.g. a neighbourhood or district',
  sorumlu: 'Assigned to',
  atanmadi: 'Unassigned',
  not: 'Note',
  vazgec: 'Cancel',
  kaydet: 'Save lead',
  olusturuldu: 'Lead created.',
  baglandi: 'Lead created. This phone number / email address is registered to "{ad}", so the lead was linked to that client.',
  baglandiAdsiz: 'Lead created. This phone number / email address is registered to an existing client, so the lead was linked to that client.',
} satisfies Ceviri<typeof TALEP_FORMU>;
export default en;
