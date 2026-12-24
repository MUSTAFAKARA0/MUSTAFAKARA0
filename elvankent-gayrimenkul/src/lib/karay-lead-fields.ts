import { z } from 'zod';
import { trCevirici, type T } from '@/i18n/cekirdek';
import { KARAY_FORMU } from '@/i18n/tr/karay/form';
import { singleLine } from '@/lib/single-line';

/** KARAYS "Bilgi al / Demo talep et" formunun metin alanları (saf; şema src/app/actions/karay.ts içindedir) */
const emptyToUndefined = (v: string) => (v === '' ? undefined : v);

/** Tek satırlık isteğe bağlı alan: bildirim e-postasında satır kırmaz */
const optionalLine = (max: number, t: T<typeof KARAY_FORMU.tr>) =>
  z
    .string()
    .transform(singleLine)
    .pipe(z.string().max(max, { message: t('enFazla', { max }) }))
    .transform(emptyToUndefined);

export const makeKarayLeadFields = (t: T<typeof KARAY_FORMU.tr>) => ({
  // Bildirim e-postasının konusunda da geçer: tek satıra iner
  fullName: z.string().transform(singleLine).pipe(z.string().min(2, { message: t('adGerekli') }).max(120)),
  email: z
    .string()
    .trim()
    .max(160)
    .refine((v) => v === '' || z.email().safeParse(v).success, { message: t('epostaGecersiz') })
    .transform((v) => emptyToUndefined(v.toLowerCase())),
  company: optionalLine(160, t),
  city: optionalLine(80, t),
});

/** Türkçe iletili örnek */
export const karayLeadFields = makeKarayLeadFields(trCevirici(KARAY_FORMU));
