'use client';

import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { SearchSelect } from '@/components/ui/search-select';
import type { DistrictPlacesStore } from '@/modules/properties/district-places';
import { neighborhoodOptions, type PlaceRow } from '@/modules/properties/location-search';

export interface LoadedPlaces<T> {
  items: readonly T[];
  loading: boolean;
  failed: boolean;
  retry: () => void;
}

/**
 * Seçili ilçenin mahalle, köy ve semtleri. `initial` sayfayla gelen ilçenin listesidir (yeniden istenmez); başka ilçe
 * seçilince yalnız o ilçe sunucudan istenir. Türkiye geneli liste tarayıcıya gönderilmez.
 */
export function useDistrictPlaces<T extends PlaceRow>(
  store: DistrictPlacesStore<T>,
  districtId: number | null | '' | undefined,
  initial?: { districtId: number | null | undefined; items: readonly T[] },
): LoadedPlaces<T> {
  const id = typeof districtId === 'number' ? districtId : null;
  const state = useSyncExternalStore(
    store.subscribe,
    () => (id === null ? undefined : store.get(id)),
    () => undefined,
  );
  const given = id !== null && initial?.districtId === id && initial.items.length ? initial.items : null;
  const wanted = given ? null : id;
  const retry = useCallback(() => {
    if (wanted !== null) store.request(wanted);
  }, [store, wanted]);
  useEffect(retry, [retry]);
  return {
    items: given ?? state?.items ?? [],
    loading: wanted !== null && (!state || state.status === 'loading'),
    failed: wanted !== null && state?.status === 'error',
    retry,
  };
}

/** Yazarak mahalle seçimi. Yüklenemezse sonsuza dek "Yükleniyor" kalmaz: hata ve yeniden deneme düğmesi görünür. */
export function NeighborhoodSelect({
  places,
  ...props
}: Omit<React.ComponentProps<typeof SearchSelect<number>>, 'options' | 'loading' | 'emptyText'> & { places: LoadedPlaces<PlaceRow> }) {
  const options = useMemo(() => neighborhoodOptions(places.items), [places.items]);
  return (
    <>
      <SearchSelect
        {...props}
        options={options}
        loading={places.loading}
        emptyText={places.failed ? 'Mahalleler yüklenemedi' : 'Bu ilçenin mahalleleri henüz yüklü değil'}
      />
      {places.failed && (
        <p role="alert" className="mt-1.5 text-[13px] font-medium text-danger">
          Mahalleler yüklenemedi.{' '}
          <button type="button" onClick={places.retry} className="font-semibold underline underline-offset-2 pointer-coarse:min-h-11">
            Yeniden dene
          </button>
        </p>
      )}
    </>
  );
}
