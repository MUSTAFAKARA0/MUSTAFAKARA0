'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { assertNoDbError, runAction, type ActionResult } from '@/platform/actions';
import { requirePermission } from '@/platform/auth/session';

/**
 * P3-2 · Eşleşme işareti: "müşteriye ilettim" (danışman BEYANI — teslim ya da görüldü iddiası yok), "ilgisiz", geri al.
 * Görünürlük, paket, kısıtlı abonelik ve sürüm denetimini veritabanı verir (crm_match_mark); burada yalnız erken doğrulama.
 * İşaret lead_activities'e yazılmaz: ilk yanıt analitiğini etkilemez.
 */
const markSchema = z.object({
  criteriaId: z.uuid(),
  propertyId: z.uuid(),
  status: z.enum(['new', 'forwarded', 'dismissed']),
  version: z.number().int().min(0),
});

export async function markMatch(input: z.input<typeof markSchema>): Promise<ActionResult<{ status: string; version: number }>> {
  return runAction(async () => {
    const ctx = await requirePermission('leads.update');
    const m = markSchema.parse(input);
    const { data, error } = await ctx.supabase.rpc('crm_match_mark', {
      p_criteria: m.criteriaId,
      p_property: m.propertyId,
      p_status: m.status,
      p_expected_version: m.version,
    });
    assertNoDbError(error);
    const r = data as { status: string; version: number };
    revalidatePath('/admin/eslesmeler');
    revalidatePath('/admin/bugun');
    return { status: r.status, version: Number(r.version) };
  });
}
