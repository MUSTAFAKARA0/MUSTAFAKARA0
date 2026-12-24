'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { after } from 'next/server';
import type { Locale, T } from '@/i18n/cekirdek';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { DOGRULAMA } from '@/i18n/tr/ortak/dogrulama';
import { KRITER } from '@/i18n/tr/ortak/kriter';
import { TALEP_DOGRULAMA } from '@/i18n/tr/ortak/talep';
import { TALEP_SONUCU } from '@/i18n/tr/site/talep-sonucu';
import { createServiceClient } from '@/lib/supabase/server';
import { zodHatasi } from '@/lib/zod-tr';
import { SITE_LOCALE_HEADER } from '@/platform/tenant/dil-anahtari';
import { getRequestFingerprint } from '@/lib/request';
import { getTenantFromRequest } from '@/platform/tenant/tenant';
import { appointmentTimestamp, makeEmailField, makePhoneField, makePublicLeadSchema } from '@/modules/crm/validation';
import { makeCriteriaSchema, parseWholeNumber } from '@/modules/crm/criteria-schema';
import { neighborhoodsOfDistrict } from '@/modules/properties/taxonomy';
import { z } from 'zod';
import { notifyNewLead } from '@/modules/notifications/lead';
import { getPropertiesByIds, getPropertyDetailsByIds } from '@/modules/properties/queries';
import type { PropertyCard, PropertyDetail } from '@/modules/properties/types';
import type { Enums, Json } from '@/types/supabase';

export interface LeadFormState {
  status: 'idle' | 'success' | 'error';
  message?: string;
  errors?: Record<string, string>;
  /** Başarısız gönderimde kullanıcının yazdıkları kaybolmasın */
  values?: Record<string, string>;
}

const MIN_FILL_MS = 2500;

/** Formun gönderildiği sayfanın dili: eylem o sayfanın adresine POST edilir, başlığı proxy yazar (istemcinin değeri ezilir) */
const istekDili = async (): Promise<Locale> => ((await headers()).get(SITE_LOCALE_HEADER) === 'en' ? 'en' : 'tr');

/**
 * Web sitesi talep formu → müşteri + talep (+ randevu). Kiracı (organizasyon)
 * istemciden gelen bir değerle DEĞİL, isteğin alan adından sunucuda belirlenir.
 * Spam koruması: gizli alan, minimum doldurma süresi, doğrulama ve
 * veritabanında IP özetine göre hız sınırı.
 */
export async function submitLead(_prev: LeadFormState, formData: FormData): Promise<LeadFormState> {
  const locale = await istekDili();
  const t = ceviriciSunucu(TALEP_SONUCU, locale);
  const values: Record<string, string> = {};
  for (const [k, v] of formData.entries()) {
    if (typeof v === 'string' && !['website', 'elapsed', '$ACTION_ID'].includes(k) && !k.startsWith('$')) values[k] = v.slice(0, 3000);
  }

  if (String(formData.get('website') ?? '').length > 0) {
    return { status: 'success', message: t('basari.contact') };
  }
  const elapsed = Number(formData.get('elapsed') ?? 0);
  if (!Number.isFinite(elapsed) || elapsed < MIN_FILL_MS) {
    return { status: 'error', message: t('cokHizli'), values };
  }

  // İngilizcede binlik virgüllü alan ("1,200") kabul edilir; okunamayan değer aynen doğrulamaya gider
  const m2 = locale === 'tr' ? null : parseWholeNumber(values.valuationM2, locale);
  const parsed = makePublicLeadSchema(ceviriciSunucu(TALEP_DOGRULAMA, locale)).safeParse(
    { ...values, ...(m2 !== null && !Number.isNaN(m2) ? { valuationM2: m2 } : {}), kvkk: formData.get('kvkk') === 'on' },
    { error: zodHatasi(ceviriciSunucu(DOGRULAMA, locale)) },
  );
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? '_');
      errors[key] ??= issue.message;
    }
    const visible = ['fullName', 'phone', 'email', 'message', 'appointmentDate', 'appointmentTime', 'valuationLocation', 'valuationM2', 'valuationAge', 'kvkk'];
    const shown = Object.keys(errors).some((k) => visible.includes(k));
    return {
      status: 'error',
      message: shown ? t('isaretliAlanlar') : t('yenileyin'),
      errors,
      values,
    };
  }

  const tenant = await getTenantFromRequest();
  const supabase = createServiceClient();
  if (!tenant || !supabase) {
    return { status: 'error', message: t('kullanilamiyor'), values };
  }

  const d = parsed.data;
  // P1-C: abonelik kısıtlı/askıda ise herkese açık form kapalıdır (veritabanı da reddeder)
  if (tenant.siteState !== 'open') {
    return { status: 'error', message: t('kabulEtmiyor'), values };
  }
  if (d.kind === 'appointment' && !tenant.features.crm) {
    return { status: 'error', message: t('randevuKapali'), values };
  }

  const source: Enums<'lead_source'> =
    d.source === 'qr'
      ? 'qr'
      : d.kind === 'appointment'
        ? 'appointment'
        : d.kind === 'listing'
          ? 'listing'
          : d.kind === 'valuation'
            ? 'website'
            : 'contact_form';
  let intent: Enums<'lead_intent'> | undefined = d.kind === 'valuation' ? (d.valuationIntent === 'let' ? 'let' : 'sell') : undefined;
  if (!intent && d.propertyId) {
    // İlan talebinde tür, ilanın satılık/kiralık olmasından türetilir (yalnızca bu ofisin ilanı)
    const { data: property } = await supabase.from('properties').select('listing_type').eq('id', d.propertyId).eq('organization_id', tenant.id).maybeSingle();
    if (property) intent = property.listing_type === 'rent' ? 'rent' : 'buy';
  }
  // Ziyaretçinin dili: Türkçede yazılmaz (eski kayıtlarla aynı)
  const details: Record<string, Json> = locale === 'tr' ? {} : { locale };
  if (d.kind === 'valuation') {
    details.valuation = {
      intent: d.valuationIntent ?? null,
      location: d.valuationLocation ?? null,
      gross_m2: d.valuationM2 ?? null,
      rooms: d.valuationRooms ?? null,
      building_age: d.valuationAge ?? null,
      condition: d.valuationCondition ?? null,
    };
  }

  const { ipHash, userAgent } = await getRequestFingerprint();
  const { data: leadId, error } = await supabase.rpc('submit_lead', {
    p_org: tenant.id,
    p_full_name: d.fullName,
    p_phone: d.phone ?? '',
    p_email: d.email ?? '',
    p_message: d.message ?? '',
    // PostgREST fonksiyonu tüm parametrelerle eşleştirir: boş değerler null olarak gönderilir
    p_property_id: (d.propertyId ?? null) as unknown as string,
    p_source: source,
    p_intent: (intent ?? null) as unknown as Enums<'lead_intent'>,
    p_details: details,
    p_appointment_at:
      d.kind === 'appointment' && d.appointmentDate && d.appointmentTime
        ? appointmentTimestamp(d.appointmentDate, d.appointmentTime)
        : (null as unknown as string),
    p_kvkk_consent: true,
    p_ip_hash: ipHash,
    p_user_agent: userAgent,
  });

  if (error) {
    if (error.message === 'rate_limited') {
      return {
        status: 'error',
        message: t('cokSayida'),
        values,
      };
    }
    if (error.message === 'subscription_restricted' || error.message === 'plan_feature_crm') {
      // Site önbelleği (≤5 dk) eski durumu gösterirken veritabanı formu kapattıysa
      return { status: 'error', message: t('kabulEtmiyor'), values };
    }
    if (error.message === 'invalid_appointment_time') {
      return {
        status: 'error',
        message: t('randevuZamani'),
        errors: { appointmentDate: t('gecerliTarih') },
        values,
      };
    }
    console.error('[submitLead] rpc failed', error.code);
    return { status: 'error', message: t('gonderilemedi'), values };
  }

  revalidatePath('/admin', 'layout');
  // Ofise e-posta bildirimi yanıt gönderildikten sonra yapılır; ziyaretçiyi bekletmez
  if (leadId) after(() => notifyNewLead(tenant, leadId));
  return { status: 'success', message: t(`basari.${d.kind}`) };
}

// -----------------------------------------------------------------------------
// P2-D · Ziyaretçi arama talebi (yapılandırılmış kriterler). Kurum alan adından sunucuda belirlenir; veritabanı fonksiyonu
// (submit_search_request, yalnız service_role) mevcut submit_lead akışını kullanır: KVKK, hız sınırı, abonelik, müşteri eşleştirme.
// -----------------------------------------------------------------------------
export interface SearchRequestState {
  status: 'idle' | 'success' | 'error';
  message?: string;
  errors?: Record<string, string>;
}

const makeSearchContactSchema = (t: T<typeof TALEP_DOGRULAMA.tr>, tKriter: T<typeof KRITER.tr>) => z
  .object({
    fullName: z.string().trim().min(2, { error: t('adSoyad') }).max(100, { error: t('adSoyadUzun') }),
    phone: makePhoneField(t),
    email: makeEmailField(t),
    message: z.string().trim().max(1000, { error: tKriter('notUzun') }).optional(),
    kvkk: z.literal(true, { error: t('kvkk') }),
    marketing: z.boolean(),
    requestId: z.uuid(),
    elapsed: z.number(),
    website: z.string().max(200).optional(),
  })
  .superRefine((d, ctx) => {
    if (!d.phone && !d.email) ctx.addIssue({ code: 'custom', path: ['phone'], message: t('ulasim') });
  });

export async function submitSearchRequest(contact: unknown, criteria: unknown): Promise<SearchRequestState> {
  const locale = await istekDili();
  const t = ceviriciSunucu(TALEP_SONUCU, locale);
  const tKriter = ceviriciSunucu(KRITER, locale);
  const zodSecenek = { error: zodHatasi(ceviriciSunucu(DOGRULAMA, locale)) };
  const c = makeSearchContactSchema(ceviriciSunucu(TALEP_DOGRULAMA, locale), tKriter).safeParse(contact, zodSecenek);
  if (c.success && c.data.website) return { status: 'success', message: t('basari.aramaKisa') };
  const k = makeCriteriaSchema(tKriter).safeParse(criteria, zodSecenek);
  if (!c.success || !k.success) {
    const errors: Record<string, string> = {};
    for (const issue of [...(c.success ? [] : c.error.issues), ...(k.success ? [] : k.error.issues)]) errors[String(issue.path[0] ?? '_')] ??= issue.message;
    return { status: 'error', message: t('isaretliAlanlar'), errors };
  }
  if (!Number.isFinite(c.data.elapsed) || c.data.elapsed < MIN_FILL_MS) {
    return { status: 'error', message: t('cokHizli') };
  }
  const tenant = await getTenantFromRequest();
  const supabase = createServiceClient();
  if (!tenant || !supabase) return { status: 'error', message: t('kullanilamiyor') };
  if (tenant.siteState !== 'open') return { status: 'error', message: t('kabulEtmiyor') };
  const d = k.data;
  const { ipHash, userAgent } = await getRequestFingerprint();
  const { data, error } = await supabase.rpc('submit_search_request', {
    p_org: tenant.id,
    p_full_name: c.data.fullName,
    p_phone: c.data.phone ?? '',
    p_email: c.data.email ?? '',
    p_message: c.data.message ?? '',
    // Ziyaretçiden yalnız arama tercihleri alınır; başlık, not, öncelik ve geçerlilik panelde belirlenir
    p_criteria: {
      listing_type: d.listing_type,
      category: d.category,
      property_type_ids: d.property_type_ids,
      location_any: d.location_any,
      locations: d.locations.slice(0, 5).map((l) => ({ city_id: l.city_id, district_id: l.district_id ?? null, neighborhood_id: l.neighborhood_id ?? null })),
      budget_min: d.budget_min,
      budget_max: d.budget_max,
      currency: d.currency,
      budget_any: d.budget_any,
      m2_min: d.m2_min,
      m2_max: d.m2_max,
      m2_any: d.m2_any,
      room_counts: d.room_counts,
      required_feature_ids: d.required_feature_ids.slice(0, 10),
      preferred_feature_ids: d.preferred_feature_ids.slice(0, 10),
    },
    p_kvkk_consent: true,
    p_marketing_consent: c.data.marketing,
    p_request: c.data.requestId,
    p_ip_hash: ipHash,
    p_user_agent: userAgent,
  });
  if (error) {
    if (error.message === 'rate_limited') return { status: 'error', message: t('cokSayida') };
    if (error.message === 'subscription_restricted' || error.message === 'plan_feature_missing' || error.message === 'invalid_organization') {
      return { status: 'error', message: t('kabulEtmiyor') };
    }
    // Veritabanının ipucu Türkçedir: yalnız Türkçe sayfada gösterilir
    if (error.message === 'invalid_criteria' || error.message === 'invalid_location') {
      return { status: 'error', message: locale === 'tr' && error.hint && /[ğüşıöçĞÜŞİÖÇ]/.test(error.hint) ? error.hint : t('aramaGecersiz') };
    }
    console.error('[submitSearchRequest] rpc failed', error.code);
    return { status: 'error', message: t('gonderilemedi') };
  }
  revalidatePath('/admin', 'layout');
  // Tekrar eden gönderim (aynı istek ya da 24 saatte aynı kriter) yeni kayıt açmaz ve ofise ikinci bildirim gitmez
  const res = (data ?? {}) as { lead_id?: string | null; created?: boolean };
  const leadId = res.lead_id;
  if (res.created && leadId && locale !== 'tr') await dilKaydet(supabase, tenant.id, leadId, locale);
  if (res.created && leadId) after(() => notifyNewLead(tenant, leadId));
  return { status: 'success', message: t('basari.arama') };
}

/** Arama talebinin dili: veritabanı fonksiyonu ayrıntı almadığı için yeni talebe sonradan eklenir. Yazılamazsa talep yine geçerlidir. */
async function dilKaydet(supabase: NonNullable<ReturnType<typeof createServiceClient>>, orgId: string, leadId: string, locale: Locale) {
  const { data, error } = await supabase.from('leads').select('details').eq('id', leadId).eq('organization_id', orgId).maybeSingle();
  const details = data?.details;
  if (error || !details || typeof details !== 'object' || Array.isArray(details)) {
    console.warn('[submitSearchRequest] locale not saved', error?.code);
    return;
  }
  const { error: yazma } = await supabase.from('leads').update({ details: { ...details, locale } }).eq('id', leadId).eq('organization_id', orgId);
  if (yazma) console.warn('[submitSearchRequest] locale not saved', yazma.code);
}

/** Ziyaretçi formu: seçilen ilçenin mahalleleri (herkese açık referans veri; önbellekli) */
export async function getPublicNeighborhoods(districtId: unknown): Promise<{ id: number; name: string }[]> {
  const id = z.number().int().positive().safeParse(districtId);
  if (!id.success) return [];
  try {
    return (await neighborhoodsOfDistrict(id.data)).map((n) => ({ id: n.id, name: n.name }));
  } catch {
    return [];
  }
}

/** Tarayıcıda tutulan favori / karşılaştırma kimlikleri için ilan kartları */
export async function getPublicCards(ids: unknown): Promise<{ ok: true; items: PropertyCard[] } | { ok: false }> {
  if (!Array.isArray(ids)) return { ok: true, items: [] };
  try {
    const tenant = await getTenantFromRequest();
    if (!tenant) return { ok: false };
    const items = await getPropertiesByIds(tenant.id, ids.filter((x): x is string => typeof x === 'string').slice(0, 100), await istekDili());
    return { ok: true, items };
  } catch {
    return { ok: false };
  }
}

/** Karşılaştırma tablosu için ayrıntılı bilgiler (en fazla 4 ilan) */
export async function getCompareDetails(ids: unknown): Promise<{ ok: true; items: PropertyDetail[] } | { ok: false }> {
  if (!Array.isArray(ids)) return { ok: true, items: [] };
  try {
    const tenant = await getTenantFromRequest();
    if (!tenant) return { ok: false };
    const items = await getPropertyDetailsByIds(tenant.id, ids.filter((x): x is string => typeof x === 'string').slice(0, 4), await istekDili());
    return { ok: true, items };
  } catch {
    return { ok: false };
  }
}
