import type { Ceviri } from '@/i18n/cekirdek';
import type { BILDIRIM } from '@/i18n/tr/panel/bildirim';
import menu from '@/i18n/en/panel/menu';

const en = {
  'tur.task_assigned': 'A task was assigned to you',
  'tur.task_due': 'Task due today',
  'tur.task_overdue': 'Overdue task',
  'tur.task_reminder': 'Task reminder',
  'tur.lead_assigned': 'A lead was assigned to you',
  'tur.appointment_assigned': 'An appointment was assigned to you',
  'tur.match_new': 'New match',
  'tur.collection_opened': 'Your presentation was opened for the first time',
  'tur.collection_appointment': 'Appointment request from a presentation',
  talep: 'Lead',
  ilan: 'Listing',
  randevu: 'Appointment',
  kriter: '{ref} · matches client criteria',
  seckiAcildi: 'Your client opened the presentation you shared',
  talepEkraninda: `See the ${menu['oge.talepler']} screen for details`,
  bildirim: 'Notification',
  erisilemez: 'This record is no longer available',
} satisfies Ceviri<typeof BILDIRIM>;
export default en;
