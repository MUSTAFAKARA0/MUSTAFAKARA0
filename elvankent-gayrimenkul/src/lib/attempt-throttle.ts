import { createFixedWindowLimiter } from '@/modules/monitoring/client-error-guard';

/**
 * Başarısız deneme sınırı (giriş, doğrulama kodu). Sınır doluysa `attempt` HİÇ çağrılmaz: istek kimlik hizmetine gitmez.
 *
 *  • Kalıcı sayaç çağırandadır (`countFailures`: penceredeki başarısız kayıt sayısı); örnekler arasında ortaktır.
 *  • Aynı örnekte sürmekte olan denemeler de sayılır: eşzamanlı istekler sınırı birlikte aşamaz.
 *    Biten deneme yer açar; başarılı girişler birikmez (ortak ofis bağlantısı).
 *  • Kayıt okunamazsa (null / hata) ne herkese kapanır ne sınırsız açılır: bütün denemeler örnek içi pencerede sayılır.
 *    Kapanmak, kayıt tablosundaki geçici bir sorunu bütün ofislerin giriş kesintisine çevirirdi.
 *  • Örnek içi tablo dolduğunda tabloya giremeyen yeni anahtar engellenmez; sayılan anahtarların sınırı sürer.
 */
export type ThrottleResult<T> = { limited: true } | { limited: false; value: T };

export function createAttemptThrottle({ max, windowMs, maxKeys = 5000 }: { max: number; windowMs: number; maxKeys?: number }) {
  const inFlight = new Map<string, number>();
  const fallback = createFixedWindowLimiter({ max, windowMs, maxKeys });

  return async function throttle<T>(key: string, countFailures: () => Promise<number | null>, attempt: () => Promise<T>): Promise<ThrottleResult<T>> {
    const active = (inFlight.get(key) ?? 0) + 1;
    inFlight.set(key, active);
    try {
      const failures = await countFailures().catch(() => null);
      const limited = failures === null ? fallback(key) && fallback.has(key) : failures + active > max;
      return limited ? { limited: true } : { limited: false, value: await attempt() };
    } finally {
      const left = (inFlight.get(key) ?? 1) - 1;
      if (left > 0) inFlight.set(key, left);
      else inFlight.delete(key);
    }
  };
}
