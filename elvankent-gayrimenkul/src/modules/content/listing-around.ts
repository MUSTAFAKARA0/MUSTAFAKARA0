import 'server-only';
import { getRegionPages } from '@/modules/content/queries';
import { getListingSurroundings, type ListingSurroundings } from '@/modules/properties/surroundings';
import type { PropertyDetail } from '@/modules/properties/types';

/** İlan sayfasının konum künyesi: çevredeki ilanlar ve varsa ofisin o mahalle, yoksa o ilçe için yazdığı bölge sayfası */
export async function getListingAround(orgId: string, p: PropertyDetail): Promise<ListingSurroundings & { regionPage: { href: string; name: string } | null }> {
  const [around, pages] = await Promise.all([getListingSurroundings(orgId, p), getRegionPages(orgId).catch(() => [])]);
  const page =
    pages.find((r) => r.neighborhoodId !== null && r.neighborhoodId === p.neighborhoodId) ??
    pages.find((r) => r.neighborhoodId === null && r.districtId !== null && r.districtId === p.districtId);
  return { ...around, regionPage: page ? { href: `/bolgeler/${page.slug}`, name: page.name } : null };
}
