'use server';

import { z } from 'zod';
import { UnauthenticatedError, runAction, type ActionResult } from '@/platform/actions';
import { getSessionUser, requirePermission } from '@/platform/auth/session';
import { saveMissingNeighborhood, type MissingNeighborhoodInput } from '@/modules/properties/missing-neighborhood';
import { neighborhoodsOfDistrict, type DistrictNeighborhood } from '@/modules/properties/taxonomy';

/** Yönetim paneli: seçilen ilçenin mahalleleri (referans veri, 1 saat önbellekli) */
export async function getDistrictNeighborhoods(districtId: number): Promise<ActionResult<DistrictNeighborhood[]>> {
  return runAction(async () => {
    if (!(await getSessionUser())) throw new UnauthenticatedError();
    return neighborhoodsOfDistrict(z.number().int().positive().parse(districtId));
  });
}

/** İlan formu: listede olmayan mahalleyi bildirir (ortak listeye eklenmez) */
export async function reportMissingNeighborhood(input: MissingNeighborhoodInput): Promise<ActionResult<{ name: string }>> {
  return runAction(async () => saveMissingNeighborhood(await requirePermission('properties.update'), input));
}
