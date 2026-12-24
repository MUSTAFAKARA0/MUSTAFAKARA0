import type { Ceviri } from '@/i18n/cekirdek';
import type { TALEP_EKRANI } from '@/i18n/tr/panel/talep-ekrani';

const en = {
  takipKaydedildi: 'Follow-up date saved.',
  takipKaldirildi: 'Follow-up date removed.',
  sonrakiTakip: 'Next follow-up',
  takibiKaldir: 'Remove follow-up',
  kaydet: 'Save',
  kayitEklendi: 'Entry added.',
  kayitTuru: 'Entry type',
  not: 'Note',
  gorusmeIpucu: 'Summary of the call, what the client is looking for…',
  notIpucu: 'Add a note…',
  kriterYok: 'No structured search criteria have been created from this lead yet.',
  kriterNo: 'Criteria {no}',
  kritereDonustur: 'Create search criteria',
  tumKriterler: 'All criteria for this client',
  kazanildi: 'The deal was closed as won.',
  kaybedildi: 'The deal was closed as lost.',
  asamaGuncellendi: 'Stage updated.',
  baglantiYok: 'The server could not be reached. Check your connection and try again.',
  satisAsamasi: 'Sales stage',
  asamaYok: 'No stage (closed lead)',
  degerGecersiz: 'Enter the estimated value in whole lira (e.g. 4,500,000).',
  tahminiDeger: 'Estimated deal value (₺)',
  degerIpucu: 'e.g. 4500000',
  oncelik: 'Priority',
} satisfies Ceviri<typeof TALEP_EKRANI>;
export default en;
