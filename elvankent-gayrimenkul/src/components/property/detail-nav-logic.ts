import { trCevirici, type T } from '@/i18n/cekirdek';
import { ILAN_DETAY } from '@/i18n/tr/site/ilan-detay';

/** İlan detayı bölüm gezintisi: yalnızca sayfada gerçekten bulunan bölümler listelenir (saf; test edilebilir). */
export interface DetailSectionNavItem {
  id: string;
  label: string;
}

export interface DetailSectionPresence {
  description: boolean;
  features: boolean;
  map: boolean;
  similar: boolean;
}

/** Gezinti en az bu kadar bölüm varsa gösterilir */
export const MIN_NAV_ITEMS = 3;

export function buildDetailSections(p: DetailSectionPresence, t: T<typeof ILAN_DETAY.tr> = trCevirici(ILAN_DETAY)): DetailSectionNavItem[] {
  const items: DetailSectionNavItem[] = [{ id: 'ozet', label: t('bolum.ozet') }];
  if (p.description) items.push({ id: 'aciklama', label: t('bolum.aciklama') });
  items.push({ id: 'ozellikler', label: t('bolum.ozellikler') });
  if (p.features) items.push({ id: 'olanaklar', label: t('bolum.olanaklar') });
  if (p.map) items.push({ id: 'konum', label: t('bolum.konum') });
  if (p.similar) items.push({ id: 'benzer', label: t('bolum.benzer') });
  return items;
}
