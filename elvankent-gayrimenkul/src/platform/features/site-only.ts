import type { Permission } from '@/platform/auth/permissions';
import type { FeatureKey } from './catalog';

/**
 * "Yalnız site ve ilan" kipi (ofis hakları tablosunda açık `org.site_only` işareti). Kapalı alanların TEK listesi burasıdır: ofis
 * bağlamı kurulurken (session.ts) bu izin ve özellikler düşer; menü, sayfa, sunucu eylemi, dışa aktarma, arama ve Bugün aynı
 * `can` / `hasFeature` sorularını sorduğu için hepsi birden kapanır.
 *
 * Son söz veritabanınındır (aa0_site_only_guard): işaret okunamazsa panel bugünkü gibi açılır (özellik kümesi `degraded`: paketli
 * yazma kapalı), ziyaretçi formu kapanır; her iki durumda da işaretli ofise yazılan kayıt tabloda reddedilir.
 * Kayıt yoksa hiçbir şey değişmez.
 */
export const SITE_ONLY_FEATURE = 'org.site_only' satisfies FeatureKey;

export const SITE_ONLY_CLOSED_PERMISSIONS: ReadonlySet<Permission> = new Set<Permission>([
  'leads.read',
  'leads.create',
  'leads.update',
  'leads.delete',
  'appointments.read',
  'appointments.manage',
  'collections.manage',
]);

export const SITE_ONLY_CLOSED_FEATURES: ReadonlySet<FeatureKey> = new Set<FeatureKey>([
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
  'analytics.conversion',
  'analytics.agent_performance',
  'analytics.demand',
  'reports.team',
  'match.core',
]);

/** Panelde yönlendirilen açıklama sayfası */
export const SITE_ONLY_PATH = '/admin/yetkisiz?kip=site-ilan';
export const SITE_ONLY_TITLE = 'Bu bölüm ofisinizde kapalı';
export const SITE_ONLY_MESSAGE = 'Ofisiniz yalnız site ve ilan için açık: müşteri, talep, randevu, sunum ve görev bölümleri kapalıdır.';
/** İlan formu: serbest metne kişi adı yazılması teknik olarak engellenemez, yalnız uyarılır */
export const SITE_ONLY_LISTING_HINT = 'Mal sahibinin adını, telefonunu ya da kişisel bilgisini ilanın hiçbir alanına yazmayın.';
export const SITE_ONLY_ADDRESS_MESSAGE = 'Ofisiniz yalnız site ve ilan için açık: açık adres notu kaydedilmez.';
/** Görüntülenme sayacı kipte hiç yazılmaz: panelde boş grafik ya da 0 yerine bu açıklama durur */
export const SITE_ONLY_COUNTER_TITLE = 'Görüntülenme sayılmıyor';
export const SITE_ONLY_COUNTER_MESSAGE = 'Ofisiniz yalnız site ve ilan için açık: ziyaretçi görüntülenmesi ve tıklaması kaydedilmez, bu yüzden sayı gösterilmez.';
/** Ziyaretçi formu gönderilirse (eski sekme, doğrudan istek) */
export const SITE_ONLY_FORM_MESSAGE = 'Bu ofis form ile talep almıyor. Lütfen telefon veya WhatsApp ile ulaşın.';

interface Access {
  permissions: ReadonlySet<Permission>;
  readable: ReadonlySet<FeatureKey>;
  writable: ReadonlySet<FeatureKey>;
}

/** İşaret açıksa kapalı izin ve özellikleri düşürür; değilse girdiyi AYNEN döndürür */
export function applySiteOnly(access: Access): Access & { siteOnly: boolean } {
  if (!access.readable.has(SITE_ONLY_FEATURE)) return { ...access, siteOnly: false };
  const open = (keys: ReadonlySet<FeatureKey>) => new Set([...keys].filter((k) => !SITE_ONLY_CLOSED_FEATURES.has(k)));
  return {
    permissions: new Set([...access.permissions].filter((p) => !SITE_ONLY_CLOSED_PERMISSIONS.has(p))),
    readable: open(access.readable),
    writable: open(access.writable),
    siteOnly: true,
  };
}

/**
 * Ziyaretçi sitesi: public_site_only yanıtı. Fonksiyon yoksa (geçiş uygulanmamış) kip yoktur; başka her hatada ya da beklenmeyen
 * yanıtta kip AÇIK sayılır (form yerine telefon düğmesi): okuma hatası kişisel veri toplamaya yol açmaz.
 */
export function resolveSiteOnly(res: { data: unknown; error: { code?: string } | null }): boolean {
  if (res.error) return !['PGRST202', '42883'].includes(res.error.code ?? '');
  return res.data !== false;
}

/** platform_set_site_only 'site_only_has_records' ayrıntısı → "2 müşteri, 1 talep" */
const RECORD_LABELS: Record<string, string> = {
  customers: 'müşteri',
  leads: 'talep',
  appointments: 'randevu',
  collections: 'sunum',
  criteria: 'arama kriteri',
  tasks: 'görev',
  tags: 'müşteri etiketi',
  addresses: 'ilanda gizli açık adres',
};

export function siteOnlyRecordSummary(details: string | null | undefined): string {
  try {
    const counts = JSON.parse(details ?? '') as Record<string, unknown>;
    return Object.entries(RECORD_LABELS)
      .filter(([k]) => Number(counts[k]) > 0)
      .map(([k, label]) => `${Number(counts[k])} ${label}`)
      .join(', ');
  } catch {
    return '';
  }
}
