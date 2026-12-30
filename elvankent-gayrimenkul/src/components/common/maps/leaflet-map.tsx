'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { LayerGroup, Map as LeafletMap, Marker, TileLayer } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './map.css';
import { clusterPixels } from '@/modules/maps/cluster';
import { layoutLabels, type Box } from '@/modules/maps/label-layout';
import type { MapListing } from '@/modules/maps/types';
import { createBaseMap, labelMeasure, onPress, prefersReducedMotion } from './base-map';
import { ListingPeek } from './listing-peek';
import { MapDialog } from './map-dialog';
import { MapFrame } from './map-frame';

export interface MapPoint {
  lat: number;
  lng: number;
}

export interface LeafletMapProps {
  center: MapPoint;
  zoom?: number;
  /** 'pin': kesin konum, 'area': yaklaşık bölge dairesi */
  mode: 'pin' | 'area';
  radiusMeters?: number;
  /** Bölgenin adı: dairenin alt kenarında, iğnenin altında */
  label?: string;
  /** Aynı ofisin çevredeki ilanları: soluk fiyat iğneleri ve aç / kapa düğmesi */
  nearby?: readonly MapListing[];
  /** "Büyük haritayı aç" düğmesi: tam ekran başlığı ve altındaki açıklama */
  expand?: { title: string; note?: string };
  /** Yönetim panelinde konum seçimi */
  editable?: boolean;
  /** Seçim yapılmadı: iğne soluk durur */
  ghost?: boolean;
  onChange?: (p: MapPoint) => void;
  /** Değişince harita oraya kayar (nokta değişmez) */
  focusOn?: MapPoint & { zoom: number; key: number };
  /** Salt görüntü (önizleme): düğme ve etkileşim yok */
  passive?: boolean;
  /** Tekerlekle yakınlaştırma baştan açık (tam ekran) */
  wheel?: boolean;
  attribution: string;
  maxZoom?: number;
  className?: string;
  ariaLabel: string;
}

const PIN_HTML =
  '<svg class="km-pin" width="40" height="50" viewBox="0 0 40 50" aria-hidden="true"><path class="km-pin-body" stroke-width="2" d="M20 48.5S36.5 31 36.5 18.5a16.5 16.5 0 1 0-33 0C3.5 31 20 48.5 20 48.5Z"/><path class="km-pin-glyph" d="M20 9.7 11.3 17a.9.9 0 0 0 .6 1.6h1.5v7a1 1 0 0 0 1 1h3.8v-5h3.6v5h3.8a1 1 0 0 0 1-1v-7h1.5a.9.9 0 0 0 .6-1.6Z"/></svg>';
/** Yazının dışında kalan: iç boşluk, çerçeve ve aradaki en az boşluk */
const NEAR_EXTRA = 26;
const NEAR_HEIGHT = 32;
/** Etiket boş yer ararken noktasından en çok bu kadar (px) uzaklaşır; noktasına ince çizgiyle bağlı kalır. Yer yoksa yazısız noktaya döner */
const MAX_SHIFT = 110;
/** Yazısız noktanın basılabilir kutusu */
const DOT = 24;
/** Toplu etiketin noktasından yüksekliği (map.css, .km-lift) */
const LIFT = 8;
/** İlçe ve il merkezi dairesi bu yarıçaptan başlar */
const WIDE_RADIUS = 3500;
const METERS_PER_DEGREE = 111_320;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Leaflet haritası (dinamik yüklenir; ana JS paketini büyütmez). Döşemeler /api/tiles proxy'si üzerinden gelir.
 * Haritadaki her bilginin yazılı karşılığını çağıran sayfa verir; burada yalnız görünüm ve etkileşim vardır.
 */
export default function LeafletMapView(props: LeafletMapProps) {
  const { center, zoom = 15, mode, radiusMeters = 400, label, nearby, expand, editable, ghost, onChange, focusOn, passive, wheel, attribution, maxZoom = 19, className, ariaLabel } = props;
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const tilesRef = useRef<TileLayer | null>(null);
  const dragRef = useRef<Marker | null>(null);
  const leafletRef = useRef<typeof import('leaflet') | null>(null);
  const onChangeRef = useRef(onChange);
  const [ready, setReady] = useState(false);
  const [failing, setFailing] = useState(false);
  const [broken, setBroken] = useState(false);
  const [pending, setPending] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [showNearby, setShowNearby] = useState(true);
  const [peek, setPeek] = useState<readonly MapListing[] | null>(null);
  const [expanded, setExpanded] = useState(false);
  const arrangeRef = useRef<() => void>(() => {});
  const opener = useRef<HTMLElement | null>(null);
  const expander = useRef<HTMLElement | null>(null);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = await import('leaflet').then((m) => m.default, () => null);
      if (!L) {
        if (cancelled) return;
        setBroken(true);
        setPending(false);
        return;
      }
      if (cancelled || !box.current || mapRef.current) return;
      setBroken(false);
      setPending(false);
      const { map, tiles } = createBaseMap(L, box.current, { center: [center.lat, center.lng], zoom, attribution, maxZoom, passive, wheel, onTiles: setFailing });
      leafletRef.current = L;
      mapRef.current = map;
      tilesRef.current = tiles;
      if (editable) {
        map.on('click', (e) => {
          dragRef.current?.setLatLng(e.latlng);
          onChangeRef.current?.({ lat: e.latlng.lat, lng: e.latlng.lng });
        });
      }
      setReady(true);
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      tilesRef.current = null;
      dragRef.current = null;
      setReady(false);
    };
    // Harita yalnızca bir kez kurulur (kitaplık inmediyse yeniden denenince bir daha); sonraki değişiklikler aşağıdaki effect'lerle uygulanır.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  // İşaret ya da daire (mahalle ya da gösterim değişince yeniden çizilir; sürüklenen iğne yerinde kalır)
  useEffect(() => {
    const [L, map] = [leafletRef.current, mapRef.current];
    if (!ready || !L || !map) return;
    if (editable) {
      const icon = L.divIcon({ html: PIN_HTML, className: `km-grab${ghost ? ' km-ghost' : ''}`, iconSize: [44, 54], iconAnchor: [22, 51] });
      const marker = dragRef.current ?? L.marker([center.lat, center.lng], { icon, draggable: true, keyboard: true, title: ariaLabel }).addTo(map);
      if (!dragRef.current) {
        marker.on('dragend', () => {
          const p = marker.getLatLng();
          onChangeRef.current?.({ lat: p.lat, lng: p.lng });
        });
        dragRef.current = marker;
      }
      marker.setIcon(icon).setLatLng([center.lat, center.lng]);
      return;
    }
    const layer = L.layerGroup().addTo(map);
    const still = { interactive: false, keyboard: false } as const;
    if (mode === 'area') L.circle([center.lat, center.lng], { radius: radiusMeters, className: `km-area${radiusMeters >= WIDE_RADIUS ? ' km-area-wide' : ''}`, interactive: false }).addTo(layer);
    // Nokta seçilmemişse salt okunur haritada iğne yok: iğne "kesin konum" demektir
    else if (!ghost) L.marker([center.lat, center.lng], { ...still, zIndexOffset: 1000, icon: L.divIcon({ html: PIN_HTML, className: 'km-pin-icon' }) }).addTo(layer);
    if (label) {
      // Dairenin alt kenarında: üstteki anahtar ve uyarı etiketi örtmez, ortadaki ilanlar da
      const edge = mode === 'area' ? radiusMeters / METERS_PER_DEGREE : 0;
      L.marker([center.lat - edge, center.lng], { ...still, zIndexOffset: 900, icon: L.divIcon({ html: `<span class="km-label${mode === 'pin' ? ' km-label-pin' : ''}">${esc(label)}</span>`, className: 'km-label-icon' }) }).addTo(layer);
    }
    return () => void layer.remove();
  }, [ready, center.lat, center.lng, mode, radiusMeters, label, editable, ghost, ariaLabel]);

  // Dışarıdan gelen merkez değişikliği (ör. yönetim panelinde mahalle seçimi)
  const placed = useRef(`${center.lat},${center.lng},${zoom}`);
  useEffect(() => {
    const map = mapRef.current;
    const key = `${center.lat},${center.lng},${zoom}`;
    if (!map || placed.current === key) return;
    placed.current = key;
    map.setView([center.lat, center.lng], editable ? map.getZoom() : zoom);
  }, [ready, center.lat, center.lng, zoom, editable]);

  const focused = useRef(focusOn?.key);
  useEffect(() => {
    if (!ready || !focusOn || focused.current === focusOn.key) return;
    focused.current = focusOn.key;
    mapRef.current?.setView([focusOn.lat, focusOn.lng], focusOn.zoom, { animate: !prefersReducedMotion() });
  }, [ready, focusOn]);

  const openPeek = useCallback((items: readonly MapListing[], from: HTMLElement | null) => {
    opener.current = from;
    setPeek(items);
  }, []);
  const closePeek = useCallback(() => {
    setPeek(null);
    (opener.current?.isConnected ? opener.current : box.current)?.focus({ preventScroll: true });
  }, []);

  // Çevredeki ilanlar: ekranda çakışanlar tek iğne
  useEffect(() => {
    const [L, map] = [leafletRef.current, mapRef.current];
    if (!ready || !L || !map || !nearby?.length || !showNearby) return;
    const layer: LayerGroup = L.layerGroup().addTo(map);
    const byId = new Map(nearby.map((n) => [n.id, n]));
    const measure = labelMeasure(map.getContainer(), '600 12px');
    const textOf = (ids: readonly string[]) => (ids.length === 1 ? byId.get(ids[0])!.price : `${ids.length} ilan`);
    let drawn: { marker: Marker; el: HTMLElement }[] = [];
    // Etiketler bölge adının, kendi iğnenin ve düğmelerin altında kalmaz: en yakın boş yere kayar, noktasına çizgiyle bağlanır
    const arrange = () => {
      const root = map.getContainer().parentElement;
      if (!root) return;
      for (const { el } of drawn) {
        el.classList.remove('km-near-dot');
        for (const v of ['--km-dx', '--km-dy']) el.style.removeProperty(v);
      }
      const frame = root.getBoundingClientRect();
      const size = map.getSize();
      const shown = drawn.flatMap(({ marker, el }, i) => {
        const p = map.latLngToContainerPoint(marker.getLatLng());
        const inside = p.x >= 0 && p.y >= 0 && p.x <= size.x && p.y <= size.y;
        // Noktası görünümün dışında kalan etiket yarım görünmez; klavyeyle gelince harita ona kayar
        el.classList.toggle('km-near-off', !inside);
        return inside ? [{ id: String(i), el, x: frame.left + p.x, y: frame.top + p.y, rect: el.getBoundingClientRect() }] : [];
      });
      const obstacles: Box[] = [...root.querySelectorAll('.km-label, .km-pin, [data-map-ui], .leaflet-control-scale, .leaflet-control-attribution')].map((e) => e.getBoundingClientRect());
      const labels = layoutLabels(shown, obstacles, frame, MAX_SHIFT);
      const placed = shown.flatMap(({ id, rect }) => {
        const s = labels.get(id);
        return s ? [{ left: rect.left + s.dx, right: rect.right + s.dx, top: rect.top + s.dy, bottom: rect.bottom + s.dy }] : [];
      });
      // Etikete yer yoksa ilan kaybolmaz: en yakın boşluğa basılabilir küçük nokta
      const rest = shown.filter(({ id }) => !labels.get(id)).map(({ id, x, y }) => ({ id, rect: { left: x - DOT / 2, right: x + DOT / 2, top: y - DOT / 2, bottom: y + DOT / 2 } }));
      const dots = layoutLabels(rest, [...obstacles, ...placed], frame, Infinity);
      for (const { id, el } of shown) {
        const label = labels.get(id);
        const { dx, dy } = label ?? dots.get(id) ?? { dx: 0, dy: 0 };
        el.classList.toggle('km-near-dot', !label);
        el.style.setProperty('--km-dx', `${dx}px`);
        el.style.setProperty('--km-dy', `${dy}px`);
        const lead = el.querySelector<HTMLElement>('.km-lead');
        if (!lead) continue;
        const [x, y] = [-dx, (label ? el.offsetHeight / 2 + (el.classList.contains('km-lift') ? LIFT : 0) : 0) - dy];
        lead.hidden = !dx && !dy;
        lead.style.width = `${Math.hypot(x, y)}px`;
        lead.style.rotate = `${Math.atan2(y, x)}rad`;
      }
    };
    const draw = () => {
      layer.clearLayers();
      drawn = [];
      const pixels = nearby.map((n) => ({ id: n.id, ...xy(map.project([n.lat, n.lng], map.getZoom())) }));
      for (const c of clusterPixels(pixels, (ids) => ({ width: measure(textOf(ids)) + NEAR_EXTRA, height: NEAR_HEIGHT }))) {
        const items = c.ids.map((id) => byId.get(id) as MapListing);
        const text = textOf(c.ids);
        const icon = L.divIcon({ className: `km-near-icon${items.length > 1 ? ' km-lift' : ''}`, html: `<i class="km-lead${items.length === 1 && !items[0].approximate ? ' km-lead-exact' : ''}" hidden></i><span class="km-near${items.every((i) => i.approximate) ? ' km-near-approx' : ''}">${esc(text)}</span>` });
        const marker = L.marker(map.unproject([c.x, c.y], map.getZoom()), { icon, keyboard: true, riseOnHover: true, autoPanOnFocus: false }).addTo(layer);
        const el = marker.getElement();
        // Leaflet odaklanan işareti tam kenara getirir (düğmelerin altına); görünüm dışındaki ortalanır
        el?.addEventListener('focus', () => {
          if (el.classList.contains('km-near-off')) map.panTo(marker.getLatLng(), { animate: !prefersReducedMotion() });
        });
        el?.setAttribute('aria-label', items.length === 1 ? `${items[0].title}, ${items[0].priceLabel}${items[0].note ? `, ${items[0].note}` : ''}` : `Öteki ${items.length} ilan`);
        onPress(marker, () => openPeek(items, el ?? null));
        if (el) drawn.push({ marker, el });
      }
    };
    draw();
    arrange();
    arrangeRef.current = arrange;
    map.on('zoomend', draw);
    map.on('moveend resize', arrange);
    return () => {
      map.off('zoomend', draw);
      map.off('moveend resize', arrange);
      arrangeRef.current = () => {};
      layer.remove();
    };
  }, [ready, nearby, showNearby, openPeek]);

  // Uyarı çıkınca ya da bölge adı değişince engeller de değişir
  useEffect(() => arrangeRef.current(), [failing, label, mode, center.lat, center.lng]);

  const animate = () => ({ animate: !prefersReducedMotion() });
  return (
    <>
      <MapFrame
        mapRef={box}
        className={className}
        failing={failing}
        failText={mode === 'area' ? 'Daire yaklaşık alanı gösterir.' : ghost ? '' : 'İşaretin yeri doğrudur.'}
        broken={broken}
        pending={pending}
        onRetry={() => {
          if (!broken) return void tilesRef.current?.redraw();
          setPending(true);
          setAttempt((n) => n + 1);
        }}
        onZoom={passive ? undefined : (d) => mapRef.current?.setZoom(mapRef.current.getZoom() + d, animate())}
        onHome={passive ? undefined : () => mapRef.current?.setView([center.lat, center.lng], zoom, animate())}
        onExpand={
          expand
            ? (from) => {
                expander.current = from;
                setExpanded(true);
              }
            : undefined
        }
        onEscape={peek ? closePeek : undefined}
        toggle={
          nearby?.length
            ? {
                label: `Öteki ilanlar (${nearby.length})`,
                pressed: showNearby,
                onPress: () => {
                  setPeek(null);
                  setShowNearby((v) => !v);
                },
              }
            : undefined
        }
        overlay={peek && <ListingPeek items={peek} onClose={closePeek} />}
      >
        <div ref={box} data-map-canvas="" tabIndex={passive ? undefined : -1} role={passive ? 'img' : 'application'} aria-label={ariaLabel} className="h-full w-full" />
      </MapFrame>
      {expand && (
        <MapDialog open={expanded} onClose={() => setExpanded(false)} onClosed={() => expander.current?.focus()} title={expand.title} note={expand.note}>
          <LeafletMapView {...props} wheel expand={undefined} ariaLabel={`${ariaLabel}, büyük harita`} className="h-full w-full" />
        </MapDialog>
      )}
    </>
  );
}

const xy = (p: { x: number; y: number }) => ({ x: p.x, y: p.y });
