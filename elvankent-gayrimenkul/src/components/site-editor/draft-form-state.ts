import { sameValue } from '@/lib/same-value';
import { findPalette } from '@/theme-engine/palettes';
import type { ColorsConfig } from '@/theme-engine/settings';

/**
 * Varsayılanla açılabilen taslak formlarının (Menü, Ana Sayfa) durumu. `saved === null`: ofisin özel kaydı yok,
 * form varsayılan düzeni gösterir.
 *
 * - `dirty`: kullanıcı gerçekten bir şey değiştirdi (uyarı, çıkış sorusu, "Vazgeç").
 * - `canSave`: ayrıca özel kayıt yokken varsayılan düzen olduğu gibi kaydedilebilir; böylece ofis bugünkü listeyi kendi
 *   düzeni olarak sabitler. Bu bir seçenektir, kaydedilmemiş değişiklik değildir.
 */
export function draftFormState<T>(current: T, saved: T | null, defaults: T): { dirty: boolean; canSave: boolean } {
  const dirty = !sameValue(current, saved ?? defaults);
  return { dirty, canSave: dirty || saved === null };
}

/**
 * Renk formunun kaydedilen hâli. "Kirli" denetimi de bunu karşılaştırır: ekrandaki geçici alanlar (marka kaynağına
 * dönünce kalan palet, koyu paletin kayıtta türetilen `scheme` değeri) kayıttan sonra formu kirli bırakmaz.
 */
export function colorsToSave(colors: ColorsConfig): ColorsConfig {
  return colors.mode === 'brand' ? { mode: 'brand', scheme: 'light' } : { ...colors, scheme: findPalette(colors.preset)?.scheme ?? 'light' };
}
