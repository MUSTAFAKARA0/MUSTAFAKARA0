import { z } from 'zod';
import { trCevirici, type T } from '@/i18n/cekirdek';
import { TALEP_DOGRULAMA } from '@/i18n/tr/ortak/talep';
import { VALUATION_CONDITIONS } from '@/modules/crm/constants';

/* Şemalar fabrikadır: iletiler `t`nin dilindedir. Sabitler (phoneField, publicLeadSchema …) Türkçe örneklerdir. */
type TalepT = T<typeof TALEP_DOGRULAMA.tr>;
const TR = trCevirici(TALEP_DOGRULAMA);

const PHONE = /^[+0-9()\s-]{10,20}$/;

const optionalText = (max: number, t: TalepT) =>
  z
    .string()
    .trim()
    .max(max, { error: t('enFazlaKarakter', { n: max }) })
    .optional()
    .transform((v) => (v ? v : undefined));

export const makePhoneField = (t: TalepT) => z
  .string()
  .trim()
  .max(30)
  .optional()
  .transform((v) => (v ? v : undefined))
  .refine((v) => !v || (PHONE.test(v) && v.replace(/\D/g, '').length >= 10), {
    error: t('telefon'),
  });
export const phoneField = makePhoneField(TR);

export const makeEmailField = (t: TalepT) => z
  .string()
  .trim()
  .toLowerCase()
  .max(160)
  .optional()
  .transform((v) => (v ? v : undefined))
  .refine((v) => !v || z.email().safeParse(v).success, { error: t('eposta') });
export const emailField = makeEmailField(TR);

/** Web sitesindeki tüm talep formları (iletişim, ilan, randevu, değerleme) */
export const makePublicLeadSchema = (t: TalepT) => z
  .object({
    kind: z.enum(['contact', 'listing', 'appointment', 'valuation']),
    fullName: z.string().trim().min(2, { error: t('adSoyad') }).max(100, { error: t('adSoyadUzun') }),
    phone: makePhoneField(t),
    email: makeEmailField(t),
    message: optionalText(3000, t),
    propertyId: z.uuid().optional().or(z.literal('').transform(() => undefined)),
    // Gizli alan: QR ile gelen ziyaretçide 'qr', aksi halde boş gönderilir
    source: z.enum(['website', 'qr', 'listing', 'contact_form']).optional().or(z.literal('').transform(() => undefined)),
    appointmentDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .or(z.literal('').transform(() => undefined)),
    appointmentTime: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
      .optional()
      .or(z.literal('').transform(() => undefined)),
    valuationIntent: z.enum(['sell', 'let']).optional().or(z.literal('').transform(() => undefined)),
    valuationLocation: optionalText(160, t),
    valuationM2: z.coerce.number().int().min(10).max(1_000_000).optional().or(z.literal('').transform(() => undefined)),
    valuationRooms: optionalText(10, t),
    valuationAge: z.coerce.number().int().min(0).max(200).optional().or(z.literal('').transform(() => undefined)),
    valuationCondition: z.enum(VALUATION_CONDITIONS.map((c) => c.value) as [string, ...string[]]).optional().or(z.literal('').transform(() => undefined)),
    kvkk: z.literal(true, { error: t('kvkk') }),
  })
  .superRefine((d, ctx) => {
    if (!d.phone && !d.email) {
      ctx.addIssue({ code: 'custom', path: ['phone'], message: t('ulasim') });
    }
    if (d.kind === 'contact' && (!d.message || d.message.length < 5)) {
      ctx.addIssue({ code: 'custom', path: ['message'], message: t('mesaj') });
    }
    if (d.kind === 'appointment') {
      if (!d.appointmentDate) ctx.addIssue({ code: 'custom', path: ['appointmentDate'], message: t('tarih') });
      if (!d.appointmentTime) ctx.addIssue({ code: 'custom', path: ['appointmentTime'], message: t('saat') });
    }
    if (d.kind === 'valuation' && !d.valuationLocation) {
      ctx.addIssue({ code: 'custom', path: ['valuationLocation'], message: t('konum') });
    }
  });

export const publicLeadSchema = makePublicLeadSchema(TR);

export type PublicLeadInput = z.infer<typeof publicLeadSchema>;

/** Türkiye saati (UTC+3, yaz saati uygulaması yok) ile randevu zamanı */
export function appointmentTimestamp(date: string, time: string): string {
  return new Date(`${date}T${time}:00+03:00`).toISOString();
}
