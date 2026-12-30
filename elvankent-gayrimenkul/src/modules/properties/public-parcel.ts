import 'server-only';
import { cacheTags } from '@/lib/cache-tags';
import { createServiceClient } from '@/lib/supabase/server';
import { parcelRows, type Parcel } from '@/modules/properties/parcel-rows';

/**
 * Yayındaki ilanın ada / parseli, YALNIZ ilan sayfasının sunucu çizimi için. Tablo ziyaretçiye kapalıdır (property_parcels); sunucu tek
 * ilanı, ofisi ve yayın durumu doğrulanmış olarak okur. Değer ilan verisine (PropertyCard / PropertyDetail) eklenmez: liste, harita,
 * karşılaştırma, sunum ve arama motoru verisi onu hiç taşımaz. Okunamazsa satır çıkmaz.
 */
export async function getPublishedParcel(orgId: string, propertyId: string): Promise<Parcel | null> {
  const db = createServiceClient({ tags: [cacheTags.properties(orgId)], revalidateSeconds: 300 });
  if (!db) return null;
  const { data, error } = await db
    .from('property_parcels')
    .select('block_no, parcel_no, property:properties!property_parcels_property_fkey!inner(id)')
    .eq('property_id', propertyId)
    .eq('organization_id', orgId)
    .eq('property.status', 'published')
    .is('property.deleted_at', null)
    .maybeSingle();
  if (!error) return parcelRows(data);
  if (!['42P01', 'PGRST205'].includes(error.code)) {
    console.warn(JSON.stringify({ event: 'property_parcel_public_read_failed', code: error.code ?? null }));
    return null;
  }
  // Kapalı tablo yok (geçişten önceki şema): değer ilan satırındadır
  const legacy = await db
    .from('properties')
    .select('block_no, parcel_no')
    .eq('id', propertyId)
    .eq('organization_id', orgId)
    .eq('status', 'published')
    .is('deleted_at', null)
    .maybeSingle();
  if (legacy.error) console.warn(JSON.stringify({ event: 'property_parcel_public_read_failed', code: legacy.error.code ?? null }));
  return parcelRows(legacy.data);
}
