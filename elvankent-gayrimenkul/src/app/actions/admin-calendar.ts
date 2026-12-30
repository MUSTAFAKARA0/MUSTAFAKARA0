'use server';

import { revalidatePath } from 'next/cache';
import { readOrThrow } from '@/lib/supabase/read';
import { z } from 'zod';
import { isLocalDay } from '@/modules/crm/calendar-schema';
import { canWriteTasks } from '@/modules/crm/tasks';
import { toDueIso } from '@/modules/crm/tasks-schema';
import { ActionError, assertNoDbError, NotFoundError, runAction, type ActionResult } from '@/platform/actions';
import { requireFeatureKey, requirePermission } from '@/platform/auth/session';

/**
 * P2-C2 · Takvim "Zamanı değiştir" (sürükle-bırak YOK). Her iki işlem de eşzamanlı değişikliğe karşı korunur:
 *   görev  → crm_save_task sürümü (veritabanında FOR UPDATE + sürüm), hatırlatma son tarihle aynı farkı korur
 *   randevu→ updated_at koşullu güncelleme (arada değiştiyse 0 satır → çakışma); aynı danışmanın çakışan randevusu BİLGİ olarak döner
 * Yetki, görünürlük ve abonelik kuralları değişmez (RLS + mevcut tetikleyiciler).
 */
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const refresh = () => {
  revalidatePath('/admin/takvim');
  revalidatePath('/admin/bugun');
  revalidatePath('/admin/gorevler');
  revalidatePath('/admin/randevular');
};

class ConflictError extends ActionError {
  constructor() {
    super('Bu kayıt siz düzenlerken değişti. Takvimi yenileyip tekrar deneyin.', 'version_conflict');
  }
}

const taskSchema = z.object({
  id: z.uuid(),
  version: z.number().int().min(1),
  date: z.string().refine(isLocalDay, 'Geçerli bir tarih seçin.'),
  time: z.union([z.literal(''), z.string().regex(TIME_RE, 'Saat SS:DD biçiminde olmalı.')]),
});

export async function rescheduleTask(input: z.input<typeof taskSchema>): Promise<ActionResult<{ version: number }>> {
  return runAction(async () => {
    const ctx = await requirePermission('leads.update');
    if (!canWriteTasks(ctx)) requireFeatureKey(ctx, 'crm.tasks');
    const d = taskSchema.parse(input);
    const { data: cur, error: readError } = await ctx.supabase
      .from('tasks')
      .select('id, due_at, all_day, remind_at, version, status')
      .eq('id', d.id)
      .eq('organization_id', ctx.org.id)
      .maybeSingle();
    assertNoDbError(readError);
    if (!cur) throw new NotFoundError();
    if (cur.version !== d.version) throw new ConflictError();
    if (cur.status !== 'open') throw new ActionError('Kapalı görevin zamanı değiştirilemez; önce yeniden açın.', 'invalid_task');
    const due = toDueIso(d.date, d.time);
    // Hatırlatma, son tarihe olan farkı korur (yoksa yok)
    let remind: string | null = null;
    if (cur.remind_at && cur.due_at && due.dueAt) {
      remind = new Date(new Date(due.dueAt).getTime() - (new Date(cur.due_at).getTime() - new Date(cur.remind_at).getTime())).toISOString();
    }
    const { data, error } = await ctx.supabase.rpc('crm_save_task', {
      p_id: d.id,
      p_version: d.version,
      p_request: null,
      p_data: { due_at: due.dueAt, all_day: due.allDay, remind_at: remind } as never,
    });
    assertNoDbError(error);
    refresh();
    return { version: Number((data as { version?: number } | null)?.version ?? d.version + 1) };
  }, 'Görevin zamanı değiştirildi.');
}

const apptSchema = z.object({
  id: z.uuid(),
  updatedAt: z.iso.datetime({ offset: true }),
  date: z.string().refine(isLocalDay, 'Geçerli bir tarih seçin.'),
  time: z.string().regex(TIME_RE, 'Saat SS:DD biçiminde olmalı.'),
  duration: z.number().int().min(15).max(480),
});

export async function rescheduleAppointment(input: z.input<typeof apptSchema>): Promise<ActionResult<{ conflicts: number }>> {
  return runAction(async () => {
    const ctx = await requirePermission('appointments.manage');
    requireFeatureKey(ctx, 'crm.appointments');
    const d = apptSchema.parse(input);
    const start = toDueIso(d.date, d.time).dueAt!;
    const { data, error } = await ctx.supabase
      .from('appointments')
      .update({ scheduled_at: start, duration_minutes: d.duration })
      .eq('id', d.id)
      .eq('organization_id', ctx.org.id)
      .eq('updated_at', d.updatedAt)
      .in('status', ['requested', 'confirmed'])
      .select('id, assigned_to')
      .maybeSingle();
    assertNoDbError(error);
    if (!data) {
      const { data: exists } = await readOrThrow('Randevular', ctx.supabase.from('appointments').select('id, status').eq('id', d.id).eq('organization_id', ctx.org.id).maybeSingle());
      if (!exists) throw new NotFoundError();
      if (exists.status !== 'requested' && exists.status !== 'confirmed')
        throw new ActionError('Tamamlanan ya da iptal edilen randevunun zamanı değiştirilemez.');
      throw new ConflictError();
    }
    // Bilgi: aynı danışmanın üst üste binen etkin randevuları (görebildiği kadarıyla)
    let conflicts = 0;
    if (data.assigned_to) {
      const end = new Date(new Date(start).getTime() + d.duration * 60_000).toISOString();
      const { data: around, error: aroundError } = await ctx.supabase
        .from('appointments')
        .select('id, scheduled_at, duration_minutes')
        .eq('organization_id', ctx.org.id)
        .eq('assigned_to', data.assigned_to)
        .in('status', ['requested', 'confirmed'])
        .neq('id', d.id)
        .lt('scheduled_at', end)
        .gte('scheduled_at', new Date(new Date(start).getTime() - 8 * 3_600_000).toISOString());
      // Randevu taşındı; çakışma bilgisi okunamazsa işlem başarısız gösterilmez
      if (aroundError) console.warn('[randevu] çakışma bilgisi okunamadı', { code: aroundError.code });
      conflicts = (around ?? []).filter((a) => new Date(a.scheduled_at).getTime() + a.duration_minutes * 60_000 > new Date(start).getTime()).length;
    }
    refresh();
    return { conflicts };
  }, 'Randevunun zamanı değiştirildi.');
}
