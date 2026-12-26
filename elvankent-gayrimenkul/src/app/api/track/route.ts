import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isSameOrigin } from '@/lib/same-origin';
import { createServiceClient } from '@/lib/supabase/server';
import { getRequestFingerprint } from '@/lib/request';
import { createFixedWindowLimiter, readBodyLimited } from '@/modules/monitoring/client-error-guard';
import { getTenantFromRequest } from '@/platform/tenant/tenant';
import { acceptsVisitorWrites } from '@/site-config/load';

const bodySchema = z.object({
  propertyId: z.uuid(),
  event: z.enum(['view', 'phone_click', 'whatsapp_click', 'favorite_add', 'share', 'qr_visit', 'compare_add']),
});

const MAX_BODY_BYTES = 500;

/**
 * İstemci özeti başına dakikalık üst sınır (sunucu örneği başına); veritabanındaki sınıra ektir. Aynı bağlantıyı
 * paylaşan ziyaretçiler için geniş tutulur.
 */
const limited = createFixedWindowLimiter({ max: 180, windowMs: 60_000, maxKeys: 5000 });

/**
 * İlan etkileşim olaylarını kaydeder (çerezsiz). Tekrarlı sayım ve kötüye
 * kullanım veritabanı fonksiyonu (track_event) içinde sınırlandırılır.
 * Yanıt her zaman 204'tür; istemciye bilgi sızdırılmaz.
 */
export async function POST(request: Request) {
  const noContent = new NextResponse(null, { status: 204 });
  if (request.headers.get('origin') && !isSameOrigin(request)) return noContent;

  let json: unknown;
  try {
    const text = await readBodyLimited(request, MAX_BODY_BYTES);
    if (text === null) return noContent;
    json = JSON.parse(text);
  } catch {
    return noContent;
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return noContent;

  const ua = request.headers.get('user-agent') ?? '';
  if (/bot|crawler|spider|preview|headless|lighthouse|slurp/i.test(ua)) return noContent;

  const { ipHash, sessionHash } = await getRequestFingerprint();
  if (limited(ipHash)) return noContent;

  const supabase = createServiceClient();
  if (!supabase) return noContent;
  // P0-3 (KI-46 denetimi): olay yalnız isteğin geldiği sitenin (kiracının) ilanı için sayılır; A ofisinin sitesinden
  // B ofisinin ilan sayaçları şişirilemez. Kiracı, proxy'nin sunucuda hesapladığı başlıktan çözülür (istemci değiştiremez).
  const tenant = await getTenantFromRequest();
  // Yalnız site ve ilan kipi: ne olay ne ziyaretçi özeti yazılır; işaret okunamazsa tenant.siteOnly açık sayılır
  if (!tenant || tenant.siteOnly) return noContent;
  // Yayında olmayan sitede ziyaretçi olayı yoktur
  if (!(await acceptsVisitorWrites(tenant))) return noContent;
  const { data: owned, error: ownedError } = await supabase
    .from('properties')
    .select('id')
    .eq('id', parsed.data.propertyId)
    .eq('organization_id', tenant.id)
    .maybeSingle();
  if (ownedError || !owned) return noContent;
  await supabase.rpc('track_event', {
    p_property_id: parsed.data.propertyId,
    p_event: parsed.data.event,
    p_session_hash: sessionHash,
  });
  return noContent;
}
