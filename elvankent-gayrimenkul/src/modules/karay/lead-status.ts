import type { T } from '@/i18n/cekirdek';
import type { KARAYS_FORMLARI } from '@/i18n/tr/konsol/karays-formlari';

/** KARAY talep durumları (sunucu ve istemci bileşenlerinde ortak kullanılır) */
export const leadStatus = (t: T<typeof KARAYS_FORMLARI.tr>): Record<string, { label: string; tone: 'info' | 'warning' | 'success' | 'neutral' }> => ({
  new: { label: t('talep.new'), tone: 'info' },
  contacted: { label: t('talep.contacted'), tone: 'warning' },
  qualified: { label: t('talep.qualified'), tone: 'success' },
  closed: { label: t('talep.closed'), tone: 'neutral' },
});
