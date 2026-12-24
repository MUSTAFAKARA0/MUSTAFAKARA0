import type { Ceviri } from '@/i18n/cekirdek';
import type { RANDEVULAR } from '@/i18n/tr/panel/randevular';

const en = {
  baslik: 'Appointments',
  ofisPaneli: 'Office panel',
  paketDisi: 'Appointments are not included in your plan',
  paketDisiAciklama: 'Upgrade your plan to manage viewing appointments.',
  aciklama: 'Viewing requests from your website and appointments created by your team.',
  yeni: 'New appointment',
  gorunum: 'Appointment view',
  'gorunum.upcoming': 'Upcoming',
  'gorunum.past': 'Past',
  'gorunum.cancelled': 'Cancelled',
  yaklasanYok: 'No upcoming appointments',
  kayitYok: 'No records',
  bosAciklama: 'Requests from the “Request a viewing” form on your listing pages appear here.',
  dakika: '{n} min',
  musteri: 'Client',
  genelGorusme: 'General meeting',
  sorumlu: 'Assigned to: {ad}',
  talebiAc: 'Open lead',
} satisfies Ceviri<typeof RANDEVULAR>;
export default en;
