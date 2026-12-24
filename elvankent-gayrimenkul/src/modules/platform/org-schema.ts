import { z } from 'zod';
import { trCevirici, type T } from '@/i18n/cekirdek';
import { OFIS_ISLEM } from '@/i18n/tr/konsol/ofis-islem';
import { slugify } from '@/lib/slug';

/**
 * Organizasyon (kiracı) açma girdileri — saf şemalar (sunucu işlemleri ve sihirbaz formu).
 * Doğrulama sunucuda TEKRAR yapılır; istemci doğrulaması yalnızca kullanıcı içindir.
 */
/**
 * Ofis kısa adı aynı zamanda alt alan adıdır ({kısa ad}.{PLATFORM_ROOT_DOMAIN}): platformun kendi adları, sık kullanılan
 * hizmet adları ve DNS'te e-posta için kullanılan adlar (send, rsend, resend) yeni ofise verilmez. Var olan ofisler etkilenmez.
 */
export const RESERVED_SLUGS = new Set([
  'admin', 'api', 'platform', 'www', 'app', 'panel', 'static', 'assets', 't', 'onizleme', 'koleksiyon',
  'karay', 'karays', 'destek', 'support', 'status', 'demo', 'test',
  'mail', 'smtp', 'send', 'rsend', 'resend',
]);

export const orgSemasi = (t: T<typeof OFIS_ISLEM.tr>) => z.object({
  name: z
    .string()
    .max(200)
    .transform((v) => v.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim())
    .pipe(z.string().min(2, { error: t('form.adKisa') }).max(80, { error: t('form.adUzun') })),
  slug: z
    .string()
    .max(60)
    .transform((v) => slugify(v, 40))
    .pipe(
      z
        .string()
        .min(3, { error: t('form.kisaAd') })
        .refine((v) => !RESERVED_SLUGS.has(v), { error: t('form.kisaAdAyrilmis') }),
    ),
  prefix: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2,5}$/, { error: t('form.onek') }),
  plan: z.string().regex(/^[a-z][a-z0-9_]{1,30}$/, { error: t('form.plan') }),
  owner_email: z
    .string()
    .trim()
    .toLowerCase()
    .max(160)
    .pipe(z.email({ error: t('form.sahipEposta') })),
  owner_name: z
    .string()
    .max(200)
    .transform((v) => v.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim())
    .pipe(z.string().min(2, { error: t('form.sahipAdi') }).max(100)),
});
export const orgSchema = orgSemasi(trCevirici(OFIS_ISLEM));

export type CreateOrgInput = z.input<typeof orgSchema>;

export const hostnameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform((v) => v.replace(/^https?:\/\//, '').replace(/\/.*$/, ''))
  // i18n-disi: çevrilmiş ekranlar kullanmaz
  .pipe(z.string().regex(/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/, { error: 'Geçerli bir alan adı girin (ör. www.ornekemlak.com).' }));
