import 'server-only';
import { FEATURE_KEYS, type FeatureKey } from '@/platform/features/catalog';
import { trCevirici, type T } from '@/i18n/cekirdek';
import { KONSOL_DURUM } from '@/i18n/tr/konsol/durum';
import { fetchAll } from '@/lib/supabase/fetch-all';
import type { SessionUser } from '@/platform/auth/session';
import type { Database } from '@/types/supabase';

export type PlatformOrg = Database['public']['Functions']['platform_organizations']['Returns'][number];

type DurumT = T<typeof KONSOL_DURUM.tr>;
export const orgStatusLabels = (t: DurumT): Record<string, { label: string; tone: 'success' | 'warning' | 'danger' }> => ({
  active: { label: t('ofis.active'), tone: 'success' },
  suspended: { label: t('ofis.suspended'), tone: 'warning' },
  cancelled: { label: t('ofis.cancelled'), tone: 'danger' },
});
export const ORG_STATUS_LABELS = orgStatusLabels(trCevirici(KONSOL_DURUM));

export const subscriptionLabels = (t: DurumT): Record<string, { label: string; tone: 'success' | 'info' | 'warning' | 'danger' | 'neutral' }> => ({
  trialing: { label: t('abonelik.trialing'), tone: 'info' },
  active: { label: t('abonelik.active'), tone: 'success' },
  past_due: { label: t('abonelik.past_due'), tone: 'warning' },
  cancelled: { label: t('abonelik.cancelled'), tone: 'danger' },
  expired: { label: t('abonelik.expired'), tone: 'danger' },
});
export const SUBSCRIPTION_LABELS = subscriptionLabels(trCevirici(KONSOL_DURUM));

export async function listPlatformOrgs(session: SessionUser): Promise<PlatformOrg[]> {
  const { data, error } = await fetchAll((from, to) =>
    session.supabase.rpc('platform_organizations').order('is_default', { ascending: false }).order('created_at').order('id').range(from, to),
  );
  if (error) throw new Error(`Organizasyonlar yüklenemedi: ${error.message}`);
  return data;
}

export type PlatformSite = Database['public']['Functions']['platform_sites']['Returns'][number];

export async function listPlatformSites(session: SessionUser): Promise<PlatformSite[]> {
  const { data, error } = await fetchAll((from, to) =>
    session.supabase.rpc('platform_sites').order('is_default', { ascending: false }).order('name').order('organization_id').range(from, to),
  );
  if (error) console.error('site listesi okunamadı', { code: error.code ?? 'yok' });
  return error ? [] : data;
}

export async function listPlans(session: SessionUser) {
  const { data } = await session.supabase
    .from('plans')
    .select('id, name, description, max_users, max_properties, max_storage_mb, crm_enabled, analytics_enabled, pdf_enabled, custom_domain_enabled, price_monthly, currency, is_public, sort_order')
    .order('sort_order')
    .order('id');
  return data ?? [];
}

/**
 * Yürürlükteki paket matrisi: plan → özellik anahtarları (katalog sırasıyla). Matris kapalıysa ya da veritabanında yoksa null:
 * o durumda plans tablosundaki eski sütunlar geçerlidir.
 */
export async function getPlanMatrix(session: SessionUser): Promise<Map<string, FeatureKey[]> | null> {
  const [settings, rows] = await Promise.all([
    session.supabase.from('platform_settings').select('*').maybeSingle(),
    session.supabase.from('plan_features').select('plan_id, feature_key'),
  ]);
  if (settings.error) throw new Error(`Platform ayarları okunamadı: ${settings.error.message}`);
  // Sütun eski kurulumda olmayabilir (tür tanımı temel şemadandır): yoksa matris yok sayılır
  if ((settings.data as { enforce_feature_matrix?: boolean } | null)?.enforce_feature_matrix !== true) return null;
  if (rows.error) throw new Error(`Paket matrisi okunamadı: ${rows.error.message}`);
  const byPlan = new Map<string, Set<string>>();
  for (const r of rows.data) byPlan.set(r.plan_id, (byPlan.get(r.plan_id) ?? new Set()).add(r.feature_key));
  return new Map([...byPlan].map(([plan, keys]) => [plan, FEATURE_KEYS.filter((k) => keys.has(k) && k !== 'org.demo')]));
}
