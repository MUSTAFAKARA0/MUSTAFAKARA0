'use client';

import { createContext, useContext } from 'react';
import type { AdminMedia } from '@/modules/media/server';
import type { PropertyPatch } from '@/modules/properties/admin';
import type { EditorProperty } from '@/modules/properties/admin-queries';
import type { DistrictNeighborhood } from '@/modules/properties/taxonomy';

export type EditableKey = keyof PropertyPatch & keyof EditorProperty;

export interface EditorTaxonomy {
  cities: { id: number; name: string; latitude: number | null; longitude: number | null }[];
  districts: { id: number; city_id: number; name: string; latitude: number | null; longitude: number | null }[];
  /** Sayfayla gelen ilçenin mahalleleri; öteki ilçeler seçilince istenir */
  neighborhoods: { districtId: number | null; items: DistrictNeighborhood[] };
  propertyTypes: { id: number; category: string; name: string }[];
  features: { id: number; label: string; feature_group: string }[];
}

export interface EditorPerms {
  update: boolean;
  publish: boolean;
  media: boolean;
  delete: boolean;
  pdf: boolean;
  /** Site ayarları (alan adı) yetkisi: adres eksikken kime yönlendirileceğini belirler */
  site: boolean;
  /** Listede olmayan mahalle bildirilebiliyor mu (bildirim tablosu bu ortamda var) */
  reportNeighborhood: boolean;
  /** "Yalnız site ve ilan" kipi: açık adres notu yok, kişisel bilgi uyarısı var */
  siteOnly: boolean;
  /** Ofisin yetki belgesi numarası yazılı mı (yayından önceki eksik listesi) */
  hasLicense: boolean;
}

export interface EditorCtx {
  values: EditorProperty;
  /** Düzenleyici açıldığında kayıtlı olan fiyat (olağan dışı fiyat uyarısı bununla karşılaştırır; adım değişince değişmez) */
  loadedPrice: { price: number | null; currency: EditorProperty['currency']; listingType: EditorProperty['listing_type'] };
  set: <K extends EditableKey>(key: K, value: EditorProperty[K]) => void;
  errors: Record<string, string | undefined>;
  location: { address: string | null; latitude: number | null; longitude: number | null };
  setLocation: (next: Partial<EditorCtx['location']>) => void;
  featureIds: number[];
  setFeatureIds: (ids: number[]) => void;
  media: AdminMedia[];
  setMedia: (media: AdminMedia[]) => void;
  taxonomy: EditorTaxonomy;
  perms: EditorPerms;
  map: { attribution: string; maxZoom: number };
  readOnly: boolean;
}

export const EditorContext = createContext<EditorCtx | null>(null);

export function useEditor(): EditorCtx {
  const ctx = useContext(EditorContext);
  if (!ctx) throw new Error('useEditor must be used inside PropertyEditor');
  return ctx;
}
