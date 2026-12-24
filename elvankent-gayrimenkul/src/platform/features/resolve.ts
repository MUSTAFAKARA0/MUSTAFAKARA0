import { etiketHaritasi, trCevirici, type T } from '@/i18n/cekirdek';
import { OZELLIKLER } from '@/i18n/tr/panel/ozellikler';
import { ALWAYS_LEGACY, LEGACY_FEATURE_MAP, isFeatureKey, type FeatureKey, type LegacyPlanFeatures } from './catalog';

/**
 * P2-0 · Özellik kümesini veritabanı yanıtından çözer (saf fonksiyon; `getOrgContext` ve testler kullanır).
 *
 * İki küme: `readable` (sayfa/menü görünür, veri okunur ve dışa aktarılır) ve `writable` (yeni kayıt ve düzenleme). Veritabanı
 * korumaları (tetikleyici, RLS, RPC) ayrıca ve son olarak karar verir; bu küme arayüz ve sunucu eyleminin erken reddidir.
 *
 *  - `org_feature_set` yanıtı: yalnız katalogda bilinen anahtarlar alınır; `writable` yalnız açıkça `true` ise.
 *  - Fonksiyon yok (FM uygulanmamış, PostgREST PGRST202): bugünkü plan bayraklarından türetilir — davranış değişmez.
 *  - Yetki hatası (42501) ya da beklenmeyen yanıt: BOŞ küme (fail-closed).
 *  - Geçici hata (bağlantı, zaman aşımı, 5xx; FM uygulanmış ama çağrı başarısız): `degraded`. Okunur küme bugünkü plan
 *    bayraklarıdır (panel kesintide veriyi gizlemez); yazılır küme BOŞTUR — yetki belirsizken yeni kayıt ve düzenleme
 *    sunucu eyleminde reddedilir (fail-closed). Veritabanı korumaları ayrıca karar verir.
 *
 * "FM uygulanmamış" yalnız PGRST202 (fonksiyon şemada yok) ile ayırt edilir; başka her hata uygulanmış sayılır.
 */
export type FeatureSource = 'matrix' | 'legacy' | 'degraded' | 'none';

export interface ResolvedFeatures {
  readable: ReadonlySet<FeatureKey>;
  writable: ReadonlySet<FeatureKey>;
  source: FeatureSource;
}

const EMPTY: ResolvedFeatures = { readable: new Set(), writable: new Set(), source: 'none' };

export function legacyFeatureSet(legacy: LegacyPlanFeatures): Set<FeatureKey> {
  const keys = new Set<FeatureKey>(ALWAYS_LEGACY);
  for (const flag of Object.keys(LEGACY_FEATURE_MAP) as (keyof LegacyPlanFeatures)[]) {
    if (legacy[flag] === true) for (const k of LEGACY_FEATURE_MAP[flag]) keys.add(k);
  }
  return keys;
}

/** Paket matrisinden eski plan sütunlarının değeri (06_activate.sql ile aynı eşleme): ikisi hiçbir zaman ayrışmamalıdır. */
export function legacyFlagsFromMatrix(keys: Iterable<string>): LegacyPlanFeatures {
  const has = new Set(keys);
  return { crm: has.has('crm.customers'), analytics: has.has('analytics.engagement'), pdf: has.has('pdf.brochure'), customDomain: has.has('domain.custom') };
}

function errorCode(error: unknown): string {
  return error && typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code ?? '') : '';
}

export function resolveFeatureSet(res: { data: unknown; error: unknown }, legacy: LegacyPlanFeatures): ResolvedFeatures {
  if (res.error) {
    const code = errorCode(res.error);
    if (code === 'PGRST202') {
      const keys = legacyFeatureSet(legacy);
      return { readable: keys, writable: keys, source: 'legacy' };
    }
    if (code === '42501' || code.startsWith('PGRST3')) return EMPTY; // yetki / oturum: hak yok
    return { readable: legacyFeatureSet(legacy), writable: new Set(), source: 'degraded' };
  }
  if (!Array.isArray(res.data)) return EMPTY;
  const readable = new Set<FeatureKey>();
  const writable = new Set<FeatureKey>();
  for (const row of res.data) {
    if (!row || typeof row !== 'object') continue;
    const key = (row as { feature_key?: unknown }).feature_key;
    if (!isFeatureKey(key)) continue;
    readable.add(key);
    if ((row as { writable?: unknown }).writable === true) writable.add(key);
  }
  return { readable, writable, source: 'matrix' };
}

/** org_can() neden kodları → kullanıcı mesajı. Bilinmeyen kod da reddedilir. */
export type OrgCanOp = 'read' | 'allowed' | 'create' | 'edit';

export function orgCanMessage(reason: string, key: FeatureKey, t: T<typeof OZELLIKLER.tr> = trCevirici(OZELLIKLER)): string | null {
  switch (reason) {
    case 'ok':
      return null;
    case 'plan_feature_missing':
      return t('paketteYok', { ad: etiketHaritasi(OZELLIKLER, 'ozellik', t)[key] });
    case 'subscription_restricted':
      return t('kisitli');
    case 'organization_inactive':
      return t('ofisEtkinDegil');
    default:
      return t('simdiOlmaz');
  }
}
