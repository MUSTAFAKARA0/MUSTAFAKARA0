'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { AYAR_ISLEM } from '@/i18n/tr/panel/ayar-islem';
import { assertNoDbError, runAction, UnauthenticatedError, type ActionResult } from '@/platform/actions';
import { getOrgContext, requireFeatureKey } from '@/platform/auth/session';

/**
 * P2-C2 · Sabah özeti tercihi (kullanıcı + etkin ofis). Açmak paket (notify.morning_digest) + etkin abonelik ister; kapatmak her
 * zaman serbesttir. Kural veritabanında da uygulanır (crm_set_morning_digest); burada yalnız erken ve anlaşılır hata.
 */
export async function setMorningDigest(enabled: boolean): Promise<ActionResult<{ enabled: boolean }>> {
  return runAction(
    async () => {
      const on = z.boolean().parse(enabled);
      const ctx = await getOrgContext();
      if (!ctx) throw new UnauthenticatedError();
      if (on) requireFeatureKey(ctx, 'notify.morning_digest');
      const { data, error } = await ctx.supabase.rpc('crm_set_morning_digest', { p_org: ctx.org.id, p_enabled: on });
      assertNoDbError(error);
      revalidatePath('/admin/hesap');
      return { enabled: Boolean(data) };
    },
    (_, cevir) => cevir(AYAR_ISLEM)(enabled ? 'ozetAcildi' : 'ozetKapatildi'),
  );
}
