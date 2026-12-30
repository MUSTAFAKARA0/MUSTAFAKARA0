import 'server-only';
import { cacheTags } from '@/lib/cache-tags';
import { isSupabaseConfigured } from '@/lib/env';
import { formatListingPrice } from '@/lib/format';
import { one, toNumber } from '@/lib/utils';
import type { MapListing } from '@/modules/maps/types';
import { listingPlace, placeDisplay } from '@/modules/properties/location-display';
import { shortPrice } from '@/modules/properties/map-price';
import { getRegionCounts, MEDIA_FIELDS } from '@/modules/properties/queries';
import type { PropertyDetail, PropertyImage } from '@/modules/properties/types';
import { siteReader } from '@/site-config/site-reader';

/** İlan sayfasındaki haritada en çok bu kadar öteki ilan */
export const NEARBY_LIMIT = 12;

export interface ListingSurroundings {
  /** Aynı ofisin aynı ilçedeki öteki yayındaki ilanları (yalnız yayın noktası olanlar) */
  nearby: MapListing[];
  /** Ofisin bu ilçedeki yayındaki bütün ilanları (bu ilan yayındaysa o da sayılır) */
  districtCount: number;
}

/** İlanın çevresi. Yalnız yayın noktası (public_*) okunur; okunamazsa boş döner, ilan sayfası bundan düşmez */
export async function getListingSurroundings(orgId: string, p: Pick<PropertyDetail, 'id' | 'districtId' | 'citySlug' | 'districtSlug'>): Promise<ListingSurroundings> {
  if (!isSupabaseConfigured() || p.districtId === null) return { nearby: [], districtCount: 0 };
  const { db } = await siteReader(orgId, [cacheTags.properties(orgId)], 300);
  const [{ data, error }, counts] = await Promise.all([
    db
      .from('properties')
      .select(
        `id, slug, title, price, currency, listing_type, public_latitude, public_longitude, location_precision, neighborhood:neighborhoods(latitude, longitude), cover:media_assets!media_assets_property_id_fkey(${MEDIA_FIELDS})`,
      )
      .eq('organization_id', orgId)
      .eq('district_id', p.districtId)
      .eq('status', 'published')
      .is('deleted_at', null)
      .neq('id', p.id)
      .not('public_latitude', 'is', null)
      .not('public_longitude', 'is', null)
      .eq('cover.is_cover', true)
      .eq('cover.status', 'ready')
      .order('published_at', { ascending: false, nullsFirst: false })
      .order('id')
      .limit(NEARBY_LIMIT),
    // Yan bilgi: okunamazsa ilan sayfası onsuz açılır
    getRegionCounts(orgId).catch(() => []),
  ]);
  if (error) console.error('[ilan] çevredeki ilanlar okunamadı', error.code);
  return {
    nearby: (data ?? []).flatMap((r) => {
      const place = listingPlace({ latitude: r.public_latitude, longitude: r.public_longitude, precision: r.location_precision, neighborhood: one(r.neighborhood) });
      if (!place) return [];
      const price = toNumber(r.price);
      const exact = place.level === 'exact';
      return [
        {
          id: r.id,
          href: `/ilan/${r.slug}`,
          title: r.title,
          lat: place.lat,
          lng: place.lng,
          price: shortPrice({ price, currency: r.currency }),
          priceLabel: formatListingPrice(price, r.currency, r.listing_type),
          approximate: !exact,
          note: exact ? null : placeDisplay(place.level).badge,
          cover: ((r.cover ?? []) as unknown as PropertyImage[])[0] ?? null,
        },
      ];
    }),
    districtCount: counts.filter((c) => c.citySlug === p.citySlug && c.districtSlug === p.districtSlug).reduce((sum, c) => sum + c.count, 0),
  };
}
