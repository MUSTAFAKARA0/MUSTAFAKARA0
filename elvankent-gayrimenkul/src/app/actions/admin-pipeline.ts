"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isUuid } from "@/lib/utils";
import { LOST_REASONS, PRIORITIES } from "@/modules/crm/constants";
import { canMoveStages } from "@/modules/crm/pipeline";
import {
  ActionError,
  assertNoDbError,
  NotFoundError,
  runAction,
  type ActionResult,
} from "@/platform/actions";
import { requireFeatureKey, requirePermission } from "@/platform/auth/session";

/**
 * P2-B · Satış hattı sunucu eylemleri (ince sarmalayıcı). Yetki, görünürlük, paket ve abonelik kararını veritabanı verir:
 * taşıma `crm_move_lead` (çağıran yetkisiyle, sürüm ve istek kimliğiyle), aşama yazımı `pipeline_stage_guard`.
 */

function refresh(leadId?: string) {
  revalidatePath("/admin/satis");
  revalidatePath("/admin/talepler");
  if (leadId) revalidatePath(`/admin/talepler/${leadId}`);
}

const moveSchema = z.object({
  leadId: z.uuid(),
  stageId: z.uuid(),
  version: z.number().int().min(1),
  requestId: z.uuid(),
  lostReason: z.enum(LOST_REASONS).nullable().optional(),
  lostNote: z
    .string()
    .max(300, { error: "Not en fazla 300 karakter olabilir." })
    .nullable()
    .optional(),
});

export type MoveLeadInput = z.input<typeof moveSchema>;

export async function moveLead(
  input: MoveLeadInput,
): Promise<ActionResult<{ version: number; status: string }>> {
  return runAction(async () => {
    const ctx = await requirePermission("leads.update");
    if (!canMoveStages(ctx)) requireFeatureKey(ctx, "crm.stages_standard");
    const d = moveSchema.parse(input);
    const { data, error } = await ctx.supabase.rpc("crm_move_lead", {
      p_lead: d.leadId,
      p_stage: d.stageId,
      p_version: d.version,
      p_request: d.requestId,
      p_lost_reason: d.lostReason ?? null,
      p_lost_note: d.lostNote?.replace(/[<>]/g, "").trim() || null,
    });
    assertNoDbError(error);
    const r = (data ?? {}) as { version?: number; status?: string };
    refresh(d.leadId);
    return {
      version: Number(r.version ?? d.version + 1),
      status: String(r.status ?? "moved"),
    };
  }, "Talep taşındı.");
}

const dealSchema = z.object({
  expected_value: z.number().min(0).max(999_999_999_999).nullable(),
  priority: z.enum(PRIORITIES),
});

export async function updateDeal(
  leadId: string,
  input: z.input<typeof dealSchema>,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const ctx = await requirePermission("leads.update");
    if (!isUuid(leadId)) throw new NotFoundError();
    const d = dealSchema.parse(input);
    const { data, error } = await ctx.supabase
      .from("leads")
      .update(d)
      .eq("id", leadId)
      .eq("organization_id", ctx.org.id)
      .select("id");
    assertNoDbError(error);
    if (!data?.length) throw new NotFoundError();
    refresh(leadId);
    return null;
  }, "Satış bilgisi kaydedildi.");
}

// -----------------------------------------------------------------------------
// Aşama yönetimi (settings.manage + crm.stages_custom; veritabanı ayrıca denetler)
// -----------------------------------------------------------------------------
const stageName = z
  .string()
  .transform((v) => v.replace(/[<>]/g, "").replace(/\s+/g, " ").trim())
  .pipe(
    z
      .string()
      .min(1, { error: "Aşama adı boş olamaz." })
      .max(40, { error: "Aşama adı en fazla 40 karakter olabilir." }),
  );

function stageError(code: string | undefined): never | void {
  if (code === "23505") throw new ActionError("Bu adla bir aşama zaten var.");
}

export async function createStage(
  name: string,
): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const ctx = await requirePermission("settings.manage");
    requireFeatureKey(ctx, "crm.stages_custom");
    const label = stageName.parse(name);
    // Yeni aşama "Kazanıldı"dan önce, son açık aşamanın arkasına
    const { data: last } = await ctx.supabase
      .from("pipeline_stages")
      .select("sort_order")
      .eq("organization_id", ctx.org.id)
      .eq("kind", "open")
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    const { data, error } = await ctx.supabase
      .from("pipeline_stages")
      .insert({
        organization_id: ctx.org.id,
        name: label,
        sort_order: Math.min((last?.sort_order ?? 0) + 10, 890),
      })
      .select("id")
      .single();
    stageError(error?.code);
    assertNoDbError(error);
    revalidatePath("/admin/satis/asamalar");
    refresh();
    return { id: data!.id };
  }, "Aşama eklendi.");
}

export async function renameStage(
  id: string,
  name: string,
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const ctx = await requirePermission("settings.manage");
    requireFeatureKey(ctx, "crm.stages_custom");
    if (!isUuid(id)) throw new NotFoundError();
    const label = stageName.parse(name);
    const { data, error } = await ctx.supabase
      .from("pipeline_stages")
      .update({ name: label })
      .eq("id", id)
      .eq("organization_id", ctx.org.id)
      .select("id");
    stageError(error?.code);
    assertNoDbError(error);
    if (!data?.length) throw new NotFoundError();
    revalidatePath("/admin/satis/asamalar");
    refresh();
    return null;
  }, "Aşama adı güncellendi.");
}

export async function reorderStages(
  ids: string[],
): Promise<ActionResult<null>> {
  return runAction(async () => {
    const ctx = await requirePermission("settings.manage");
    requireFeatureKey(ctx, "crm.stages_custom");
    const list = z.array(z.uuid()).min(1).max(50).parse(ids);
    if (new Set(list).size !== list.length)
      throw new ActionError("Sıralama geçersiz.");
    const { error } = await ctx.supabase.rpc("crm_reorder_stages", {
      p_org: ctx.org.id,
      p_ids: list,
    });
    assertNoDbError(error);
    revalidatePath("/admin/satis/asamalar");
    refresh();
    return null;
  }, "Aşama sırası kaydedildi.");
}

export async function setStageArchived(
  id: string,
  archived: boolean,
): Promise<ActionResult<null>> {
  return runAction(
    async () => {
      const ctx = await requirePermission("settings.manage");
      requireFeatureKey(ctx, "crm.stages_custom");
      if (!isUuid(id)) throw new NotFoundError();
      const { data, error } = await ctx.supabase
        .from("pipeline_stages")
        .update({ archived_at: archived ? new Date().toISOString() : null })
        .eq("id", id)
        .eq("organization_id", ctx.org.id)
        .select("id");
      stageError(error?.code);
      assertNoDbError(error);
      if (!data?.length) throw new NotFoundError();
      revalidatePath("/admin/satis/asamalar");
      refresh();
      return null;
    },
    archived ? "Aşama arşivlendi." : "Aşama yeniden etkin.",
  );
}
