import type { Ceviri } from '@/i18n/cekirdek';
import type { GOREV_ISLEM } from '@/i18n/tr/panel/gorev-islem';

const en = {
  guncellendi: 'Task updated.',
  eklendi: 'Task added.',
  tamamlandi: 'Task completed.',
  yenidenAcildi: 'Task reopened.',
  iptalEdildi: 'Task cancelled.',
  ustlenildi: 'Task claimed.',
  cakisma: 'This record changed while you were editing it. Refresh the calendar and try again.',
  tarih: 'Choose a valid date.',
  saat: 'Enter the time as HH:MM.',
  kapaliGorev: 'You cannot change the time of a closed task; reopen it first.',
  gorevZamani: 'Task rescheduled.',
  kapaliRandevu: 'You cannot change the time of a completed or cancelled appointment.',
  randevuZamani: 'Appointment rescheduled.',
  'db.invalid_task': 'The task could not be saved. Check the title, date and reminder; a closed task must be reopened first.',
  'db.forbidden_assignment': 'Only the office owner or an admin can assign tasks to someone else.',
} satisfies Ceviri<typeof GOREV_ISLEM>;
export default en;
