import { z } from 'zod';
import { etiketHaritasi, trCevirici, type Locale, type T } from '@/i18n/cekirdek';
import { KRITER } from '@/i18n/tr/ortak/kriter';

/* İleti ve metin üreten her şey `t` alır (varsayılan Türkçe); etiketin başka dili: etiketHaritasi(KRITER, 'durum', t) */
type KriterT = T<typeof KRITER.tr>;
const TR = trCevirici(KRITER);

/**
 * P2-D · Arama kriteri doğrulaması (panel ve ziyaretçi formu ortak). Veritabanı (search_criteria_guard, _crm_criteria_write) aynı
 * kuralları ayrıca ve son olarak uygular; buradaki şema erken ve anlaşılır hata içindir.
 *
 * "Bilinmiyor", "fark etmez" ve sıfır ayrıdır:
 *   dizi alanları: null = bilinmiyor, [] = fark etmez       aralıklar: *_any = fark etmez, iki sınır boş = bilinmiyor, 0 geçerli
 */
export const CRITERIA_CURRENCIES = ['TRY', 'USD', 'EUR', 'GBP'] as const;
export type CriteriaCurrency = (typeof CRITERIA_CURRENCIES)[number];
export const CURRENCY_SYMBOLS: Record<CriteriaCurrency, string> = { TRY: '₺', USD: '$', EUR: '€', GBP: '£' };

export const CRITERIA_CATEGORIES = ['konut', 'ticari', 'arsa', 'diger'] as const;
export type CriteriaCategory = (typeof CRITERIA_CATEGORIES)[number];
export const CATEGORY_LABELS: Record<CriteriaCategory, string> = etiketHaritasi(KRITER, 'kategori');

export const CRITERIA_STATUSES = ['active', 'on_hold', 'fulfilled', 'cancelled'] as const;
export type CriteriaStatus = (typeof CRITERIA_STATUSES)[number];
export const CRITERIA_STATUS_LABELS: Record<CriteriaStatus, string> = etiketHaritasi(KRITER, 'durum');
export const CRITERIA_STATUS_TONES: Record<CriteriaStatus, 'success' | 'warning' | 'info' | 'neutral'> = {
  active: 'success',
  on_hold: 'warning',
  fulfilled: 'info',
  cancelled: 'neutral',
};

/** 0 = stüdyo (1+0), 10 = 10 ve üzeri */
export const ROOM_OPTIONS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
/** Türkçede "Stüdyo (1+0)", "3+1", "10+"; başka dilde aynı kod formatRooms'tan geçer ("Studio", "3 bed + 1 living") */
export const makeRoomLabel = (t: KriterT, formatRooms: (kod: string) => string | null = (kod) => kod) => (n: number) =>
  n === 0 ? (t.locale === 'tr' ? t('studyo') : (formatRooms('1+0') ?? t('studyo'))) : (formatRooms(n >= 10 ? '10+' : `${n}+1`) ?? '');
export const roomLabel = makeRoomLabel(TR);

/** Oda sayısı yalnız konutta anlamlıdır */
export const roomsApply = (category: string | null | undefined) => category === 'konut';

const MAX_MONEY = 999_999_999_999;

export const locationSchema = z.object({
  city_id: z.number().int().positive(),
  district_id: z.number().int().positive().nullable().optional(),
  neighborhood_id: z.number().int().positive().nullable().optional(),
});

export function makeCriteriaSchema(t: KriterT) {
  const money = z.number({ error: t('tutarRakam') }).min(0, { error: t('tutarNegatif') }).max(MAX_MONEY);
  const area = z
    .number({ error: t('alanRakam') })
    .int({ error: t('alanTamSayi') })
    .min(0, { error: t('alanNegatif') })
    .max(10_000_000);
  return z
    .object({
      title: z.string().trim().max(60, { error: t('baslikUzun') }).nullable().optional(),
      listing_type: z.enum(['sale', 'rent'], { error: t('amacSec') }),
      category: z.enum(CRITERIA_CATEGORIES).nullable(),
      property_type_ids: z.array(z.number().int().positive()).max(20).nullable(),
      location_any: z.boolean(),
      locations: z.array(locationSchema).max(20, { error: t('konumSiniri') }),
      budget_min: money.nullable(),
      budget_max: money.nullable(),
      currency: z.enum(CRITERIA_CURRENCIES, { error: t('paraBirimi') }),
      budget_any: z.boolean(),
      m2_min: area.nullable(),
      m2_max: area.nullable(),
      m2_any: z.boolean(),
      room_counts: z.array(z.number().int().min(0).max(10)).max(12).nullable(),
      required_feature_ids: z.array(z.number().int().positive()).max(40),
      preferred_feature_ids: z.array(z.number().int().positive()).max(40),
      priority: z.enum(['low', 'normal', 'high']),
      valid_until: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, { error: t('tarih') })
        .refine(
          (v) => {
            const t = new Date(`${v}T00:00:00Z`);
            return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === v;
          },
          { error: t('tarih') },
        )
        .nullable(),
      notes: z.string().trim().max(1000, { error: t('notUzun') }).nullable().optional(),
    })
    .superRefine((d, ctx) => {
      // "Fark etmez" seçiliyse gizli kalan eski değerler denetlenmez (kaydedilirken zaten temizlenir)
      if (!d.budget_any && d.budget_min !== null && d.budget_max !== null && d.budget_min > d.budget_max) {
        ctx.addIssue({ code: 'custom', path: ['budget_max'], message: t('butceTers') });
      }
      if (!d.m2_any && d.m2_min !== null && d.m2_max !== null && d.m2_min > d.m2_max) {
        ctx.addIssue({ code: 'custom', path: ['m2_max'], message: t('alanTers') });
      }
      if (d.room_counts !== null && !roomsApply(d.category)) {
        ctx.addIssue({ code: 'custom', path: ['room_counts'], message: t('odaYalnizKonut') });
      }
      if (d.required_feature_ids.some((x) => d.preferred_feature_ids.includes(x))) {
        ctx.addIssue({ code: 'custom', path: ['preferred_feature_ids'], message: t('ozellikCakisma') });
      }
      for (const l of d.location_any ? [] : d.locations) {
        if (l.neighborhood_id && !l.district_id) {
          ctx.addIssue({ code: 'custom', path: ['locations'], message: t('mahalleIlce') });
          break;
        }
      }
    })
    .transform((d) => ({
      ...d,
      // "fark etmez" seçilince sınırlar ve seçimler temizlenir
      budget_min: d.budget_any ? null : d.budget_min,
      budget_max: d.budget_any ? null : d.budget_max,
      m2_min: d.m2_any ? null : d.m2_min,
      m2_max: d.m2_any ? null : d.m2_max,
      locations: d.location_any ? [] : d.locations,
      title: d.title || null,
      notes: d.notes || null,
    }));
}
/** Türkçe örnek */
export const criteriaSchema = makeCriteriaSchema(TR);

export type CriteriaInput = z.input<typeof criteriaSchema>;
export type CriteriaData = z.output<typeof criteriaSchema>;

export const EMPTY_CRITERIA: CriteriaInput = {
  title: null,
  listing_type: 'sale',
  category: null,
  property_type_ids: null,
  location_any: false,
  locations: [],
  budget_min: null,
  budget_max: null,
  currency: 'TRY',
  budget_any: false,
  m2_min: null,
  m2_max: null,
  m2_any: false,
  room_counts: null,
  required_feature_ids: [],
  preferred_feature_ids: [],
  priority: 'normal',
  valid_until: null,
  notes: null,
};

/** Kullanıcı girdisi: "4.500.000" ya da "4500000" → 4500000; boş → null; ondalık / harf → NaN (doğrulama reddeder).
 *  İngilizcede binlik ayırıcı virgül de kabul edilir ("4,500,000"); Türkçede virgül ondalıktır, reddedilir. */
export function parseWholeNumber(raw: string | null | undefined, locale: Locale = 'tr'): number | null {
  const s = locale === 'tr' ? (raw ?? '').trim() : (raw ?? '').trim().replace(/,(?=\d{3}(?!\d))/g, ' ');
  if (!s) return null;
  if (!/^\d{1,3}([. ]?\d{3})*$/.test(s) && !/^\d+$/.test(s)) return Number.NaN;
  return Number(s.replace(/[. ]/g, ''));
}

export function formatMoney(v: number | string | null | undefined, currency: string, locale: Locale = 'tr') {
  if (v === null || v === undefined || v === '') return null;
  return new Intl.NumberFormat(locale === 'tr' ? 'tr-TR' : 'en-GB', {
    style: 'currency',
    currency: currency || 'TRY',
    maximumFractionDigits: 0,
    ...(locale === 'tr' ? {} : { currencyDisplay: 'narrowSymbol' }),
  }).format(Number(v));
}

/** Aralık metni: "1.000.000 – 3.000.000 ₺", "en çok 3.000.000 ₺", "fark etmez", "belirtilmedi" */
export function rangeText(min: number | string | null, max: number | string | null, any: boolean, fmt: (v: number) => string, t: KriterT = TR): string {
  if (any) return t('farkEtmez');
  const a = min === null || min === undefined ? null : Number(min);
  const b = max === null || max === undefined ? null : Number(max);
  if (a === null && b === null) return t('belirtilmedi');
  if (a !== null && b !== null) return `${fmt(a)} – ${fmt(b)}`;
  if (a !== null) return t('enAz', { deger: fmt(a) });
  return t('enCok', { deger: fmt(b!) });
}

/** İstek kimliği (tekrar korumalı gönderim). randomUUID olmayan eski tarayıcıda getRandomValues ile v4 üretilir. */
export function newRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Sunucu / şema hata anahtarlarının okunur adları (özet listesinde) */
export const CRITERIA_FIELD_LABELS: Record<string, string> = etiketHaritasi(KRITER, 'alan');
