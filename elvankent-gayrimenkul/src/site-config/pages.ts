import 'server-only';
import { notFound } from 'next/navigation';
import { getSiteView, type SiteView } from '@/site-config/load';
import type { PageKey, PageSettings } from '@/site-config/schema';
import type { Tenant } from '@/platform/tenant/tenant';

/** Sayfa sitede açık mı (KARAY › Sayfalar'dan gizlenmiş veya özelliği kapalıysa hayır) */
export function isPageAvailable(view: SiteView, key: PageKey): boolean {
  if (key === 'blog' && !view.features.blog) return false;
  if (key === 'degerleme' && !view.features.valuation) return false;
  return view.config.pages[key]?.visible !== false;
}

/** Sayfa bileşenleri için: gizliyse 404 */
export async function guardSitePage(tenant: Tenant, key: PageKey): Promise<PageSettings | undefined> {
  const view = await getSiteView(tenant);
  if (!isPageAvailable(view, key)) notFound();
  return view.config.pages[key];
}

export async function sitePageSettings(tenant: Tenant, key: PageKey): Promise<PageSettings | undefined> {
  return (await getSiteView(tenant)).config.pages[key];
}

export { applyPageSeo } from '@/modules/seo/page-seo';
