import { FEATURE_ENFORCEMENT, FEATURE_KEYS, FEATURE_LABELS, PLAN_FEATURE_MATRIX, PLAN_IDS, type FeatureKey, type PlanId } from '@/platform/features/catalog';

/*
 * KARAYS sayfasının paket bilgisi. Tek kaynak src/platform/features/catalog.ts (PLAN_FEATURE_MATRIX, FEATURE_LABELS): bu dosya
 * hiçbir paket hücresini elle yazmaz, yalnızca türetir (tests/unit/karay-plans.test.mjs). Fiyat ve kota burada yoktur: fiyat
 * tanımlı değildir, kotalar teklifle belirlenir. Saf modül (simge, React yok): birim testinde doğrudan içe aktarılır.
 */

type Matrix = Record<PlanId, readonly FeatureKey[]>;

/** Paketlerin müşteriye gösterilen adı (panelin yükseltme mesajlarındaki adlarla aynı) */
export const PLAN_NAMES: Record<PlanId, string> = { baslangic: 'Başlangıç', profesyonel: 'Profesyonel', kurumsal: 'Kurumsal' };

/** Kodu var ama canlıda çalışmayan hak: sabah özeti gönderimi MORNING_DIGEST_ENABLED ile kapalı tutuluyor */
const NOT_LIVE: readonly FeatureKey[] = ['notify.morning_digest'];

/** Sitede anlatılabilir mi: işaret (org.demo), modülü henüz olmayan (module_pending) ve canlıda kapalı haklar gösterilmez */
export function isShownOnSite(key: FeatureKey): boolean {
  const e = FEATURE_ENFORCEMENT[key];
  return e !== 'marker' && e !== 'module_pending' && !NOT_LIVE.includes(key);
}

/** Verilen anahtarların HEPSİNİ içeren paketler (katalog sırasıyla) */
export function plansWith(keys: readonly FeatureKey[], matrix: Matrix = PLAN_FEATURE_MATRIX): PlanId[] {
  return PLAN_IDS.filter((p) => keys.every((k) => matrix[p].includes(k)));
}

/** "Profesyonel ve Kurumsal", "Kurumsal" ya da "Tüm paketler" */
export function planPhrase(keys: readonly FeatureKey[], matrix: Matrix = PLAN_FEATURE_MATRIX): string {
  const ids = plansWith(keys, matrix);
  if (ids.length === PLAN_IDS.length) return 'Tüm paketler';
  const names = ids.map((p) => PLAN_NAMES[p]);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} ve ${names[names.length - 1]}` : (names[0] ?? '');
}

export type PlanRow = { key: FeatureKey; label: string; plans: Record<PlanId, boolean> };

/** Karşılaştırma tablosu: gösterilebilir her anahtar; önce her pakette olanlar, sonra üst paketlere eklenenler (katalog sırası korunur) */
export function planComparison(matrix: Matrix = PLAN_FEATURE_MATRIX): PlanRow[] {
  const rows = FEATURE_KEYS.filter(isShownOnSite).map((key) => ({
    key,
    label: FEATURE_LABELS[key],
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
