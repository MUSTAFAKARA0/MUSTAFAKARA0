import { trCevirici, type T } from '@/i18n/cekirdek';
import { BOS_DURUM } from '@/i18n/tr/site/bos-durum';

/**
 * Bağlama duyarlı boş durum metinleri (saf veri; test edilebilir). Metinler dürüsttür:
 * yanıt süresi, geri arama veya bildirim vaadi içermez.
 */
export type EmptyVariant = 'filtered' | 'no-listings' | 'no-photos' | 'favorites' | 'no-region-listings';

export interface EmptyCopy {
  title: string;
  description: string;
}

type BosT = T<typeof BOS_DURUM.tr>;

export const emptyCopy = (variant: EmptyVariant, t: BosT): EmptyCopy => ({ title: t(`baslik.${variant}`), description: t(`aciklama.${variant}`) });

const TR = trCevirici(BOS_DURUM);
/** Türkçesi; başka dilde bileşen `emptyCopy(variant, t)` çağırır */
export const EMPTY_COPY: Record<EmptyVariant, EmptyCopy> = {
  filtered: emptyCopy('filtered', TR),
  'no-listings': emptyCopy('no-listings', TR),
  'no-photos': emptyCopy('no-photos', TR),
  favorites: emptyCopy('favorites', TR),
  'no-region-listings': emptyCopy('no-region-listings', TR),
};

/** Boş sonuçta etkin filtrelere göre en fazla üç somut öneri */
export interface SuggestionInput {
  minPrice?: number;
  maxPrice?: number;
  rooms?: readonly string[];
  district?: string;
  neighborhood?: string;
  q?: string;
  /** Özellik bayrakları (krediye uygun, eşyalı vb.) açık mı */
  flagCount?: number;
  minM2?: number;
  maxM2?: number;
}

export function emptySuggestions(q: SuggestionInput, t: BosT = TR): string[] {
  const out: string[] = [];
  if (q.q) out.push(t('oneriKelime'));
  if (q.minPrice || q.maxPrice) out.push(t('oneriFiyat'));
  if (q.rooms?.length) out.push(t('oneriOda'));
  if (q.neighborhood) out.push(t('oneriMahalle'));
  else if (q.district) out.push(t('oneriIlce'));
  if (q.minM2 || q.maxM2) out.push(t('oneriM2'));
  if ((q.flagCount ?? 0) > 0) out.push(t('oneriOzellik'));
  return out.slice(0, 3);
}
