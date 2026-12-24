'use server';

import { KONSOL_ISLEM } from '@/i18n/tr/konsol/konsol-islem';
import { revalidatePath, updateTag } from 'next/cache';
import { cacheTags } from '@/lib/cache-tags';
import { isUuid } from '@/lib/utils';
import { profilSemasi, type KarayProfileInput } from '@/modules/karay/profile-schema';
import { ActionError, assertNoDbError, runAction, type ActionResult } from '@/platform/actions';
import { logSecurityEvent } from '@/platform/audit';
import { panelT } from '@/platform/auth/panel-dili';
import { requireSuperAdmin } from '@/platform/auth/session';

/**
 * KARAY (platform sahibi) yönetimi: KARAY talepleri ve KARAY kurumsal ayarları. Yalnızca
 * süper admin (sunucuda requireSuperAdmin + veritabanında RLS/assert_super_admin).
 * Kiracı verisiyle ilgisi yoktur; işlemler platform düzeyinde (organizasyonsuz) kaydedilir.
 */

export async function updateKarayLead(id: string, status: string, note: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    if (!isUuid(id)) throw new ActionError((_, cevir) => cevir(KONSOL_ISLEM)('talepYok'));
    if (!['new', 'contacted', 'qualified', 'closed'].includes(status)) throw new ActionError((_, cevir) => cevir(KONSOL_ISLEM)('durumGecersiz'));
    const session = await requireSuperAdmin();
    const { error } = await session.supabase.rpc('platform_update_lead', { p_id: id, p_status: status, p_note: note.slice(0, 2000) || undefined });
    assertNoDbError(error);
    revalidatePath('/platform/talepler');
    revalidatePath('/platform');
    return null;
  }, (_, cevir) => cevir(KONSOL_ISLEM)('talepGuncellendi'));
}

export async function updateKarayProfile(input: KarayProfileInput): Promise<ActionResult<null>> {
  return runAction(async () => {
    const parsed = profilSemasi(await panelT(KONSOL_ISLEM)).safeParse(input);
    // Bütün hatalı alanlar formda işaretlenir (runAction ZodError'ı alan hatalarına çevirir)
    if (!parsed.success) throw parsed.error;
    const session = await requireSuperAdmin();
    const { error } = await session.supabase
      .from('platform_settings')
      .update({ ...parsed.data, updated_at: new Date().toISOString(), updated_by: session.user.id })
      .eq('id', true);
    assertNoDbError(error);
    await logSecurityEvent({ orgId: null, action: 'platform.settings_updated', actorId: session.user.id, targetType: 'platform', targetLabel: 'KARAYS ayarları' }); // i18n-disi: denetim kaydına yazılan değer
    updateTag(cacheTags.karay);
    revalidatePath('/platform/ayarlar');
    return null;
  }, (_, cevir) => cevir(KONSOL_ISLEM)('ayarlarKaydedildi'));
}

/**
 * KARAY iç notu (FAZ 1): müşteriyle ilgili destek / satış notu. Yalnızca süper admin yazar ve okur
 * (platform_org_notes RLS); not düzenlenmez / silinmez (iz kaydı gibi). Ofis notu hiçbir zaman görmez.
 */
export async function addOrgNote(orgId: string, body: string): Promise<ActionResult<null>> {
  return runAction(async () => {
    if (!isUuid(orgId)) throw new ActionError((_, cevir) => cevir(KONSOL_ISLEM)('ofisYok'));
    const t = await panelT(KONSOL_ISLEM);
    const text = typeof body === 'string' ? body.trim() : '';
    if (!text) throw new ActionError((_, cevir) => cevir(KONSOL_ISLEM)('notBos'), 'validation', { body: [t('notBos')] });
    if (text.length > 2000) throw new ActionError((_, cevir) => cevir(KONSOL_ISLEM)('notUzun'), 'validation', { body: [t('notUzun')] });
    const session = await requireSuperAdmin();
    const { error } = await session.supabase.from('platform_org_notes').insert({ organization_id: orgId, author_id: session.user.id, body: text });
    assertNoDbError(error);
    revalidatePath(`/platform/organizasyonlar/${orgId}`);
    revalidatePath('/platform/organizasyonlar');
    return null;
  }, (_, cevir) => cevir(KONSOL_ISLEM)('notEklendi'));
}
