import { getRequestFingerprint } from '@/lib/request';
import {
  CLIENT_ERROR_MAX_BYTES,
  CLIENT_ERROR_RATE,
  clientErrorOriginAllowed,
  clientErrorSchema,
  createFixedWindowLimiter,
  readBodyLimited,
} from '@/modules/monitoring/client-error-guard';
import { reportError } from '@/modules/monitoring/report';

/**
 * Tarayıcıdaki beklenmeyen hatalar (instrumentation-client.ts ve hata sınırları)
 * buraya gönderilir. Veritabanına yazılmaz; loglanır ve yapılandırılmışsa
 * Sentry / webhook'a iletilir. Kimlik doğrulaması yoktur (herkese açık sayfaların hataları da gelir); kötüye kullanıma
 * karşı (S-11, src/modules/monitoring/client-error-guard.ts): aynı kaynaktan istek (Origin / Referer / Sec-Fetch-Site),
 * IP özeti başına dakikada 20 rapor (gövde okunmadan önce), bayt sınırlı gövde okuma ve alan doğrulama.
 */
const limited = createFixedWindowLimiter(CLIENT_ERROR_RATE);

export async function POST(request: Request) {
  if (!clientErrorOriginAllowed(request.headers)) return new Response(null, { status: 403 });
  const { ipHash } = await getRequestFingerprint();
  if (limited(ipHash)) return new Response(null, { status: 429 });
  const raw = await readBodyLimited(request, CLIENT_ERROR_MAX_BYTES);
  if (raw === null) return new Response(null, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 400 });
  }
  const parsed = clientErrorSchema.safeParse(body);
  if (!parsed.success) return new Response(null, { status: 400 });
  await reportError({ kind: 'client', ...parsed.data });
  return new Response(null, { status: 204 });
}
