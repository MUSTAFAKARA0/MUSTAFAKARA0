import 'server-only';
import { SITE_ISLEM } from '@/i18n/tr/panel/site-islem';
import { ActionError } from '@/platform/actions';
import type { OrgContext } from '@/platform/auth/session';
import { designLocked, isLockedBrandColorChange } from '@/modules/onboarding/setup-state';
import { getOrgSetup } from '@/site-editor/setup';

/** Kurulumda seçilen tasarım / palet kilitliyken ofis kullanıcısına gösterilen ortak mesajın Türkçesi (bekleyen migration I) */
export const DESIGN_LOCKED_MESSAGE = SITE_ISLEM.tr.tasarimKilitli;

/**
 * Marka formları (Şirket Ayarları, Site › Genel): ana / vurgu rengi kurulumdan sonra değişemez; ad, slogan, iletişim,
 * logo vb. serbest. Karşılaştırma canlı (organization_settings) ve bekleyen taslak değerine göredir; kilitsiz (eski)
 * ofiste ve kurulumu açık ofiste hiçbir şey denetlenmez. Veritabanı (site_configs_design_lock) ayrıca reddeder.
 */
export async function assertBrandColorsUnlocked(ctx: OrgContext, input: { primary_color?: string | null; accent_color?: string | null }): Promise<void> {
  const { setup } = await getOrgSetup(ctx.supabase, ctx.org.id);
  if (!designLocked(setup)) return;
  const [settings, site] = await Promise.all([
    ctx.supabase.from('organization_settings').select('primary_color, accent_color').eq('organization_id', ctx.org.id).maybeSingle(),
    ctx.supabase.from('site_configs').select('draft').eq('organization_id', ctx.org.id).maybeSingle(),
  ]);
  const brand = ((site.data?.draft ?? null) as { brand?: { primary_color?: string | null; accent_color?: string | null } } | null)?.brand;
  const changed = isLockedBrandColorChange(input, {
    livePrimary: settings.data?.primary_color ?? null,
    liveAccent: settings.data?.accent_color ?? null,
    draftPrimary: brand?.primary_color ?? null,
    draftAccent: brand?.accent_color ?? null,
  });
  if (changed) throw new ActionError((_, cevir) => cevir(SITE_ISLEM)('tasarimKilitli'), 'design_locked');
}
