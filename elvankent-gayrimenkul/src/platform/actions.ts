import { ZodError } from 'zod';
import '@/lib/zod-tr';
import { ReadError } from '@/lib/supabase/read';

/**
 * Sunucu işlemlerinin (server action) standart dönüş tipi. Kullanıcıya her
 * zaman ne olduğunu, işlemin gerçekleşip gerçekleşmediğini ve tekrar
 * denenebilir olup olmadığını anlatan Türkçe bir mesaj döner.
 */
export type ActionResult<T = null> =
  /** warning: işlem yapıldı ama bir parçası eksik kaldı; başarı iletisi yerine gösterilir */
  | { ok: true; data: T; message?: string; warning?: string }
  | { ok: false; error: string; code?: string; fieldErrors?: Record<string, string[]> };

export class ActionError extends Error {
  readonly code?: string;
  readonly fieldErrors?: Record<string, string[]>;
  constructor(message: string, code?: string, fieldErrors?: Record<string, string[]>) {
    super(message);
    this.name = 'ActionError';
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

export class UnauthenticatedError extends ActionError {
  constructor() {
    super('Oturumunuzun süresi dolmuş. Lütfen tekrar giriş yapın.', 'unauthenticated');
  }
}

export class ForbiddenError extends ActionError {
  constructor(message = 'Bu işlem için yetkiniz yok.') {
    super(message, 'forbidden');
  }
}

export class NotFoundError extends ActionError {
  constructor(message = 'Kayıt bulunamadı veya erişim yetkiniz yok.') {
    super(message, 'not_found');
  }
}

interface DbErrorLike {
  code?: string;
  message?: string;
  details?: string | null;
  hint?: string | null;
}

const CHECKLIST_LABELS: Record<string, string> = {
  title: 'başlık (en az 10 karakter)',
  description: 'açıklama (en az 50 karakter)',
  price: 'fiyat',
  location: 'il ve ilçe',
  photo: 'en az bir fotoğraf',
  body: 'içerik (en az 200 karakter)',
};

const DB_MESSAGES: Record<string, string> = {
  plan_limit_properties: 'Planınızın ilan limitine ulaşıldı. Yeni ilan için planınızı yükseltin veya eski ilanları silin.',
  plan_limit_users: 'Planınızın kullanıcı limitine ulaşıldı.',
  plan_limit_storage: 'Depolama alanı kotanız doldu. Kullanılmayan görselleri silin veya planınızı yükseltin.',
  subscription_restricted: 'Aboneliğiniz kısıtlı modda: yeni ilan, kullanıcı, medya ve müşteri kaydı oluşturulamaz, ilan yayına alınamaz. Kayıtlarınızı görüntüleyebilir, yayından kaldırabilir ve indirebilirsiniz; düzenleme ayrıca kapatılmadıysa açıktır. Aboneliği yenileyince haklar hemen geri gelir.',
  site_only_mode: 'Ofisiniz yalnız site ve ilan için açık: bu kayıt türü kapalıdır.',
  plan_feature_crm: 'Bu kayıt türü (randevu / seçki) planınızda bulunmuyor.',
  publish_forbidden: 'Bu ilanın yayın durumunu değiştirme yetkiniz yok. "Onaya gönder" seçeneğini kullanabilirsiniz.',
  delete_forbidden: 'Silme / geri yükleme yetkiniz yok.',
  settings_forbidden: 'Şirket ayarlarını değiştirme yetkiniz yok.',
  owner_required: 'Sahip (owner) rolüyle ilgili işlemleri yalnızca bir sahip yapabilir.',
  last_owner: 'Organizasyonun en az bir aktif sahibi olmalıdır.',
  cannot_modify_self: 'Kendi rolünüzü veya üyeliğinizi değiştiremezsiniz.',
  cross_tenant_reference: 'Seçilen kayıt bu organizasyona ait değil.',
  assignee_not_member: 'Seçilen kişi bu ofisin aktif bir üyesi değil.',
  organization_immutable: 'Kaydın organizasyonu değiştirilemez.',
  rate_limited: 'Kısa sürede çok fazla deneme yapıldı. Lütfen birkaç dakika sonra tekrar deneyin.',
  property_deleted: 'Bu ilan çöp kutusunda. Düzenlemek için önce geri yükleyin.',
  invalid_initial_status: 'Yeni ilan taslak olarak oluşturulur.',
  district_city_mismatch: 'Seçilen ilçe bu ile ait değil.',
  neighborhood_district_mismatch: 'Seçilen mahalle bu ilçeye ait değil.',
  not_found: 'Kayıt bulunamadı.',
  // P3 · eşleştirme
  feature_unavailable: 'Bu özellik paketinizde bulunmuyor.',
  not_matching: 'Bu ilan artık bu kritere kesin olarak uymuyor; sayfa yenilendi.',
  invalid_status: 'Geçersiz işaret.',
  // P2-B · satış hattı
  version_conflict: 'Kayıt siz açtıktan sonra değişti. Sayfa yenilendi; lütfen tekrar deneyin.',
  lost_reason_required: 'Kaybedilen satış için bir neden seçin.',
  stage_archived: 'Arşivlenmiş aşamaya taşınamaz.',
  stage_in_use: 'Bu aşamada açık talep var. Önce talepleri başka aşamaya taşıyın.',
  stage_required: 'Bu aşama arşivlenemez.',
  invalid_stage_change: 'Aşama değişikliği geçersiz.',
  plan_feature_missing: 'Bu özellik paketinizde bulunmuyor.',
  // P2-A · müşteri yönetimi
  assignment_forbidden: 'Atamayı yalnız ofis sahibi ya da yöneticisi değiştirebilir. Ortak havuzdaki talebi "Üstlen" ile alabilirsiniz.',
  already_claimed: 'Bu talep başka bir danışman tarafından üstlenildi.',
  invalid_merge: 'Bu kayıtlar birleştirilemez (silinmiş ya da kişisel bilgileri silinmiş kayıt olabilir).',
  invalid_transfer: 'Devir için kaynak ve hedef farklı kişiler olmalıdır.',
  confirmation_required: 'Onay metni eşleşmiyor.',
  invalid_customer: 'Müşteri bulunamadı.',
  forbidden: 'Bu işlem için yetkiniz yok.',
  family_not_allowed: 'Bu tasarım ailesi siteniz için açık değil.',
  stale_draft: 'Bu taslak siz açtıktan sonra değiştirildi. Önce sayfayı yenileyip güncel taslağı inceleyin.',
  invalid_organization: 'Organizasyon bulunamadı veya aktif değil.',
  account_active: 'Sahip hesabı zaten etkin (şifresi belirlenmiş); davete gerek yok. Sahip mevcut şifresiyle veya "Şifremi unuttum" ile giriş yapabilir.',
  invitation_accepted: 'Davet zaten kabul edildi; sahip hesabı etkin.',
  owner_not_found: 'Bu organizasyonun aktif bir sahibi yok.',
  invalid_invitation: 'Davet bilgileri geçersiz.',
  media_conflict: 'Fotoğraf başka bir işlemde güncellendi; sayfayı yenileyin.',
  media_not_uploaded: 'Dosya yüklemesi tamamlanmamış görünüyor. "Tekrar dene" ile yeniden yükleyin.',
  media_variants_missing: 'Fotoğraf varyantları depolamada bulunamadı. Lütfen tekrar deneyin.',
  media_invalid_path: 'Fotoğraf yolu geçersiz.',
  media_invalid_input: 'Fotoğraf bilgileri geçersiz.',
  media_busy: 'Fotoğraf şu anda başka bir işlemde; birkaç saniye sonra tekrar deneyin.',
  media_pending_limit: 'Çok fazla yarım kalmış yükleme var. Bekleyen yüklemeler tamamlandıktan sonra tekrar deneyin.',
  brand_requires_publish: 'Marka ve site bilgileri doğrudan değiştirilemez; taslağa kaydedip yayınlayın.',
  // M-01 · sosyal bağlantı şeması (bekleyen migration social_url_scheme)
  social_url_invalid: 'Sosyal medya bağlantısı https:// ile başlayan geçerli bir adres olmalıdır; boşluk, tırnak ve < > \\ işaretleri kullanılamaz. Taslaktaki bağlantıyı düzeltip yeniden yayınlayın.',
  // PILOT · ilk kurulum (bekleyen migration I)
  setup_completed: 'Kurulum zaten tamamlandı; seçim değiştirilemez.',
  setup_not_required: 'Bu ofis için açık bir kurulum yok.',
  family_required: 'Devam etmek için bir tasarım seçin.',
  invalid_setup_step: 'Geçersiz kurulum adımı.',
  design_locked: 'Tasarım ve renkler kurulumda seçildi; değişiklik için KARAYS ile iletişime geçin.',
};

export function mapDbError(error: DbErrorLike): string {
  const key = error.message ?? '';
  if (key === 'publish_checklist') {
    const missing = (error.details ?? '').split(',').filter(Boolean).map((k) => CHECKLIST_LABELS[k] ?? k);
    return missing.length
      ? `Yayınlamadan önce şu eksikleri tamamlayın: ${missing.join(', ')}.`
      : 'Yayınlamadan önce eksik alanları tamamlayın.';
  }
  // Kısıtlı aşama: veritabanının işleme özel açıklaması (ör. düzenleme kilidi, birleştirme) genel mesajdan daha doğrudur
  if (key === 'subscription_restricted' && error.hint && /[ğüşıöçĞÜŞİÖÇ]/.test(error.hint)) return error.hint;
  if (key === 'site_only_mode' && error.hint) return error.hint;
  if (DB_MESSAGES[key]) return DB_MESSAGES[key];
  // Okuma süre sınırı (lib/supabase/read-deadline.ts)
  if (key.startsWith('AbortError:')) return 'Veritabanı zamanında yanıt vermedi. İşleminizin tamamlanıp tamamlanmadığını kontrol edip tekrar deneyin.';
  // Talep bütçe aralığı kuralı (leads_budget_range): genel "geçersiz değer" yerine nedenini söyler
  if (error.code === '23514' && key.includes('leads_budget_range')) return 'En fazla bütçe, en az bütçeden küçük olamaz.';
  if (error.hint && /[ğüşıöçĞÜŞİÖÇ]/.test(error.hint)) return error.hint;
  switch (error.code) {
    case '23505':
      return 'Bu değer zaten kullanılıyor. Lütfen farklı bir değer girin.';
    case '23503':
      return 'Seçilen ilişkili kayıt bulunamadı. Sayfayı yenileyip tekrar deneyin.';
    case '23514':
    case '22P02':
    case '22001':
      return 'Girilen değerlerden biri geçersiz veya çok uzun.';
    case '42501':
      return 'Bu işlem için yetkiniz yok.';
    case 'PGRST116':
      return 'Kayıt bulunamadı veya erişim yetkiniz yok.';
    default:
      return 'İşlem veritabanı tarafından reddedildi. Değişiklik kaydedilmedi; lütfen tekrar deneyin.';
  }
}

/** Hatayı kullanıcıya gösterilebilir sonuca çevirir. Ayrıntı yalnızca sunucu loguna yazılır. */
export function toActionFailure(error: unknown): { ok: false; error: string; code?: string; fieldErrors?: Record<string, string[]> } {
  if (error instanceof ActionError) {
    return { ok: false, error: error.message, code: error.code, fieldErrors: error.fieldErrors };
  }
  if (error instanceof ZodError) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of error.issues) {
      const key = issue.path.join('.') || '_';
      (fieldErrors[key] ??= []).push(issue.message);
    }
    return { ok: false, error: 'Lütfen işaretli alanları kontrol edin.', code: 'validation', fieldErrors };
  }
  if (error instanceof ReadError) {
    console.warn('[action] read error', { code: error.code, message: error.message });
    return { ok: false, error: 'Kayıtlar şu anda okunamadı. İşleminizin tamamlanıp tamamlanmadığını kontrol edip tekrar deneyin.', code: 'read_failed' };
  }
  if (error && typeof error === 'object' && 'message' in error && ('code' in error || 'details' in error)) {
    const e = error as DbErrorLike;
    console.warn('[action] db error', { code: e.code, message: e.message });
    return { ok: false, error: mapDbError(e), code: e.message };
  }
  if (error instanceof TypeError && /fetch/i.test(error.message)) {
    return { ok: false, error: 'Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.', code: 'network' };
  }
  // Next.js yönlendirme/404 istisnaları yeniden fırlatılmalı
  if (error && typeof error === 'object' && 'digest' in error && typeof (error as { digest: unknown }).digest === 'string') {
    const digest = (error as { digest: string }).digest;
    if (digest.startsWith('NEXT_REDIRECT') || digest.startsWith('NEXT_HTTP_ERROR_FALLBACK')) throw error;
  }
  console.error('[action] unexpected error', error);
  return { ok: false, error: 'Beklenmeyen bir hata oluştu. İşlem tamamlanmadı; lütfen tekrar deneyin.', code: 'unexpected' };
}

/** Veritabanı hatasını ActionError olarak fırlatır (akışı kesmek için). */
export function assertNoDbError(error: DbErrorLike | null | undefined): void {
  if (error) throw Object.assign(new ActionError(mapDbError(error), error.message), { cause: error });
}

/** runAction içindeki işlev, eksik kalan parça varsa sonucunu bununla döndürür */
export class PartialSuccess<T> {
  readonly data: T;
  readonly warning: string;
  constructor(data: T, warning: string) {
    this.data = data;
    this.warning = warning;
  }
}

export async function runAction<T>(fn: () => Promise<T | PartialSuccess<T>>, message?: string): Promise<ActionResult<T>> {
  try {
    const result = await fn();
    if (result instanceof PartialSuccess) return { ok: true, data: result.data, warning: result.warning };
    return { ok: true, data: result, message };
  } catch (error) {
    return toActionFailure(error);
  }
}
