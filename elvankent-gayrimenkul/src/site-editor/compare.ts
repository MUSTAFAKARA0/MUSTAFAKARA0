import 'server-only';
import { readOrThrow } from '@/lib/supabase/read';
import { isUuid } from '@/lib/utils';
import { ActionError } from '@/platform/actions';
import type { SessionUser } from '@/platform/auth/session';
import type { OrgSettings } from '@/platform/tenant/tenant';
import { currentSnapshot, diffSiteVersions, revisionSnapshot, type SiteDiff, type SiteSnapshot } from '@/site-editor/revision-diff';

/**
 * SÜRÜM KARŞILAŞTIRMA — yalnız okur. Okuma OTURUM istemcisiyledir: ofis ayrımı veritabanındadır; sürümler ayrıca
 * settings.manage ister. ROL DENETİMİ ÇAĞIRAN SAYFADADIR (requirePagePermission('settings.manage') /
 * requireSuperAdminPage); başka bir sayfada kullanılırsa orada da yapılmalıdır. Organizasyonun kaynağı da çağıran
 * sayfadır (ofis: oturum, KARAYS: seçilen site).
 */
export type VersionRef = 'taslak' | 'yayin' | number;

/** Adresteki sürüm değeri; geçersizse null. Yayındaki sürümün numarası "yayin" ile aynı şeydir. */
export function parseVersionRef(value: string | undefined, currentVersion: number): VersionRef | null {
  if (value === 'taslak' || value === 'yayin') return value;
  if (!value || !/^[1-9]\d{0,8}$/.test(value)) return null;
  const version = Number(value);
  return version === currentVersion ? 'yayin' : version;
}

/** İki sürümün farkı; sürümlerden biri bulunamazsa null */
export async function compareSiteVersions(db: SessionUser['supabase'], orgId: string, settings: OrgSettings, before: VersionRef, after: VersionRef): Promise<SiteDiff | null> {
  if (!isUuid(orgId)) throw new ActionError('Geçersiz site.');
  const versions = [before, after].filter((r): r is number => typeof r === 'number');
  const [site, revisions] = await Promise.all([
    versions.length < 2 ? readOrThrow('Site ayarları', db.from('site_configs').select('draft, published').eq('organization_id', orgId).maybeSingle()) : null,
    versions.length > 0 ? readOrThrow('Sürüm içeriği', db.from('site_config_revisions').select('version, config').eq('organization_id', orgId).in('version', versions)) : null,
  ]);
  const snapshot = (ref: VersionRef): SiteSnapshot | null => {
    if (typeof ref !== 'number') return currentSnapshot(ref === 'taslak' ? site?.data?.draft : site?.data?.published, settings);
    const row = revisions?.data?.find((r) => r.version === ref);
    return row ? revisionSnapshot(row.config) : null;
  };
  const [a, b] = [snapshot(before), snapshot(after)];
  return a && b ? diffSiteVersions(a, b) : null;
}
