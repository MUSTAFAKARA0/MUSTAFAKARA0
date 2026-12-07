import { z } from 'zod';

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
export const CATEGORY_LABELS: Record<CriteriaCategory, string> = { konut: 'Konut', ticari: 'Ticari', arsa: 'Arsa', diger: 'Diğer' };

export const CRITERIA_STATUSES = ['active', 'on_hold', 'fulfilled', 'cancelled'] as const;
export type CriteriaStatus = (typeof CRITERIA_STATUSES)[number];
export const CRITERIA_STATUS_LABELS: Record<CriteriaStatus, string> = {
  active: 'Aktif',
  on_hold: 'Beklemede',
  fulfilled: 'Karşılandı',
  cancelled: 'İptal',
};
export const CRITERIA_STATUS_TONES: Record<CriteriaStatus, 'success' | 'warning' | 'info' | 'neutral'> = {
  active: 'success',
  on_hold: 'warning',
  fulfilled: 'info',
  cancelled: 'neutral',
};

/** 0 = stüdyo (1+0), 10 = 10 ve üzeri */
export const ROOM_OPTIONS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export const roomLabel = (n: number) => (n === 0 ? 'Stüdyo (1+0)' : n >= 10 ? '10+' : `${n}+1`);

/** Oda sayısı yalnız konutta anlamlıdır */
export const roomsApply = (category: string | null | undefined) => category === 'konut';

const MAX_MONEY = 999_999_999_999;
const money = z.number().min(0, { error: 'Tutar negatif olamaz.' }).max(MAX_MONEY);
const area = z.number().int().min(0, { error: 'Alan negatif olamaz.' }).max(10_000_000);

export const locationSchema = z.object({
  city_id: z.number().int().positive(),
  district_id: z.number().int().positive().nullable().optional(),
  neighborhood_id: z.number().int().positive().nullable().optional(),
});

export const criteriaSchema = z
  .object({
    title: z.string().trim().max(60, { error: 'Başlık en fazla 60 karakter olabilir.' }).nullable().optional(),
    listing_type: z.enum(['sale', 'rent'], { error: 'Satılık ya da kiralık seçin.' }),
    category: z.enum(CRITERIA_CATEGORIES).nullable(),
    property_type_ids: z.array(z.number().int().positive()).max(20).nullable(),
    location_any: z.boolean(),
    locations: z.array(locationSchema).max(20, { error: 'En fazla 20 konum seçilebilir.' }),
    budget_min: money.nullable(),
    budget_max: money.nullable(),
    currency: z.enum(CRITERIA_CURRENCIES, { error: 'Geçersiz para birimi.' }),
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
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable(),
    notes: z.string().trim().max(1000, { error: 'Not en fazla 1000 karakter olabilir.' }).nullable().optional(),
  })
  .superRefine((d, ctx) => {
    if (d.budget_min !== null && d.budget_max !== null && d.budget_min > d.budget_max) {
      ctx.addIssue({ code: 'custom', path: ['budget_max'], message: 'En yüksek bütçe en düşükten küçük olamaz.' });
    }
    if (d.m2_min !== null && d.m2_max !== null && d.m2_min > d.m2_max) {
      ctx.addIssue({ code: 'custom', path: ['m2_max'], message: 'En büyük alan en küçükten küçük olamaz.' });
    }
    if (d.room_counts !== null && !roomsApply(d.category)) {
      ctx.addIssue({ code: 'custom', path: ['room_counts'], message: 'Oda sayısı yalnız konut aramasında kullanılır.' });
    }
    if (d.required_feature_ids.some((x) => d.preferred_feature_ids.includes(x))) {
      ctx.addIssue({ code: 'custom', path: ['preferred_feature_ids'], message: 'Bir özellik hem zorunlu hem tercih olamaz.' });
    }
    for (const l of d.locations) {
      if (l.neighborhood_id && !l.district_id) {
        ctx.addIssue({ code: 'custom', path: ['locations'], message: 'Mahalle için ilçe seçin.' });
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

/** Kullanıcı girdisi: "4.500.000" ya da "4500000" → 4500000; boş → null; ondalık / harf → NaN (doğrulama reddeder) */
export function parseWholeNumber(raw: string | null | undefined): number | null {
  const s = (raw ?? '').trim();
  if (!s) return null;
  if (!/^\d{1,3}([. ]?\d{3})*$/.test(s) && !/^\d+$/.test(s)) return Number.NaN;
  return Number(s.replace(/[. ]/g, ''));
}

export function formatMoney(v: number | string | null | undefined, currency: string) {
  if (v === null || v === undefined || v === '') return null;
  return new Intl.NumberFormat('tr-TR', { style: 'currency', currency: currency || 'TRY', maximumFractionDigits: 0 }).format(Number(v));
}

/** Aralık metni: "1.000.000 – 3.000.000 ₺", "en çok 3.000.000 ₺", "fark etmez", "belirtilmedi" */
export function rangeText(min: number | string | null, max: number | string | null, any: boolean, fmt: (v: number) => string): string {
  if (any) return 'Fark etmez';
  const a = min === null || min === undefined ? null : Number(min);
  const b = max === null || max === undefined ? null : Number(max);
  if (a === null && b === null) return 'Belirtilmedi';
  if (a !== null && b !== null) return `${fmt(a)} – ${fmt(b)}`;
  if (a !== null) return `en az ${fmt(a)}`;
  return `en çok ${fmt(b!)}`;
}
