'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LayerGroup, Map as LeafletMap, Marker, TileLayer } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import '@/components/common/maps/map.css';
import { createBaseMap, labelMeasure, onPress, prefersReducedMotion } from '@/components/common/maps/base-map';
import { ListingPeek } from '@/components/common/maps/listing-peek';
import { MapFrame } from '@/components/common/maps/map-frame';
import type { MapPoint } from '@/components/patterns/contracts';
import { formatListingPrice } from '@/lib/format';
import { clusterPixels } from '@/modules/maps/cluster';
import type { MapListing } from '@/modules/maps/types';
import { DISTRICT_SCALE, placeDisplay, placeLevelOf } from '@/modules/properties/location-display';
import { clusterLabel, shortPrice } from '@/modules/properties/map-price';
import type { PropertyCard } from '@/modules/properties/types';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Yazının dışında kalan: iç boşluk, çerçeve, kümenin gölgesi ve iki işaret arasındaki en az boşluk */
const PIN_EXTRA = 32;
const PIN_HEIGHT = 36;
/** Bu ölçekte de yazıları ayrılmayan ilanlar (aynı nokta ya da birkaç bina ara) için yakınlaşmak yerine liste açılır */
const CLOSEST_ZOOM = 17;

interface Drawn {
  marker: Marker;
  ids: string[];
}

/**
 * Map First sonuç haritası (Leaflet; döşemeler mevcut /api/tiles proxy'sinden — harita arka ucu
 * değişmez). Her konumlu ilan bir fiyat işaretidir; ekranda çakışanlar tek kümede toplanır ("3 ilan · 4,2 M ₺'den").
 * Kesin olmayan konumlar kesikli işaret ve yaklaşık bölge dairesiyle gösterilir. Liste ile çift yönlü vurgu: active ↔ onSelect.
 */
export default function ResultsMap({
  items,
  points,
  active,
  onSelect,
  attribution,
  maxZoom,
}: {
  items: PropertyCard[];
  points: MapPoint[];
  active: string | null;
  onSelect: (id: string | null) => void;
  attribution: string;
  maxZoom: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const tilesRef = useRef<TileLayer | null>(null);
  const homeRef = useRef<() => void>(() => {});
  const drawn = useRef<Drawn[]>([]);
  const activeRef = useRef(active);
  const selectRef = useRef(onSelect);
  const opener = useRef<HTMLElement | null>(null);
  const [failing, setFailing] = useState(false);
  const [broken, setBroken] = useState(false);
  const [pending, setPending] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [peek, setPeek] = useState<readonly MapListing[] | null>(null);

  const listings = useMemo(() => {
    const byId = new Map(items.map((p) => [p.id, p]));
    return points.flatMap((pt) => {
      const card = byId.get(pt.id);
      if (!card) return [];
      const place = placeDisplay(placeLevelOf(pt));
      const listing: MapListing = {
        id: card.id,
        href: `/ilan/${card.slug}`,
        title: card.title,
        lat: pt.lat,
        lng: pt.lng,
        price: shortPrice(card),
        priceLabel: formatListingPrice(card.price, card.currency, card.listingType),
        approximate: place.mode === 'area',
        note: place.mode === 'area' ? place.badge : null,
        cover: card.cover,
      };
      return [{ card, listing, place }];
    });
  }, [items, points]);

  const highlight = useCallback(() => {
    for (const { marker, ids } of drawn.current) {
      const on = activeRef.current !== null && ids.includes(activeRef.current);
      const el = marker.getElement()?.firstElementChild;
      el?.classList.toggle(ids.length > 1 ? 'km-cluster-active' : 'kp-pin-active', on);
      marker.setZIndexOffset(on ? 1000 : ids.length > 1 ? 500 : 0);
    }
  }, []);
  useEffect(() => {
    selectRef.current = onSelect;
  }, [onSelect]);

  const closePeek = useCallback(() => {
    setPeek(null);
    selectRef.current(null);
    (opener.current?.isConnected ? opener.current : box.current)?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    let cancelled = false;
    let layer: LayerGroup | null = null;
    let detach = () => {};
    (async () => {
      const L = await import('leaflet').then((m) => m.default, () => null);
      if (!L) {
        if (cancelled) return;
        setBroken(true);
        setPending(false);
        return;
      }
      if (cancelled || !box.current) return;
      setBroken(false);
      setPending(false);
      if (!mapRef.current) {
        const base = createBaseMap(L, box.current, { center: [39, 35], zoom: 5, attribution, maxZoom, onTiles: setFailing });
        mapRef.current = base.map;
        tilesRef.current = base.tiles;
      }
      const map = mapRef.current;
      layer = L.layerGroup().addTo(map);
      const pins = L.layerGroup().addTo(layer);
      const byId = new Map(listings.map((x) => [x.listing.id, x]));
      const circles = new Set<string>();
      for (const { listing, place } of listings) {
        // Aynı merkezdeki ilanların dairesi bir kez çizilir (üst üste binince koyulaşmasın)
        const key = `${listing.lat},${listing.lng},${place.radiusMeters}`;
        if (place.mode !== 'area' || circles.has(key)) continue;
        circles.add(key);
        L.circle([listing.lat, listing.lng], { radius: place.radiusMeters, interactive: false, className: `km-area km-area-soft${place.radiusMeters >= DISTRICT_SCALE.radiusMeters ? ' km-area-wide' : ''}` }).addTo(layer);
      }
      const measure = labelMeasure(box.current, '600 12.5px');
      const labelOf = (ids: readonly string[]) => (ids.length > 1 ? clusterLabel(ids.map((id) => byId.get(id)!.card)) : byId.get(ids[0])!.listing.price);
      const groupsAt = (list: typeof listings, zoom: number) =>
        clusterPixels(
          list.map(({ listing }) => {
            const { x, y } = map.project([listing.lat, listing.lng], zoom);
            return { id: listing.id, x, y };
          }),
          (ids) => ({ width: measure(labelOf(ids)) + PIN_EXTRA, height: PIN_HEIGHT }),
        );
      const open = (list: typeof listings, el: HTMLElement | null) => {
        opener.current = el;
        setPeek(list.map((x) => x.listing));
        const first = list[0].listing.id;
        selectRef.current(first);
        document.getElementById(`sonuc-${first}`)?.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      };
      const draw = () => {
        const focused = Boolean(document.activeElement && pins.getLayers().some((m) => (m as Marker).getElement() === document.activeElement));
        pins.clearLayers();
        const zoom = map.getZoom();
        drawn.current = groupsAt(listings, zoom).map((group) => {
          const list = group.ids.map((id) => byId.get(id) as (typeof listings)[number]);
          const approximate = list.every((x) => x.listing.approximate);
          const label = labelOf(group.ids);
          const icon = L.divIcon({
            className: `km-price-icon${list.length > 1 ? ' km-lift' : ''}`,
            html: list.length > 1 ? `<span class="km-price km-cluster">${esc(label)}</span>` : `<span class="km-price kp-pin${approximate ? ' kp-pin-approx' : ''}">${esc(label)}</span>`,
          });
          const marker = L.marker(map.unproject([group.x, group.y], zoom), { icon, keyboard: true, riseOnHover: true }).addTo(pins);
          const el = marker.getElement() ?? null;
          el?.setAttribute('aria-label', list.length > 1 ? label : `${list[0].listing.title}, ${list[0].listing.priceLabel}${list[0].listing.note ? `, ${list[0].listing.note}` : ''}`);
          onPress(marker, () => {
            if (list.length > 1 && groupsAt(list, CLOSEST_ZOOM).length > 1) {
              setPeek(null);
              const bounds = L.latLngBounds(list.map((x) => [x.listing.lat, x.listing.lng]));
              const next = Math.min(CLOSEST_ZOOM, Math.max(zoom + 1, map.getBoundsZoom(bounds, false, L.point(80, 80))));
              map.setView(bounds.getCenter(), next, { animate: !prefersReducedMotion() });
            } else {
              open(list, el);
              // Açılan liste işaretin üstünü örtmesin (alçak haritada olabildiğince)
              const { x, y } = map.getSize();
              const side = Math.min(90, x / 4);
              map.panInside(marker.getLatLng(), { paddingTopLeft: [side, 60], paddingBottomRight: [side, Math.max(60, Math.min(350, y - 70))], animate: !prefersReducedMotion() });
            }
          });
          return { marker, ids: group.ids };
        });
        highlight();
        // Odaktaki küme yakınlaşınca yok olur; klavye kullanıcısı haritada kalsın
        if (focused) box.current?.focus({ preventScroll: true });
      };
      // Kenarda kesilen uzun küme yazısı: karşı kenarda yer varsa harita o kadar kaydırılır (ölçek değişmez)
      const nudge = () => {
        const frame = box.current?.getBoundingClientRect();
        const rects = drawn.current.flatMap(({ marker }) => marker.getElement()?.getBoundingClientRect() ?? []);
        if (!frame || !rects.length) return;
        const left = Math.min(...rects.map((x) => x.left)) - frame.left - 8;
        const right = frame.right - 8 - Math.max(...rects.map((x) => x.right));
        const shift = left < 0 ? Math.max(left, -Math.max(right, 0)) : right < 0 ? Math.min(-right, left) : 0;
        if (shift) map.panBy([shift, 0], { animate: false });
      };
      homeRef.current = () => {
        const move = { animate: false };
        const bounds = L.latLngBounds(listings.map((x) => [x.listing.lat, x.listing.lng]));
        // Tek nokta (ya da hepsi aynı merkezde) ise o yerin kendi ölçeği: ilçe merkezinde sokak ölçeğine inilmez
        if (circles.size + listings.filter((x) => x.place.mode === 'pin').length === 1) map.setView(bounds.getCenter(), listings[0].place.zoom, move);
        else if (listings.length) map.fitBounds(bounds, { padding: [Math.min(88, map.getSize().x / 7.5), 52], maxZoom: 16, ...move });
        nudge();
      };
      map.invalidateSize();
      map.on('zoomend', draw);
      draw();
      homeRef.current();
      detach = () => map.off('zoomend', draw);
    })();
    return () => {
      cancelled = true;
      detach();
      layer?.remove();
      drawn.current = [];
      setPeek(null);
    };
  }, [listings, attribution, maxZoom, highlight, attempt]);

  useEffect(
    () => () => {
      mapRef.current?.remove();
      mapRef.current = null;
    },
    [],
  );

  // Liste → harita vurgusu (küme içindeyken de)
  useEffect(() => {
    activeRef.current = active;
    highlight();
  }, [active, highlight]);

  return (
    <MapFrame
      mapRef={box}
      className="h-full w-full"
      failing={failing}
      failText="İlan işaretleri yine de gösteriliyor."
      broken={broken}
      pending={pending}
      onRetry={() => {
        if (!broken) return void tilesRef.current?.redraw();
        setPending(true);
        setAttempt((n) => n + 1);
      }}
      onZoom={(d) => mapRef.current?.setZoom(mapRef.current.getZoom() + d, { animate: !prefersReducedMotion() })}
      onHome={listings.length ? () => homeRef.current() : undefined}
      homeLabel="Bütün ilanları göster"
      onEscape={peek ? closePeek : undefined}
      overlay={peek && <ListingPeek items={peek} onClose={closePeek} onActive={onSelect} />}
    >
      <div ref={box} data-map-canvas="" tabIndex={-1} role="application" aria-label="İlanların haritası" className="h-full w-full" />
    </MapFrame>
  );
}
