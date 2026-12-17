/**
 * P5-3 · Talep Radar boşluk sonucu için sunucu içi kısa ömürlü önbellek (saf modül; birim testinde de yüklenir).
 *
 * Neden: crm_radar_gap her etkin kriteri her yayındaki ilanla KARAYS Match kuralıyla karşılaştırır (en çok ≈ 2 sn). Aynı kullanıcı
 * "Karşılanmamış talep" ile "En çok aranan ilanlar" arasında geçtiğinde ya da sayfayı yenilediğinde hesap tekrarlanmasın; eşzamanlı
 * istekler tek hesabı paylaşsın (aynı vaat).
 *
 * Güvenlik: anahtar kullanıcı + ofis + rol + normalleştirilmiş süzgeçtir; sonuç ASLA başka kullanıcıya verilmez (veritabanı RLS'i
 * kullanıcıya göre sayar). Yalnız başarılı sonuç saklanır; hata saklanmaz (bir sonraki istek yeniden dener). Süre 60 sn, boyut sınırlı
 * (en eski kayıt atılır). Süreç belleğindedir: sunucusuz örnekler arasında paylaşılmaz (yalnız gereksiz tekrarları azaltır).
 */

export const RADAR_GAP_CACHE_TTL_MS = 60_000;
export const RADAR_GAP_CACHE_MAX = 200;

/** Boşlukta kullanılan süzgeç alanları (para birimi boşlukta kullanılmaz; anahtara girmez) */
export interface RadarGapKeyFilters {
  listing_type: string;
  category?: string | null;
  city_id?: number | null;
  district_id?: number | null;
  scope?: string | null;
}

/** Anahtar: sabit sırada, varsayılanlar açık (aynı süzgecin farklı yazımı aynı anahtar) */
export function radarGapCacheKey(userId: string, orgId: string, role: string, f: RadarGapKeyFilters): string {
  return JSON.stringify([
    userId,
    orgId,
    role,
    f.listing_type,
    f.category ?? null,
    f.city_id ?? null,
    f.district_id ?? null,
    f.scope === 'mine' ? 'mine' : 'office',
  ]);
}

type Entry<T> = { expires: number; value: Promise<T> };

/** Süreli, boyut sınırlı, eşzamanlı istekleri birleştiren önbellek. keep(sonuç) false ise sonuç saklanmaz. */
export class TtlPromiseCache<T> {
  private readonly map = new Map<string, Entry<T>>();
  private readonly ttlMs: number;
  private readonly max: number;
  private readonly now: () => number;
  constructor(ttlMs: number, max: number, now: () => number = Date.now) {
    this.ttlMs = ttlMs;
    this.max = max;
    this.now = now;
  }

  get size() {
    return this.map.size;
  }

  async get(key: string, load: () => Promise<T>, keep: (v: T) => boolean): Promise<T> {
    const t = this.now();
    const hit = this.map.get(key);
    if (hit && hit.expires > t) return hit.value;
    if (hit) this.map.delete(key);
    const value = load();
    this.map.set(key, { expires: t + this.ttlMs, value });
    this.evict(t);
    try {
      const v = await value;
      if (!keep(v) && this.map.get(key)?.value === value) this.map.delete(key);
      return v;
    } catch (e) {
      if (this.map.get(key)?.value === value) this.map.delete(key);
      throw e;
    }
  }

  private evict(t: number) {
    for (const [k, e] of this.map) if (e.expires <= t) this.map.delete(k);
    while (this.map.size > this.max) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.map.delete(oldest);
    }
  }
}
