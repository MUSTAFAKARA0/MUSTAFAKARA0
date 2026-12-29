/**
 * Haritadaki iğnelerin EKRANDAKİ yerine göre kümelenmesi (saf; harita kitaplığı ve React bilmez). İki iğnenin kutusu
 * çakışıyorsa tek kümede toplanır; sonuçta hiçbir iki küme çakışmaz. Bir sayfada en çok 60 ilan vardır.
 */
export interface PixelPoint {
  id: string;
  x: number;
  y: number;
}

export interface PixelCluster {
  /** Girişteki sırayla */
  ids: string[];
  x: number;
  y: number;
}

export interface PinBox {
  width: number;
  height: number;
}

export function clusterPixels(points: readonly PixelPoint[], box: PinBox): PixelCluster[] {
  const order = new Map(points.map((p, i) => [p.id, i]));
  // Kimlik sırası: giriş sırası (fiyata göre sıralama gibi) grupları değiştirmesin
  let groups: PixelCluster[] = [...points].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).map((p) => ({ ids: [p.id], x: p.x, y: p.y }));
  for (;;) {
    let best: [number, number] | null = null;
    let bestGap = Infinity;
    for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        const dx = Math.abs(groups[i].x - groups[j].x) / box.width;
        const dy = Math.abs(groups[i].y - groups[j].y) / box.height;
        const gap = Math.max(dx, dy);
        if (gap < 1 && gap < bestGap) {
          bestGap = gap;
          best = [i, j];
        }
      }
    }
    if (!best) break;
    const [a, b] = [groups[best[0]], groups[best[1]]];
    const [na, nb] = [a.ids.length, b.ids.length];
    const merged = { ids: [...a.ids, ...b.ids], x: (a.x * na + b.x * nb) / (na + nb), y: (a.y * na + b.y * nb) / (na + nb) };
    groups = groups.map((g, i) => (i === best![0] ? merged : g)).filter((_, i) => i !== best![1]);
  }
  const rank = (id: string) => order.get(id) ?? 0;
  return groups.map((g) => ({ ...g, ids: g.ids.sort((a, b) => rank(a) - rank(b)) })).sort((a, b) => rank(a.ids[0]) - rank(b.ids[0]));
}
