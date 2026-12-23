import { z } from 'zod';
import { singleLine } from '@/lib/single-line';

/** KARAYS "Bilgi al / Demo talep et" formunun metin alanları (saf; şema src/app/actions/karay.ts içindedir) */
const emptyToUndefined = (v: string) => (v === '' ? undefined : v);

/** Tek satırlık isteğe bağlı alan: bildirim e-postasında satır kırmaz */
const optionalLine = (max: number) =>
  z
    .string()
    .transform(singleLine)
    .pipe(z.string().max(max, { message: `En fazla ${max} karakter.` }))
    .transform(emptyToUndefined);

export const karayLeadFields = {
  // Bildirim e-postasının konusunda da geçer: tek satıra iner
  fullName: z.string().transform(singleLine).pipe(z.string().min(2, { message: 'Adınızı ve soyadınızı yazın.' }).max(120)),
  email: z
    .string()
    .trim()
    .max(160)
    .refine((v) => v === '' || z.email().safeParse(v).success, { message: 'Geçerli bir e-posta adresi yazın.' })
    .transform((v) => emptyToUndefined(v.toLowerCase())),
  company: optionalLine(160),
  city: optionalLine(80),
};
