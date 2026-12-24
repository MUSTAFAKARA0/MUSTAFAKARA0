/**
 * İlçeye göre yüklenen yer listelerinin durumu (React'ten bağımsız, sınanabilir): her ilçe bir kez istenir, hata kalıcı
 * "yükleniyor" bırakmaz ve yeniden istenebilir. Kullanan: components/common/neighborhood-select.tsx.
 */
export interface DistrictPlaces<T> {
  status: 'loading' | 'ready' | 'error';
  items: readonly T[];
}

export interface DistrictPlacesStore<T> {
  get(districtId: number): DistrictPlaces<T> | undefined;
  /** Yüklenen ya da yüklenmekte olan ilçe yeniden istenmez; hatalı olan istenir */
  request(districtId: number): void;
  subscribe(listener: () => void): () => void;
}

export function createDistrictPlaces<T>(load: (districtId: number) => Promise<readonly T[]>): DistrictPlacesStore<T> {
  const states = new Map<number, DistrictPlaces<T>>();
  const listeners = new Set<() => void>();
  const put = (id: number, status: DistrictPlaces<T>['status'], items: readonly T[] = []) => {
    states.set(id, { status, items });
    listeners.forEach((l) => l());
  };
  return {
    get: (id) => states.get(id),
    request(id) {
      const status = states.get(id)?.status;
      if (status === 'loading' || status === 'ready') return;
      put(id, 'loading');
      Promise.resolve()
        .then(() => load(id))
        .then(
          (items) => put(id, 'ready', items),
          () => put(id, 'error'),
        );
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
