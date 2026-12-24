import type { Ceviri } from '@/i18n/cekirdek';
import type { RANDEVU_FORMU } from '@/i18n/tr/panel/randevu-formu';

const en = {
  olustur: 'Create appointment',
  baslik: 'New appointment',
  aciklama: 'Create a confirmed viewing or meeting.',
  tarihSaatSecin: 'Choose a date and time.',
  olusturuldu: 'Appointment created.',
  musteri: 'Client',
  secin: 'Choose',
  ilan: 'Listing',
  genelGorusme: 'General meeting',
  tarih: 'Date',
  saat: 'Time',
  sure: 'Length',
  dakika: '{n} min',
  sorumlu: 'Assigned to',
  atanmadi: 'Unassigned',
  not: 'Note',
  vazgec: 'Cancel',
  kaydet: 'Save appointment',
  'islem.confirmed': 'Confirm',
  'islem.completed': 'Mark as completed',
  'islem.cancelled': 'Cancel appointment',
  'islem.requested': 'Reopen',
  iptalSoru: 'Cancel this appointment?',
  iptalVazgec: 'Keep appointment',
} satisfies Ceviri<typeof RANDEVU_FORMU>;
export default en;
