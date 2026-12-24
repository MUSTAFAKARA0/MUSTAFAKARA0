import { z } from 'zod';
import { etiketSecenekleri, trCevirici, type T } from '@/i18n/cekirdek';
import { ILAN_DOGRULAMA } from '@/i18n/tr/panel/ilan-dogrulama';
import { SLUG_PATTERN } from '@/lib/slug';
import { stripHtmlTags } from '@/lib/utils';

/**
 * Yönetim paneli ilan doğrulama şemaları. Tarayıcıda (anlık geri bildirim) ve
 * sunucuda (güvenlik) aynı şema kullanılır; veritabanı CHECK kısıtları ayrıca
 * son savunma hattıdır.
 *
 * Şemalar fabrikadır: iletiler `t`nin dilindedir. propertyPatchSchema ve locationSchema Türkçe örneklerdir.
 */
type IlanT = T<typeof ILAN_DOGRULAMA.tr>;
const TR = trCevirici(ILAN_DOGRULAMA);
/** İletideki alan adı: sözlükteki alan.kod */
type AlanKodu = Extract<keyof typeof ILAN_DOGRULAMA.tr, `alan.${string}`> extends `alan.${infer K}` ? K : never;

const nullableInt = (min: number, max: number, alan: string, t: IlanT) =>
  z
    .number({ error: t('sayi', { alan }) })
    .int({ error: t('tamSayi', { alan }) })
    .min(min, { error: t('enAz', { alan, n: min }) })
    .max(max, { error: t('enFazla', { alan, n: max }) })
    .nullable();

const nullableMoney = (alan: string, t: IlanT) =>
  z
    .number({ error: t('sayi', { alan }) })
    .min(0, { error: t('negatif', { alan }) })
    .max(999_999_999_999, { error: t('cokBuyuk', { alan }) })
    .nullable();

const optionalText = (max: number, alan: string, t: IlanT) =>
  z
    .string()
    .trim()
    .max(max, { error: t('enFazlaKarakter', { alan, n: max }) })
    .transform((v) => (v === '' ? null : v.replace(/[<>]/g, '')))
    .nullable();

const nullableEnum = <T extends readonly [string, ...string[]]>(values: T) => z.enum(values).nullable();

export const HEATING_CODES = ['kombi-dogalgaz', 'merkezi', 'merkezi-pay-olcer', 'yerden-isitma', 'klima', 'soba', 'isi-pompasi', 'gunes-enerjisi', 'yok', 'diger'] as const;
export const PARKING_CODES = ['yok', 'acik', 'kapali', 'acik-kapali'] as const;
export const DEED_CODES = ['kat-mulkiyeti', 'kat-irtifaki', 'hisseli-tapu', 'mustakil-tapu', 'arsa-tapulu', 'kooperatif', 'tapu-yok', 'diger'] as const;
export const USAGE_CODES = ['bos', 'kiracili', 'mulk-sahibi'] as const;
export const ZONING_CODES = ['konut', 'ticari', 'konut-ticari', 'sanayi', 'tarla', 'bag-bahce', 'turizm', 'diger'] as const;
export const FACADE_CODES = ['kuzey', 'guney', 'dogu', 'bati'] as const;
export const VIEW_CODES = ['sehir', 'doga', 'park', 'gol', 'dag', 'cadde', 'deniz'] as const;
const FLOOR_PATTERN = /^([0-9]{1,3}|bodrum|kot-1|kot-2|kot-3|bahce|zemin|giris|yuksek-giris|villa|cati)$/;

export const makePropertyPatchSchema = (t: IlanT) => {
  const alan = (kod: AlanKodu) => t(`alan.${kod}`);
  return z
    .object({
      title: z
        .string()
        .trim()
        .min(3, { error: t('baslikKisa') })
        .max(120, { error: t('baslikUzun') })
        .transform((v, ctx) => {
          // KT-10: etiketler silinir; boşluklar ve "< 5 milyon >" gibi ifadeler olduğu gibi kalır
          const clean = stripHtmlTags(v).trim();
          if (clean.length < 3) ctx.addIssue({ code: 'custom', message: t('baslikKisa') });
          return clean;
        }),
      description: optionalText(10_000, alan('description'), t),
      listing_type: z.enum(['sale', 'rent'], { error: t('ilanTuru') }),
      property_type_id: z.number({ error: t('emlakTipi') }).int().positive({ error: t('emlakTipi') }),
      price: nullableMoney(alan('price'), t),
      currency: z.enum(['TRY', 'USD', 'EUR']),
      price_negotiable: z.boolean(),
      dues: nullableMoney(alan('dues'), t),
      deposit: nullableMoney(alan('deposit'), t),
      city_id: z.number().int().positive().nullable(),
      district_id: z.number().int().positive().nullable(),
      neighborhood_id: z.number().int().positive().nullable(),
      location_precision: z.enum(['exact', 'approximate', 'neighborhood']),
      gross_m2: nullableInt(1, 9_999_999, alan('gross_m2'), t),
      net_m2: nullableInt(1, 9_999_999, alan('net_m2'), t),
      room_count: nullableInt(0, 50, alan('room_count'), t),
      living_room_count: nullableInt(0, 10, alan('living_room_count'), t),
      building_age: nullableInt(0, 200, alan('building_age'), t),
      floor: z.string().regex(FLOOR_PATTERN, { error: t('kat') }).nullable(),
      total_floors: nullableInt(0, 200, alan('total_floors'), t),
      bathroom_count: nullableInt(0, 20, alan('bathroom_count'), t),
      balcony_count: nullableInt(0, 20, alan('balcony_count'), t),
      heating: nullableEnum(HEATING_CODES),
      has_elevator: z.boolean().nullable(),
      parking: nullableEnum(PARKING_CODES),
      is_furnished: z.boolean().nullable(),
      in_complex: z.boolean().nullable(),
      complex_name: optionalText(120, alan('complex_name'), t),
      has_air_conditioning: z.boolean().nullable(),
      credit_eligible: z.boolean().nullable(),
      deed_status: nullableEnum(DEED_CODES),
      usage_status: nullableEnum(USAGE_CODES),
      facades: z.array(z.enum(FACADE_CODES)).max(4),
      views: z.array(z.enum(VIEW_CODES)).max(7),
      swap_available: z.boolean().nullable(),
      zoning_status: nullableEnum(ZONING_CODES),
      block_no: optionalText(20, alan('block_no'), t),
      parcel_no: optionalText(20, alan('parcel_no'), t),
      floor_area_ratio: z.number().min(0).max(100, { error: t('emsal') }).nullable(),
      height_limit: optionalText(30, alan('height_limit'), t),
      investment_suitable: z.boolean().nullable(),
      seo_title: optionalText(70, alan('seo_title'), t),
      seo_description: optionalText(200, alan('seo_description'), t),
      slug: z
        .string()
        .trim()
        .max(140, { error: t('adresUzun') })
        .regex(SLUG_PATTERN, { error: t('adresBicim') }),
      is_featured: z.boolean(),
      show_on_homepage: z.boolean(),
      og_media_id: z.uuid().nullable(),
    })
    .partial()
    .strict();
};
export const propertyPatchSchema = makePropertyPatchSchema(TR);

export type PropertyPatch = z.infer<typeof propertyPatchSchema>;

/** Gizli konum (yalnızca ofis üyeleri görür): açık adres ve kesin koordinat */
export const makeLocationSchema = (t: IlanT) => z
  .object({
    address: optionalText(300, t('alan.address'), t),
    latitude: z.number().min(-90).max(90).nullable(),
    longitude: z.number().min(-180).max(180).nullable(),
  })
  .refine((v) => (v.latitude === null) === (v.longitude === null), { error: t('haritaEksik') });
export const locationSchema = makeLocationSchema(TR);

export type PrivateLocation = z.infer<typeof locationSchema>;

export const featureIdsSchema = z.array(z.number().int().positive()).max(80);

/** Yayın kontrol listesinin maddeleri, `t`nin dilinde */
export const publishChecks = (t: IlanT = TR) => etiketSecenekleri(ILAN_DOGRULAMA, 'yayin', t).map(({ value: key, label }) => ({ key, label }));
export const PUBLISH_CHECKS = publishChecks();

export type PublishCheckKey = (typeof PUBLISH_CHECKS)[number]['key'];

/** Veritabanındaki yayın kontrol listesinin istemci tarafı karşılığı (aynı kurallar) */
export function publishChecklist(p: {
  title: string;
  description: string | null;
  price: number | null;
  city_id: number | null;
  district_id: number | null;
  readyPhotos: number;
}): Record<PublishCheckKey, boolean> {
  return {
    title: p.title.trim().length >= 10,
    description: (p.description ?? '').trim().length >= 50,
    price: (p.price ?? 0) > 0,
    location: p.city_id !== null && p.district_id !== null,
    photo: p.readyPhotos > 0,
  };
}

export interface SeoCheck {
  label: string;
  ok: boolean;
  hint?: string;
}

/** SEO kontrol listesi (öneri niteliğinde; yayını engellemez) */
export function seoChecklist(
  p: {
    title: string;
    seo_title: string | null;
    seo_description: string | null;
    description: string | null;
    slug: string;
    readyPhotos: number;
    missingAlt: number;
    hasLocation: boolean;
  },
  t: IlanT = TR,
): SeoCheck[] {
  const title = p.seo_title ?? p.title;
  const metaLength = (p.seo_description ?? '').length;
  return [
    { label: t('seo.baslik'), ok: title.length >= 30 && title.length <= 65, hint: t('karakter', { n: title.length }) },
    {
      label: t('seo.meta'),
      ok: metaLength >= 110 && metaLength <= 160,
      hint: p.seo_description ? t('karakter', { n: metaLength }) : t('seo.metaBos'),
    },
    { label: t('seo.aciklama'), ok: (p.description ?? '').length >= 300, hint: t('karakter', { n: (p.description ?? '').length }) },
    { label: t('seo.adres'), ok: p.slug.length > 0 && p.slug.length <= 80 },
    { label: t('seo.fotograf'), ok: p.readyPhotos >= 5, hint: t('fotograf', { n: p.readyPhotos }) },
    {
      label: t('seo.fotografAciklamasi'),
      ok: p.missingAlt === 0 && p.readyPhotos > 0,
      hint: p.missingAlt ? t('seo.otomatikAciklama', { n: p.missingAlt }) : undefined,
    },
    { label: t('seo.konum'), ok: p.hasLocation },
  ];
}
