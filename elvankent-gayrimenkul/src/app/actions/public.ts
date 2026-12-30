'use server';

import { revalidatePath } from 'next/cache';
import { after } from 'next/server';
import { createServiceClient } from '@/lib/supabase/server';
import { getRequestFingerprint } from '@/lib/request';
import { SITE_ONLY_FORM_MESSAGE } from '@/platform/features/site-only';
import { getTenantFromRequest } from '@/platform/tenant/tenant';
import { acceptsVisitorWrites, isSiteOpen } from '@/site-config/load';
import { appointmentTimestamp, emailField, phoneField, publicLeadSchema } from '@/modules/crm/validation';
import { criteriaSchema } from '@/modules/crm/criteria-schema';
import { createFixedWindowLimiter } from '@/modules/monitoring/client-error-guard';
import type { PlaceRow } from '@/modules/properties/location-search';
import { getTaxonomy, neighborhoodsOfDistrict } from '@/modules/properties/taxonomy';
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
const FORMS_CLOSED_MESSAGE = 'Bu ofis şu anda çevrimiçi talep kabul etmiyor. Lütfen telefonla ulaşın.';
/** Ofis başına saatlik üst sınır dolu (submit_lead: office_rate_limited) */
const OFFICE_BUSY_MESSAGE = 'Şu anda çok sayıda talep aldığımız için form geçici olarak kapalı. Lütfen bizi telefonla arayın.';

const SUCCESS: Record<string, string> = {
  contact: 'Mesajınız alındı. En kısa sürede size dönüş yapacağız.',
  listing: 'Talebiniz alındı. İlanla ilgili en kısa sürede sizi arayacağız.',
  appointment: 'Randevu talebiniz alındı. Uygunluk durumunu teyit etmek için sizinle iletişime geçeceğiz.',
  valuation: 'Değerleme talebiniz alındı. Bilgileri inceleyip sizinle iletişime geçeceğiz.',
};

/**
 * Web sitesi talep formu → müşteri + talep (+ randevu). Kiracı (organizasyon)
 * istemciden gelen bir değerle DEĞİL, isteğin alan adından sunucuda belirlenir.
 * Spam koruması: gizli alan, minimum doldurma süresi, doğrulama ve
 * veritabanında IP özetine göre hız sınırı.
 */
export async function submitLead(_prev: LeadFormState, formData: FormData): Promise<LeadFormState> {
  const values: Record<string, string> = {};
  for (const [k, v] of formData.entries()) {
    if (typeof v === 'string' && !['website', 'elapsed', '$ACTION_ID'].includes(k) && !k.startsWith('$')) values[k] = v.slice(0, 3000);
  }

  if (String(formData.get('website') ?? '').length > 0) {
    return { status: 'success', message: SUCCESS.contact };
  }
  const elapsed = Number(formData.get('elapsed') ?? 0);
  if (!Number.isFinite(elapsed) || elapsed < MIN_FILL_MS) {
    return { status: 'error', message: 'Form çok hızlı gönderildi. Lütfen birkaç saniye bekleyip tekrar deneyin.', values };
  }

  const parsed = publicLeadSchema.safeParse({ ...values, kvkk: formData.get('kvkk') === 'on' });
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
      message: shown ? 'Lütfen işaretli alanları kontrol edin.' : 'Form gönderilemedi. Sayfayı yenileyip tekrar deneyin.',
      errors,
      values,
    };
  }

  const tenant = await getTenantFromRequest();
  const supabase = createServiceClient();
  if (!tenant || !supabase) {
    return { status: 'error', message: 'Form şu anda kullanılamıyor. Lütfen telefon veya WhatsApp ile bize ulaşın.', values };
  }

  // "Yalnız site ve ilan" kipi: form yoktur (veritabanı da reddeder); yazılanlar geri yansıtılmaz
  if (tenant.siteOnly) return { status: 'error', message: SITE_ONLY_FORM_MESSAGE };
  const d = parsed.data;
  // P1-C: abonelik kısıtlı/askıda ise herkese açık form kapalıdır (veritabanı da reddeder)
  // Yayında olmayan ya da bakımdaki sitede form kapalıdır: kayıt ve e-posta oluşmaz (imzalı önizleme hariç)
  if (tenant.siteState !== 'open' || !(await acceptsVisitorWrites(tenant))) {
    return { status: 'error', message: FORMS_CLOSED_MESSAGE, values };
  }
  if (d.kind === 'appointment' && !tenant.features.crm) {
    return { status: 'error', message: 'Online randevu şu anda kullanılamıyor. Lütfen bizi arayın.', values };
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
    const { data: property, error: propertyError } = await supabase.from('properties').select('listing_type').eq('id', d.propertyId).eq('organization_id', tenant.id).maybeSingle();
    // Okunamazsa talep yine alınır, yalnız türü boş kalır
    if (propertyError) console.warn('[talep] ilan türü okunamadı', { code: propertyError.code });
    if (property) intent = property.listing_type === 'rent' ? 'rent' : 'buy';
  }
  const details: Record<string, Json> = {};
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
    if (error.message === 'site_only_mode') return { status: 'error', message: SITE_ONLY_FORM_MESSAGE };
    if (error.message === 'office_rate_limited') return { status: 'error', message: OFFICE_BUSY_MESSAGE, values };
    if (error.message === 'rate_limited') {
      return {
        status: 'error',
        message: 'Kısa süre içinde çok sayıda talep gönderdiniz. Lütfen daha sonra tekrar deneyin veya bizi arayın.',
        values,
      };
    }
    if (error.message === 'subscription_restricted' || error.message === 'plan_feature_crm') {
      // Site önbelleği (≤5 dk) eski durumu gösterirken veritabanı formu kapattıysa
      return { status: 'error', message: FORMS_CLOSED_MESSAGE, values };
    }
    if (error.message === 'invalid_appointment_time') {
      return {
        status: 'error',
        message: 'Randevu için en az 1 saat sonrası ve en fazla 120 gün içinde bir zaman seçin.',
        errors: { appointmentDate: 'Geçerli bir tarih seçin.' },
        values,
      };
    }
    console.error('[submitLead] rpc failed', error.code);
    return { status: 'error', message: 'Talebiniz gönderilemedi. Lütfen tekrar deneyin veya bizi arayın.', values };
  }

  revalidatePath('/admin', 'layout');
  // Ofise e-posta bildirimi yanıt gönderildikten sonra yapılır; ziyaretçiyi bekletmez
  if (leadId) after(() => notifyNewLead(tenant, leadId));
  return { status: 'success', message: SUCCESS[d.kind] };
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

const searchContactSchema = z
  .object({
    fullName: z.string().trim().min(2, { error: 'Adınızı ve soyadınızı yazın.' }).max(100, { error: 'Ad soyad çok uzun.' }),
    phone: phoneField,
    email: emailField,
    message: z.string().trim().max(1000, { error: 'Not en fazla 1000 karakter olabilir.' }).optional(),
    kvkk: z.literal(true, { error: 'Devam etmek için KVKK aydınlatma metnini okuduğunuzu işaretleyin.' }),
    marketing: z.boolean(),
    requestId: z.uuid(),
    elapsed: z.number(),
    website: z.string().max(200).optional(),
  })
  .superRefine((d, ctx) => {
    if (!d.phone && !d.email) ctx.addIssue({ code: 'custom', path: ['phone'], message: 'Size ulaşabilmemiz için telefon veya e-posta girin.' });
  });

export async function submitSearchRequest(contact: unknown, criteria: unknown): Promise<SearchRequestState> {
  const c = searchContactSchema.safeParse(contact);
  if (c.success && c.data.website) return { status: 'success', message: 'Talebiniz alındı. Uygun gayrimenkuller için sizinle iletişime geçeceğiz.' };
  const k = criteriaSchema.safeParse(criteria);
  if (!c.success || !k.success) {
    const errors: Record<string, string> = {};
    for (const issue of [...(c.success ? [] : c.error.issues), ...(k.success ? [] : k.error.issues)]) errors[String(issue.path[0] ?? '_')] ??= issue.message;
    return { status: 'error', message: 'Lütfen işaretli alanları kontrol edin.', errors };
  }
  if (!Number.isFinite(c.data.elapsed) || c.data.elapsed < MIN_FILL_MS) {
    return { status: 'error', message: 'Form çok hızlı gönderildi. Lütfen birkaç saniye bekleyip tekrar deneyin.' };
  }
  const tenant = await getTenantFromRequest();
  const supabase = createServiceClient();
  if (!tenant || !supabase) return { status: 'error', message: 'Form şu anda kullanılamıyor. Lütfen telefon veya WhatsApp ile bize ulaşın.' };
  if (tenant.siteOnly) return { status: 'error', message: SITE_ONLY_FORM_MESSAGE };
  if (tenant.siteState !== 'open' || !(await acceptsVisitorWrites(tenant))) return { status: 'error', message: FORMS_CLOSED_MESSAGE };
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
    if (error.message === 'site_only_mode') return { status: 'error', message: SITE_ONLY_FORM_MESSAGE };
    if (error.message === 'office_rate_limited') return { status: 'error', message: OFFICE_BUSY_MESSAGE };
    if (error.message === 'rate_limited') return { status: 'error', message: 'Kısa süre içinde çok sayıda talep gönderdiniz. Lütfen daha sonra tekrar deneyin veya bizi arayın.' };
    if (error.message === 'subscription_restricted' || error.message === 'plan_feature_missing' || error.message === 'invalid_organization') {
      return { status: 'error', message: FORMS_CLOSED_MESSAGE };
    }
    if (error.message === 'invalid_criteria' || error.message === 'invalid_location') {
      return { status: 'error', message: error.hint && /[ğüşıöçĞÜŞİÖÇ]/.test(error.hint) ? error.hint : 'Arama bilgilerinden biri geçersiz. Lütfen kontrol edin.' };
    }
    console.error('[submitSearchRequest] rpc failed', error.code);
    return { status: 'error', message: 'Talebiniz gönderilemedi. Lütfen tekrar deneyin veya bizi arayın.' };
  }
  revalidatePath('/admin', 'layout');
  // Tekrar eden gönderim (aynı istek ya da 24 saatte aynı kriter) yeni kayıt açmaz ve ofise ikinci bildirim gitmez
  const res = (data ?? {}) as { lead_id?: string | null; created?: boolean };
  const leadId = res.lead_id;
  if (res.created && leadId) after(() => notifyNewLead(tenant, leadId));
  return { status: 'success', message: 'Talebiniz alındı. Aradığınız özelliklere uygun gayrimenkuller için sizinle iletişime geçeceğiz.' };
}

/** Ziyaretçi formu: yalnız seçilen ilçenin mahalleleri (herkese açık referans veri; önbellekli). Okunamazsa null */
export async function getPublicNeighborhoods(districtId: unknown): Promise<PlaceRow[] | null> {
  const id = z.number().int().positive().safeParse(districtId);
  if (!id.success) return null;
  try {
    return (await neighborhoodsOfDistrict(id.data)).map((n) => ({ id: n.id, name: n.name, kind: n.kind, aliases: n.aliases.map((a) => ({ name: a.name })) }));
  } catch {
    return null;
  }
}

/** Ziyaretçi formu: yalnız seçilen ilin ilçeleri. Okunamazsa null (boş liste "ilçe yok" sanılmasın) */
export async function getPublicDistricts(cityId: unknown): Promise<{ id: number; city_id: number; name: string }[] | null> {
  const id = z.number().int().positive().safeParse(cityId);
  if (!id.success) return null;
  try {
    return (await getTaxonomy()).districts.filter((d) => d.city_id === id.data).map((d) => ({ id: d.id, city_id: d.city_id, name: d.name }));
  } catch {
    return null;
  }
}

/**
 * Favori ve karşılaştırma okumalarının istemci özeti başına dakikalık sınırı (sunucu örneği başına, veritabanına yazmaz).
 * Sayfa açılışında bir kez okunur; aynı bağlantıyı paylaşan ofis ve mobil ziyaretçiler için geniştir.
 */
const cardReads = createFixedWindowLimiter({ max: 240, windowMs: 60_000, maxKeys: 5000 });

async function readsLimited(): Promise<boolean> {
  const { ipHash } = await getRequestFingerprint();
  // Tablo doluyken gelen yeni ziyaretçi engellenmez
  return cardReads(ipHash) && cardReads.has(ipHash);
}

/** Tarayıcıda tutulan favori / karşılaştırma kimlikleri için ilan kartları */
export async function getPublicCards(ids: unknown): Promise<{ ok: true; items: PropertyCard[] } | { ok: false }> {
  if (!Array.isArray(ids)) return { ok: true, items: [] };
  try {
    if (await readsLimited()) return { ok: false };
    const tenant = await getTenantFromRequest();
    // Yayında olmayan sitenin ilanları kimliği bilinse de gönderilmez (imzalı önizleme hariç)
    if (!tenant || !(await isSiteOpen(tenant))) return { ok: false };
    const items = await getPropertiesByIds(tenant.id, ids.filter((x): x is string => typeof x === 'string').slice(0, 100));
    return { ok: true, items };
  } catch {
    return { ok: false };
  }
}

/** Karşılaştırma tablosu için ayrıntılı bilgiler (en fazla 4 ilan) */
export async function getCompareDetails(ids: unknown): Promise<{ ok: true; items: PropertyDetail[] } | { ok: false }> {
  if (!Array.isArray(ids)) return { ok: true, items: [] };
  try {
    if (await readsLimited()) return { ok: false };
    const tenant = await getTenantFromRequest();
    // Yayında olmayan sitenin ilanları kimliği bilinse de gönderilmez (imzalı önizleme hariç)
    if (!tenant || !(await isSiteOpen(tenant))) return { ok: false };
    const items = await getPropertyDetailsByIds(tenant.id, ids.filter((x): x is string => typeof x === 'string').slice(0, 4));
    return { ok: true, items };
  } catch {
    return { ok: false };
  }
}
