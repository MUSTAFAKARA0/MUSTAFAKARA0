import 'server-only';
import { createAttemptThrottle, type ThrottleResult } from '@/lib/attempt-throttle';
import { createServiceClient } from '@/lib/supabase/server';

/**
 * Giriş ve doğrulama kodu sınırları. İstemci başına sınır burada, hizmet çağrılmadan önce uygulanır. Sayaç denetim
 * kaydıdır.
 *
 *  • Giriş: istemci özeti başına 10 dakikada 20 başarısız deneme. Eşik, aynı bağlantıyı paylaşan ofis için geniştir ve
 *    yalnız başarısız denemeleri sayar. Yalnız e-postaya göre sınır yoktur.
 *  • Doğrulama kodu: kullanıcı + istemci özeti başına 10 dakikada 10 başarısız deneme.
 *  • Kimlik hizmetinin yoğunluk nedeniyle geri çevirdiği denemeler (reason: rate_limited) kişinin hatası sayılmaz.
 */
const WINDOW_MS = 10 * 60_000;
const SIGN_IN_MAX = 20;
const MFA_MAX = 10;

export const SIGN_IN_LIMITED_MESSAGE = 'Bu bağlantıdan kısa sürede çok fazla başarısız giriş denemesi yapıldı. Lütfen 10 dakika sonra tekrar deneyin.';
export const MFA_LIMITED_MESSAGE = 'Kısa sürede çok fazla hatalı kod girildi. Lütfen 10 dakika sonra tekrar deneyin.';

const signInThrottle = createAttemptThrottle({ max: SIGN_IN_MAX, windowMs: WINDOW_MS });
const mfaThrottle = createAttemptThrottle({ max: MFA_MAX, windowMs: WINDOW_MS });

/** Penceredeki başarısız deneme sayısı (en çok `max`); okunamazsa null */
async function countFailures(actions: string[], max: number, ipHash: string, userId?: string): Promise<number | null> {
  const service = createServiceClient();
  if (!service) return null;
  let query = service
    .from('audit_logs')
    .select('id')
    .in('action', actions)
    .eq('ip_hash', ipHash)
    .gte('created_at', new Date(Date.now() - WINDOW_MS).toISOString())
    .or('metadata->>reason.is.null,metadata->>reason.neq.rate_limited');
  if (userId) query = query.eq('actor_id', userId);
  const { data, error } = await query.limit(max);
  if (error) {
    console.warn('[sign-in-throttle] failure count unavailable', error.code);
    return null;
  }
  return data.length;
}

/** `attempt` şifre denetimini yapar ve başarısızlığı `auth.login_failed` olarak kaydeder */
export function throttleSignIn<T>(ipHash: string, attempt: () => Promise<T>): Promise<ThrottleResult<T>> {
  return signInThrottle(ipHash, () => countFailures(['auth.login_failed', 'auth.login_denied'], SIGN_IN_MAX, ipHash), attempt);
}

/** `attempt` kodu denetler ve başarısızlığı `auth.mfa_failed` olarak kaydeder */
export function throttleMfa<T>(userId: string, ipHash: string, attempt: () => Promise<T>): Promise<ThrottleResult<T>> {
  return mfaThrottle(`${userId}:${ipHash}`, () => countFailures(['auth.mfa_failed'], MFA_MAX, ipHash, userId), attempt);
}
