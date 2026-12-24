import { z } from 'zod';
import { trCevirici, type T } from '@/i18n/cekirdek';
import { SITE_ISLEM } from '@/i18n/tr/panel/site-islem';
import { WEEKDAYS } from '@/modules/content/hours';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Şirket ayarlarındaki çalışma saatleri. Bir satırdaki gün listesi en fazla 7 öğedir ve
 * haftanın sırasına göre tekilleştirilir: tarayıcı yalnızca işaret kutularından gelen tekil
 * günleri gönderir, ama elle oluşturulan bir istek aynı günü binlerce kez gönderip ayarlar
 * kaydını şişiremez.
 */
export const makeOpeningHoursSchema = (t: T<typeof SITE_ISLEM.tr>) => z
  .array(
    z
      .object({
        days: z
          .array(z.enum(WEEKDAYS))
          .min(1, { error: t('saat.gun') })
          .max(WEEKDAYS.length, { error: t('saat.gunFazla') })
          .transform((days) => WEEKDAYS.filter((d) => days.includes(d))),
        opens: z.string().regex(TIME, { error: t('saat.acilis') }),
        closes: z.string().regex(TIME, { error: t('saat.kapanis') }),
      })
      .refine((h) => h.closes > h.opens, { error: t('saat.sira'), path: ['closes'] }),
  )
  .max(7, { error: t('saat.satir') });
export const openingHoursSchema = makeOpeningHoursSchema(trCevirici(SITE_ISLEM));
