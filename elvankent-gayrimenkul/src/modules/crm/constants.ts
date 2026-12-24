import { etiketHaritasi, etiketSecenekleri } from '@/i18n/cekirdek';
import { CRM } from '@/i18n/tr/taksonomi/crm';
import { DEGERLEME } from '@/i18n/tr/taksonomi/degerleme';
import type { Enums } from '@/types/supabase';

/* Etiketler sözlükten gelir (i18n/tr/taksonomi/crm.ts); buradakiler Türkçesidir. Başka dil: etiketHaritasi(CRM, 'talepDurumu', t). */

export type LeadStatus = Enums<'lead_status'>;
export type LeadSource = Enums<'lead_source'>;
export type LeadIntent = Enums<'lead_intent'>;
export type AppointmentStatus = Enums<'appointment_status'>;
export type ActivityKind = Enums<'lead_activity_kind'>;

export const LEAD_STATUSES: LeadStatus[] = ['new', 'contacted', 'meeting', 'appointment', 'follow_up', 'closed', 'cancelled'];

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = /* @__PURE__ */ etiketHaritasi(CRM, 'talepDurumu');

export const LEAD_STATUS_TONES: Record<LeadStatus, 'info' | 'primary-soft' | 'accent-soft' | 'warning' | 'success' | 'neutral'> = {
  new: 'info',
  contacted: 'primary-soft',
  meeting: 'accent-soft',
  appointment: 'accent-soft',
  follow_up: 'warning',
  closed: 'success',
  cancelled: 'neutral',
};

export const LEAD_SOURCES: LeadSource[] = ['website', 'whatsapp', 'phone', 'listing', 'contact_form', 'appointment', 'manual', 'qr'];

export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = /* @__PURE__ */ etiketHaritasi(CRM, 'talepKaynagi');

export const LEAD_INTENT_LABELS: Record<LeadIntent, string> = /* @__PURE__ */ etiketHaritasi(CRM, 'talepAmaci');

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = /* @__PURE__ */ etiketHaritasi(CRM, 'randevuDurumu');

export const APPOINTMENT_STATUS_TONES: Record<AppointmentStatus, 'warning' | 'success' | 'neutral' | 'info'> = {
  requested: 'warning',
  confirmed: 'info',
  completed: 'success',
  cancelled: 'neutral',
};

/** Veritabanı tetikleyicisindeki randevu geçiş kurallarının aynısı */
export const APPOINTMENT_TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  requested: ['confirmed', 'cancelled', 'completed'],
  confirmed: ['completed', 'cancelled', 'requested'],
  cancelled: ['requested'],
  completed: [],
};

export const ACTIVITY_KIND_LABELS: Record<ActivityKind, string> = /* @__PURE__ */ etiketHaritasi(CRM, 'etkinlik');

export const VALUATION_CONDITIONS = /* @__PURE__ */ etiketSecenekleri(DEGERLEME, 'durum');

// -----------------------------------------------------------------------------
// P2-A · Müşteri profili ve danışman görünürlüğü (veritabanı kısıtlarıyla birebir: 20261209000001_customer_management.sql)
// -----------------------------------------------------------------------------
export const LIFECYCLE_STAGES = ['prospect', 'active', 'client', 'dormant', 'lost'] as const;
export type LifecycleStage = (typeof LIFECYCLE_STAGES)[number];
export const LIFECYCLE_LABELS: Record<LifecycleStage, string> = /* @__PURE__ */ etiketHaritasi(CRM, 'musteriAsamasi');
export const LIFECYCLE_TONES: Record<LifecycleStage, 'info' | 'primary-soft' | 'accent-soft' | 'warning' | 'success' | 'neutral'> = {
  prospect: 'info',
  active: 'primary-soft',
  client: 'success',
  dormant: 'neutral',
  lost: 'warning',
};

export const CUSTOMER_TYPES = ['buyer', 'seller', 'tenant', 'landlord', 'investor'] as const;
export type CustomerType = (typeof CUSTOMER_TYPES)[number];
export const CUSTOMER_TYPE_LABELS: Record<CustomerType, string> = /* @__PURE__ */ etiketHaritasi(CRM, 'musteriTuru');

export const PREFERRED_CONTACTS = ['phone', 'whatsapp', 'email'] as const;
export type PreferredContact = (typeof PREFERRED_CONTACTS)[number];
export const PREFERRED_CONTACT_LABELS: Record<PreferredContact, string> = /* @__PURE__ */ etiketHaritasi(CRM, 'iletisim');

export const CONTACT_KINDS = PREFERRED_CONTACTS;
export type ContactKind = PreferredContact;

export const AGENT_SCOPES = ['all', 'own', 'own_pool'] as const;
export type AgentScope = (typeof AGENT_SCOPES)[number];
export const AGENT_SCOPE_LABELS: Record<AgentScope, string> = /* @__PURE__ */ etiketHaritasi(CRM, 'gorunurluk');
export const AGENT_SCOPE_HINTS: Record<AgentScope, string> = /* @__PURE__ */ etiketHaritasi(CRM, 'gorunurlukIpucu');

export const isLifecycleStage = (v: unknown): v is LifecycleStage => typeof v === 'string' && (LIFECYCLE_STAGES as readonly string[]).includes(v);
export const isCustomerType = (v: unknown): v is CustomerType => typeof v === 'string' && (CUSTOMER_TYPES as readonly string[]).includes(v);
export const isAgentScope = (v: unknown): v is AgentScope => typeof v === 'string' && (AGENT_SCOPES as readonly string[]).includes(v);
/** Kalıcı silme onay metni (veritabanı fonksiyonu ile aynı). i18n-disi: veritabanı değeri, çevrilmez */
export const PURGE_CONFIRMATION = 'KALICI SIL';

// -----------------------------------------------------------------------------
// P2-B · Satış hattı (veritabanı kısıtlarıyla birebir: 20261215000001_sales_pipeline.sql)
// -----------------------------------------------------------------------------
export const LOST_REASONS = ['price', 'location', 'financing', 'competitor', 'not_responding', 'changed_mind', 'property_unavailable', 'other'] as const;
export type LostReason = (typeof LOST_REASONS)[number];
export const LOST_REASON_LABELS: Record<LostReason, string> = /* @__PURE__ */ etiketHaritasi(CRM, 'kayipNedeni');
export const PRIORITIES = ['low', 'normal', 'high'] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABELS: Record<Priority, string> = /* @__PURE__ */ etiketHaritasi(CRM, 'oncelik');
export const STAGE_KINDS = ['open', 'won', 'lost'] as const;
export type StageKind = (typeof STAGE_KINDS)[number];
export const isLostReason = (v: unknown): v is LostReason => typeof v === 'string' && (LOST_REASONS as readonly string[]).includes(v);
export const isPriority = (v: unknown): v is Priority => typeof v === 'string' && (PRIORITIES as readonly string[]).includes(v);
