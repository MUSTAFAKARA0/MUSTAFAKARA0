import { MUSTERI_EYLEM } from '@/i18n/tr/panel/musteri-eylem';
import { isUuid } from '@/lib/utils';
import { getRequestFingerprint } from '@/lib/request';
import { collectPersonalData } from '@/modules/crm/personal-data';
import { logSecurityEvent } from '@/platform/audit';
import { panelT } from '@/platform/auth/panel-dili';
import { getOrgContext } from '@/platform/auth/session';

export const runtime = 'nodejs';

/**
 * P2-A · Kişisel veri dışa aktarma (KVKK md. 11 erişim talebi). Tek müşterinin verisi JSON olarak indirilir; içerik ve kapsam
 * dışı bırakılanlar: `src/modules/crm/personal-data.ts`. Veri ÇAĞIRANIN oturumundan okunur (RLS ve danışman görünürlüğü
 * geçerli; yalnız data.export). Her aşamada ve her pakette açık. Dosya sunucuda saklanmaz; denetim kaydına yalnız müşteri
 * kimliği yazılır (ad ya da iletişim bilgisi yazılmaz).
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') return new Response('Forbidden', { status: 403 });
  const ctx = await getOrgContext();
  if (!ctx) return new Response('Unauthorized', { status: 401 });
  const { id } = await params;
  if (!isUuid(id)) return new Response('Not found', { status: 404 }); // i18n-disi: iki dilde aynı kısa HTTP yanıtı
  if (!ctx.can('data.export')) {
    await logSecurityEvent({ orgId: ctx.org.id, action: 'auth.forbidden', actorId: ctx.user.id, metadata: { permission: 'data.export', entity: 'customer_personal_data' } });
    return new Response('Forbidden', { status: 403 });
  }
  const file = await collectPersonalData(ctx.supabase, ctx.org.id, id);
  if (file.status === 'not_found') return new Response('Not found', { status: 404 }); // i18n-disi: iki dilde aynı kısa HTTP yanıtı
  if (file.status === 'incomplete') {
    // Eksik dosya tam sanılmasın: bölüm okunamadıysa dosya verilmez (günlüğe yalnız bölüm adı ve hata kodu)
    console.error(JSON.stringify({ event: 'personal_data_export_incomplete', section: file.section, code: file.code }));
    return new Response((await panelT(MUSTERI_EYLEM))('veriHazirlanamadi'), {
      status: 503,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '30' },
    });
  }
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
  return new Response(JSON.stringify(file.payload, null, 2), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="kisisel-veri-${id.slice(0, 8)}-${date}.json"`,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}
