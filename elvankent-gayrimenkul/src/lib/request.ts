import 'server-only';
import { createHash } from 'node:crypto';
import { headers } from 'next/headers';
import { clientIp } from '@/lib/client-ip';
import { resolveIpHashSalt } from '@/lib/ip-hash-salt';

/**
 * İstemci IP adresinin tuzlanmış özeti. Ham IP veritabanında saklanmaz
 * (KVKK: veri minimizasyonu); yalnızca hız sınırı ve tekrar sayım
 * engellemesi için kullanılır. Oturum özeti her gün değişir → kişi izlenemez.
 */
export async function getRequestFingerprint(): Promise<{ ipHash: string; userAgent: string; sessionHash: string }> {
  const h = await headers();
  // IP okuma önceliği tek yerde: src/lib/client-ip.ts
  const ip = clientIp(h);
  const userAgent = (h.get('user-agent') ?? '').slice(0, 400);
  // Üretimde IP_HASH_SALT yoksa sabit tuza düşülmez (N-01, bkz. ip-hash-salt.ts)
  const salt = resolveIpHashSalt();
  const day = new Date().toISOString().slice(0, 10);
  const ipHash = createHash('sha256').update(`${salt}:${ip}`).digest('hex').slice(0, 48);
  const sessionHash = createHash('sha256').update(`${salt}:${ip}:${userAgent}:${day}`).digest('hex').slice(0, 48);
  return { ipHash, userAgent, sessionHash };
}
