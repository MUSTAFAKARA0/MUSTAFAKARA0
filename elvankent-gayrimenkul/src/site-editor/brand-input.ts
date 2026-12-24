import { z } from 'zod';
import { etiketHaritasi, trCevirici } from '@/i18n/cekirdek';
import { DOGRULAMA } from '@/i18n/tr/ortak/dogrulama';
import { MARKA_FORMU } from '@/i18n/tr/panel/marka-formu';
import { SITE_ISLEM } from '@/i18n/tr/panel/site-islem';
import { SOCIAL_URL_LABELS } from '@/lib/safe-url';
import { zodIletisi } from '@/lib/zod-tr';
import { ActionError, type Cevir } from '@/platform/actions';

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
  .refine((v) => v === '' || /^https:\/\/[^\s]+$/.test(v), { message: SITE_ISLEM.tr['sema.https'] })
  .transform((v) => (v === '' ? null : v));

export const brandSchema = z.object({
  display_name: z.string().trim().min(2, { message: SITE_ISLEM.tr['sema.firmaAdi'] }).max(80),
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
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), { message: SITE_ISLEM.tr['sema.eposta'] })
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
  primary_color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, { message: SITE_ISLEM.tr['sema.renk'] }).transform((v) => v.toLowerCase()),
  accent_color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, { message: SITE_ISLEM.tr['sema.renk'] }).transform((v) => v.toLowerCase()),
});
export type BrandInput = z.input<typeof brandSchema>;

/** Şemadaki iletinin çevirisi: dile bağlı olmadan yazılan ileti SITE_ISLEM › sema.*, genel Zod iletisi DOGRULAMA sözlüğünden */
function semaIletisi(issue: z.core.$ZodIssue, cevir: Cevir): string {
  const t = cevir(SITE_ISLEM);
  if (t.locale === 'tr') return issue.message;
  const anahtar = (Object.keys(SITE_ISLEM.tr) as (keyof typeof SITE_ISLEM.tr)[]).find((k) => k.startsWith('sema.') && SITE_ISLEM.tr[k] === issue.message);
  return anahtar ? (t as unknown as (k: string) => string)(anahtar) : zodIletisi(issue, cevir(DOGRULAMA));
}

/** Marka formunun hatası: ilk sorun alan adıyla yazılır, bütün hatalı alanlar formda işaretlenmek üzere döner; iletide teknik ad (instagram_url) görünmez */
export function brandInputError(error: z.ZodError, cevir: Cevir = trCevirici): ActionError {
  const alanlar: Record<string, string> = { ...etiketHaritasi(MARKA_FORMU, 'alan', cevir(MARKA_FORMU)), ...SOCIAL_URL_LABELS };
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) (fieldErrors[String(issue.path[0] ?? '_')] ??= []).push(semaIletisi(issue, cevir));
  const [key, [message]] = Object.entries(fieldErrors)[0];
  const label = alanlar[key];
  return new ActionError(!label || message.startsWith(label) ? message : `${label}: ${message}`, 'validation', fieldErrors);
}

export function firstIssue(error: z.ZodError, cevir: Cevir = trCevirici): string {
  const issue = error.issues[0];
  const path = issue?.path.filter((p) => typeof p === 'string' || typeof p === 'number').join(' › ');
  return `${issue ? semaIletisi(issue, cevir) : cevir(SITE_ISLEM)('sema.deger')}${path ? ` (${path})` : ''}`;
}
