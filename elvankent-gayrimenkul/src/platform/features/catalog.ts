/**
 * P2-0 · Merkezi özellik kataloğu (tek kaynak). Veritabanındaki `feature_catalog` / `plan_features` tohumlarıyla birebir
 * aynıdır; `tests/unit/feature-matrix.test.mjs` pending migration'ı okuyup karşılaştırır. Yeni bir özellik eklemek:
 * (1) burada anahtar + etiket, (2) pending migration'da katalog + matris satırı, (3) gerekiyorsa veritabanı koruması.
 *
 * Kavramlar ayrıdır: paket özelliği (burası) ≠ abonelik durumu (org_entitlement) ≠ rol/izin (permissions.ts) ≠ kota (plans.max_*)
 * ≠ yayın bayrağı (release_flags). Bilinmeyen anahtar hiçbir yerde hak vermez.
 */

export const FEATURE_KEYS = [
  'crm.leads',
  'crm.customers',
  'crm.appointments',
  'crm.stages_standard',
  'crm.requests',
  'crm.stats_basic',
  'crm.collections',
  'crm.kanban',
  'crm.stages_custom',
  'crm.timeline',
  'crm.tasks',
  'crm.calendar_advanced',
  'notify.morning_digest',
  'analytics.engagement',
  'analytics.conversion',
  'analytics.agent_performance',
  'analytics.demand',
  'reports.team',
  'export.advanced',
  'pdf.brochure',
  'domain.custom',
  'match.core',
  'org.demo',
  'org.site_only',
] as const;

export type FeatureKey = (typeof FEATURE_KEYS)[number];

const KNOWN = new Set<string>(FEATURE_KEYS);

export function isFeatureKey(value: unknown): value is FeatureKey {
  return typeof value === 'string' && KNOWN.has(value);
}

/** Kullanıcıya gösterilen ad (yükseltme önerisi, hata mesajı) */
export const FEATURE_LABELS: Record<FeatureKey, string> = {
  'crm.leads': 'Talep yönetimi',
  'crm.customers': 'Müşteri kayıtları ve notlar',
  'crm.appointments': 'Randevu yönetimi',
  'crm.stages_standard': 'Standart satış aşamaları',
  'crm.requests': 'Yapılandırılmış müşteri talep kriterleri',
  'crm.stats_basic': 'Temel CRM istatistikleri',
  'crm.collections': 'Sunumlar (müşteriye ilan listesi)',
  'crm.kanban': 'Kanban CRM',
  'crm.stages_custom': 'Özelleştirilebilir satış aşamaları',
  'crm.timeline': 'Müşteri zaman çizelgesi',
  'crm.tasks': 'Görev ve hatırlatma yönetimi',
  'crm.calendar_advanced': 'Gelişmiş takvim',
  'notify.morning_digest': 'Sabah özeti e-postası',
  'analytics.engagement': 'Ziyaretçi etkileşim analitiği',
  'analytics.conversion': 'Satış dönüşüm analizi',
  'analytics.agent_performance': 'Danışman performans analizi',
  'analytics.demand': 'Talep Radar: bölgesel talep analizi',
  'reports.team': 'Ekip ve ofis raporlaması',
  'export.advanced': 'Gelişmiş operasyonel dışa aktarma',
  'pdf.brochure': 'PDF broşür',
  'domain.custom': 'Özel alan adı',
  'match.core': 'KARAYS Match',
  'org.demo': 'Demo / sentetik test ofisi',
  'org.site_only': 'Yalnız site ve ilan',
};

export const PLAN_IDS = ['baslangic', 'profesyonel', 'kurumsal'] as const;
export type PlanId = (typeof PLAN_IDS)[number];

const BASIC: readonly FeatureKey[] = [
  'crm.leads',
  'crm.customers',
  'crm.appointments',
  'crm.stages_standard',
  'crm.requests',
  'crm.stats_basic',
  'analytics.engagement',
  'domain.custom',
];
const PROFESSIONAL: readonly FeatureKey[] = [
  ...BASIC,
  'crm.collections',
  'crm.kanban',
  'crm.stages_custom',
  'crm.timeline',
  'crm.tasks',
  'crm.calendar_advanced',
  'notify.morning_digest',
  'analytics.conversion',
  'analytics.demand',
  'export.advanced',
  'pdf.brochure',
  'match.core',
];

/** Sahip kararı (P1 Nihai Kararlar §5). Veritabanı tohumu ile aynı olmalıdır (birim testi). */
export const PLAN_FEATURE_MATRIX: Record<PlanId, readonly FeatureKey[]> = {
  baslangic: BASIC,
  profesyonel: PROFESSIONAL,
  kurumsal: [...PROFESSIONAL, 'analytics.agent_performance', 'reports.team'],
};

/** Eski plan bayrakları (org_plan sütunları) → anahtar. Veritabanındaki eski kip ile aynı eşleme. */
export type LegacyPlanFeatures = { crm: boolean; analytics: boolean; pdf: boolean; customDomain: boolean };

export const LEGACY_FEATURE_MAP: Record<keyof LegacyPlanFeatures, readonly FeatureKey[]> = {
  crm: ['crm.customers', 'crm.appointments', 'crm.collections'],
  analytics: ['analytics.engagement'],
  pdf: ['pdf.brochure'],
  customDomain: ['domain.custom'],
};

/** Matris açılmadan önce her pakette açık olan (bugün de menüde özelliğe bağlı olmayan) anahtarlar */
export const ALWAYS_LEGACY: readonly FeatureKey[] = ['crm.leads'];

/**
 * Her anahtarın veritabanındaki "sahibi" (doğrudan API ile paket dışı kullanım nasıl engellenir). Birim testi (FU-07) her anahtarın
 * burada olduğunu ve `db_trigger` anahtarlarının pending migration'da tetikleyiciyle korunduğunu denetler.
 *   db_trigger    — aa1_feature_guard (yeni kayıt) tetikleyicisi
 *   db_rpc        — veritabanı fonksiyonu paket hakkını denetler (domain.custom: org_plan() sütunu; crm.stages_custom:
 *                   crm_stage_write_check → org_has_feature_core, P2-B)
 *   read_only     — yalnız kurumun kendi verisini okur (RLS); yazma yolu yok ya da yazma başka bir anahtarın korumasıyla
 *                   (crm.kanban / crm.timeline: görünüm; taşıma standart aşama işlemidir)
 *   all_plans     — her pakette var; ayrıca RLS + P1-C abonelik koruması (aa0)
 *   module_pending— modül henüz yok (P2-A…F / P3). Modülü getiren alt paket veritabanı korumasını EKLEMEK ZORUNDA (FU-07 bu
 *                   anahtar için tablo/RPC eklendiğinde 'db_trigger' ya da 'db_rpc' ister)
 *   marker        — paket hakkı değil, işaret (org.demo, org.site_only)
 */
export type FeatureEnforcement = 'db_trigger' | 'db_rpc' | 'all_plans' | 'read_only' | 'module_pending' | 'marker';

export const FEATURE_ENFORCEMENT: Record<FeatureKey, FeatureEnforcement> = {
  'crm.leads': 'all_plans',
  'crm.customers': 'all_plans',
  'crm.appointments': 'db_trigger',
  'crm.stages_standard': 'all_plans',
  'crm.requests': 'db_trigger', // P2-D: search_criteria aa1 (feature_write_guard('crm.requests')) + aa0 abonelik
  'crm.stats_basic': 'module_pending',
  'crm.collections': 'db_trigger',
  'crm.kanban': 'read_only',
  'crm.stages_custom': 'db_rpc',
  'crm.timeline': 'read_only',
  'crm.tasks': 'db_trigger', // P2-C1: tasks aa1 (feature_write_guard('crm.tasks')) + aa0 abonelik; okuma RLS (okunur paket kümesi)
  'crm.calendar_advanced': 'read_only', // P2-C2: takvim görünümü; yazma görev (crm.tasks) / randevu (crm.appointments) korumasıyla
  'notify.morning_digest': 'db_rpc', // P2-C2: crm_set_morning_digest + digest_eligible → org_has_feature_core (paket + etkin abonelik)
  'analytics.engagement': 'read_only',
  'analytics.conversion': 'db_rpc', // P2-E: crm_analytics → _crm_an_window (okunur paket kümesi + analytics.read)
  'analytics.agent_performance': 'db_rpc', // P2-E: crm_analytics_agents (+ users.manage)
  'analytics.demand': 'db_rpc', // P5-1: crm_radar / crm_radar_trend → _crm_radar_gate (okunur paket kümesi + leads.read + analytics.read; askı kapalı)
  'reports.team': 'read_only', // P2-E: ekip CSV (sunucu: canExportTeam + data.export); veri crm_analytics_agents ile
  'export.advanced': 'module_pending',
  'pdf.brochure': 'read_only',
  'domain.custom': 'db_rpc',
  'match.core': 'db_rpc', // P3-1: crm_match_for_criteria / crm_match_for_property → _crm_match_gate (okunur paket kümesi + leads.read; askı kapalı)
  'org.demo': 'marker',
  'org.site_only': 'marker', // yazma aa0_site_only_guard ile kapanır (site-only.ts)
};
