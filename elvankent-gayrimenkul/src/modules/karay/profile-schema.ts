import { z } from 'zod';
import { trCevirici, type T } from '@/i18n/cekirdek';
import { KONSOL_ISLEM } from '@/i18n/tr/konsol/konsol-islem';
import { isFormSocialUrl } from '@/lib/safe-url';
import { hasBidiControl, singleLine } from '@/lib/single-line';

type IslemT = T<typeof KONSOL_ISLEM.tr>;

/**
 * KARAYS kurumsal ayarları (platform_settings) doğrulaması. Sunucu eylemi (`updateKarayProfile`)
 * bu şemayı kullanır; ayrı modülde durması davranışın birim testiyle doğrulanmasını sağlar.
 */

/**
 * Şirket adı tek satırdır (site alt bilgisi, JSON-LD, operasyon betikleri). Kontrol karakteri ve
 * satır sonu boşluğa çevrilir. Yön denetim karakteri ve `<` `>` sessizce silinmez, açık hata
 * verilir: bugünkü kullanım noktaları kaçışlıdır (React metni, JSON-LD `\u003c`, SQL
 * quote_literal), bu kontrol ileride ham HTML'de (ör. e-posta) kullanılırsa diye ek katmandır.
 */
const sirketAdi = (t: IslemT) => z
  .string()
  .max(160, { message: t('profil.adUzun') })
  .transform(singleLine)
  .pipe(
    z
      .string()
      .min(2, { message: t('profil.adKisa') })
      .max(80, { message: t('profil.adUzun') })
      .refine((v) => !/[<>]/.test(v), { message: t('profil.adIsaret') })
      .refine((v) => !hasBidiControl(v), { message: t('profil.adYon') }),
  );

const socialUrl = (t: IslemT, label: string) => z
  .string()
  .trim()
  .max(300)
  // Veritabanı kısıtı küçük harfli https:// ister
  .refine((v) => v === '' || (v.startsWith('https://') && isFormSocialUrl(v)), { message: t('profil.sosyal', { ad: label }) })
  .transform((v) => (v === '' ? null : v));
const url = (t: IslemT) => z
  .string()
  .trim()
  .max(300)
  .refine((v) => v === '' || /^https:\/\/[^\s]+$/.test(v), { message: t('profil.baglanti') })
  .transform((v) => (v === '' ? null : v));
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v.replace(/[<>]/g, '')));

export const profilSemasi = (t: IslemT) => z.object({
  company_name: sirketAdi(t),
  tagline: text(160),
  contact_email: z
    .string()
    .trim()
    .max(160)
    .refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), { message: t('profil.eposta') })
    .transform((v) => (v === '' ? null : v.toLowerCase())),
  contact_phone: text(30),
  whatsapp: text(30),
  address: text(240),
  city: text(80),
  website_url: url(t),
  linkedin_url: socialUrl(t, 'LinkedIn'),
  instagram_url: socialUrl(t, 'Instagram'),
  x_url: socialUrl(t, 'X'),
  youtube_url: socialUrl(t, 'YouTube'),
  seo_title: text(70),
  seo_description: text(200),
  indexable: z.boolean(),
  lead_notify_emails: z
    .string()
    .max(900)
    .transform((v) =>
      v
        .split(/[\s,;]+/)
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
    )
    .refine((list) => list.length <= 5, { message: t('profil.bildirimFazla') })
    .refine((list) => list.every((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)), { message: t('profil.bildirimGecersiz') }),
});
/** Türkçe şemalar (testler ve dilin bilinmediği yerler) */
export const companyNameSchema = sirketAdi(trCevirici(KONSOL_ISLEM));
export const profileSchema = profilSemasi(trCevirici(KONSOL_ISLEM));
export type KarayProfileInput = z.input<typeof profileSchema>;
