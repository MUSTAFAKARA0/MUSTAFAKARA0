import { CERCEVE } from '@/i18n/tr/site/cerceve';

/**
 * P1-C: ziyaretçi sitesinin abonelik durumu (public_site_state). Saf modül (sunucu bağımlılığı yok; birim testli).
 *   'open'       tam hak
 *   'restricted' herkese açık talep / randevu formları kapalı, site açık
 *   'suspended'  ziyaretçi sitesi askıda (bakım sayfası)
 * Politika bayrağı kapalıyken ya da fonksiyon yokken (L uygulanmamış) her zaman 'open'.
 */
export type SiteState = 'open' | 'restricted' | 'suspended';

/** Abonelik askısında ziyaretçiye gösterilen metin (abonelik ayrıntısı söylenmez). İngilizce sitede bakım sayfası çevirisini gösterir */
export const SUSPENDED_SITE_MESSAGE: string = CERCEVE.tr.askidaAciklama;

/** public_site_state yanıtını güvenle çözer; hata (fonksiyon yok) ya da bilinmeyen değer 'open' */
export function resolveSiteState(res: { data: unknown; error: { code?: string } | null }): SiteState {
  if (res.error) return 'open';
  return res.data === 'restricted' || res.data === 'suspended' ? res.data : 'open';
}
