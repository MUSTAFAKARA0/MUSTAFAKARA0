/** Harita görüntüsü gelmiyor mu? Tek tük eksik döşeme uyarı değildir; çoğu gelmiyorsa ziyaretçiye söylenir (saf). */
export function tilesFailing(t: { loaded: number; failed: number; /** Beklenen döşemelerin hepsi sonuçlandı */ settled: boolean }): boolean {
  return t.failed > t.loaded && (t.settled || t.failed >= 4);
}
