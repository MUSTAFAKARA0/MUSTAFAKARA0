import type { SiteConfig } from '@/site-config/schema';
import type { DesignFamily } from '@/site-factory/types';
import { compileManifest, type CompiledManifest } from '@/site-factory/manifest';
import { DEFAULT_SITE_TYPE, findSiteType } from '@/site-factory/site-types';

/**
 * SITE COMPILER — mevcut bir sitenin TASARIMINI değiştirir (Site Builder › Tasarım ailesi):
 *
 *   tasarım ailesi → manifest (sitenin kayıtlı site tipiyle) → compileManifest() → { theme, colors, typography, style, home }
 *     → taslak (site_save_draft) → önizleme → yayın → Site Engine yalnızca manifesti çizer
 *
 * Site tipi değişmez (içerik mimarisi korunur); kaynağı olmayan eski siteler varsayılan tiptedir.
 * Ayrıntılar ve içerik koruma kuralları: manifest.ts › compileManifest.
 */
export type CompiledDesign = CompiledManifest['design'];

export function compileDesign(family: DesignFamily, current: SiteConfig, palette?: string): CompiledDesign {
  // Kayıtlı kaynak katalogda yoksa (eski/elle değiştirilmiş kayıt) varsayılan tip kullanılır
  const siteType = findSiteType(current.style.origin?.siteType ?? '')?.id ?? DEFAULT_SITE_TYPE;
  // Palet verilmezse ailenin paleti; verilirse compileManifest beyaz listeyi (findPalette) doğrular
  return compileManifest({ siteType, designFamily: family.id, ...(palette ? { palette } : {}) }, current).design;
}
