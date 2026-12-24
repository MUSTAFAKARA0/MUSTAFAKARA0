import 'server-only';
import { updateTag } from 'next/cache';
import { cacheTags } from '@/lib/cache-tags';

/**
 * Yayın, geri alma ve site durumu değişince kiracı sitesinin önbelleği yenilenir (yalnızca sunucu işleminden çağrılır).
 * İçerik etiketleri de yenilenir: kapalıyken okunmuş boş liste, site açılınca ziyaretçiye kalmaz.
 */
export function refreshPublicSite(orgId: string) {
  updateTag(cacheTags.tenants);
  updateTag(cacheTags.org(orgId));
  updateTag(cacheTags.properties(orgId));
  updateTag(cacheTags.content(orgId));
  updateTag(cacheTags.redirects(orgId));
}
