import { etiketHaritasi, trCevirici, type T } from '@/i18n/cekirdek';
import { KARAY_PAKET } from '@/i18n/tr/karay/paket';
import { FEATURE_ENFORCEMENT, FEATURE_KEYS, FEATURE_LABELS, PLAN_FEATURE_MATRIX, PLAN_IDS, type FeatureKey, type PlanId } from '@/platform/features/catalog';

/*
 * KARAYS sayfasının paket bilgisi. Tek kaynak src/platform/features/catalog.ts (PLAN_FEATURE_MATRIX, FEATURE_LABELS): bu dosya
 * hiçbir paket hücresini elle yazmaz, yalnızca türetir (tests/unit/karay-plans.test.mjs). Fiyat ve kota burada yoktur: fiyat
 * tanımlı değildir, kotalar teklifle belirlenir. Saf modül (simge, React yok): birim testinde doğrudan içe aktarılır.
 */

type Matrix = Record<PlanId, readonly FeatureKey[]>;

/** Paketlerin müşteriye gösterilen adı (panelin yükseltme mesajlarındaki adlarla aynı) */
export const PLAN_NAMES: Record<PlanId, string> = etiketHaritasi(KARAY_PAKET, 'paket');
/** Paket adları sayfanın dilinde */
export const planNames = (t: T<typeof KARAY_PAKET.tr>): Record<PlanId, string> => etiketHaritasi(KARAY_PAKET, 'paket', t);

/** "A, B ve C" */
export const joinNames = (names: readonly string[], t: T<typeof KARAY_PAKET.tr>): string =>
  names.length > 1 ? t('veIle', { ilk: names.slice(0, -1).join(', '), son: names[names.length - 1] }) : (names[0] ?? '');

/**
 * Sitede anlatılan haklar: AÇIK İZİN LİSTESİ. Katalog ana dalda büyüdükçe yeni bir anahtar kendiliğinden sayfaya düşmez;
 * canlıya alındığı doğrulanınca buraya eklenir (tests/unit/karay-plans.test.mjs KP-09 her anahtarın sınıflandığını ister).
 */
export const LIVE_ON_SITE: readonly string[] = [
  'crm.leads',
  'crm.customers',
  'crm.appointments',
  'crm.stages_standard',
  'crm.requests',
  'crm.collections',
  'crm.kanban',
  'crm.stages_custom',
  'crm.timeline',
  'crm.tasks',
  'crm.calendar_advanced',
  'analytics.engagement',
  'analytics.conversion',
  'analytics.agent_performance',
  'reports.team',
  'pdf.brochure',
  'domain.custom',
  'match.core',
  // Talep Radar: iki migration (demand_radar, demand_radar_gap) 17.12.2026'da canlıya uygulandı
  'analytics.demand',
];

/**
 * Kodu ya da katalog kaydı olan ama canlıda çalışmayan haklar: gösterilmez.
 * - notify.morning_digest: gönderim MORNING_DIGEST_ENABLED ile kapalı tutuluyor
 */
export const NOT_LIVE: readonly string[] = ['notify.morning_digest'];

/** Sitede anlatılabilir mi: yalnız izin listesindeki, işaret / modülü olmayan / canlıda kapalı OLMAYAN haklar */
export function isShownOnSite(key: string): boolean {
  if (!LIVE_ON_SITE.includes(key) || NOT_LIVE.includes(key)) return false;
  const e = FEATURE_ENFORCEMENT[key as FeatureKey];
  return e !== undefined && e !== 'marker' && e !== 'module_pending';
}

/** Verilen anahtarların HEPSİNİ içeren paketler (katalog sırasıyla) */
export function plansWith(keys: readonly FeatureKey[], matrix: Matrix = PLAN_FEATURE_MATRIX): PlanId[] {
  return PLAN_IDS.filter((p) => keys.every((k) => matrix[p].includes(k)));
}

/** "Profesyonel ve Kurumsal", "Kurumsal" ya da "Tüm paketler" */
export function planPhrase(keys: readonly FeatureKey[], matrix: Matrix = PLAN_FEATURE_MATRIX, t: T<typeof KARAY_PAKET.tr> = trCevirici(KARAY_PAKET)): string {
  const ids = plansWith(keys, matrix);
  if (ids.length === PLAN_IDS.length) return t('tumPaketler');
  const names = planNames(t);
  return joinNames(ids.map((p) => names[p]), t);
}

export type PlanRow = { key: FeatureKey; label: string; plans: Record<PlanId, boolean> };

/** Karşılaştırma tablosu: gösterilebilir her anahtar; önce her pakette olanlar, sonra üst paketlere eklenenler (katalog sırası korunur) */
export function planComparison(matrix: Matrix = PLAN_FEATURE_MATRIX, labels: Record<FeatureKey, string> = FEATURE_LABELS): PlanRow[] {
  const rows = FEATURE_KEYS.filter(isShownOnSite).map((key) => ({
    key,
    label: labels[key],
    plans: Object.fromEntries(PLAN_IDS.map((p) => [p, matrix[p].includes(key)])) as Record<PlanId, boolean>,
  }));
  const first = (r: PlanRow) => {
    const i = PLAN_IDS.findIndex((p) => r.plans[p]);
    return i === -1 ? PLAN_IDS.length : i;
  };
  return rows
    .map((r, i) => [r, i] as const)
    .sort(([a, i], [b, j]) => first(a) - first(b) || i - j)
    .map(([r]) => r);
}

/** Özellik kartı → paket hakkı. Rozet bu anahtarların hepsini içeren paketleri gösterir; listede olmayan kart her pakettedir. */
export const CARD_PLAN_KEYS = {
  crm: ['crm.customers', 'crm.appointments', 'crm.stages_standard', 'crm.requests'],
  match: ['match.core'],
  sunum: ['crm.collections'],
  gorev: ['crm.tasks', 'crm.calendar_advanced'],
  satis: ['analytics.conversion'],
  ekip: ['analytics.agent_performance', 'reports.team'],
} as const satisfies Record<string, readonly FeatureKey[]>;
