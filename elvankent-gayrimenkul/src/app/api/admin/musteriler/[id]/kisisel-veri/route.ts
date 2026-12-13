import { isUuid } from '@/lib/utils';
import { getRequestFingerprint } from '@/lib/request';
import { logSecurityEvent } from '@/platform/audit';
import { getOrgContext } from '@/platform/auth/session';

export const runtime = 'nodejs';

/**
 * P2-A · Kişisel veri dışa aktarma (KVKK md. 11 erişim talebi). Tek müşterinin profil, ek iletişim, etiket, talep, etkinlik,
 * randevu, seçki, arama kriteri (P2-D), görev (P2-C1) ve pazarlama izni (P2-D) bilgisi JSON olarak indirilir. Veri `crm_customer_export` ile ÇAĞIRANIN oturumundan okunur (RLS ve danışman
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
  // P2-D · arama kriterleri (aynı oturum ve RLS; tablo yoksa — eski şema — bölüm eklenmez)
  const criteria = await ctx.supabase
    .from('search_criteria')
    .select(
      'title, listing_type, category, property_type_ids, location_any, budget_min, budget_max, currency, budget_any, m2_min, m2_max, m2_any, room_counts, required_feature_ids, preferred_feature_ids, priority, valid_until, status, notes, source, created_at, updated_at, search_criteria_locations(city_id, district_id, neighborhood_id)',
    )
    .eq('customer_id', id)
    .order('created_at');
  // P2-C1 · müşteriye bağlı görevler (CT uygulanmamışsa ya da paket kapalıysa (RLS) alan eklenmez)
  const tasks = await ctx.supabase
    .from('tasks')
    .select('title, notes, due_at, all_day, priority, status, completed_at, created_at, updated_at')
    .eq('customer_id', id)
    .order('created_at');
  // P2-F (KVKK kapsam denetimi): P2-D'nin pazarlama izni zamanı da kişisel veridir; dışa aktarıma eklenir
  // (sütun yoksa — eski şema — alan eklenmez)
  const consent = await ctx.supabase.from('customers').select('marketing_consent_at').eq('id', id).maybeSingle();
  let payload = criteria.error ? data : { ...(data as Record<string, unknown>), search_criteria: criteria.data ?? [] };
  if (!tasks.error) payload = { ...(payload as Record<string, unknown>), tasks: tasks.data ?? [] };
  if (!consent.error && consent.data) payload = { ...(payload as Record<string, unknown>), marketing_consent_at: consent.data.marketing_consent_at };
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
  return new Response(JSON.stringify(payload, null, 2), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="kisisel-veri-${id.slice(0, 8)}-${date}.json"`,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}
