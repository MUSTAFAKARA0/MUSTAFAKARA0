import type { Map as LeafletMap, Marker, TileLayer } from 'leaflet';
import { tilesFailing } from '@/modules/maps/tile-health';

type Leaflet = typeof import('leaflet');

export interface BaseMapOptions {
  center: [number, number];
  zoom: number;
  attribution: string;
  maxZoom: number;
  /** Salt görüntü: sürükleme, yakınlaştırma ve klavye kapalı */
  passive?: boolean;
  /** Tekerlek baştan açık (tam ekran); değilse haritaya basılınca açılır, sayfa kaydırması engellenmez */
  wheel?: boolean;
  onTiles: (failing: boolean) => void;
}

export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** İşarete basınca (fare, dokunma, Enter, boşluk). Leaflet Enter'ı yalnız kendi açılır kutusu olan işarette tıklama sayar */
export function onPress(marker: Marker, press: () => void) {
  marker.on('click', press);
  marker.getElement()?.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    press();
  });
}

/** İşaret yazısının ekrandaki genişliği (haritanın o anki yazı tipiyle). `css`: map.css'teki yazı boyu ve ağırlığı */
export function labelMeasure(el: HTMLElement, css: string): (text: string) => number {
  const ctx = document.createElement('canvas').getContext('2d');
  if (ctx) ctx.font = `${css} ${getComputedStyle(el).fontFamily}`;
  return (text) => ctx?.measureText(text).width ?? text.length * 8;
}

/** Bütün haritaların ortak kurulumu: /api/tiles döşemeleri, ölçek, kaynak yazısı, döşeme durumu. Düğmeler React'tedir (map-frame) */
export function createBaseMap(L: Leaflet, el: HTMLElement, o: BaseMapOptions): { map: LeafletMap; tiles: TileLayer } {
  const still = prefersReducedMotion();
  const map = L.map(el, {
    center: o.center,
    zoom: o.zoom,
    maxZoom: o.maxZoom,
    minZoom: 5,
    zoomControl: false,
    scrollWheelZoom: Boolean(o.wheel),
    attributionControl: true,
    zoomAnimation: !still,
    fadeAnimation: !still,
    markerZoomAnimation: !still,
    ...(o.passive ? { dragging: false, touchZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false } : {}),
  });
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  if (!o.passive) L.control.scale({ imperial: false, position: 'bottomleft', maxWidth: 90 }).addTo(map);
  const tiles = L.tileLayer('/api/tiles/{z}/{x}/{y}', { maxZoom: o.maxZoom, minZoom: 5, attribution: o.attribution });
  let loaded = 0;
  let failed = 0;
  const check = (settled: boolean) => {
    const failing = tilesFailing({ loaded, failed, settled });
    if (failing || settled) o.onTiles(failing);
  };
  tiles.on('loading', () => {
    loaded = 0;
    failed = 0;
  });
  tiles.on('tileload', () => void (loaded += 1));
  tiles.on('tileerror', () => {
    failed += 1;
    check(false);
  });
  tiles.on('load', () => check(true));
  tiles.addTo(map);
  if (!o.wheel && !o.passive) map.once('focus click', () => map.scrollWheelZoom.enable());
  // Yeniden denemeyle açılan haritada odak, Leaflet kurulmadan kutuya geçmiştir; ok ve +/− tuşlarını odak olayı açar
  if (document.activeElement === el) el.dispatchEvent(new FocusEvent('focus'));
  return { map, tiles };
}
