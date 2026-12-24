'use client';

import { useId, useMemo, useState } from 'react';
import { useDistrictNeighborhoods } from '@/components/admin/use-neighborhoods';
import { NeighborhoodSelect } from '@/components/common/neighborhood-select';
import { SearchSelect } from '@/components/ui/search-select';
import { cn } from '@/lib/utils';
import type { DistrictNeighborhood } from '@/modules/properties/taxonomy';

interface Place {
  id: number;
  name: string;
}
interface RegionFieldsProps {
  cities: Place[];
  districts: (Place & { city_id: number })[];
  cityId: number | null;
  districtId: number | null;
}

/**
 * GET süzgeçlerinde il → ilçe. Alt düzey, üstü seçilir seçilmez açılır ("Uygula" beklenmez); seçim gizli alanla (il, ilce)
 * adrese girer. Seçilmemiş üst düzeyin altı adrese hiç yazılmaz.
 */
function useRegion({ cities, districts, cityId, districtId }: RegionFieldsProps) {
  const [city, setCity] = useState(cityId);
  const [district, setDistrict] = useState(districtId);
  const cityOptions = useMemo(() => cities.map((c) => ({ value: c.id, label: c.name })), [cities]);
  const districtOptions = useMemo(() => districts.filter((d) => d.city_id === city).map((d) => ({ value: d.id, label: d.name })), [districts, city]);
  return {
    district,
    cityProps: {
      name: 'il',
      value: city,
      onChange: (v: number | null) => {
        setCity(v);
        setDistrict(null);
      },
      options: cityOptions,
      placeholder: 'Tüm iller',
    },
    districtProps: {
      name: 'ilce',
      value: district,
      onChange: setDistrict,
      options: districtOptions,
      placeholder: city === null ? 'Önce il seçin' : 'Tüm ilçeler',
      disabled: city === null,
    },
  };
}

/** Müşteri listesi süzgeci: il → ilçe → mahalle */
export function CustomerRegionFields({
  neighborhoodId,
  neighborhoods,
  ...props
}: RegionFieldsProps & { neighborhoodId: number | null; /** `districtId` ilçesinin mahalleleri */ neighborhoods: DistrictNeighborhood[] }) {
  const id = useId();
  const { district, cityProps, districtProps } = useRegion(props);
  const [hood, setHood] = useState(neighborhoodId);
  const places = useDistrictNeighborhoods(district, { districtId: props.districtId, items: neighborhoods });
  const changed = (set: (v: number | null) => void) => (v: number | null) => {
    set(v);
    setHood(null);
  };
  return (
    <>
      <SearchSelect id={`${id}-il`} aria-label="İl" className="min-w-0" {...cityProps} onChange={changed(cityProps.onChange)} />
      <SearchSelect id={`${id}-ilce`} aria-label="İlçe" className="min-w-0" {...districtProps} onChange={changed(districtProps.onChange)} />
      <div className="min-w-0">
        <NeighborhoodSelect
          id={`${id}-mahalle`}
          aria-label="Mahalle"
          name="mahalle"
          places={places}
          value={hood}
          onChange={setHood}
          disabled={district === null}
          placeholder={district === null ? 'Önce ilçe seçin' : 'Tüm mahalleler'}
        />
      </div>
    </>
  );
}

// Komşu alanlarla aynı ölçü; telefonda 44 px dokunma alanı ve 16 px yazı (iOS alana dokununca sayfayı büyütmesin)
const compact = 'rounded-lg pl-3 text-base font-semibold text-foreground sm:h-9 sm:text-[13px] pointer-coarse:h-11 pointer-coarse:text-base';

/** Talep Radar süzgeci: il → ilçe */
export function RadarRegionFields({ labelClassName, ...props }: RegionFieldsProps & { labelClassName: string }) {
  const id = useId();
  const { cityProps, districtProps } = useRegion(props);
  return (
    <>
      <div className="min-w-0">
        <label htmlFor={`${id}-il`} className={cn('block', labelClassName)}>
          İl
        </label>
        <SearchSelect id={`${id}-il`} className="mt-1" inputClassName={compact} {...cityProps} />
      </div>
      <div className="min-w-0">
        <label htmlFor={`${id}-ilce`} className={cn('block', labelClassName)}>
          İlçe
        </label>
        <SearchSelect id={`${id}-ilce`} className="mt-1" inputClassName={compact} {...districtProps} />
      </div>
    </>
  );
}
