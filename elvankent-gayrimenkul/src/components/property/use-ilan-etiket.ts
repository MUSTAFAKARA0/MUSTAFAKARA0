import { useMemo } from 'react';
import { useT } from '#i18n';
import { ILAN } from '@/i18n/tr/taksonomi/ilan';
import { KATALOG } from '@/i18n/tr/taksonomi/katalog';
import { floorLabel, type ListingStatus, type ListingType, type LocationPrecision, type PropertyCategory } from '@/modules/properties/constants';
import { featureName, propertyTypeName } from '@/modules/properties/taxonomy-labels';

type EtiketGrubu = 'isitma' | 'otopark' | 'tapu' | 'kullanim' | 'imar' | 'cephe' | 'manzara' | 'ozellikGrubu';

/** İlandaki kod değerlerinin sayfa dilindeki etiketleri (sunucu ve istemci bileşeninde aynı) */
export function useIlanEtiket() {
  const t = useT(ILAN);
  const tKatalog = useT(KATALOG);
  return useMemo(
    () => ({
      tur: (x: ListingType) => t(`tur.${x}`),
      kategori: (x: PropertyCategory) => t(`kategori.${x}`),
      durum: (x: ListingStatus) => t(`durum.${x}`),
      hassasiyet: (x: LocationPrecision) => t(`hassasiyet.${x}`),
      kat: (floor: string | null, toplam?: number | null) => floorLabel(floor, toplam, t),
      /** Listede olmayan (eski) kod olduğu gibi gösterilir */
      kod: (grup: EtiketGrubu, kod: string) => {
        const anahtar = `${grup}.${kod}`;
        return Object.hasOwn(ILAN.tr, anahtar) ? (t as unknown as (k: string) => string)(anahtar) : kod;
      },
      tip: (p: { typeSlug: string; typeName: string }) => propertyTypeName({ slug: p.typeSlug, name: p.typeName }, tKatalog),
      ozellik: (f: { key: string; label: string }) => featureName(f, tKatalog),
    }),
    [t, tKatalog],
  );
}
