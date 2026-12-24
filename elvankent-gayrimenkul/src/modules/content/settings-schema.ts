import { z } from 'zod';
import { trCevirici, type Modul, type Sozluk, type T } from '@/i18n/cekirdek';
import { TALEP_DOGRULAMA } from '@/i18n/tr/ortak/talep';
import { MARKA_FORMU } from '@/i18n/tr/panel/marka-formu';
import { SITE_ISLEM } from '@/i18n/tr/panel/site-islem';
import { isFormSocialUrl } from '@/lib/safe-url';
import { hasBidiControl, singleLine } from '@/lib/single-line';
import { makeOpeningHoursSchema } from '@/modules/content/hours-schema';
import { makeEmailField, makePhoneField } from '@/modules/crm/validation';

/**
 * Ofis şirket ve site ayarları doğrulaması (white-label). Sunucu eylemleri
 * (`saveCompanySettings`, `saveSiteSettings`) bu şemaları kullanır; ayrı modülde durmaları
 * davranışın birim testiyle doğrulanmasını sağlar. Organizasyon kimliği şemada yoktur, oturumdan gelir.
 */
const clean = (v: string) => singleLine(v.replace(/[<>]/g, ''));

type Cevir = <D extends Sozluk>(m: Modul<D>) => T<D>;
type IslemT = T<typeof SITE_ISLEM.tr>;
/* Şemalar fabrikadır: iletiler `cevir`in dilindedir. companySchema, siteSchema ve licenseSchema Türkçe örneklerdir. */

const text = (t: IslemT, max: number, alan: string, min = 0) =>
  z
    .string()
    .max(max * 2, { error: t('enFazla', { alan, n: max }) })
    .transform(clean)
    .pipe(
      z
        .string()
        .min(min, { error: t('enAz', { alan, n: min }) })
        .max(max, { error: t('enFazla', { alan, n: max }) })
        .refine((v) => !hasBidiControl(v), { error: t('yonKarakteri', { alan }) }),
    );

const optional = (t: IslemT, max: number, alan: string) =>
  text(t, max, alan)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional();

const hexColor = (t: IslemT) => z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^#[0-9a-f]{6}$/, { error: t('sema.renk') });

const httpsUrl = (t: IslemT, alan: string) =>
  z
    .string()
    .trim()
    .max(300, { error: t('adresUzun', { alan }) })
    .refine((v) => v === '' || (/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/[^\s<>"']*)?$/i.test(v) && isFormSocialUrl(v)), { error: t('adresHttps', { alan }) })
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional();

const coordinate = (t: IslemT, min: number, max: number) =>
  z
    .union([z.number(), z.string()])
    .nullable()
    .optional()
    .transform((v) => (v === '' || v === null || v === undefined ? null : Number(v)))
    .refine((v) => v === null || (Number.isFinite(v) && v >= min && v <= max), { error: t('koordinat') })
    .transform((v) => (v === null ? null : Math.round(v * 1e6) / 1e6));

export const sirketSemasi = (cevir: Cevir) => {
  const [t, m, talep] = [cevir(SITE_ISLEM), cevir(MARKA_FORMU), cevir(TALEP_DOGRULAMA)];
  return z
  .object({
    display_name: text(t, 80, t('alan.sirketAdi'), 2),
    legal_name: optional(t, 160, m('alan.legal_name')),
    tagline: optional(t, 160, m('alan.tagline')),
    description: optional(t, 2000, t('alan.tanitim')),
    service_area: optional(t, 160, t('alan.hizmetBolgesi')),
    primary_color: hexColor(t),
    accent_color: hexColor(t),
    phone: makePhoneField(talep).nullable(),
    whatsapp: makePhoneField(talep).nullable(),
    email: makeEmailField(talep).nullable(),
    address_line: optional(t, 240, m('alan.address_line')),
    address_district: optional(t, 80, m('alan.address_district')),
    address_city: optional(t, 80, m('alan.address_city')),
    postal_code: z
      .string()
      .trim()
      .refine((v) => v === '' || /^[0-9]{5}$/.test(v), { error: t('postaKodu') })
      .transform((v) => (v === '' ? null : v))
      .nullable()
      .optional(),
    office_latitude: coordinate(t, -90, 90),
    office_longitude: coordinate(t, -180, 180),
    opening_hours: makeOpeningHoursSchema(t),
    working_hours_note: optional(t, 300, t('alan.saatNotu')),
    instagram_url: httpsUrl(t, 'Instagram'),
    facebook_url: httpsUrl(t, 'Facebook'),
    x_url: httpsUrl(t, 'X'),
    youtube_url: httpsUrl(t, 'YouTube'),
    linkedin_url: httpsUrl(t, 'LinkedIn'),
    tiktok_url: httpsUrl(t, 'TikTok'),
  })
  .refine((v) => (v.office_latitude === null) === (v.office_longitude === null), {
    error: t('enlemBoylam'),
    path: ['office_latitude'],
  });
};
export const companySchema = sirketSemasi(trCevirici);

export type CompanySettingsInput = z.input<typeof companySchema>;

export const siteMetniSemasi = (cevir: Cevir) => {
  const t = cevir(SITE_ISLEM);
  return z.object({
  hero_title: optional(t, 120, t('alan.anaBaslik')),
  hero_subtitle: optional(t, 240, t('alan.altBaslik')),
  default_location_precision: z.enum(['exact', 'approximate', 'neighborhood'], { error: t('konumGosterimi') }),
  });
};
export const siteSchema = siteMetniSemasi(trCevirici);

export type SiteSettingsInput = z.input<typeof siteSchema>;

/**
 * P0-8 · Taşınmaz ticareti yetki belgesi numarası (organization_settings.license_no; bekleyen migration G).
 * Boşluklar kırpılır, büyük harfe çevrilir; boş değer numarayı kaldırır. Veritabanı kısıtıyla aynı biçim.
 */
export const belgeSemasi = (cevir: Cevir) => {
  const t = cevir(SITE_ISLEM);
  return z.object({
  license_no: z
    .string()
    .max(40, { error: t('belgeUzun') })
    .transform((v) => v.replace(/\s+/g, '').toLocaleUpperCase('tr-TR'))
    .refine((v) => v === '' || /^[0-9A-Z-]{3,20}$/.test(v), { error: t('belgeBicim') })
    .transform((v) => (v === '' ? null : v)),
  });
};
export const licenseSchema = belgeSemasi(trCevirici);

export type LicenseInput = z.input<typeof licenseSchema>;
