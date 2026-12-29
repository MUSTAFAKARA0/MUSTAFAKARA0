# map — harita yüzeyi (Map First altyapısı)

Sözleşme: `MapPatternProps` (`contracts.ts`). Manifest: `style.slots.mapList`.
Standart: `components/common/maps/lazy-map.tsx` (harita arka ucu değişmez). Çizim: `surface.tsx`.
Ortak parçalar `components/common/maps/`: `base-map` (kurulum, döşeme durumu), `map-frame` (düğmeler, uyarı), `leaflet-map` (tek ilan),
`listing-peek` (küçük ilan kartı / listesi), `use-chunk` ve `map-unavailable` (harita kodu inmezse yalnız harita alanı uyarıya döner), `map-dialog` (tam ekran), `ground` (döşeme gelmeyince görünen desenli zemin), `map.css`
(yalnız harita koduyla iner). Haritanın yanındaki yazılı bilgi: `components/property/listing-location.tsx`.
Harita tarayıcı kodu taşıdığı için yeni harita desenleri YALNIZCA istemci yükleyicisinden tembel
yüklenir; Map First seçmeyen site bu kodu indirmez (bundle regresyon testi).
Sözleşmesi hazır (D7.3+): map-first (`surfaces.ts`).
