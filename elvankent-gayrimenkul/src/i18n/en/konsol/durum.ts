import type { Ceviri } from '@/i18n/cekirdek';
import type { KONSOL_DURUM } from '@/i18n/tr/konsol/durum';

const en = {
  'musteri.suspended': 'Suspended',
  'musteri.invited': 'Invitation pending',
  'musteri.setup': 'In setup',
  'musteri.ready': 'Ready to launch',
  'musteri.live': 'Live',
  'musteri.attention': 'Needs attention',
  'sorun.sahipYok': 'No active owner account',
  'sorun.davetDoldu': 'Owner invitation has expired',
  'sorun.davetYok': 'Owner invitation not sent',
  'sorun.odeme': 'Payment overdue',
  'sorun.denemeBitti': 'Trial has ended',
  'sorun.abonelikYok': 'No active subscription',
  'sorun.alanAdi': 'Domain not connected for over {n} days',
  'sorun.yayinYok': 'Site is open but never published',
  'ofis.active': 'Active',
  'ofis.suspended': 'Suspended',
  'ofis.cancelled': 'Closed',
  'abonelik.trialing': 'Trial',
  'abonelik.active': 'Active',
  'abonelik.past_due': 'Payment overdue',
  'abonelik.cancelled': 'Cancelled',
  'abonelik.expired': 'Expired',
  'site.active': 'Live',
  'site.maintenance': 'Maintenance mode',
  'site.draft': 'Not live',
  'rozet.draft': 'Draft',
  'rozet.active': 'Live',
  'rozet.maintenance': 'Maintenance',
} satisfies Ceviri<typeof KONSOL_DURUM>;
export default en;
