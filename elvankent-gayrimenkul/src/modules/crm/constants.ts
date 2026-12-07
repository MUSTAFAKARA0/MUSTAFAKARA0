import type { Enums } from '@/types/supabase';

export type LeadStatus = Enums<'lead_status'>;
export type LeadSource = Enums<'lead_source'>;
export type LeadIntent = Enums<'lead_intent'>;
export type AppointmentStatus = Enums<'appointment_status'>;
export type ActivityKind = Enums<'lead_activity_kind'>;

export const LEAD_STATUSES: LeadStatus[] = ['new', 'contacted', 'meeting', 'appointment', 'follow_up', 'closed', 'cancelled'];

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  new: 'Yeni',
  contacted: 'İletişime geçildi',
  meeting: 'Görüşme',
  appointment: 'Randevu',
  follow_up: 'Takipte',
  closed: 'Kapandı',
  cancelled: 'İptal',
};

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

export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  website: 'Web sitesi',
  whatsapp: 'WhatsApp',
  phone: 'Telefon',
  listing: 'İlan sayfası',
  contact_form: 'İletişim formu',
  appointment: 'Randevu talebi',
  manual: 'Manuel giriş',
  qr: 'QR kod',
};

export const LEAD_INTENT_LABELS: Record<LeadIntent, string> = {
  buy: 'Satın almak istiyor',
  rent: 'Kiralamak istiyor',
  sell: 'Satmak istiyor',
  let: 'Kiraya vermek istiyor',
  valuation: 'Değerleme talebi',
  other: 'Diğer',
};

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  requested: 'Talep edildi',
  confirmed: 'Onaylandı',
  completed: 'Tamamlandı',
  cancelled: 'İptal edildi',
};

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

export const ACTIVITY_KIND_LABELS: Record<ActivityKind, string> = {
  note: 'Not',
  status_change: 'Durum değişikliği',
  call: 'Telefon görüşmesi',
  whatsapp: 'WhatsApp yazışması',
  email: 'E-posta',
  meeting: 'Yüz yüze görüşme',
  system: 'Sistem',
};

export const VALUATION_CONDITIONS = [
  { value: 'yeni', label: 'Yeni / sıfır' },
  { value: 'iyi', label: 'Bakımlı' },
  { value: 'orta', label: 'Orta (küçük tadilat gerekebilir)' },
  { value: 'tadilat', label: 'Tadilat gerekli' },
] as const;

// -----------------------------------------------------------------------------
// P2-A · Müşteri profili ve danışman görünürlüğü (veritabanı kısıtlarıyla birebir: 20261209000001_customer_management.sql)
// -----------------------------------------------------------------------------
export const LIFECYCLE_STAGES = ['prospect', 'active', 'client', 'dormant', 'lost'] as const;
export type LifecycleStage = (typeof LIFECYCLE_STAGES)[number];
export const LIFECYCLE_LABELS: Record<LifecycleStage, string> = {
  prospect: 'Aday',
  active: 'Aktif görüşmede',
  client: 'İşlem yapıldı',
  dormant: 'Pasif',
  lost: 'Kaybedildi',
};
export const LIFECYCLE_TONES: Record<LifecycleStage, 'info' | 'primary-soft' | 'accent-soft' | 'warning' | 'success' | 'neutral'> = {
  prospect: 'info',
  active: 'primary-soft',
  client: 'success',
  dormant: 'neutral',
  lost: 'warning',
};

export const CUSTOMER_TYPES = ['buyer', 'seller', 'tenant', 'landlord', 'investor'] as const;
export type CustomerType = (typeof CUSTOMER_TYPES)[number];
export const CUSTOMER_TYPE_LABELS: Record<CustomerType, string> = {
  buyer: 'Alıcı',
  seller: 'Satıcı',
  tenant: 'Kiracı adayı',
  landlord: 'Ev sahibi',
  investor: 'Yatırımcı',
};

export const PREFERRED_CONTACTS = ['phone', 'whatsapp', 'email'] as const;
export type PreferredContact = (typeof PREFERRED_CONTACTS)[number];
export const PREFERRED_CONTACT_LABELS: Record<PreferredContact, string> = { phone: 'Telefon', whatsapp: 'WhatsApp', email: 'E-posta' };

export const CONTACT_KINDS = PREFERRED_CONTACTS;
export type ContactKind = PreferredContact;

export const AGENT_SCOPES = ['all', 'own', 'own_pool'] as const;
export type AgentScope = (typeof AGENT_SCOPES)[number];
export const AGENT_SCOPE_LABELS: Record<AgentScope, string> = {
  all: 'Herkes bütün kayıtları görür',
  own: 'Danışman yalnız kendi kayıtlarını görür',
  own_pool: 'Danışman kendi kayıtlarını ve ortak havuzu görür',
};
export const AGENT_SCOPE_HINTS: Record<AgentScope, string> = {
  all: 'Danışmanlar ofisin bütün müşteri, talep ve randevularını görür ve atayabilir.',
  own: 'Danışman yalnız kendisine atanmış kayıtları görür; yeni kaydı kendisine atanır. Sahip ve yönetici her şeyi görür ve dağıtır.',
  own_pool: 'Kendi kayıtlarına ek olarak atanmamış talepleri görür ve "Üstlen" ile alır. Aynı talebi iki kişi alamaz.',
};

export const isLifecycleStage = (v: unknown): v is LifecycleStage => typeof v === 'string' && (LIFECYCLE_STAGES as readonly string[]).includes(v);
export const isCustomerType = (v: unknown): v is CustomerType => typeof v === 'string' && (CUSTOMER_TYPES as readonly string[]).includes(v);
export const isAgentScope = (v: unknown): v is AgentScope => typeof v === 'string' && (AGENT_SCOPES as readonly string[]).includes(v);
/** Kalıcı silme onay metni (veritabanı fonksiyonu ile aynı) */
export const PURGE_CONFIRMATION = 'KALICI SIL';

// -----------------------------------------------------------------------------
// P2-B · Satış hattı (veritabanı kısıtlarıyla birebir: 20261215000001_sales_pipeline.sql)
// -----------------------------------------------------------------------------
export const LOST_REASONS = ['price', 'location', 'financing', 'competitor', 'not_responding', 'changed_mind', 'property_unavailable', 'other'] as const;
export type LostReason = (typeof LOST_REASONS)[number];
export const LOST_REASON_LABELS: Record<LostReason, string> = {
  price: 'Fiyat / bütçe uymadı',
  location: 'Konum uymadı',
  financing: 'Kredi / finansman olmadı',
  competitor: 'Başka ofisle çalıştı',
  not_responding: 'Dönüş yapmıyor',
  changed_mind: 'Vazgeçti',
  property_unavailable: 'Portföy satıldı / kiralandı',
  other: 'Diğer',
};
export const PRIORITIES = ['low', 'normal', 'high'] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_LABELS: Record<Priority, string> = { low: 'Düşük', normal: 'Normal', high: 'Yüksek' };
export const STAGE_KINDS = ['open', 'won', 'lost'] as const;
export type StageKind = (typeof STAGE_KINDS)[number];
export const isLostReason = (v: unknown): v is LostReason => typeof v === 'string' && (LOST_REASONS as readonly string[]).includes(v);
export const isPriority = (v: unknown): v is Priority => typeof v === 'string' && (PRIORITIES as readonly string[]).includes(v);
