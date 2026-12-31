'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { isUuid } from '@/lib/utils';
import { canCloseTasks, canReadTasks, canWriteTasks, claimTaskAs, getTaskEvents, type TaskEventView } from '@/modules/crm/tasks';
import { unreadCount } from '@/modules/crm/notifications';
import { TASK_STATUSES, taskInputSchema, toDueIso, toRemindIso, type RepeatResult, type TaskInput } from '@/modules/crm/tasks-schema';
import { assertNoDbError, NotFoundError, runAction, type ActionResult } from '@/platform/actions';
import { getOrgContext, requireFeatureKey, requirePermission } from '@/platform/auth/session';

/**
 * P2-C1 · Görev ve bildirim sunucu eylemleri (ince sarmalayıcı). Yetki, görünürlük, paket, abonelik, sürüm ve tekrar denetimini
 * veritabanı verir (crm_save_task / crm_set_task_status / crm_mark_notifications_read / crm_sync_my_notifications).
 */
function refresh(paths: (string | null | undefined)[]) {
  revalidatePath('/admin/bugun');
  revalidatePath('/admin/gorevler');
  for (const p of paths) if (p) revalidatePath(p);
}

const metaSchema = z.object({
  id: z.uuid().nullable(),
  version: z.number().int().min(1).nullable(),
  requestId: z.uuid(),
  /** Düzenlemede boş bağlantıya ekleme (yalnız bağ yoksa düzenleyici gönderir) */
  addCustomer: z.boolean().optional(),
  addProperty: z.boolean().optional(),
});

export async function saveTask(meta: z.input<typeof metaSchema>, input: TaskInput): Promise<ActionResult<{ id: string; version: number; status: string }>> {
  return runAction(
    async () => {
      const ctx = await requirePermission(meta.id ? 'leads.update' : 'leads.create');
      if (!canWriteTasks(ctx)) requireFeatureKey(ctx, 'crm.tasks');
      const m = metaSchema.parse(meta);
      if (m.id && m.version === null) throw new NotFoundError();
      const d = taskInputSchema.parse(input);
      const due = toDueIso(d.dueDate, d.dueTime);
      const data: Record<string, unknown> = {
        title: d.title.replace(/[<>]/g, ''),
        notes: d.notes ? d.notes.replace(/[<>]/g, '') : null,
        due_at: due.dueAt,
        all_day: due.allDay,
        remind_at: toRemindIso(d.dueDate, d.dueTime, d.reminder),
        priority: d.priority,
      };
      // Tekrar yalnız gönderildiyse (tekrar sütunları olmayan veritabanında düzenleyici alanı göstermez ve göndermez)
      if (d.repeat !== undefined) {
        data.repeat_rule = d.repeat === 'none' ? null : d.repeat;
        data.repeat_until = d.repeat === 'none' ? null : d.repeatUntil || null;
      }
      // Sorumlu yalnız gönderildiyse (yetkisiz kullanıcı alanı görmez; veritabanı varsayılan olarak oluşturanı atar)
      if (d.assignedTo !== undefined) data.assigned_to = d.assignedTo;
      // Oluşturmada bütün bağlantılar; düzenlemede yalnız EKLEME (müşteri / ilan): var olan bağ değiştirilmez ya da silinmez,
      // yanlış kayda taşıma riski yok (veritabanı yine görünürlüğü denetler)
      if (!m.id) {
        data.organization_id = ctx.org.id;
        if (d.customerId) data.customer_id = d.customerId;
        if (d.leadId) data.lead_id = d.leadId;
        if (d.propertyId) data.property_id = d.propertyId;
        if (d.appointmentId) data.appointment_id = d.appointmentId;
      } else {
        if (m.addCustomer && d.customerId) data.customer_id = d.customerId;
        if (m.addProperty && d.propertyId) data.property_id = d.propertyId;
      }
      const { data: res, error } = await ctx.supabase.rpc('crm_save_task', {
        p_id: m.id,
        p_version: m.version,
        p_request: m.id ? null : m.requestId,
        p_data: data as never,
      });
      assertNoDbError(error);
      const r = (res ?? {}) as { id?: string; version?: number; status?: string };
      if (!r.id) throw new NotFoundError();
      refresh([d.customerId ? `/admin/musteriler/${d.customerId}` : null, d.leadId ? `/admin/talepler/${d.leadId}` : null]);
      return { id: r.id, version: Number(r.version ?? 1), status: String(r.status ?? 'created') };
    },
    meta.id ? 'Görev güncellendi.' : 'Görev eklendi.',
  );
}

export async function setTaskStatus(
  id: string,
  version: number,
  status: (typeof TASK_STATUSES)[number],
): Promise<ActionResult<{ version: number; status: string; repeat: RepeatResult | null }>> {
  return runAction(
    async () => {
      const ctx = await requirePermission('leads.update');
      if (!canCloseTasks(ctx)) requireFeatureKey(ctx, 'crm.tasks');
      if (!isUuid(id)) throw new NotFoundError();
      const s = z.enum(TASK_STATUSES).parse(status);
      const { data, error } = await ctx.supabase.rpc('crm_set_task_status', { p_id: id, p_version: z.number().int().min(1).parse(version), p_status: s });
      assertNoDbError(error);
      const r = (data ?? {}) as { version?: number; task_status?: string; repeat?: { state: RepeatResult['state']; due_at?: string; all_day?: boolean } };
      refresh([]);
      return {
        version: Number(r.version ?? version + 1),
        status: String(r.task_status ?? s),
        repeat: r.repeat ? { state: r.repeat.state, dueAt: r.repeat.due_at, allDay: r.repeat.all_day } : null,
      };
    },
    status === 'done' ? 'Görev tamamlandı.' : status === 'open' ? 'Görev yeniden açıldı.' : 'Görev iptal edildi.',
  );
}

/**
 * T-13 · Sorumlusuz görevi üstlen: yalnız sorumlu alanı (kendisi) gönderilir; içerik alanları dokunulmaz. Kural veritabanında
 * (crm_save_task: görünürlük + yazılabilir paket + açık görev; danışman yalnız sorumlusuz görevi KENDİNE alabilir).
 */
export async function claimTask(id: string, version: number): Promise<ActionResult<{ version: number }>> {
  return runAction(async () => {
    const ctx = await requirePermission('leads.update');
    if (!canWriteTasks(ctx)) requireFeatureKey(ctx, 'crm.tasks');
    const next = await claimTaskAs(ctx, id, version);
    refresh([]);
    return { version: next };
  }, 'Görev üstlenildi.');
}

export async function getTaskHistory(id: string): Promise<TaskEventView[]> {
  const ctx = await getOrgContext();
  if (!ctx || !canReadTasks(ctx) || !isUuid(id)) return [];
  return getTaskEvents(ctx, id);
}

// -----------------------------------------------------------------------------
// Bildirimler: okundu işareti (yazım). Okuma / yoklama ve hedef arama GET uç noktalarında (sunucu eylemleri istemci başına
// sırayla çalışır; dakikalık yoklama kullanıcının kaydetme işlemini bekletmesin): /api/admin/bildirimler, /api/admin/gorev-hedef
// -----------------------------------------------------------------------------
export async function markNotificationsRead(ids: number[] | null): Promise<{ ok: boolean; unread: number }> {
  const ctx = await getOrgContext();
  if (!ctx) return { ok: false, unread: 0 };
  const clean = ids === null ? null : z.array(z.number().int().positive()).max(100).safeParse(ids);
  if (clean && !clean.success) return { ok: false, unread: 0 };
  const { error } = await ctx.supabase.rpc('crm_mark_notifications_read', { p_ids: clean ? clean.data : null });
  if (error) return { ok: false, unread: 0 };
  return { ok: true, unread: await unreadCount(ctx) };
}
