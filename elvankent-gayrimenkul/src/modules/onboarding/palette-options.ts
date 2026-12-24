import { PALETTES, findPalette, type PalettePreset } from '@/theme-engine/palettes';

/**
 * Kurulum sihirbazının palet adımı: seçilen aileye uygun paletler. Kural (sunucu ve istemci AYNI):
 *   • yalnız theme-engine/palettes beyaz listesindeki paletler (findPalette)
 *   • ailenin kendi paleti ile aynı görünüm düzeni (açık ↔ koyu): açık bir ailede koyu palet, koyu bir ailede açık palet
 *     çıkmaz (aile yüzeyleri bu düzene göre tasarlanmıştır; koyu görünüm kapalı sitede koyu palet açığa düşerdi)
 *   • ailenin kendi paleti her zaman ilk sırada ve varsayılan
 * Her palette metin / zemin çiftleri WCAG AA'dır (theme-engine/tokens.ts doğrular).
 */
export interface PaletteOption {
  id: string;
  name: string;
  scheme: 'light' | 'dark';
  /** [ana, ikincil, vurgu, zemin] */
  swatch: [string, string, string, string];
  primary: string;
  accent: string;
  /** Ailenin kendi paleti */
  isFamilyDefault: boolean;
}

function toOption(p: PalettePreset, familyDefault: string): PaletteOption {
  const t = p.tokens;
  return { id: p.id, name: p.name, scheme: p.scheme, swatch: [t.primary, t.secondary, t.accent, t.background], primary: t.primary, accent: t.accent, isFamilyDefault: p.id === familyDefault };
}

/** Aileye uygun paletler (ailenin paleti ilk). Aile paleti bilinmiyorsa boş liste. `adlar`: ekranın dilindeki adlar (yoksa kaynaktaki). */
export function paletteOptionsFor(familyPaletteId: string | null | undefined, adlar?: Record<string, string>): PaletteOption[] {
  const base = findPalette(familyPaletteId);
  if (!base) return [];
  const rest = PALETTES.filter((p) => p.id !== base.id && p.scheme === base.scheme);
  return [base, ...rest].map((p) => toOption(adlar?.[p.id] ? { ...p, name: adlar[p.id] } : p, base.id));
}

/** Seçilen palet bu aile için geçerli mi (sunucu doğrulaması) */
export function isPaletteAllowedForFamily(paletteId: string, familyPaletteId: string | null | undefined): boolean {
  return paletteOptionsFor(familyPaletteId).some((p) => p.id === paletteId);
}

/** Palet seçilmezse ailenin kendi paleti */
export function defaultPaletteFor(familyPaletteId: string | null | undefined): string | null {
  return findPalette(familyPaletteId)?.id ?? null;
}
