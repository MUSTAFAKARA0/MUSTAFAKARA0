import type { DB } from '@/lib/supabase/server';
import type { Tables } from '@/types/supabase';

export interface ListingParts {
  featureIds: number[];
  location: Pick<Tables<'property_locations'>, 'address' | 'latitude' | 'longitude' | 'precision'> | null;
}

/** Kopyalanacak ilanın ayrı tablolardaki bilgileri. Kopya oluşturulmadan ÖNCE okunur: okunamazsa eksik kopya hiç oluşmaz */
export async function readListingParts(db: DB, propertyId: string): Promise<ListingParts> {
  const [features, location] = await Promise.all([
    db.from('property_features').select('feature_id').eq('property_id', propertyId),
    db.from('property_locations').select('address, latitude, longitude, precision').eq('property_id', propertyId).maybeSingle(),
  ]);
  const error = features.error ?? location.error;
  if (error) throw error;
  return { featureIds: (features.data ?? []).map((f) => f.feature_id), location: location.data };
}

/** Bilgileri yeni ilana yazar; yazılamayanların adını döndürür (kopya durur, kullanıcı neyi tamamlayacağını bilir) */
export async function writeListingParts(db: DB, orgId: string, propertyId: string, parts: ListingParts): Promise<string[]> {
  const missing: string[] = [];
  if (parts.featureIds.length) {
    const { error } = await db.from('property_features').insert(parts.featureIds.map((feature_id) => ({ property_id: propertyId, feature_id, organization_id: orgId })));
    if (error) {
      console.error('[ilan] kopyaya özellikler aktarılamadı', { code: error.code });
      missing.push('özellikler');
    }
  }
  if (parts.location) {
    const { error } = await db.from('property_locations').insert({ ...parts.location, property_id: propertyId, organization_id: orgId });
    if (error) {
      console.error('[ilan] kopyaya konum aktarılamadı', { code: error.code });
      missing.push('konum');
    }
  }
  return missing;
}
