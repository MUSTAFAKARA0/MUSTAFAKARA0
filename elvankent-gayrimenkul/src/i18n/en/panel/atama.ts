import type { Ceviri } from '@/i18n/cekirdek';
import type { ATAMA } from '@/i18n/tr/panel/atama';

const en = {
  atandi: 'Lead assigned to: {kime}',
  devredildi: 'Lead reassigned: {kimden} → {kime}',
  kaldirildi: 'Assignment removed: {kimden}',
  eskiUye: 'Former member',
  atanmamis: 'Unassigned',
  yapanSistem: 'Done by: System',
  yapan: 'Done by: {ad}',
} satisfies Ceviri<typeof ATAMA>;
export default en;
