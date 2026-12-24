import 'server-only';
import { SITE_ISLEM } from '@/i18n/tr/panel/site-islem';
import { cache } from 'react';
import { ActionError, assertNoDbError } from '@/platform/actions';
import type { SessionUser } from '@/platform/auth/session';
import { isMissingDesignAccessSchema } from '@/modules/platform/design-access';
import { parseOrgSetup, type OrgSetup } from '@/modules/onboarding/setup-state';
import { parseSiteConfig } from '@/site-config/schema';
import { defaultPaletteFor, isPaletteAllowedForFamily } from '@/modules/onboarding/palette-options';
import { findPalette } from '@/theme-engine/palettes';
import { compileDesign } from '@/site-factory/compile';
import { findDesignFamily } from '@/site-factory/families';
import type { Json } from '@/types/supabase';

/**
 * PILOT · İlk kurulum — sunucu tarafı (bekleyen migration I). Durum organization_setup tablosundadır (RLS: o ofisin
 * üyeleri ve süper yönetici okur; yazma yalnız yetki denetimli veritabanı fonksiyonlarıyla).
 *
 * ESKİ ŞEMA UYUMU: migration uygulanmamış veritabanında (tablo / fonksiyon yok) okuma `available: false, setup: null`
 * döner — kimse akışa yönlenmez, tasarım kilitlenmez, hata verilmez (CI database-legacy-schema bu yolu koşar).
 *
 * Organizasyon kimliği her zaman çağıranın OTURUMUNDAN gelir (ofis: ctx.org.id); veritabanı ayrıca settings.manage
 * yetkisini oturumun üyeliğine karşı doğrular.
 */
type Db = SessionUser['supabase'];

export interface OrgSetupRead {
  available: boolean;
  setup: OrgSetup | null;
}

async function readSetup(db: Db, orgId: string): Promise<OrgSetupRead> {
  const { data, error } = await db
    .from('organization_setup')
    .select('state, origin, step, selected_family, completed_at, reopened_at')
    .eq('organization_id', orgId)
    .maybeSingle();
  if (error) {
    // Yalnız eksik şema (bekleyen migration I uygulanmamış: PGRST202/205, 42883, 42P01) eski davranışa döner. Diğer
    // hatalar (geçici bağlantı, yetki) yutulmaz: "kurulum yok" sanılıp panel ↔ kurulum arasında gidip gelinmez.
    if (isMissingDesignAccessSchema(error)) return { available: false, setup: null };
    console.warn('[setup] read failed', { org: orgId, code: error.code });
    throw new ActionError((_, cevir) => cevir(SITE_ISLEM)('kurulumOkunamadi'), 'setup_read_failed');
  }
  return { available: true, setup: parseOrgSetup(data) };
}

/** İstek başına tekilleştirilmiş okuma (panel düzeni ve sayfa aynı isteği paylaşır) */
export const getOrgSetup = cache(readSetup);

/** Tasarım bölümlerini sitenin YAYINDAKİ yapılandırmasından derler (ofis önizlemesiyle aynı kaynak: site-preview/office.ts) */
export async function compileSetupDesign(db: Db, orgId: string, familyId: string, paletteId?: string | null) {
  const family = findDesignFamily(familyId);
  if (!family) throw new ActionError((_, cevir) => cevir(SITE_ISLEM)('aileGecersiz'));
  // Palet beyaz listeden (findPalette) ve aileye uygun olmalı; verilmezse ailenin kendi paleti
  const chosen = paletteId ?? defaultPaletteFor(family.palette);
  const palette = chosen ? findPalette(chosen) : null;
  if (!palette || !isPaletteAllowedForFamily(palette.id, family.palette)) throw new ActionError((_, cevir) => cevir(SITE_ISLEM)('paletUygunDegil'), 'palette_not_allowed');
  const { data, error } = await db.from('site_configs').select('published').eq('organization_id', orgId).maybeSingle();
  assertNoDbError(error);
  const current = parseSiteConfig(data?.published);
  return { family, palette, sections: compileDesign(family, current, palette.id) };
}

/** Sahip: kalınan adımı ve aday aileyi kaydeder */
export async function saveSetupProgress(db: Db, orgId: string, step: number, familyId: string | null): Promise<string> {
  if (familyId !== null && !findDesignFamily(familyId)) throw new ActionError((_, cevir) => cevir(SITE_ISLEM)('aileGecersiz'));
  const { data, error } = await db.rpc('org_setup_progress', { p_org: orgId, p_step: step, ...(familyId ? { p_family: familyId } : {}) });
  assertNoDbError(error);
  return data as string;
}

/**
 * Sahip: seçimi onaylar. Tasarım sunucuda katalogdan derlenir; veritabanı (org_setup_complete → site_apply_design)
 * aile iznini, bölümleri ve kurulum durumunu tek işlemde doğrular. Tamamlanmış kurulumda 'setup_completed' döner.
 */
export async function completeSetup(db: Db, orgId: string, familyId: string | null, paletteId?: string | null): Promise<number> {
  // Aile zorunlu: izinli aile yoksa kurulum tamamlanmaz ve kilitlenmez (veritabanı da 'family_required' ile reddeder)
  if (!familyId) throw new ActionError((_, cevir) => cevir(SITE_ISLEM)('tasarimSecin'), 'family_required');
  const { family, palette, sections } = await compileSetupDesign(db, orgId, familyId, paletteId);
  // Seçilen paletin ana / vurgu rengi marka rengi olarak da yazılır (tek renk kaynağı: site, panel ve giriş ekranı);
  // veritabanı bunu aynı işlemde organization_settings'e uygular ve site_apply_design'a yalnız tasarım bölümlerini verir
  const payload = { ...sections, brand: { primary_color: palette.tokens.primary, accent_color: palette.tokens.accent } };
  const { data, error } = await db.rpc('org_setup_complete', { p_org: orgId, p_family: family.id, p_sections: payload as unknown as Json });
  assertNoDbError(error);
  return (data as number) ?? 0;
}

/** KARAYS süper yöneticisi: tek seferlik seçimi yeniden açar (denetim kaydı veritabanında) */
export async function reopenSetup(db: Db, orgId: string, reason?: string): Promise<string> {
  const { data, error } = await db.rpc('platform_reopen_org_setup', { p_org: orgId, ...(reason ? { p_reason: reason.slice(0, 200) } : {}) });
  if (error && isMissingDesignAccessSchema(error)) throw new ActionError((_, cevir) => cevir(SITE_ISLEM)('kurulumYok'), 'setup_unavailable');
  assertNoDbError(error);
  return data as string;
}
