/**
 * P1-A: platform yöneticisi (süper admin) için iki adımlı doğrulama zorunluluğu kararı.
 *
 * Doğruluk kaynağı veritabanıdır: platform_settings.require_platform_admin_mfa (varsayılan true) ve onu okuyan
 * platform_admin_mfa_required() fonksiyonu (supabase/pending/20261206000001_platform_admin_mfa.sql). Veritabanı aynı
 * kuralı is_super_admin() içinde uygular; bu karar yalnız kullanıcıyı doğru sayfaya (kurulum / kod) yönlendirmek içindir.
 *
 * Yalnız fonksiyon henüz canlıya uygulanmamışsa (PostgREST PGRST202 / PostgreSQL 42883) eski davranış korunur:
 * PLATFORM_ADMIN_MFA_REQUIRED === 'true'. Bu durumda veritabanı da zorlamaz; dağıtım sırası önemsizdir.
 * Başka her hata (ağ, zaman aşımı, bilinmeyen yanıt) güvenli tarafta kalır: MFA ZORUNLU sayılır (fail-closed).
 */
export interface FlagResult {
  data: unknown;
  error: unknown;
}

function functionMissing(error: unknown): boolean {
  const code = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
  return code === 'PGRST202' || code === '42883';
}

export function resolvePlatformMfaRequired(flag: FlagResult, envValue: string | undefined): boolean {
  if (!flag.error && typeof flag.data === 'boolean') return flag.data;
  if (flag.error && functionMissing(flag.error)) return envValue === 'true';
  return true;
}
