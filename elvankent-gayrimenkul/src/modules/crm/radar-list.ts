/**
 * Talep Radar sayısından müşteri listesine — saf yardımcılar (sayfa, Radar bölümleri ve birim testi ortak kullanır): hücre adları,
 * liste adresi ve hücrenin okunur adı. Sayı ve küme veritabanındadır (`crm_radar_customers`); burada hiçbir sayı üretilmez.
 */
import { RADAR_SOURCE_LABELS, bandLabel, BUDGET_BANDS_TRY, M2_BANDS, roomLabel, type RadarCount } from './radar-shared';
import { radarSearch, type RadarQuery } from './radar-view';

export const RADAR_LIST_PATH = '/admin/analitik/talep-listesi';
export const RADAR_LIST_PAGE_SIZE = 25;
/** Eğilim hücreleri dönem (bas / bit) ister */
const TREND = ['yeni', 'karsilanan', 'iptal'];
/** Hücre: "ad" ya da "ad:değer". Biçim burada, anlam (bant, para birimi, tarih) veritabanında denetlenir */
const CELL =
  /^(?:etkin|beklemede|ust|konum_farketmez|konumsuz|karsilanmamis|(?:bolge|bolge_karsilanmamis|zorunlu|tercih):\d{1,9}|(?:tur|oda):(?:\d{1,9}|farketmez|yok)|m2:(?:\d{1,9}|en_az|farketmez|yok)|butce:(?:\d{1,9}|en_az|farketmez|yok|TRY|USD|EUR|GBP)|kaynak:(?:panel|web|lead)|(?:yeni|karsilanan|iptal)(?::\d{4}-\d{2}-\d{2})?)$/;

export const parseRadarCell = (v: string | undefined): string | null => (v && CELL.test(v) ? v : null);
export const isTrendCell = (cell: string) => TREND.includes(cell.split(':')[0]);

/** Liste adresi: Radar süzgeçleri ve seçili dönem + hücre (Radar'a dönüşte dönem kaybolmaz); eğilimde ekrandaki istenen dönem sabit tarih olarak yazılır */
export function radarListHref(q: RadarQuery, cell: string, period: { from: string; to: string } | null = null, page = 1): string {
  const s = radarSearch(q);
  s.set('hucre', cell);
  if (period && isTrendCell(cell)) {
    s.delete('donem');
    s.set('bas', period.from);
    s.set('bit', period.to);
  }
  if (page > 1) s.set('sayfa', String(page));
  return `${RADAR_LIST_PATH}?${s.toString()}`;
}

/** Yalnız görünür ve sıfırdan büyük sayı bağlantıdır: gizli (<5) hücre bağlantı olmaz, sıfırın listesi yoktur */
export const radarCellLinkable = (cell: RadarCount | null | undefined): boolean => Boolean(cell && !cell.suppressed && cell.customers !== null && cell.customers > 0);

export interface RadarCellNames {
  region: (id: number) => string;
  /** Seçili üst bölge (il ya da ilçe) */
  upper: string | null;
  type: (id: number) => string;
  feature: (id: number) => string;
  day: (iso: string) => string;
}

/** Hücrenin okunur adı (liste sayfasının başlığı altında) */
export function radarCellLabel(cell: string, q: RadarQuery['filters'], n: RadarCellNames): string {
  const [kind, value = ''] = cell.split(':');
  const id = Number(value);
  const special: Record<string, string> = { en_az: 'yalnız alt sınır', farketmez: 'fark etmez', yok: 'belirtilmemiş' };
  const band = (bounds: readonly number[], unit: 'money' | 'm2') => {
    const i = bounds.indexOf(id);
    return i < 0 ? value : bandLabel(bounds[i], bounds[i + 1] ?? null, unit);
  };
  const when = () => (value ? ` · ${n.day(value)} ile başlayan dönem` : '');
  switch (kind) {
    case 'etkin':
      return 'Etkin arama kriteri olan müşteriler';
    case 'beklemede':
      return 'Kriteri beklemede olan müşteriler';
    case 'bolge':
      return `Bölge: ${n.region(id)}`;
    case 'ust':
      return `${n.upper ?? 'Bölge'} geneli (${q.district_id === null ? 'ilçesi' : 'mahallesi'} belirtilmemiş)`;
    case 'konum_farketmez':
      return 'Konum: fark etmez (il ve ilçe seçiminden bağımsız)';
    case 'konumsuz':
      return 'Konumu belirtilmemiş (il ve ilçe seçiminden bağımsız)';
    case 'karsilanmamis':
      return 'Hiçbir ilanla tam eşleşmeyen müşteriler';
    case 'bolge_karsilanmamis':
      return `${n.region(id)}: bölgedeki ilanlarla tam eşleşmeyen müşteriler`;
    case 'butce':
      if (special[value]) return `Bütçe: ${special[value]}`;
      if (/^[A-Z]{3}$/.test(value)) return `Bütçe para birimi: ${value}`;
      return q.currency === 'TRY' ? `Bütçe üst sınırı: ${band(BUDGET_BANDS_TRY[q.listing_type], 'money')}` : `Bütçe üst sınırı belirtilmiş (${q.currency})`;
    case 'm2':
      return `Metrekare (en çok): ${special[value] ?? band(M2_BANDS, 'm2')}`;
    case 'tur':
      return `Emlak türü: ${special[value] ?? n.type(id)}`;
    case 'oda':
      return `Oda sayısı: ${special[value] ?? roomLabel(id)}`;
    case 'zorunlu':
      return `Zorunlu özellik: ${n.feature(id)}`;
    case 'tercih':
      return `Tercih edilen özellik: ${n.feature(id)}`;
    case 'kaynak':
      return `Kriter kaynağı: ${RADAR_SOURCE_LABELS[value as keyof typeof RADAR_SOURCE_LABELS] ?? value}`;
    case 'yeni':
      return `Yeni talep${when()}`;
    case 'karsilanan':
      return `Karşılanan talep${when()}`;
    case 'iptal':
      return `İptal edilen talep${when()}`;
    default:
      return cell;
  }
}

/**
 * Listenin kimin kayıtlarını gösterdiği. Radar sayısı da liste de açan kişinin yetkisiyle hesaplanır; bağlantıyı yetkisi daha geniş biri
 * gönderdiyse onun gördüğü sayı daha yüksek olabilir. Gösterilmeyen kayıt olup olmadığı ve sayısı YAZILMAZ (yalnız kural anlatılır).
 */
export function radarListNote(mode: { seesAll: boolean; scope: string }, scope: 'office' | 'mine'): string {
  if (scope === 'mine') return 'Yalnız size atanmış müşteriler listelenir. Bu bağlantıyı açan herkes kendi müşterilerini görür.';
  if (mode.seesAll) return 'Radar sayısı ve bu liste ofisin bütün müşterilerinden hesaplanır.';
  const who = mode.scope === 'own_pool' ? 'size atanmış ve sorumlusu olmayan müşteriler' : 'size atanmış müşteriler';
  return `Yalnız görme yetkiniz olan kayıtlar listelenir: ${who}. Ofis geneli için söylenen ya da size bağlantıyla gönderilen bir sayı bu listeden yüksek olabilir; yetkiniz dışındaki kayıtlar burada gösterilmez.`;
}
