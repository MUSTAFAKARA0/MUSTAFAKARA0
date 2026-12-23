import { z } from 'zod';
import { SOCIAL_URL_LABELS } from '@/lib/safe-url';
import { ActionError } from '@/platform/actions';

/**
 * Marka ve iletişim formunun doğrulaması (KARAY Site Builder ve ofis /admin/site ortak).
 * Değerler TASLAĞA yazılır (site_configs.draft.brand); yayında ofis ayarlarına uygulanır.
 */
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v.replace(/[<>]/g, '')));
/**
 * Sosyal bağlantının yayın kuralı (tırnak vb.) burada DEĞİL, saveBrandFields'tedir: orada yalnız canlıdan farklı değer sınanır,
 * eski bir bağlantı başka alanların kaydını kilitlemez.
 */
const optionalUrl = z
  .string()
  .trim()
  .max(300)
  .refine((v) => v === '' || /^https:\/\/[^\s]+$/.test(v), { message: 'Bağlantı https:// ile başlamalıdır.' })
  .transform((v) => (v === '' ? null : v));

export const brandSchema = z.object({
  display_name: z.string().trim().min(2, { message: 'Firma adı en az 2 karakter olmalıdır.' }).max(80),
  short_name: optional(40),
  legal_name: optional(160),
  tagline: optional(160),
  description: optional(2000),
  phone: optional(30),
  whatsapp: optional(30),
  email: z
    .string()
    .trim()
    .max(160)
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), { message: 'Geçerli bir e-posta adresi girin.' })
    .transform((v) => (v === '' ? null : v.toLowerCase())),
  address_line: optional(240),
  address_district: optional(80),
  address_city: optional(80),
  maps_url: optionalUrl,
  instagram_url: optionalUrl,
  facebook_url: optionalUrl,
  x_url: optionalUrl,
  youtube_url: optionalUrl,
  linkedin_url: optionalUrl,
  tiktok_url: optionalUrl,
  primary_color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, { message: 'Renk #RRGGBB biçiminde olmalıdır.' }).transform((v) => v.toLowerCase()),
  accent_color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, { message: 'Renk #RRGGBB biçiminde olmalıdır.' }).transform((v) => v.toLowerCase()),
});
export type BrandInput = z.input<typeof brandSchema>;

/** Alanların formdaki adı (src/components/site-editor/brand-form.tsx): iletide teknik ad (instagram_url) görünmez */
const BRAND_LABELS: Record<string, string> = {
  display_name: 'Firma adı',
  short_name: 'Kısa ad',
  legal_name: 'Ticari unvan',
  tagline: 'Slogan',
  description: 'Kısa açıklama',
  phone: 'Telefon',
  whatsapp: 'WhatsApp',
  email: 'E-posta',
  address_line: 'Adres',
  address_district: 'İlçe',
  address_city: 'İl',
  maps_url: 'Harita bağlantısı',
  ...SOCIAL_URL_LABELS,
  primary_color: 'Ana renk',
  accent_color: 'Vurgu rengi',
};

/** Marka formunun hatası: ilk sorun alan adıyla yazılır, bütün hatalı alanlar formda işaretlenmek üzere döner */
export function brandInputError(error: z.ZodError): ActionError {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) (fieldErrors[String(issue.path[0] ?? '_')] ??= []).push(issue.message);
  const [key, [message]] = Object.entries(fieldErrors)[0];
  const label = BRAND_LABELS[key];
  return new ActionError(!label || message.startsWith(label) ? message : `${label}: ${message}`, 'validation', fieldErrors);
}

export function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  const path = issue?.path.filter((p) => typeof p === 'string' || typeof p === 'number').join(' › ');
  return `${issue?.message ?? 'Geçersiz değer.'}${path ? ` (${path})` : ''}`;
}
