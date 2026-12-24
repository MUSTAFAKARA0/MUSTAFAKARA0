/**
 * "Gerçek ofis" işareti: ofis hakları tablosunda (org_feature_grants) `org.demo` için AÇIKÇA kapalı (enabled = false), süresi
 * dolmamış kayıt. Kayıt yoksa, açıksa, süresi dolduysa ya da okunamadıysa ofis işaretli sayılmaz: demo şeridi görünür kalır.
 */
export interface DemoGrant {
  enabled: boolean;
  expires_at: string | null;
}

export function isMarkedReal(grant: DemoGrant | null | undefined, now: number = Date.now()): boolean {
  if (!grant || grant.enabled !== false) return false;
  return grant.expires_at === null || Date.parse(grant.expires_at) > now;
}

/** <html data-gercek-ofis>: panelde demo şeridi gizlenir (kök düzen ofisi bilmez; panel.css) */
export const REAL_OFFICE_ATTR = 'data-gercek-ofis';
export const REAL_OFFICE_SCRIPT = `document.documentElement.setAttribute('${REAL_OFFICE_ATTR}','')`;
