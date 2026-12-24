/**
 * İl / ilçe / mahalle seçicilerinin saf kuralları: ad arama, seçenek etiketi, uzak işaret uyarısı.
 * Panel, ofis sitesi ve Excel aktarma aynı kuralı kullanır; sunucuya özel kod içermez.
 */
import { slugify } from '@/lib/slug';

export type NeighborhoodKind = 'mahalle' | 'koy' | 'semt';

export interface SearchOption<V extends string | number = string | number> {
  value: V;
  label: string;
  /** Aynı başlık altında toplanır; başlıksızlar üstte */
  group?: string;
  /** Aranacak ad (verilmezse label) */
  search?: string;
  /** Köy kaydı: "… Mahallesi" yazan köye bağlanmaz */
  kind?: 'koy';
}

export interface PlaceRow {
  id: number;
  name: string;
  kind?: NeighborhoodKind;
  /** Bu resmî mahalleye bağlı semt adları */
  aliases?: readonly { name: string }[];
}

export const SEMT_GROUP = 'Semtler';

const KIND_SUFFIX = /-(?:mah|mahalle|mahallesi|koy|koyu)$/;
/** Ek yazılırken ("istasyon m", "istasyon mahal") liste boşalmasın */
const PARTIAL_SUFFIX = /-(?:m|ma|maha|mahal|mahall|mahalles|k|ko)$/;
const compact = (slug: string) => slug.replaceAll('-', '');

/** Adın karşılaştırma biçimi: Türkçe harf, noktalama ve sondaki "Mah." / "Köyü" farkı kalkar ("İstasyon Mah." → "istasyon") */
export function placeKey(name: string): string {
  return slugify(name).replace(KIND_SUFFIX, '');
}

/** Küçük olan önce gelir: tam ad, baştan, kelime başından; eşitlikte yazıldığı gibi eşleşen, eki atılarak eşleşenden önce */
function matchRank(name: string, queries: readonly string[]): number | null {
  const full = slugify(name);
  const key = full.replace(KIND_SUFFIX, '');
  const forms = [compact(full), compact(key)];
  const words = key.split('-');
  const tails = words.slice(1).map((_, i) => words.slice(i + 1).join(''));
  const ranks = queries.flatMap((q, i) => {
    if (forms.includes(q)) return [i];
    if (forms.some((f) => f.startsWith(q))) return [2 + i];
    return tails.some((t) => t.startsWith(q)) ? [4 + i] : [];
  });
  return ranks.length ? Math.min(...ranks) : null;
}

/**
 * Seçenekleri süzer: önce tam ad, sonra baştan, sonra kelime başından eşleşenler; eşitlikte gelen sıra korunur.
 * Gruplar karışmaz (ilk göründükleri sırayla art arda, başlıksızlar üstte). Boş sorgu bütün listeyi döndürür.
 */
export function filterOptions<O extends SearchOption>(options: readonly O[], q: string): O[] {
  const slug = slugify(q);
  // Yalnız noktalama yazıldıysa ("?") eşleşme yoktur
  if (!slug && q.trim()) return [];
  const groups = [...new Set([undefined, ...options.map((o) => o.group)])];
  const run = (queries: string[]) =>
    options
      .map((option) => ({ option, group: groups.indexOf(option.group), rank: slug ? matchRank(option.search ?? option.label, queries) : 0 }))
      .filter((x) => x.rank !== null)
      .sort((a, b) => a.group - b.group || a.rank! - b.rank!)
      .map((x) => x.option);
  // "yeni mahalle" hem Yeni Mahalle'yi hem Yeni'yi bulur
  const found = run([compact(slug), compact(slug.replace(KIND_SUFFIX, ''))]);
  return found.length ? found : run([compact(slug.replace(PARTIAL_SUFFIX, ''))]);
}

/**
 * Yazılan adın karşılayabileceği bütün kayıtlar. Aynı ilçede aynı adlı yerler "Ad (belediye)" ve köy olarak ayrı kayıtlardır:
 * yalın ad hepsini getirir (belirsiz), "… Mahallesi" yazılınca köy elenir, "… Köyü" yazılınca varsa köy seçilir.
 */
export function placeMatches<T>(items: readonly T[], q: string, nameOf: (item: T) => string, isVillage: (item: T) => boolean): T[] {
  const full = slugify(q);
  if (!full) return [];
  const suffix = KIND_SUFFIX.exec(full)?.[0];
  const same = items.filter((x) => compact(slugify(nameOf(x))) === compact(full));
  // Ekin kendisi adın parçasıysa ("Yeni Mahalle") ya da ayırt edici de yazıldıysa ("Cumhuriyet (Besni)") başka kayıt aranmaz
  if (same.length && (suffix || /\(.+\)\s*$/.test(q))) return same;
  const key = compact(placeKey(q));
  const bare = (x: T) => slugify(nameOf(x).replace(/\s*\([^()]*\)\s*$/, ''));
  // Adın kendisindeki "Köy" / "Mahalle" korunur: "Orta" yazan "Orta Köy"e bağlanmaz; yalnız "Orta Köy" varsa ona düşülür
  // ("Fatih Köyü" biçiminde yazılmış kayıtta ek yine türdür)
  const exact = items.filter((x) => compact(bare(x).replace(/-(?:mah|mahallesi|koyu)$/, '')) === key);
  const base = items.filter((x) => compact(bare(x).replace(KIND_SUFFIX, '')) === key);
  const named = (x: T) => /-koyu?$/.test(bare(x));
  if (!suffix) return exact.length ? exact : base;
  if (suffix.startsWith('-m')) {
    const hoods = exact.filter((x) => !isVillage(x));
    return hoods.length ? hoods : base.filter((x) => !isVillage(x) && !named(x));
  }
  // Büyükşehirlerde eski köyler mahalledir: köy kaydı yoksa mahalle de olur
  const villages = base.filter((x) => isVillage(x) || named(x));
  if (villages.length) return villages;
  return exact.length ? exact : base;
}

/** Yazılan ad listedeki tek bir kaydı tam karşılıyorsa o kayıt (aynı ad iki yerdeyse seçim kullanıcınındır) */
export function exactOption<O extends SearchOption>(options: readonly O[], q: string): O | undefined {
  const hits = placeMatches(options, q, (o) => o.search ?? o.label, (o) => o.kind === 'koy');
  return hits.length && hits.every((o) => o.value === hits[0]!.value) ? hits[0] : undefined;
}

/** "Elvan" · "Yusuf (köy)" · "Elvankent (semt)" */
export function placeLabel(row: Pick<PlaceRow, 'name' | 'kind'>): string {
  return row.kind === 'koy' ? `${row.name} (köy)` : row.kind === 'semt' ? `${row.name} (semt)` : row.name;
}

/**
 * Bir ilçenin satırları → seçenekler. Semtler ayrı başlıkta durur; resmî mahalleye bağlı semt adı seçilince
 * o MAHALLENİN kimliği yazılır ("Elvankent (semt) → Elvan"), eşleşme kuralları değişmez.
 */
export function neighborhoodOptions(rows: readonly PlaceRow[]): SearchOption<number>[] {
  const own = rows.map((r) => ({ value: r.id, label: placeLabel(r), search: r.name, ...(r.kind === 'semt' ? { group: SEMT_GROUP } : {}), ...(r.kind === 'koy' ? { kind: r.kind } : {}) }));
  const aliases = rows.flatMap((r) =>
    (r.aliases ?? []).map((a) => ({ value: r.id, label: `${a.name} (semt) → ${placeLabel(r)}`, search: a.name, group: SEMT_GROUP })),
  );
  return [...own.filter((o) => !o.group), ...own.filter((o) => o.group), ...aliases];
}

/** Bir ilçenin mahalle, köy ve semtlerinde arama */
export function matchLocations(rows: readonly PlaceRow[], q: string): SearchOption<number>[] {
  return filterOptions(neighborhoodOptions(rows), q);
}

/** Uzak işaret uyarısının eşikleri. Öneridir: koordinatlı veriyle boşa uyarı oranı ölçülünce kesinleşir. */
export const PIN_WARNING = {
  /** Bu uzaklığa kadar hiç uyarılmaz */
  nearKm: 15,
  /** Başka bir ilçe merkezi en az bu kat yakınsa uyarılır */
  closerFactor: 2,
  /** Bu uzaklıktan sonra her durumda uyarılır */
  farKm: 60,
} as const;

export interface PlacePoint {
  latitude: number | null;
  longitude: number | null;
}

/** İki nokta arası kuş uçuşu uzaklık (km); noktalardan biri boşsa null */
export function distanceKm(a: PlacePoint, b: PlacePoint): number | null {
  if (a.latitude === null || a.longitude === null || b.latitude === null || b.longitude === null) return null;
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLng = (b.longitude - a.longitude) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface PinWarning {
  km: number;
  message: string;
}

/**
 * Harita işareti seçilen yerden çok uzaksa uyarı, değilse null. Yalnız uyarır, kaydı engellemez.
 * Ölçü seçilen mahallenin noktasıdır; o yoksa ilçe merkezi. `districts`: komşu merkezlerle karşılaştırma için bütün ilçeler.
 */
export function pinDistanceWarning({
  pin,
  district,
  neighborhood,
  districts,
}: {
  pin: PlacePoint;
  district: (PlacePoint & { id: number; name: string }) | null | undefined;
  neighborhood?: (PlacePoint & { name: string }) | null;
  districts: readonly (PlacePoint & { id: number })[];
}): PinWarning | null {
  if (!district) return null;
  const hoodKm = neighborhood ? distanceKm(pin, neighborhood) : null;
  const km = hoodKm ?? distanceKm(pin, district);
  if (km === null || km <= PIN_WARNING.nearKm) return null;
  const closer = districts.some((d) => {
    const other = d.id === district.id ? null : distanceKm(pin, d);
    return other !== null && other * PIN_WARNING.closerFactor <= km;
  });
  if (!closer && km <= PIN_WARNING.farKm) return null;
  const place = hoodKm !== null && neighborhood ? `${neighborhood.name} (${district.name})` : `${district.name} ilçe merkezi`;
  return { km, message: `İşaret seçtiğiniz yere uzak görünüyor (${place}, yaklaşık ${Math.round(km)} km). İşareti ya da seçtiğiniz bölgeyi kontrol edin.` };
}
