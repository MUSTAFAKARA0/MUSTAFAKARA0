'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { T } from '@/i18n/cekirdek';
import { SATIS_ISLEM } from '@/i18n/tr/panel/satis-islem';
import { isUuid } from '@/lib/utils';
import { LOST_REASONS, PRIORITIES } from '@/modules/crm/constants';
import { canMoveStages } from '@/modules/crm/pipeline';
import { ActionError, assertNoDbError, NotFoundError, runAction, type ActionResult } from '@/platform/actions';
import { panelT } from '@/platform/auth/panel-dili';
import { requireFeatureKey, requirePermission } from '@/platform/auth/session';

/**
 * P2-B · Satış hattı sunucu eylemleri (ince sarmalayıcı). Yetki, görünürlük, paket ve abonelik kararını veritabanı verir:
 * taşıma `crm_move_lead` (çağıran yetkisiyle, sürüm ve istek kimliğiyle), aşama yazımı `pipeline_stage_guard`.
 */

function refresh(leadId?: string) {
  revalidatePath('/admin/satis');
  revalidatePath('/admin/talepler');
  if (leadId) revalidatePath(`/admin/talepler/${leadId}`);
}

/* İleti taşıyan şemalar fabrikadır: metin kullanıcının panel dilindedir */
type SatisT = T<typeof SATIS_ISLEM.tr>;

const makeMoveSchema = (t: SatisT) => z.object({
  leadId: z.uuid(),
  stageId: z.uuid(),
  version: z.number().int().min(1),
  requestId: z.uuid(),
  lostReason: z.enum(LOST_REASONS).nullable().optional(),
  lostNote: z.string().max(300, { error: t('notUzun') }).nullable().optional(),
});

export type MoveLeadInput = z.input<ReturnType<typeof makeMoveSchema>>;

export async function moveLead(input: MoveLeadInput): Promise<ActionResult<{ version: number; status: string }>> {
  const t = await panelT(SATIS_ISLEM);
  return runAction(async () => {
    const ctx = await requirePermission('leads.update');
    if (!canMoveStages(ctx)) requireFeatureKey(ctx, 'crm.stages_standard');
    const d = makeMoveSchema(t).parse(input);
    const { data, error } = await ctx.supabase.rpc('crm_move_lead', {
      p_lead: d.leadId,
      p_stage: d.stageId,
      p_version: d.version,
      p_request: d.requestId,
      p_lost_reason: d.lostReason ?? null,
      p_lost_note: d.lostNote?.replace(/[<>]/g, '').trim() || null,
    });
    assertNoDbError(error);
    const r = (data ?? {}) as { version?: number; status?: string };
    refresh(d.leadId);
    return {
      version: Number(r.version ?? d.version + 1),
      status: String(r.status ?? 'moved'),
    };
  }, t('tasindi'));
}

const dealSchema = z.object({
  expected_value: z.number().min(0).max(999_999_999_999).nullable(),
  priority: z.enum(PRIORITIES),
});

export async function updateDeal(leadId: string, input: z.input<typeof dealSchema>): Promise<ActionResult<null>> {
  const t = await panelT(SATIS_ISLEM);
  return runAction(async () => {
    const ctx = await requirePermission('leads.update');
    if (!isUuid(leadId)) throw new NotFoundError();
    const d = dealSchema.parse(input);
    const { data, error } = await ctx.supabase.from('leads').update(d).eq('id', leadId).eq('organization_id', ctx.org.id).select('id');
    assertNoDbError(error);
    if (!data?.length) throw new NotFoundError();
    refresh(leadId);
    return null;
  }, t('satisKaydedildi'));
}

// -----------------------------------------------------------------------------
// Aşama yönetimi (settings.manage + crm.stages_custom; veritabanı ayrıca denetler)
// -----------------------------------------------------------------------------
const makeStageName = (t: SatisT) => z
  .string()
  .transform((v) => v.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim())
  .pipe(z.string().min(1, { error: t('asamaBos') }).max(40, { error: t('asamaUzun') }));

function stageError(code: string | undefined): never | void {
  if (code === '23505') throw new ActionError((_, cevir) => cevir(SATIS_ISLEM)('asamaVar'));
}

export async function createStage(name: string): Promise<ActionResult<{ id: string }>> {
  const t = await panelT(SATIS_ISLEM);
  return runAction(async () => {
    const ctx = await requirePermission('settings.manage');
    requireFeatureKey(ctx, 'crm.stages_custom');
    const label = makeStageName(t).parse(name);
    // Yeni aşama "Kazanıldı"dan önce, son açık aşamanın arkasına
    const { data: last } = await ctx.supabase
      .from('pipeline_stages')
      .select('sort_order')
      .eq('organization_id', ctx.org.id)
      .eq('kind', 'open')
      .order('sort_order', { ascending: false })
      .limit(1)
      .maybeSingle();
    const { data, error } = await ctx.supabase
      .from('pipeline_stages')
      .insert({
        organization_id: ctx.org.id,
        name: label,
        sort_order: Math.min((last?.sort_order ?? 0) + 10, 890),
      })
      .select('id')
      .single();
    stageError(error?.code);
    assertNoDbError(error);
    revalidatePath('/admin/satis/asamalar');
    refresh();
    return { id: data!.id };
  }, t('asamaEklendi'));
}

export async function renameStage(id: string, name: string): Promise<ActionResult<null>> {
  const t = await panelT(SATIS_ISLEM);
  return runAction(async () => {
    const ctx = await requirePermission('settings.manage');
    requireFeatureKey(ctx, 'crm.stages_custom');
    if (!isUuid(id)) throw new NotFoundError();
    const label = makeStageName(t).parse(name);
    const { data, error } = await ctx.supabase.from('pipeline_stages').update({ name: label }).eq('id', id).eq('organization_id', ctx.org.id).select('id');
    stageError(error?.code);
    assertNoDbError(error);
    if (!data?.length) throw new NotFoundError();
    revalidatePath('/admin/satis/asamalar');
    refresh();
    return null;
  }, t('asamaAdlandirildi'));
}

export async function reorderStages(ids: string[]): Promise<ActionResult<null>> {
  const t = await panelT(SATIS_ISLEM);
  return runAction(async () => {
    const ctx = await requirePermission('settings.manage');
    requireFeatureKey(ctx, 'crm.stages_custom');
    const list = z.array(z.uuid()).min(1).max(50).parse(ids);
    if (new Set(list).size !== list.length) throw new ActionError(t('siraGecersiz'));
    const { error } = await ctx.supabase.rpc('crm_reorder_stages', {
      p_org: ctx.org.id,
      p_ids: list,
    });
    assertNoDbError(error);
    revalidatePath('/admin/satis/asamalar');
    refresh();
    return null;
  }, t('siraKaydedildi'));
}

export async function setStageArchived(id: string, archived: boolean): Promise<ActionResult<null>> {
  const t = await panelT(SATIS_ISLEM);
  return runAction(
    async () => {
      const ctx = await requirePermission('settings.manage');
      requireFeatureKey(ctx, 'crm.stages_custom');
      if (!isUuid(id)) throw new NotFoundError();
      const { data, error } = await ctx.supabase
        .from('pipeline_stages')
        .update({ archived_at: archived ? new Date().toISOString() : null })
        .eq('id', id)
        .eq('organization_id', ctx.org.id)
        .select('id');
      stageError(error?.code);
      assertNoDbError(error);
      if (!data?.length) throw new NotFoundError();
      revalidatePath('/admin/satis/asamalar');
      refresh();
      return null;
    },
    archived ? t('asamaArsivlendi') : t('asamaEtkin'),
  );
}
