'use client';

import { getDistrictNeighborhoods } from '@/app/actions/locations';
import { useDistrictPlaces, type LoadedPlaces } from '@/components/common/neighborhood-select';
import { createDistrictPlaces } from '@/modules/properties/district-places';
import type { DistrictNeighborhood } from '@/modules/properties/taxonomy';

/** Panelin yükleyicisi: başarısız işlem boş liste değil, hatadır */
export async function loadDistrictNeighborhoods(districtId: number): Promise<DistrictNeighborhood[]> {
  const res = await getDistrictNeighborhoods(districtId);
  if (!res.ok) throw new Error(res.error);
  return res.data;
}

// Sayfa ömrü boyunca ilçe → mahalleler önbelleği (adımlar arası geçişte yeniden istenmez)
const store = createDistrictPlaces(loadDistrictNeighborhoods);

/** Panelde seçili ilçenin mahalleleri; `initial`: sayfayla gelen ilçe */
export function useDistrictNeighborhoods(
  districtId: number | null | '' | undefined,
  initial: { districtId: number | null; items: DistrictNeighborhood[] },
): LoadedPlaces<DistrictNeighborhood> {
  return useDistrictPlaces(store, districtId, initial);
}
