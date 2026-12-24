import type { Ceviri } from '@/i18n/cekirdek';
import type { SAATLER } from '@/i18n/tr/site/saatler';

const en = {
  'gun.mo': 'Monday',
  'gun.tu': 'Tuesday',
  'gun.we': 'Wednesday',
  'gun.th': 'Thursday',
  'gun.fr': 'Friday',
  'gun.sa': 'Saturday',
  'gun.su': 'Sunday',
  'kisa.mo': 'Mon',
  'kisa.tu': 'Tue',
  'kisa.we': 'Wed',
  'kisa.th': 'Thu',
  'kisa.fr': 'Fri',
  'kisa.sa': 'Sat',
  'kisa.su': 'Sun',
} satisfies Ceviri<typeof SAATLER>;
export default en;
