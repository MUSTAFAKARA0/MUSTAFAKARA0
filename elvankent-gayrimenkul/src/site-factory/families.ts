import { CATALOG } from '@/site-factory/catalog';
import type { DesignFamily } from '@/site-factory/types';

export type { DesignFamily } from '@/site-factory/types';

/**
 * SITE FACTORY — KARAY'ın iç tasarım üretim kataloğu.
 *
 * Bir "tasarım ailesi", parçaların (tema karakteri, renk sistemi, hero, header, ilan kartı,
 * footer, hareket dili ve ana sayfa kompozisyonu) önceden düşünülmüş bir birleşimidir. Aile
 * müşteriye gösterilen bir ayar değildir: KARAY süper admini yeni bir site kurarken seçer,
 * derleyici (compile.ts) seçimi sitenin yapılandırmasına (manifest) yazar.
 *
 * Bu katalog MÜŞTERİ SİTESİNİN ÇALIŞMA ZAMANINA GİRMEZ: Site Engine bu modülü içe aktaramaz
 * (ESLint kuralı + tests/unit/boundaries.test.mjs). Yayındaki site yalnızca kendi manifestini
 * okur ("ben hangi aileden geldim" diye karar vermez); yeni bir aile eklemek mevcut hiçbir
 * kiracının sayfasını değiştirmez.
 *
 * Aileler src/site-factory/catalog/<kimlik>/ klasörlerindedir (sözleşme: catalog/index.ts).
 * Yeni aile = yeni klasör (veri). Yeni bir PARÇA (ör. yeni hero düzeni) = Theme Engine'de kimlik +
 * Site Engine'de bileşen/CSS parçası; seçilmeyen sitelere yine hiçbir şey gitmez.
 */
export const DESIGN_FAMILIES: readonly DesignFamily[] = CATALOG;

export function findDesignFamily(id: string): DesignFamily | null {
  return DESIGN_FAMILIES.find((f) => f.id === id) ?? null;
}

const PART_LABELS: Record<string, Record<string, string>> = {
  hero: { overlay: 'Fotoğraf üstü karşılama alanı', centered: 'Ortalı karşılama alanı', split: 'Bölünmüş karşılama alanı', cinematic: 'Sinematik karşılama alanı', editorial: 'Editoryal karşılama alanı', showcase: 'Vitrin karşılama alanı', immersive: 'Kenardan kenara karşılama alanı', blueprint: 'Izgaralı dizin karşılama alanı', 'map-search': 'Arama + bölge karşılama alanı', tabbed: 'Sekmeli arama karşılama alanı', mosaic: 'Mozaik karşılama alanı', poster: 'Afiş karşılama alanı' },
  headerLayout: { classic: 'Klasik üst bölüm', centered: 'Ortalı logo', floating: 'Yüzen üst bölüm', transparent: 'Saydam üst bölüm', structured: 'Izgaralı üst bölüm', 'search-bar': 'Arama çubuklu üst bölüm', utility: 'Şeritli üst bölüm' },
  cardLayout: { standard: 'Standart kart', overlay: 'Görsel üstü kart', editorial: 'Editoryal kart', horizontal: 'Yatay kart', compact: 'Sıkı satır kartı' },
  footerLayout: { classic: 'Sütunlu alt bölüm', contact: 'İletişim öncelikli alt bölüm', minimal: 'Minimal alt bölüm', editorial: 'Editoryal alt bölüm', structured: 'Izgaralı alt bölüm', discovery: 'Keşif odaklı alt bölüm', band: 'Çağrı bantlı alt bölüm' },
  motion: { none: 'Hareketsiz', subtle: 'Ölçülü hareket', expressive: 'Belirgin hareket' },
};

/** D7.3 yüzey desenlerinin kısa adları (style.slots; standart → listelenmez) */
export const SURFACE_PART_LABELS: Record<string, Record<string, string>> = {
  search: { 'map-first': 'Bölge kısayollu arama' },
  grid: { 'gallery-wide': 'Geniş görselli liste', 'ruled-index': 'Numaralı ilan dizini', 'map-results': 'Liste ↔ harita', 'feature-first': 'Büyük ilk ilanlı liste' },
  listingDetail: { immersive: 'Editoryal ilan detayı', 'information-first': 'Künye öncelikli detay', 'map-first': 'Konum öncelikli detay' },
  gallery: { grid: 'Numaralı galeri', carousel: 'Kaydırmalı galeri', fullscreen: 'Tam genişlik galeri' },
  mapList: { 'map-first': 'Bölge bağlamlı harita' },
};

/** Ailenin parçalarının kısa adları (Site Builder kartlarında) */
export function familyParts(f: DesignFamily, resolved: Record<'hero' | 'headerLayout' | 'cardLayout' | 'footerLayout' | 'motion', string>): string[] {
  const surfaces = Object.entries(f.style.slots ?? {}).flatMap(([k, v]) => (typeof v === 'string' && SURFACE_PART_LABELS[k]?.[v] ? [SURFACE_PART_LABELS[k][v]] : []));
  return (['hero', 'headerLayout', 'cardLayout', 'footerLayout', 'motion'] as const).map((k) => PART_LABELS[k][resolved[k]] ?? resolved[k]).concat(surfaces, `${f.home.length} bölüm`);
}
