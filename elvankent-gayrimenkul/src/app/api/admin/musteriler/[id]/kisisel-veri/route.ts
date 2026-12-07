import { isUuid } from '@/lib/utils';
import { getRequestFingerprint } from '@/lib/request';
import { logSecurityEvent } from '@/platform/audit';
import { getOrgContext } from '@/platform/auth/session';

export const runtime = 'nodejs';

/**
 * P2-A · Kişisel veri dışa aktarma (KVKK md. 11 erişim talebi). Tek müşterinin profil, ek iletişim, etiket, talep, etkinlik,
 * randevu ve seçki bilgisi JSON olarak indirilir. Veri `crm_customer_export` ile ÇAĞIRANIN oturumundan okunur (RLS ve danışman
 * görünürlüğü geçerli; yalnız data.export). Her aşamada ve her pakette açık. Dosya sunucuda saklanmaz; denetim kaydına yalnız
 * müşteri kimliği yazılır (ad ya da iletişim bilgisi yazılmaz).
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') return new Response('Forbidden', { status: 403 });
  const ctx = await getOrgContext();
  if (!ctx) return new Response('Unauthorized', { status: 401 });
  const { id } = await params;
  if (!isUuid(id)) return new Response('Not found', { status: 404 });
  if (!ctx.can('data.export')) {
    await logSecurityEvent({ orgId: ctx.org.id, action: 'auth.forbidden', actorId: ctx.user.id, metadata: { permission: 'data.export', entity: 'customer_personal_data' } });
    return new Response('Forbidden', { status: 403 });
  }
  const { data, error } = await ctx.supabase.rpc('crm_customer_export', { p_customer: id });
  if (error || !data) return new Response('Not found', { status: 404 });
  const { ipHash } = await getRequestFingerprint();
  await logSecurityEvent({
    orgId: ctx.org.id,
    action: 'data.exported',
    actorId: ctx.user.id,
    targetType: 'customer',
    targetId: id,
    metadata: { entity: 'customer_personal_data', format: 'json' },
    ipHash,
  });
  const date = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="kisisel-veri-${id.slice(0, 8)}-${date}.json"`,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}
