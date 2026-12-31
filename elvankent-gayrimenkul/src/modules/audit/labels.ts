import { formatDate } from '@/lib/format';
import { AGENT_SCOPE_LABELS, type AgentScope } from '@/modules/crm/constants';
import { STATUS_LABELS, type ListingStatus } from '@/modules/properties/constants';
import { PERMISSION_LABELS, ROLE_LABELS, type OrgRole, type Permission } from '@/platform/auth/permissions';
import { THEMES } from '@/theme-engine/themes';
import type { ThemeId } from '@/theme-engine/ids';

/**
 * Denetim kayıtlarının Türkçe anlatımı: "kim, ne yaptı, ne zaman, neye".
 * Kayıtlarda şifre, token veya oturum bilgisi bulunmaz; burada yalnızca
 * eylem adı, hedef etiketi ve değişen alan adları kullanılır.
 * Yeni bir eylem kodu eklenince etiketi de burada yazılır (tests/unit/audit-labels.test.mjs SQL ve TS kaynağını tarar).
 */

export type AuditCategory = 'auth' | 'property' | 'team' | 'settings' | 'content' | 'crm' | 'media' | 'data' | 'platform' | 'site';

export const AUDIT_CATEGORIES: Record<AuditCategory, { label: string; prefixes: string[] }> = {
  auth: { label: 'Oturum ve yetki', prefixes: ['auth.'] },
  property: { label: 'İlanlar', prefixes: ['property.'] },
  team: { label: 'Kullanıcılar', prefixes: ['member.', 'user.', 'invitation.', 'member_invite.'] },
  settings: { label: 'Ayarlar', prefixes: ['settings.', 'domain.', 'billing_profile.'] },
  content: { label: 'İçerik', prefixes: ['content.'] },
  crm: { label: 'Müşteri ilişkileri', prefixes: ['collection.', 'customer.', 'lead.', 'crm.'] },
  media: { label: 'Medya', prefixes: ['media.'] },
  data: { label: 'Veri dışa aktarma', prefixes: ['data.'] },
  platform: { label: 'Platform', prefixes: ['organization.', 'plan.', 'subscription.', 'platform.', 'design_family.', 'monitoring.'] },
  site: { label: 'Web sitesi', prefixes: ['site.', 'domain.'] },
};

const MEMBER_STATUS: Record<string, string> = { active: 'aktif', disabled: 'devre dışı' };

const FIELD_LABELS: Record<string, string> = {
  title: 'başlık',
  notify_new_lead: 'talep bildirimi (açık/kapalı)',
  notify_emails: 'bildirim e-posta adresleri',
  require_admin_mfa: 'yöneticiler için iki adımlı doğrulama zorunluluğu',
  description: 'açıklama',
  price: 'fiyat',
  status: 'durum',
  slug: 'adres',
  body: 'içerik',
  display_name: 'şirket adı',
  logo_url: 'logo',
  favicon_url: 'site simgesi',
  hero_image_url: 'ana sayfa görseli',
  hero_title: 'ana sayfa başlığı',
  hero_subtitle: 'ana sayfa alt başlığı',
  og_image_url: 'paylaşım görseli',
  primary_color: 'ana renk',
  accent_color: 'vurgu rengi',
  phone: 'telefon',
  whatsapp: 'WhatsApp',
  email: 'e-posta',
  seo_title: 'SEO başlığı',
  seo_description: 'SEO açıklaması',
  opening_hours: 'çalışma saatleri',
  address_line: 'adres',
  default_location_precision: 'konum gösterimi',
  google_site_verification: 'Search Console kodu',
  // Ofis ayarları ve marka
  legal_name: 'ticari unvan',
  short_name: 'kısa ad',
  license_no: 'yetki belgesi no',
  tagline: 'slogan',
  service_area: 'hizmet bölgesi',
  logo_mobile_url: 'mobil logo',
  maps_url: 'harita bağlantısı',
  address_district: 'ilçe',
  address_city: 'il',
  postal_code: 'posta kodu',
  office_latitude: 'ofis konumu (enlem)',
  office_longitude: 'ofis konumu (boylam)',
  working_hours_note: 'çalışma saati notu',
  instagram_url: 'Instagram bağlantısı',
  facebook_url: 'Facebook bağlantısı',
  x_url: 'X bağlantısı',
  youtube_url: 'YouTube bağlantısı',
  linkedin_url: 'LinkedIn bağlantısı',
  tiktok_url: 'TikTok bağlantısı',
  // Fatura bilgileri
  tax_kind: 'vergi numarası türü',
  tax_number: 'vergi numarası',
  tax_office: 'vergi dairesi',
  city: 'il',
  district: 'ilçe',
  billing_email: 'fatura e-postası',
  // İlanlar
  listing_type: 'ilan türü',
  property_type_id: 'emlak tipi',
  category: 'kategori',
  reference_no: 'ilan no',
  is_featured: 'öne çıkarma',
  is_demo: 'örnek ilan işareti',
  show_on_homepage: 'ana sayfada gösterme',
  price_negotiable: 'pazarlık payı',
  price_previous_currency: 'önceki fiyatın para birimi',
  dues: 'aidat',
  dues_currency: 'aidatın para birimi',
  deposit: 'depozito',
  deposit_currency: 'depozitonun para birimi',
  city_id: 'il',
  district_id: 'ilçe',
  neighborhood_id: 'mahalle',
  gross_m2: 'brüt alan',
  net_m2: 'net alan',
  room_count: 'oda sayısı',
  living_room_count: 'salon sayısı',
  building_age: 'bina yaşı',
  floor: 'bulunduğu kat',
  total_floors: 'kat sayısı',
  bathroom_count: 'banyo sayısı',
  balcony_count: 'balkon sayısı',
  heating: 'ısıtma',
  has_elevator: 'asansör',
  parking: 'otopark',
  is_furnished: 'eşyalı',
  in_complex: 'site içinde',
  complex_name: 'site adı',
  has_air_conditioning: 'klima',
  credit_eligible: 'krediye uygunluk',
  investment_suitable: 'yatırıma uygunluk',
  deed_status: 'tapu durumu',
  usage_status: 'kullanım durumu',
  facades: 'cephe',
  views: 'manzara',
  swap_available: 'takasa uygunluk',
  zoning_status: 'imar durumu',
  block_no: 'ada no',
  parcel_no: 'parsel no',
  floor_area_ratio: 'emsal (KAKS)',
  height_limit: 'gabari',
  energy_class: 'enerji kimlik sınıfı',
  occupancy_permit: 'iskân durumu',
  has_encumbrance: 'ipotek ya da haciz',
  toilet_count: 'tuvalet sayısı',
  share_status: 'hisse durumu',
  share_numerator: 'pay',
  share_denominator: 'payda',
  crop_info: 'ekili / dikili ürün',
  transit_distance_m: 'durağa mesafe',
  video_ref: 'video bağlantısı',
  tour_ref: 'sanal tur bağlantısı',
  closed_on: 'satış / kiralama tarihi',
  og_media_id: 'paylaşım görseli',
  created_by: 'ilanı ekleyen',
};

export interface AuditRow {
  action: string;
  actor_label: string | null;
  target_type: string | null;
  target_label: string | null;
  metadata: unknown;
}

function meta(row: AuditRow): Record<string, unknown> {
  return row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata) ? (row.metadata as Record<string, unknown>) : {};
}

function fieldList(value: unknown): string | null {
  if (!Array.isArray(value)) return null;
  const names = value.map((f) => FIELD_LABELS[String(f)] ?? String(f).replace(/_/g, ' ')).slice(0, 6);
  if (!names.length) return null;
  return `Değişen alanlar: ${names.join(', ')}${value.length > 6 ? ` ve ${value.length - 6} alan daha` : ''}`;
}

const status = (v: unknown) => STATUS_LABELS[v as ListingStatus] ?? String(v ?? '');
const role = (v: unknown) => ROLE_LABELS[v as OrgRole] ?? String(v ?? '');
const money = (v: unknown, currency: unknown) =>
  v === null || v === undefined ? '—' : `${Number(v).toLocaleString('tr-TR')} ${currency === 'USD' ? '$' : currency === 'EUR' ? '€' : '₺'}`;

const SITE_SECTION_LABELS: Record<string, string> = {
  theme: 'Tema', colors: 'Renkler', typography: 'Tipografi', header: 'Üst bölüm', navigation: 'Menü', home: 'Ana sayfa',
  footer: 'Alt bölüm', pages: 'Sayfalar', seo: 'SEO', brand: 'Marka', style: 'Bileşen stilleri',
};
const SITE_STATUS_LABELS: Record<string, string> = { active: 'Yayında', maintenance: 'Bakımda', draft: 'Yayında değil' };
const SITE_FEATURE_LABELS: Record<string, string> = {
  crm: 'CRM', analytics: 'Analitik', pdf: 'PDF ilan broşürü', custom_domain: 'Özel alan adı', blog: 'Blog / Rehber', valuation: 'Değerleme talebi',
  whatsapp: 'WhatsApp', favorites: 'Favoriler ve karşılaştırma', advanced_seo: 'Gelişmiş SEO', dark_mode: 'Koyu görünüm',
};
const ORG_STATUS: Record<string, string> = { active: 'Aktif', suspended: 'Askıda', cancelled: 'Kapatıldı' };
const PLATFORM_LEAD_STATUS: Record<string, string> = { new: 'Yeni', contacted: 'İletişime geçildi', qualified: 'Görüşme / teklif', closed: 'Kapandı' };
const PLAN_NAMES: Record<string, string> = { baslangic: 'Başlangıç', profesyonel: 'Profesyonel', kurumsal: 'Kurumsal' };
const SUBSCRIPTION_STATUS: Record<string, string> = { trialing: 'Deneme', active: 'Aktif', past_due: 'Ödeme gecikmiş', cancelled: 'İptal', expired: 'Süresi doldu' };
/** Dışa aktarılan veri (data.exported hedef türü) */
const EXPORT_LABELS: Record<string, string> = {
  ilanlar: 'ilanlar', musteriler: 'müşteriler', talepler: 'talepler', customer: 'bir müşterinin kişisel verileri', talep_radar: 'Talep Radar', ekip_analitigi: 'ekip analitiği',
};
/** Ödeme olayının türü (kind) ya da eski kayıtlarda durumu (status) */
const PAYMENT_EVENT_LABELS: Record<string, string> = {
  payment_succeeded: 'Başarılı ödeme bildirimi', payment_failed: 'Başarısız ödeme bildirimi', payment_pending: 'Bekleyen ödeme bildirimi',
  subscription_cancelled: 'Abonelik iptali bildirimi', refund: 'İade bildirimi',
  succeeded: 'Başarılı ödeme bildirimi', failed: 'Başarısız ödeme bildirimi', pending: 'Bekleyen ödeme bildirimi', cancelled: 'İptal bildirimi',
};
const PAYMENT_RESULT_LABELS: Record<string, string> = {
  recorded: 'yalnız kaydedildi', applied: 'aboneliğe uygulandı', renewed: 'yeni dönem açıldı', no_extension: 'dönem uzamadı', no_subscription: 'abonelik bulunamadı',
  inactive_subscription: 'abonelik etkin değil, uygulanmadı', past_due: 'abonelik gecikmeye alındı', stale: 'eski tarihli, uygulanmadı', cancel_scheduled: 'iptal tarihi işlendi',
};
const pick = (labels: Record<string, string>, v: unknown) => (v === null || v === undefined || v === '' ? '—' : (labels[String(v)] ?? String(v)));
const plan = (v: unknown) => pick(PLAN_NAMES, v);
const theme = (v: unknown) => THEMES[v as ThemeId]?.name ?? String(v ?? 'Klasik');
const day = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? formatDate(v) : '—');
const joined = (...parts: (string | null | false | undefined)[]) => parts.filter(Boolean).join(' · ') || null;

function featureDiff(oldV: unknown, newV: unknown): string | null {
  const o = (oldV && typeof oldV === 'object' ? oldV : {}) as Record<string, boolean>;
  const n = (newV && typeof newV === 'object' ? newV : {}) as Record<string, boolean>;
  const keys = [...new Set([...Object.keys(o), ...Object.keys(n)])].filter((k) => o[k] !== n[k]);
  if (!keys.length) return null;
  const v = (x: boolean | undefined) => (x === undefined ? 'plan' : x ? 'açık' : 'kapalı');
  return keys.map((k) => `${SITE_FEATURE_LABELS[k] ?? k}: ${v(o[k])} → ${v(n[k])}`).join(', ');
}

/** Kayıt için kısa bir cümle ve (varsa) ayrıntı satırı */
export function describeAudit(row: AuditRow): { text: string; detail: string | null; tone: 'neutral' | 'danger' | 'warning' | 'success' } {
  const m = meta(row);
  const target = row.target_label ? `“${row.target_label}”` : '';
  switch (row.action) {
    case 'auth.login_success':
      return { text: 'Yönetim paneline giriş yaptı', detail: null, tone: 'success' };
    case 'auth.login_failed':
      return { text: 'Başarısız giriş denemesi', detail: typeof m.email === 'string' ? `E-posta: ${m.email}` : null, tone: 'danger' };
    case 'auth.login_denied':
      return { text: 'Giriş reddedildi (aktif üyelik yok)', detail: null, tone: 'warning' };
    case 'auth.logout':
      return { text: 'Oturumu kapattı', detail: null, tone: 'neutral' };
    case 'auth.password_changed':
      return { text: 'Şifresini değiştirdi', detail: null, tone: 'neutral' };
    case 'auth.password_reset_requested':
      return { text: 'Şifre sıfırlama bağlantısı istendi', detail: null, tone: 'neutral' };
    case 'auth.mfa_failed':
      return { text: 'Hatalı iki adımlı doğrulama kodu', detail: null, tone: 'danger' };
    case 'auth.mfa_verified':
      return { text: 'İki adımlı doğrulama ile oturumu onayladı', detail: null, tone: 'success' };
    case 'auth.forbidden':
      return { text: 'Yetkisiz işlem denemesi engellendi', detail: typeof m.permission === 'string' ? `Gerekli yetki: ${PERMISSION_LABELS[m.permission as Permission] ?? m.permission}` : null, tone: 'danger' };
    case 'property.created':
      return { text: `${target} ilanını oluşturdu`, detail: null, tone: 'neutral' };
    case 'property.imported':
      return { text: `Excel / CSV dosyasından ${Number(m.added) || 0} taslak ilan ekledi`, detail: null, tone: 'neutral' };
    case 'property.updated':
      return { text: `${target} ilanını güncelledi`, detail: fieldList(m.fields), tone: 'neutral' };
    case 'property.status_changed':
      return { text: `${target} ilanının durumunu değiştirdi`, detail: `${status(m.from)} → ${status(m.to)}`, tone: 'neutral' };
    case 'property.price_changed':
      return { text: `${target} ilanının fiyatını değiştirdi`, detail: `${money(m.from, m.currency)} → ${money(m.to, m.currency)}`, tone: 'neutral' };
    case 'property.closed_on_changed':
      return { text: `${target} ilanının satış / kiralama tarihini değiştirdi`, detail: `${day(m.from)} → ${day(m.to)}`, tone: 'neutral' };
    case 'property.deleted':
      return { text: `${target} ilanını çöp kutusuna taşıdı`, detail: null, tone: 'warning' };
    case 'property.restored':
      return { text: `${target} ilanını geri yükledi`, detail: null, tone: 'neutral' };
    case 'property.purged':
      return { text: `${target} ilanını kalıcı olarak sildi`, detail: null, tone: 'danger' };
    case 'member.added':
      return { text: `${target} kullanıcısını ekibe ekledi`, detail: m.role ? `Rol: ${role(m.role)}` : null, tone: 'neutral' };
    case 'member.removed':
      return { text: `${target} kullanıcısını ekipten çıkardı`, detail: null, tone: 'warning' };
    case 'member.role_changed':
      return { text: `${target} kullanıcısının rolünü değiştirdi`, detail: `${role(m.from)} → ${role(m.to)}`, tone: 'warning' };
    case 'member.status_changed':
      return { text: `${target} kullanıcısının durumunu değiştirdi`, detail: `${MEMBER_STATUS[String(m.from)] ?? m.from} → ${MEMBER_STATUS[String(m.to)] ?? m.to}`, tone: 'warning' };
    case 'user.created':
      return { text: `${target} için yeni kullanıcı hesabı oluşturdu`, detail: m.role ? `Rol: ${role(m.role)}` : null, tone: 'neutral' };
    case 'invitation.created':
      return { text: `${target} için sahip daveti oluşturdu`, detail: null, tone: 'neutral' };
    case 'invitation.sent':
      // Kayıt e-postadan ÖNCE yazılır (platform_send_owner_invitation): gönderildi denmez. Aynı ad invitation.member_sent'te kullanılır.
      return { text: `${target} için hesap etkinleştirme davetini oluşturdu`, detail: null, tone: 'neutral' };
    case 'invitation.resent':
      return { text: `${target} için hesap etkinleştirme davetini yeniledi`, detail: 'Önceki davet bağlantısı geçersiz oldu', tone: 'neutral' };
    case 'invitation.revoked':
      return { text: `${target} için bekleyen daveti iptal etti`, detail: null, tone: 'warning' };
    case 'invitation.accepted':
      return { text: 'Daveti kabul edip hesabını etkinleştirdi', detail: null, tone: 'success' };
    case 'invitation.activation_failed':
      return { text: 'Geçersiz davet bağlantısı denemesi', detail: null, tone: 'danger' };
    case 'invitation.member_sent':
      // Kayıt e-postadan ÖNCE yazılır: gönderildi denmez
      return { text: `${target} için hesap etkinleştirme davetini ${m.resent ? 'yeniledi' : 'oluşturdu'}`, detail: m.resent ? 'Önceki davet bağlantısı geçersiz oldu' : null, tone: 'neutral' };
    case 'member_invite.sent':
      return {
        text: `${target} için ekip davetini ${m.resent ? 'yeniledi' : 'oluşturdu'}`,
        detail: joined(m.role ? `Rol: ${role(m.role)}` : null, m.resent ? 'Önceki davet bağlantısı geçersiz oldu' : null),
        tone: 'neutral',
      };
    case 'member_invite.revoked':
      return { text: `${target} için bekleyen ekip davetini iptal etti`, detail: null, tone: 'warning' };
    case 'member_invite.accepted':
      return { text: 'Ekip davetini kabul etti', detail: m.role ? `Rol: ${role(m.role)}` : null, tone: 'success' };
    case 'member_invite.declined':
      return { text: `${target} için ekip daveti reddedildi`, detail: null, tone: 'warning' };
    case 'user.mfa_enabled':
      return { text: 'İki adımlı doğrulamayı açtı', detail: null, tone: 'success' };
    case 'user.mfa_disabled':
      return { text: 'İki adımlı doğrulamayı kapattı', detail: null, tone: 'warning' };
    case 'user.mfa_reset':
      return { text: `${target} kullanıcısının iki adımlı doğrulamasını sıfırladı`, detail: null, tone: 'warning' };
    case 'user.password_reset':
      // G-SEC-11 sonrası: şifre kimsenin bilmediği değere çevrilir, kişiye şifre belirleme bağlantısı e-postalanır (eski kayıtlarda alan yok)
      return {
        text: `${target || 'Bir kullanıcı'} için şifreyi sıfırladı`,
        detail: m.recovery_email === 'ok' ? 'Şifre belirleme bağlantısı kişinin e-postasına gönderildi' : null,
        tone: 'warning',
      };
    case 'user.mfa_reset_incomplete':
      return { text: `${target || 'Bir kullanıcı'}: iki adımlı doğrulama sıfırlandı ama şifre yenilenemedi (oturumları açık kaldı)`, detail: null, tone: 'danger' };
    case 'user.mfa_reset_failed':
      return { text: `${target || 'Bir kullanıcı'}: iki adımlı doğrulama sıfırlanamadı`, detail: null, tone: 'warning' };
    case 'user.password_reset_failed':
      return { text: `${target || 'Bir kullanıcı'} için şifre sıfırlanamadı`, detail: null, tone: 'warning' };
    case 'user.reset_link_resent':
      return { text: `${target || 'Bir kullanıcı'} için şifre belirleme bağlantısını yeniden gönderdi`, detail: 'Önceki bağlantılar geçersiz oldu', tone: 'neutral' };
    case 'user.reset_link_failed':
      return {
        text: `${target || 'Bir kullanıcı'}: şifre sıfırlandı ama şifre belirleme bağlantısı e-postayla gönderilemedi`,
        detail: 'Oturumları kapatıldı; işlem yeniden çalıştırılabilir ya da kişi "Şifremi unuttum" kullanabilir',
        tone: 'danger',
      };
    case 'user.reset_attempt':
      return { text: `${target || 'Bir kullanıcı'} için ${m.kind === 'mfa' ? 'iki adımlı doğrulama' : 'şifre'} sıfırlamayı başlattı`, detail: null, tone: 'neutral' };
    case 'user.reset_denied':
      return { text: `${target || 'Bir kullanıcı'} için şifre / doğrulama sıfırlama girişimi reddedildi`, detail: null, tone: 'danger' };
    case 'settings.updated':
      return { text: 'Ofis / site ayarlarını güncelledi', detail: fieldList(m.fields), tone: 'neutral' };
    case 'site.draft_saved':
      return {
        text: `Web sitesi taslağını düzenledi${target ? ` (${SITE_SECTION_LABELS[String(row.target_label)] ?? row.target_label})` : ''}`,
        detail:
          Array.isArray(m.fields) && m.fields.length
            ? fieldList(m.fields)
            : m.old !== undefined && m.new !== undefined && (m.old || m.new)
              ? `Tema: ${theme(m.old)} → ${theme(m.new)}`
              : null,
        tone: 'neutral',
      };
    case 'site.published':
      return {
        text: `Web sitesi değişikliklerini yayınladı (${row.target_label ?? 'yeni sürüm'})`,
        detail: m.old_theme !== m.new_theme && m.new_theme ? `Tema: ${theme(m.old_theme)} → ${theme(m.new_theme)}` : typeof m.note === 'string' && m.note ? `Not: ${m.note}` : null,
        tone: 'success',
      };
    case 'site.rolled_back':
      return { text: `Web sitesini önceki sürüme döndürdü (${row.target_label})`, detail: m.new_version ? `Yeni sürüm: ${m.new_version}` : null, tone: 'warning' };
    case 'site.draft_discarded':
      return { text: 'Yayınlanmamış site değişikliklerini geri aldı', detail: null, tone: 'neutral' };
    case 'site.status_changed':
      return { text: 'Site durumunu değiştirdi', detail: `${SITE_STATUS_LABELS[String(m.old)] ?? m.old ?? '—'} → ${SITE_STATUS_LABELS[String(m.new)] ?? m.new}`, tone: 'warning' };
    case 'site.features_changed':
      return { text: 'Site özelliklerini (özellik bayrakları) değiştirdi', detail: featureDiff(m.old, m.new), tone: 'warning' };
    case 'site.brand_updated':
      return { text: 'Marka ve iletişim bilgilerini güncelledi (KARAYS)', detail: fieldList(m.fields), tone: 'neutral' };
    case 'site.branding_uploaded': {
      // Kaldırma da aynı kodla yazılır (api/platform/branding DELETE); farkı yalnız etiketin sonu gösterir
      const removed = row.target_label?.match(/^(.+) kaldırıldı \(taslak\)$/);
      if (removed) return { text: `“${removed[1]}” kaldırıldı (KARAYS)`, detail: null, tone: 'neutral' };
      return { text: `${target || 'Marka görseli'} yüklendi (KARAYS)`, detail: null, tone: 'neutral' };
    }
    case 'site.design_applied':
      return { text: 'Web sitesinin tasarımını değiştirip yayınladı', detail: m.version ? `Sürüm ${m.version}` : null, tone: 'success' };
    case 'site.design_families_changed':
      return {
        text: 'Ofisin kullanabileceği tasarımları değiştirdi',
        detail: Array.isArray(m.old) && Array.isArray(m.new) ? `${m.old.length} tasarım → ${m.new.length} tasarım` : null,
        tone: 'neutral',
      };
    case 'site.setup_completed':
      return { text: 'Site kurulumunu tamamladı', detail: m.version ? `Sürüm ${m.version}` : null, tone: 'success' };
    case 'site.setup_reopened':
      return { text: 'Site kurulumunu yeniden açtı', detail: null, tone: 'warning' };
    case 'design_family.toggled':
      return {
        text: `Bir tasarımı ofislerin kullanımına ${m.enabled ? 'açtı' : 'kapattı'}`,
        detail: row.target_label ? `Tasarım kimliği: ${row.target_label}` : null,
        tone: m.enabled ? 'neutral' : 'warning',
      };
    case 'domain.checked':
      return { text: `${target} alan adının DNS kaydını denetledi`, detail: null, tone: 'neutral' };
    case 'domain.verified':
      return { text: `${target} alan adının sahipliğini doğruladı`, detail: null, tone: 'success' };
    case 'domain.activated':
      return { text: `${target} alan adını etkinleştirdi`, detail: m.manual ? 'DNS denetimi yerine elle onaylandı' : null, tone: 'success' };
    case 'domain.added':
      return { text: `${target} alan adını ekledi`, detail: null, tone: 'neutral' };
    case 'domain.removed':
      return { text: `${target} alan adını kaldırdı`, detail: null, tone: 'warning' };
    case 'domain.updated':
      return { text: `${target} alan adını güncelledi`, detail: null, tone: 'neutral' };
    case 'content.updated':
      return { text: `${target} içeriğini güncelledi`, detail: fieldList(m.fields), tone: 'neutral' };
    case 'content.published':
      return { text: `${target} içeriğini yayınladı`, detail: null, tone: 'success' };
    case 'content.deleted':
      return { text: `${target} içeriğini sildi`, detail: null, tone: 'warning' };
    case 'collection.created':
      return { text: `${target} sunumunu oluşturdu`, detail: null, tone: 'neutral' };
    case 'collection.revoked':
      return { text: `${target} sunumunun bağlantısını iptal etti`, detail: null, tone: 'neutral' };
    case 'collection.deleted':
      return { text: `${target} sunumunu sildi`, detail: null, tone: 'warning' };
    case 'customer.deleted':
      return { text: `${target} müşteri kaydını sildi`, detail: null, tone: 'warning' };
    case 'customer.merged':
      return {
        text: 'İki müşteri kaydını birleştirdi',
        detail: `Taşınan kayıtlar: ${Number(m.leads ?? 0)} talep, ${Number(m.appointments ?? 0)} randevu, ${Number(m.collections ?? 0)} sunum`,
        tone: 'warning',
      };
    case 'customer.anonymized':
      return { text: 'Bir müşterinin kişisel bilgilerini sildi', detail: null, tone: 'warning' };
    case 'customer.purged':
      return { text: 'Bir müşteri kaydını kalıcı olarak sildi', detail: null, tone: 'danger' };
    case 'crm.transferred':
      return {
        text: m.to ? 'Bir kullanıcının müşteri kayıtlarını başka bir kullanıcıya devretti' : 'Bir kullanıcının müşteri kayıtlarını sorumlusuz bıraktı',
        detail: `${Number(m.customers ?? 0)} müşteri, ${Number(m.leads ?? 0)} talep, ${Number(m.appointments ?? 0)} randevu`,
        tone: 'warning',
      };
    case 'crm.scope_changed':
      return {
        text: 'Danışmanların müşteri kayıtlarını görme kapsamını değiştirdi',
        detail: `${AGENT_SCOPE_LABELS[m.from as AgentScope] ?? '—'} → ${AGENT_SCOPE_LABELS[m.to as AgentScope] ?? '—'}`,
        tone: 'warning',
      };
    case 'lead.deleted':
      return { text: 'Bir talebi sildi', detail: null, tone: 'warning' };
    case 'media.deleted':
      return { text: 'Bir görseli sildi', detail: null, tone: 'neutral' };
    case 'data.exported':
      return { text: `Veri dışa aktardı${row.target_type ? `: ${pick(EXPORT_LABELS, row.target_type)}` : ''}`, detail: row.target_label, tone: 'warning' };
    case 'organization.created':
      return { text: `${target} ofisini oluşturdu`, detail: null, tone: 'neutral' };
    case 'organization.status_changed':
      return { text: `${target} ofisinin durumunu değiştirdi`, detail: m.from || m.to ? `${pick(ORG_STATUS, m.from)} → ${pick(ORG_STATUS, m.to)}` : null, tone: 'warning' };
    case 'organization.real_office_marked':
      return { text: 'Ofisi gerçek ofis olarak işaretledi', detail: 'Demo şeridi bu ofiste kapandı', tone: 'warning' };
    case 'organization.real_office_unmarked':
      return { text: 'Gerçek ofis işaretini kaldırdı', detail: 'Demo şeridi bu ofiste yeniden görünür', tone: 'warning' };
    case 'organization.site_only_enabled':
      return { text: 'Ofisi yalnız site ve ilan kipine aldı', detail: 'Müşteri bölümleri ve ziyaretçi formları kapandı', tone: 'warning' };
    case 'organization.site_only_disabled':
      return { text: 'Yalnız site ve ilan kipini kapattı', detail: 'Müşteri bölümleri ve ziyaretçi formları açıldı', tone: 'warning' };
    case 'plan.updated':
      return { text: `${target} planını güncelledi`, detail: null, tone: 'neutral' };
    case 'platform.lead_updated':
      return { text: 'KARAYS talebinin durumunu güncelledi', detail: m.old_status || m.new_status ? `${pick(PLATFORM_LEAD_STATUS, m.old_status)} → ${pick(PLATFORM_LEAD_STATUS, m.new_status)}` : null, tone: 'neutral' };
    case 'platform.lead_deleted':
      return { text: 'KARAYS talebini sildi', detail: null, tone: 'warning' };
    case 'platform.settings_updated':
      return { text: 'KARAYS ayarlarını güncelledi', detail: null, tone: 'neutral' };
    case 'subscription.changed':
      // Tetikleyici her abonelik satırı değişikliğinde yazar (uzatma, durum, plan): yalnız plan değişti denmez
      return {
        text: 'Abonelik kaydını güncelledi',
        detail: joined(row.target_label ? `Plan: ${plan(row.target_label)}` : null, m.status ? `Durum: ${pick(SUBSCRIPTION_STATUS, m.status)}` : null),
        tone: 'neutral',
      };
    case 'subscription.plan_set':
      return {
        text: 'Abonelik planını atadı',
        detail: joined(`Plan: ${plan(m.plan)}`, `Durum: ${pick(SUBSCRIPTION_STATUS, m.status)}`, m.renewal_at ? `Dönem sonu: ${day(m.renewal_at)}` : null),
        tone: 'neutral',
      };
    case 'subscription.trial_end_set':
      return { text: 'Deneme süresinin bitişini değiştirdi', detail: `${day(m.from)} → ${day(m.to)}`, tone: 'neutral' };
    case 'subscription.trial_plan_changed':
      return { text: 'Deneme planını değiştirdi', detail: joined(`${plan(m.plan_from)} → ${plan(m.plan_to)}`, `Deneme bitişi: ${day(m.trial_ends_at)}`), tone: 'neutral' };
    case 'subscription.extended':
      return { text: 'Abonelik dönemini uzattı', detail: `Dönem sonu: ${day(m.period_end_from)} → ${day(m.period_end_to)}`, tone: 'neutral' };
    // Tür, düzeltme ve iade kayıtları yalnız konsolda okunur; ofis üyesine veritabanı kapatır (audit_extension_platform_only, audit_refund_platform_only)
    case 'subscription.extension_type':
      return {
        text: 'Uzatmanın türünü kaydetti',
        detail: pick({ free: 'Ücretsiz uzatma', bank_transfer: 'Havaleyle ödendi' }, m.extension_type),
        tone: 'neutral',
      };
    case 'subscription.extension_corrected':
      return {
        text: 'Uzatma kaydına düzeltme ekledi',
        detail: pick({ free: 'Yeni hâli: Ücretsiz uzatma', bank_transfer: 'Yeni hâli: Havaleyle ödendi' }, m.extension_type),
        tone: 'neutral',
      };
    case 'subscription.refund_added':
      return { text: 'Havale iadesi kaydetti', detail: null, tone: 'neutral' };
    case 'subscription.refund_corrected':
      return { text: 'İade kaydına düzeltme ekledi', detail: m.voided === true ? 'Yeni hâli: geçersiz sayıldı' : null, tone: 'neutral' };
    case 'subscription.extension_rejected':
      return {
        text: 'Abonelik dönemini uzatma isteği reddedildi',
        detail: m.reason === 'org_not_active' ? `Ofis etkin değil (durum: ${pick(ORG_STATUS, m.org_status)})` : null,
        tone: 'warning',
      };
    case 'subscription.payment_event':
      // Elle uzatma da bu kaydı üretir: elle olayda tahsilat iddiası yapılmaz
      return {
        text: 'Abonelik ödeme olayı işlendi',
        detail: joined(m.provider === 'manual' ? 'Elle girilen olay' : pick(PAYMENT_EVENT_LABELS, m.kind ?? m.status), m.result ? `Sonuç: ${pick(PAYMENT_RESULT_LABELS, m.result)}` : null),
        tone: 'neutral',
      };
    case 'subscription.payment_unmatched':
      return { text: 'Ödeme bildirimi hiçbir abonelikle eşleşmedi, uygulanmadı', detail: m.kind ? pick(PAYMENT_EVENT_LABELS, m.kind) : null, tone: 'warning' };
    case 'billing_profile.created':
      return { text: 'Fatura bilgilerini ekledi', detail: null, tone: 'neutral' };
    case 'billing_profile.updated':
      return { text: 'Fatura bilgilerini güncelledi', detail: fieldList(m.fields), tone: 'neutral' };
    case 'billing_profile.deleted':
      return { text: 'Fatura bilgilerini sildi', detail: null, tone: 'warning' };
    case 'platform.online_payments':
      return { text: `Çevrimiçi ödeme iznini ${m.to ? 'açtı' : 'kapattı'}`, detail: null, tone: 'warning' };
    case 'monitoring.test':
      return { text: 'Hata izleme bildirimini sınadı', detail: null, tone: 'neutral' };
    default:
      return { text: row.action, detail: target || null, tone: 'neutral' };
  }
}


/** Hedef kaydın yönetim panelindeki sayfası (varsa) */
export function auditTargetHref(row: { target_type: string | null; target_id: string | null; action: string }): string | null {
  const id = row.target_id ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  if (row.target_type === 'property' && row.action !== 'property.purged') return `/admin/ilanlar/${id}`;
  if (row.target_type === 'collection' && row.action !== 'collection.deleted') return `/admin/koleksiyonlar/${id}`;
  return null;
}
