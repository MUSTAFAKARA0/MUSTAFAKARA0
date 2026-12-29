# listing — ilan sonuçları yüzeyi

Sözleşme: `ListingResultsPatternProps` (`contracts.ts`). Manifest: `style.slots.grid`.
Standart: `components/property/property-grid.tsx` + sayfalama (kilitli). Çizim: `surface.tsx`.
Sözleşmesi hazır (D7.3+): compact, horizontal, featured, map-results (`surfaces.ts`).

`map-results` haritası: ekranda çakışan işaretler kümelenir (`modules/maps/cluster.ts`, saf ve sınanır; kutu her işaretin
ekrandaki yazı genişliğidir, hiçbir iki işaret çakışmaz). Küme yazısı `modules/properties/map-price.ts`: en düşük fiyat yalnız karşılaştırılabiliyorsa yazılır. Kümeye basınca
yakınlaşır; en yakın ölçekte de ayrılmıyorsa liste açılır (Tab, oklar, Esc). Listede üstüne gelinen ilan küme içindeyken de vurgulanır.
Konumu `getMapPoints` verir: yayın noktası, yoksa mahalle / ilçe / il merkezi (docs/LOCATION_DATA.md › Haritada ne görünür).

D7+ (Faz 1): `feature-first` (ilk ilan 2×2, diğerleri standart ızgara; aynı PropertyCard).
