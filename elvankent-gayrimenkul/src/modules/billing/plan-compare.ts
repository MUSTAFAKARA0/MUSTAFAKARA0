/**
 * P6-2 · Ofis /admin/abonelik paket karşılaştırması. Kaynak: plans (açık paketler) + plan_features (bekleyen FM).
 * Fiyat yalnız plans.price_monthly doluysa gösterilir; boşsa "Teklif alın". Özellik adları merkezi katalogdan gelir;
 * bilinmeyen anahtar ve iç işaretler (org.demo) gösterilmez. plan_features okunamazsa (null) katalogdaki matris kullanılır.
 */
import { trCevirici, type T } from '@/i18n/cekirdek';
import { ABONELIK_SAYFASI } from '@/i18n/tr/panel/abonelik-sayfasi';
import { OZELLIKLER } from '@/i18n/tr/panel/ozellikler';
import { FEATURE_KEYS, PLAN_FEATURE_MATRIX, isFeatureKey, type FeatureKey } from '@/platform/features/catalog';

export interface ComparablePlan {
  id: string;
  name: string;
  price_monthly: number | null;
  currency: string;
  max_users: number | null;
  max_properties: number | null;
  max_storage_mb: number | null;
  sort_order: number;
}

export interface PlanRow {
  id: string;
  name: string;
  price: string;
  current: boolean;
  quotas: { users: string; properties: string; storage: string };
  features: string[];
}

const HIDDEN: ReadonlySet<FeatureKey> = new Set<FeatureKey>(['org.demo']);
type SayfaT = T<typeof ABONELIK_SAYFASI.tr>;
const bolge = (t: SayfaT) => (t.locale === 'tr' ? 'tr-TR' : 'en-GB');
const sayi = (n: number, t: SayfaT) => new Intl.NumberFormat(bolge(t)).format(n);

function price(plan: ComparablePlan, t: SayfaT): string {
  if (plan.price_monthly === null || !(plan.price_monthly > 0)) return t('teklif');
  const currency = ['TRY', 'USD', 'EUR'].includes(plan.currency) ? plan.currency : 'TRY';
  const f = new Intl.NumberFormat(bolge(t), { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return t('ayFiyati', { fiyat: f.format(plan.price_monthly) });
}

const quota = (n: number | null, t: SayfaT) => (n === null ? t('sinirsiz') : sayi(n, t));
const storage = (mb: number | null, t: SayfaT) => (mb === null ? t('sinirsiz') : mb >= 1024 ? `${sayi(Math.round((mb / 1024) * 10) / 10, t)} GB` : `${sayi(mb, t)} MB`);

export function comparePlans(
  plans: readonly ComparablePlan[],
  planFeatures: readonly { plan_id: string; feature_key: string }[] | null,
  currentPlanId: string | null,
  { t, ozellik }: { t: SayfaT; ozellik: T<typeof OZELLIKLER.tr> } = { t: trCevirici(ABONELIK_SAYFASI), ozellik: trCevirici(OZELLIKLER) },
): PlanRow[] {
  const byPlan = new Map<string, Set<FeatureKey>>();
  if (planFeatures) {
    for (const r of planFeatures) {
      if (!isFeatureKey(r.feature_key) || HIDDEN.has(r.feature_key)) continue;
      if (!byPlan.has(r.plan_id)) byPlan.set(r.plan_id, new Set());
      byPlan.get(r.plan_id)!.add(r.feature_key);
    }
  }
  return [...plans]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((p) => {
      const keys = planFeatures ? (byPlan.get(p.id) ?? new Set<FeatureKey>()) : new Set((PLAN_FEATURE_MATRIX as Record<string, readonly FeatureKey[]>)[p.id] ?? []);
      return {
        id: p.id,
        name: p.name,
        price: price(p, t),
        current: p.id === currentPlanId,
        quotas: { users: quota(p.max_users, t), properties: quota(p.max_properties, t), storage: storage(p.max_storage_mb, t) },
        // Katalog sırasıyla
        features: FEATURE_KEYS.filter((k) => keys.has(k) && !HIDDEN.has(k)).map((k) => ozellik(`ozellik.${k}`)),
      };
    });
}
