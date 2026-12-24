'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { KRITER } from '@/i18n/tr/ortak/kriter';
import { MUSTERI_EYLEM } from '@/i18n/tr/panel/musteri-eylem';
import { isUuid } from '@/lib/utils';
import { canWriteCriteria } from '@/modules/crm/criteria';
import { CRITERIA_STATUSES, makeCriteriaSchema, type CriteriaInput } from '@/modules/crm/criteria-schema';
import { assertNoDbError, NotFoundError, runAction, type ActionResult } from '@/platform/actions';
import { panelT } from '@/platform/auth/panel-dili';
import { requireFeatureKey, requirePermission } from '@/platform/auth/session';

/**
 * P2-D · Arama kriteri sunucu eylemleri (ince sarmalayıcı). Yetki, P2-A görünürlüğü, paket, abonelik, sürüm ve tekrar denetimini
 * veritabanı verir (crm_save_criteria / crm_set_criteria_status); burada yalnız erken doğrulama.
 */
function refresh(customerId?: string, leadId?: string | null) {
  revalidatePath('/admin/musteriler');
  if (customerId) revalidatePath(`/admin/musteriler/${customerId}`);
  if (leadId) revalidatePath(`/admin/talepler/${leadId}`);
}

const saveSchema = z.object({
  id: z.uuid().nullable(),
  customerId: z.uuid(),
  leadId: z.uuid().nullable(),
  version: z.number().int().min(1).nullable(),
  requestId: z.uuid(),
});

export async function saveCriteria(
  meta: z.input<typeof saveSchema>,
  input: CriteriaInput,
): Promise<ActionResult<{ id: string; version: number; status: string }>> {
  const t = await panelT(MUSTERI_EYLEM);
  return runAction(
    async () => {
      const ctx = await requirePermission(meta.id ? 'leads.update' : 'leads.create');
      if (!canWriteCriteria(ctx)) requireFeatureKey(ctx, 'crm.requests');
      const m = saveSchema.parse(meta);
      // Güncelleme sürümsüz gelemez (iyimser kilit atlanmasın)
      if (m.id && m.version === null) throw new NotFoundError();
      const d = makeCriteriaSchema(await panelT(KRITER)).parse(input);
      const { data, error } = await ctx.supabase.rpc('crm_save_criteria', {
        p_id: m.id,
        p_customer: m.id ? null : m.customerId,
        p_lead: m.leadId,
        p_version: m.version,
        p_request: m.id ? null : m.requestId,
        p_data: {
          title: d.title?.replace(/[<>]/g, '') || null,
          listing_type: d.listing_type,
          category: d.category,
          property_type_ids: d.property_type_ids,
          location_any: d.location_any,
          locations: d.locations.map((l) => ({ city_id: l.city_id, district_id: l.district_id ?? null, neighborhood_id: l.neighborhood_id ?? null })),
          budget_min: d.budget_min,
          budget_max: d.budget_max,
          currency: d.currency,
          budget_any: d.budget_any,
          m2_min: d.m2_min,
          m2_max: d.m2_max,
          m2_any: d.m2_any,
          room_counts: d.room_counts,
          required_feature_ids: d.required_feature_ids,
          preferred_feature_ids: d.preferred_feature_ids,
          priority: d.priority,
          valid_until: d.valid_until,
          notes: d.notes?.replace(/[<>]/g, '') || null,
        },
      });
      assertNoDbError(error);
      const r = (data ?? {}) as { id?: string; version?: number; status?: string };
      if (!r.id) throw new NotFoundError();
      refresh(m.customerId, m.leadId);
      return { id: r.id, version: Number(r.version ?? 1), status: String(r.status ?? 'created') };
    },
    t(meta.id ? 'kriterGuncellendi' : 'kriterEklendi'),
  );
}

export async function setCriteriaStatus(
  id: string,
  version: number,
  status: (typeof CRITERIA_STATUSES)[number],
  customerId: string,
): Promise<ActionResult<{ version: number }>> {
  const t = await panelT(MUSTERI_EYLEM);
  return runAction(async () => {
    const ctx = await requirePermission('leads.update');
    if (!isUuid(id) || !isUuid(customerId)) throw new NotFoundError();
    const s = z.enum(CRITERIA_STATUSES).parse(status);
    const { data, error } = await ctx.supabase.rpc('crm_set_criteria_status', { p_id: id, p_version: z.number().int().min(1).parse(version), p_status: s });
    assertNoDbError(error);
    refresh(customerId);
    return { version: Number((data as { version?: number } | null)?.version ?? version + 1) };
  }, t('kriterDurumu'));
}
