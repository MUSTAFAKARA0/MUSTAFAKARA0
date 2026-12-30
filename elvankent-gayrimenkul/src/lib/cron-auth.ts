import 'server-only';
import { timingSafeEqual } from 'node:crypto';
import { serverEnv } from '@/lib/server-env';

/** `Authorization: Bearer CRON_SECRET` (sabit zamanlı karşılaştırma). Sır tanımlı değilse her istek reddedilir */
export function hasCronSecret(request: Request): boolean {
  const secret = serverEnv.cronSecret;
  if (!secret) return false;
  const a = Buffer.from(request.headers.get('authorization') ?? '');
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}
