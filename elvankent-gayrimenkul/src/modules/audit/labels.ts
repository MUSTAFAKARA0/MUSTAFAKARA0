import { etiketHaritasi, trCevirici, type Modul, type Sozluk, type T } from '@/i18n/cekirdek';
import { BICIM } from '@/i18n/tr/ortak/bicim';
import { DENETIM } from '@/i18n/tr/panel/denetim';
import { SITE_ISLEM } from '@/i18n/tr/panel/site-islem';
import { ROLLER } from '@/i18n/tr/panel/roller';
import { YETKILER } from '@/i18n/tr/panel/yetkiler';
import { CRM } from '@/i18n/tr/taksonomi/crm';
import { ILAN } from '@/i18n/tr/taksonomi/ilan';
import { TASARIM } from '@/i18n/tr/taksonomi/tasarim';
import { formatlar } from '@/lib/format';
import { THEMES } from '@/theme-engine/themes';
import type { ThemeId } from '@/theme-engine/ids';

/**
 * Denetim kayıtlarının anlatımı: "kim, ne yaptı, ne zaman, neye".
 * Kayıtlarda şifre, token veya oturum bilgisi bulunmaz; burada yalnızca
 * eylem adı, hedef etiketi ve değişen alan adları kullanılır.
 * Yeni bir eylem kodu eklenince etiketi de burada ve i18n/tr/panel/denetim.ts'te yazılır (tests/unit/audit-labels.test.mjs SQL ve TS kaynağını tarar).
 */

export type AuditCategory = 'auth' | 'property' | 'team' | 'settings' | 'content' | 'crm' | 'media' | 'data' | 'platform' | 'site';

type DenetimT = T<typeof DENETIM.tr>;
/** Bir modülün, sayfanın dilindeki çeviricisi (verilmezse Türkçe) */
type Cevir = <D extends Sozluk>(m: Modul<D>) => T<D>;
type Adlar = Record<string, string>;

export const auditCategories = (t: DenetimT): Record<AuditCategory, { label: string; prefixes: string[] }> => ({
  auth: { label: t('grup.auth'), prefixes: ['auth.'] },
  property: { label: t('grup.property'), prefixes: ['property.'] },
  team: { label: t('grup.team'), prefixes: ['member.', 'user.', 'invitation.', 'member_invite.'] },
  settings: { label: t('grup.settings'), prefixes: ['settings.', 'domain.', 'billing_profile.'] },
  content: { label: t('grup.content'), prefixes: ['content.'] },
  crm: { label: t('grup.crm'), prefixes: ['collection.', 'customer.', 'lead.', 'crm.'] },
  media: { label: t('grup.media'), prefixes: ['media.'] },
  data: { label: t('grup.data'), prefixes: ['data.'] },
  platform: { label: t('grup.platform'), prefixes: ['organization.', 'plan.', 'subscription.', 'platform.', 'design_family.', 'monitoring.'] },
  site: { label: t('grup.site'), prefixes: ['site.', 'domain.'] },
});
export const AUDIT_CATEGORIES = auditCategories(trCevirici(DENETIM));

export interface AuditRow {
  action: string;
  actor_label: string | null;
  target_type: string | null;
  target_label: string | null;
  metadata: unknown;
}

function meta(row: AuditRow): Record<string, unknown> {
  return row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata) ? (row.metadata as Record<string, unknown>) : {};
}

/** Kod → ad haritaları, istenen dilde */
function adlar(cevir: Cevir) {
  const t = cevir(DENETIM);
  return {
    alan: etiketHaritasi(DENETIM, 'alan', t) as Adlar,
    uye: etiketHaritasi(DENETIM, 'uye', t) as Adlar,
    siteBolumu: etiketHaritasi(DENETIM, 'siteBolumu', t) as Adlar,
    site: etiketHaritasi(DENETIM, 'site', t) as Adlar,
    siteOzelligi: etiketHaritasi(DENETIM, 'siteOzelligi', t) as Adlar,
    ofis: etiketHaritasi(DENETIM, 'ofis', t) as Adlar,
    karaysTalebi: etiketHaritasi(DENETIM, 'karaysTalebi', t) as Adlar,
    plan: etiketHaritasi(DENETIM, 'plan', t) as Adlar,
    abonelik: etiketHaritasi(DENETIM, 'abonelik', t) as Adlar,
    /** Dışa aktarılan veri (data.exported hedef türü) */
    disaAktarma: etiketHaritasi(DENETIM, 'disaAktarma', t) as Adlar,
    /** Ödeme olayının türü (kind) ya da eski kayıtlarda durumu (status) */
    odemeOlayi: etiketHaritasi(DENETIM, 'odemeOlayi', t) as Adlar,
    odemeSonucu: etiketHaritasi(DENETIM, 'odemeSonucu', t) as Adlar,
    yetki: etiketHaritasi(YETKILER, 'yetki', cevir(YETKILER)) as Adlar,
    rol: etiketHaritasi(ROLLER, 'rol', cevir(ROLLER)) as Adlar,
    ilanDurumu: etiketHaritasi(ILAN, 'durum', cevir(ILAN)) as Adlar,
    kapsam: etiketHaritasi(CRM, 'gorunurluk', cevir(CRM)) as Adlar,
    tema: etiketHaritasi(TASARIM, 'tema', cevir(TASARIM)) as Adlar,
  };
}

const pick = (labels: Adlar, v: unknown) => (v === null || v === undefined || v === '' ? '—' : (labels[String(v)] ?? String(v)));
const joined = (...parts: (string | null | false | undefined)[]) => parts.filter(Boolean).join(' · ') || null;

function bicimler(s: ReturnType<typeof adlar>, cevir: Cevir) {
  const t = cevir(DENETIM);
  const { formatDate, formatNumber } = formatlar(cevir(BICIM));
  return {
    status: (v: unknown) => s.ilanDurumu[String(v)] ?? String(v ?? ''),
    role: (v: unknown) => s.rol[String(v)] ?? String(v ?? ''),
    money: (v: unknown, currency: unknown) => (v === null || v === undefined ? '—' : `${t.locale === 'tr' ? Number(v).toLocaleString('tr-TR') : formatNumber(Number(v))} ${currency === 'USD' ? '$' : currency === 'EUR' ? '€' : '₺'}`),
    plan: (v: unknown) => pick(s.plan, v),
    theme: (v: unknown) => (t.locale === 'tr' ? THEMES[v as ThemeId]?.name : s.tema[String(v)]) ?? String(v ?? s.tema.klasik),
    day: (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? formatDate(v) : '—'),
    fieldList(value: unknown): string | null {
      if (!Array.isArray(value)) return null;
      const names = value.map((f) => s.alan[String(f)] ?? String(f).replace(/_/g, ' ')).slice(0, 6);
      if (!names.length) return null;
      const liste = names.join(', ');
      return value.length > 6 ? t('degisenFazla', { liste, n: value.length - 6 }) : t('degisen', { liste });
    },
    featureDiff(oldV: unknown, newV: unknown): string | null {
      const o = (oldV && typeof oldV === 'object' ? oldV : {}) as Record<string, boolean>;
      const n = (newV && typeof newV === 'object' ? newV : {}) as Record<string, boolean>;
      const keys = [...new Set([...Object.keys(o), ...Object.keys(n)])].filter((k) => o[k] !== n[k]);
      if (!keys.length) return null;
      const v = (x: boolean | undefined) => (x === undefined ? t('plandaki') : x ? t('acik') : t('kapali'));
      return keys.map((k) => `${s.siteOzelligi[k] ?? k}: ${v(o[k])} → ${v(n[k])}`).join(', ');
    },
  };
}

/** Kayda Türkçe yazılan hazır etiketler ("Sürüm 3", "Logo (taslak)") başka dilde karşılığıyla gösterilir; tanınmayan etiket olduğu gibi kalır */
const surumAdi = (etiket: string | null, t: T<typeof DENETIM.tr>) => etiket?.replace(/^Sürüm (\d+)$/, (_, no: string) => t('surumAdi', { no })) ?? null;
function gorselAdi(ad: string, cevir: Cevir): string {
  const kod = Object.entries(etiketHaritasi(SITE_ISLEM, 'gorsel')).find(([, tr]) => tr === ad)?.[0];
  return kod ? (etiketHaritasi(SITE_ISLEM, 'gorsel', cevir(SITE_ISLEM)) as Record<string, string>)[kod] : ad;
}
const taslakGorseli = (etiket: string | null, cevir: Cevir) => {
  const ad = etiket?.match(/^(.+) \(taslak\)$/)?.[1];
  return ad ? `“${gorselAdi(ad, cevir)}”` : etiket ? `“${etiket}”` : '';
};

/** Kayıt için kısa bir cümle ve (varsa) ayrıntı satırı */
export function describeAudit(row: AuditRow, cevir: Cevir = trCevirici): { text: string; detail: string | null; tone: 'neutral' | 'danger' | 'warning' | 'success' } {
  const t = cevir(DENETIM);
  const s = adlar(cevir);
  const { status, role, money, plan, theme, day, fieldList, featureDiff } = bicimler(s, cevir);
  const m = meta(row);
  const target = row.target_label ? `“${row.target_label}”` : '';
  const kisi = target || t('birKullanici');
  switch (row.action) {
    case 'auth.login_success':
      return { text: t('olay.auth.login_success'), detail: null, tone: 'success' };
    case 'auth.login_failed':
      return { text: t('olay.auth.login_failed'), detail: typeof m.email === 'string' ? t('epostaSatiri', { eposta: m.email }) : null, tone: 'danger' };
    case 'auth.login_denied':
      return { text: t('olay.auth.login_denied'), detail: null, tone: 'warning' };
    case 'auth.logout':
      return { text: t('olay.auth.logout'), detail: null, tone: 'neutral' };
    case 'auth.password_changed':
      return { text: t('olay.auth.password_changed'), detail: null, tone: 'neutral' };
    case 'auth.password_reset_requested':
      return { text: t('olay.auth.password_reset_requested'), detail: null, tone: 'neutral' };
    case 'auth.mfa_failed':
      return { text: t('olay.auth.mfa_failed'), detail: null, tone: 'danger' };
    case 'auth.mfa_verified':
      return { text: t('olay.auth.mfa_verified'), detail: null, tone: 'success' };
    case 'auth.forbidden':
      return { text: t('olay.auth.forbidden'), detail: typeof m.permission === 'string' ? t('gerekliYetki', { yetki: s.yetki[m.permission] ?? m.permission }) : null, tone: 'danger' };
    case 'property.created':
      return { text: t('olay.property.created', { hedef: target }), detail: null, tone: 'neutral' };
    case 'property.updated':
      return { text: t('olay.property.updated', { hedef: target }), detail: fieldList(m.fields), tone: 'neutral' };
    case 'property.status_changed':
      return { text: t('olay.property.status_changed', { hedef: target }), detail: `${status(m.from)} → ${status(m.to)}`, tone: 'neutral' };
    case 'property.price_changed':
      return { text: t('olay.property.price_changed', { hedef: target }), detail: `${money(m.from, m.currency)} → ${money(m.to, m.currency)}`, tone: 'neutral' };
    case 'property.deleted':
      return { text: t('olay.property.deleted', { hedef: target }), detail: null, tone: 'warning' };
    case 'property.restored':
      return { text: t('olay.property.restored', { hedef: target }), detail: null, tone: 'neutral' };
    case 'property.purged':
      return { text: t('olay.property.purged', { hedef: target }), detail: null, tone: 'danger' };
    case 'member.added':
      return { text: t('olay.member.added', { hedef: target }), detail: m.role ? t('rolSatiri', { rol: role(m.role) }) : null, tone: 'neutral' };
    case 'member.removed':
      return { text: t('olay.member.removed', { hedef: target }), detail: null, tone: 'warning' };
    case 'member.role_changed':
      return { text: t('olay.member.role_changed', { hedef: target }), detail: `${role(m.from)} → ${role(m.to)}`, tone: 'warning' };
    case 'member.status_changed':
      return { text: t('olay.member.status_changed', { hedef: target }), detail: `${s.uye[String(m.from)] ?? m.from} → ${s.uye[String(m.to)] ?? m.to}`, tone: 'warning' };
    case 'user.created':
      return { text: t('olay.user.created', { hedef: target }), detail: m.role ? t('rolSatiri', { rol: role(m.role) }) : null, tone: 'neutral' };
    case 'invitation.created':
      return { text: t('olay.invitation.created', { hedef: target }), detail: null, tone: 'neutral' };
    case 'invitation.sent':
      // Kayıt e-postadan ÖNCE yazılır (platform_send_owner_invitation): gönderildi denmez. Aynı ad invitation.member_sent'te kullanılır.
      return { text: t('olay.invitation.sent', { hedef: target }), detail: null, tone: 'neutral' };
    case 'invitation.resent':
      return { text: t('olay.invitation.resent', { hedef: target }), detail: t('oncekiBaglanti'), tone: 'neutral' };
    case 'invitation.revoked':
      return { text: t('olay.invitation.revoked', { hedef: target }), detail: null, tone: 'warning' };
    case 'invitation.accepted':
      return { text: t('olay.invitation.accepted'), detail: null, tone: 'success' };
    case 'invitation.activation_failed':
      return { text: t('olay.invitation.activation_failed'), detail: null, tone: 'danger' };
    case 'invitation.member_sent':
      // Kayıt e-postadan ÖNCE yazılır: gönderildi denmez
      return { text: t(m.resent ? 'olay.invitation.resent' : 'olay.invitation.sent', { hedef: target }), detail: m.resent ? t('oncekiBaglanti') : null, tone: 'neutral' };
    case 'member_invite.sent':
      return {
        text: t(m.resent ? 'olay.member_invite.resent' : 'olay.member_invite.sent', { hedef: target }),
        detail: joined(m.role ? t('rolSatiri', { rol: role(m.role) }) : null, m.resent ? t('oncekiBaglanti') : null),
        tone: 'neutral',
      };
    case 'member_invite.revoked':
      return { text: t('olay.member_invite.revoked', { hedef: target }), detail: null, tone: 'warning' };
    case 'member_invite.accepted':
      return { text: t('olay.member_invite.accepted'), detail: m.role ? t('rolSatiri', { rol: role(m.role) }) : null, tone: 'success' };
    case 'member_invite.declined':
      return { text: t('olay.member_invite.declined', { hedef: target }), detail: null, tone: 'warning' };
    case 'user.mfa_enabled':
      return { text: t('olay.user.mfa_enabled'), detail: null, tone: 'success' };
    case 'user.mfa_disabled':
      return { text: t('olay.user.mfa_disabled'), detail: null, tone: 'warning' };
    case 'user.mfa_reset':
      return { text: t('olay.user.mfa_reset', { hedef: target }), detail: null, tone: 'warning' };
    case 'user.password_reset':
      // G-SEC-11 sonrası: şifre kimsenin bilmediği değere çevrilir, kişiye şifre belirleme bağlantısı e-postalanır (eski kayıtlarda alan yok)
      return {
        text: t('olay.user.password_reset', { hedef: kisi }),
        detail: m.recovery_email === 'ok' ? t('sifreBaglantisi') : null,
        tone: 'warning',
      };
    case 'user.mfa_reset_incomplete':
      return { text: t('olay.user.mfa_reset_incomplete', { hedef: kisi }), detail: null, tone: 'danger' };
    case 'user.mfa_reset_failed':
      return { text: t('olay.user.mfa_reset_failed', { hedef: kisi }), detail: null, tone: 'warning' };
    case 'user.password_reset_failed':
      return { text: t('olay.user.password_reset_failed', { hedef: kisi }), detail: null, tone: 'warning' };
    case 'user.reset_link_resent':
      return { text: t('olay.user.reset_link_resent', { hedef: kisi }), detail: t('oncekiBaglantilar'), tone: 'neutral' };
    case 'user.reset_link_failed':
      return {
        text: t('olay.user.reset_link_failed', { hedef: kisi }),
        detail: t('oturumlarKapandi'),
        tone: 'danger',
      };
    case 'user.reset_attempt':
      return { text: t(m.kind === 'mfa' ? 'olay.user.reset_attempt.mfa' : 'olay.user.reset_attempt', { hedef: kisi }), detail: null, tone: 'neutral' };
    case 'user.reset_denied':
      return { text: t('olay.user.reset_denied', { hedef: kisi }), detail: null, tone: 'danger' };
    case 'settings.updated':
      return { text: t('olay.settings.updated'), detail: fieldList(m.fields), tone: 'neutral' };
    case 'site.draft_saved':
      return {
        text: target ? t('olay.site.draft_saved.bolum', { bolum: s.siteBolumu[String(row.target_label)] ?? String(row.target_label) }) : t('olay.site.draft_saved'),
        detail:
          Array.isArray(m.fields) && m.fields.length
            ? fieldList(m.fields)
            : m.old !== undefined && m.new !== undefined && (m.old || m.new)
              ? t('temaSatiri', { eski: theme(m.old), yeni: theme(m.new) })
              : null,
        tone: 'neutral',
      };
    case 'site.published':
      return {
        text: t('olay.site.published', { surum: surumAdi(row.target_label, t) ?? t('yeniSurum') }),
        detail: m.old_theme !== m.new_theme && m.new_theme ? t('temaSatiri', { eski: theme(m.old_theme), yeni: theme(m.new_theme) }) : typeof m.note === 'string' && m.note ? t('notSatiri', { not: m.note }) : null,
        tone: 'success',
      };
    case 'site.rolled_back':
      return { text: t('olay.site.rolled_back', { surum: String(surumAdi(row.target_label, t)) }), detail: m.new_version ? t('yeniSurumSatiri', { no: String(m.new_version) }) : null, tone: 'warning' };
    case 'site.draft_discarded':
      return { text: t('olay.site.draft_discarded'), detail: null, tone: 'neutral' };
    case 'site.status_changed':
      return { text: t('olay.site.status_changed'), detail: `${s.site[String(m.old)] ?? m.old ?? '—'} → ${s.site[String(m.new)] ?? m.new}`, tone: 'warning' };
    case 'site.features_changed':
      return { text: t('olay.site.features_changed'), detail: featureDiff(m.old, m.new), tone: 'warning' };
    case 'site.brand_updated':
      return { text: t('olay.site.brand_updated'), detail: fieldList(m.fields), tone: 'neutral' };
    case 'site.branding_uploaded': {
      // Kaldırma da aynı kodla yazılır (api/platform/branding DELETE); farkı yalnız etiketin sonu gösterir
      const removed = row.target_label?.match(/^(.+) kaldırıldı \(taslak\)$/);
      if (removed) return { text: t('olay.site.branding_removed', { ad: gorselAdi(removed[1], cevir) }), detail: null, tone: 'neutral' };
      return { text: t('olay.site.branding_uploaded', { ad: (t.locale === 'tr' ? target : taslakGorseli(row.target_label, cevir)) || t('markaGorseli') }), detail: null, tone: 'neutral' };
    }
    case 'site.design_applied':
      return { text: t('olay.site.design_applied'), detail: m.version ? t('surumSatiri', { no: String(m.version) }) : null, tone: 'success' };
    case 'site.design_families_changed':
      return {
        text: t('olay.site.design_families_changed'),
        detail: Array.isArray(m.old) && Array.isArray(m.new) ? t('tasarimSayisi', { eski: m.old.length, yeni: m.new.length }) : null,
        tone: 'neutral',
      };
    case 'site.setup_completed':
      return { text: t('olay.site.setup_completed'), detail: m.version ? t('surumSatiri', { no: String(m.version) }) : null, tone: 'success' };
    case 'site.setup_reopened':
      return { text: t('olay.site.setup_reopened'), detail: null, tone: 'warning' };
    case 'design_family.toggled':
      return {
        text: t(m.enabled ? 'olay.design_family.on' : 'olay.design_family.off'),
        detail: row.target_label ? t('tasarimKimligi', { ad: row.target_label }) : null,
        tone: m.enabled ? 'neutral' : 'warning',
      };
    case 'domain.checked':
      return { text: t('olay.domain.checked', { hedef: target }), detail: null, tone: 'neutral' };
    case 'domain.verified':
      return { text: t('olay.domain.verified', { hedef: target }), detail: null, tone: 'success' };
    case 'domain.activated':
      return { text: t('olay.domain.activated', { hedef: target }), detail: m.manual ? t('elleOnay') : null, tone: 'success' };
    case 'domain.added':
      return { text: t('olay.domain.added', { hedef: target }), detail: null, tone: 'neutral' };
    case 'domain.removed':
      return { text: t('olay.domain.removed', { hedef: target }), detail: null, tone: 'warning' };
    case 'domain.updated':
      return { text: t('olay.domain.updated', { hedef: target }), detail: null, tone: 'neutral' };
    case 'content.updated':
      return { text: t('olay.content.updated', { hedef: target }), detail: fieldList(m.fields), tone: 'neutral' };
    case 'content.published':
      return { text: t('olay.content.published', { hedef: target }), detail: null, tone: 'success' };
    case 'content.deleted':
      return { text: t('olay.content.deleted', { hedef: target }), detail: null, tone: 'warning' };
    case 'collection.created':
      return { text: t('olay.collection.created', { hedef: target }), detail: null, tone: 'neutral' };
    case 'collection.revoked':
      return { text: t('olay.collection.revoked', { hedef: target }), detail: null, tone: 'neutral' };
    case 'collection.deleted':
      return { text: t('olay.collection.deleted', { hedef: target }), detail: null, tone: 'warning' };
    case 'customer.deleted':
      return { text: t('olay.customer.deleted', { hedef: target }), detail: null, tone: 'warning' };
    case 'customer.merged':
      return {
        text: t('olay.customer.merged'),
        detail: t('tasinanKayitlar', { talep: Number(m.leads ?? 0), randevu: Number(m.appointments ?? 0), secki: Number(m.collections ?? 0) }),
        tone: 'warning',
      };
    case 'customer.anonymized':
      return { text: t('olay.customer.anonymized'), detail: null, tone: 'warning' };
    case 'customer.purged':
      return { text: t('olay.customer.purged'), detail: null, tone: 'danger' };
    case 'crm.transferred':
      return {
        text: m.to ? t('olay.crm.transferred') : t('olay.crm.unassigned'),
        detail: t('devredilenKayitlar', { musteri: Number(m.customers ?? 0), talep: Number(m.leads ?? 0), randevu: Number(m.appointments ?? 0) }),
        tone: 'warning',
      };
    case 'crm.scope_changed':
      return {
        text: t('olay.crm.scope_changed'),
        detail: `${s.kapsam[String(m.from)] ?? '—'} → ${s.kapsam[String(m.to)] ?? '—'}`,
        tone: 'warning',
      };
    case 'lead.deleted':
      return { text: t('olay.lead.deleted'), detail: null, tone: 'warning' };
    case 'media.deleted':
      return { text: t('olay.media.deleted'), detail: null, tone: 'neutral' };
    case 'data.exported':
      return { text: row.target_type ? t('olay.data.exported.tur', { tur: pick(s.disaAktarma, row.target_type) }) : t('olay.data.exported'), detail: row.target_label, tone: 'warning' };
    case 'organization.created':
      return { text: t('olay.organization.created', { hedef: target }), detail: null, tone: 'neutral' };
    case 'organization.status_changed':
      return { text: t('olay.organization.status_changed', { hedef: target }), detail: m.from || m.to ? `${pick(s.ofis, m.from)} → ${pick(s.ofis, m.to)}` : null, tone: 'warning' };
    case 'plan.updated':
      return { text: t('olay.plan.updated', { hedef: target }), detail: null, tone: 'neutral' };
    case 'platform.lead_updated':
      return { text: t('olay.platform.lead_updated'), detail: m.old_status || m.new_status ? `${pick(s.karaysTalebi, m.old_status)} → ${pick(s.karaysTalebi, m.new_status)}` : null, tone: 'neutral' };
    case 'platform.settings_updated':
      return { text: t('olay.platform.settings_updated'), detail: null, tone: 'neutral' };
    case 'subscription.changed':
      // Tetikleyici her abonelik satırı değişikliğinde yazar (uzatma, durum, plan): yalnız plan değişti denmez
      return {
        text: t('olay.subscription.changed'),
        detail: joined(row.target_label ? t('planSatiri', { plan: plan(row.target_label) }) : null, m.status ? t('durumSatiri', { durum: pick(s.abonelik, m.status) }) : null),
        tone: 'neutral',
      };
    case 'subscription.plan_set':
      return {
        text: t('olay.subscription.plan_set'),
        detail: joined(t('planSatiri', { plan: plan(m.plan) }), t('durumSatiri', { durum: pick(s.abonelik, m.status) }), m.renewal_at ? t('donemSonu', { tarih: day(m.renewal_at) }) : null),
        tone: 'neutral',
      };
    case 'subscription.trial_end_set':
      return { text: t('olay.subscription.trial_end_set'), detail: `${day(m.from)} → ${day(m.to)}`, tone: 'neutral' };
    case 'subscription.trial_plan_changed':
      return { text: t('olay.subscription.trial_plan_changed'), detail: joined(`${plan(m.plan_from)} → ${plan(m.plan_to)}`, t('denemeBitisi', { tarih: day(m.trial_ends_at) })), tone: 'neutral' };
    case 'subscription.extended':
      return { text: t('olay.subscription.extended'), detail: t('donemSonuDegisti', { eski: day(m.period_end_from), yeni: day(m.period_end_to) }), tone: 'neutral' };
    case 'subscription.extension_rejected':
      return {
        text: t('olay.subscription.extension_rejected'),
        detail: m.reason === 'org_not_active' ? t('ofisEtkinDegil', { durum: pick(s.ofis, m.org_status) }) : null,
        tone: 'warning',
      };
    case 'subscription.payment_event':
      // Elle uzatma da bu kaydı üretir: elle olayda tahsilat iddiası yapılmaz
      return {
        text: t('olay.subscription.payment_event'),
        detail: joined(m.provider === 'manual' ? t('elleOlay') : pick(s.odemeOlayi, m.kind ?? m.status), m.result ? t('sonucSatiri', { sonuc: pick(s.odemeSonucu, m.result) }) : null),
        tone: 'neutral',
      };
    case 'subscription.payment_unmatched':
      return { text: t('olay.subscription.payment_unmatched'), detail: m.kind ? pick(s.odemeOlayi, m.kind) : null, tone: 'warning' };
    case 'billing_profile.created':
      return { text: t('olay.billing_profile.created'), detail: null, tone: 'neutral' };
    case 'billing_profile.updated':
      return { text: t('olay.billing_profile.updated'), detail: fieldList(m.fields), tone: 'neutral' };
    case 'billing_profile.deleted':
      return { text: t('olay.billing_profile.deleted'), detail: null, tone: 'warning' };
    case 'platform.online_payments':
      return { text: t(m.to ? 'olay.online_payments.on' : 'olay.online_payments.off'), detail: null, tone: 'warning' };
    case 'monitoring.test':
      return { text: t('olay.monitoring.test'), detail: null, tone: 'neutral' };
    default:
      return { text: row.action, detail: target || null, tone: 'neutral' };
  }
}


/** Hedef kaydın yönetim panelindeki sayfası (varsa) */
export function auditTargetHref(row: { target_type: string | null; target_id: string | null; action: string }): string | null {
  const id = row.target_id ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  if (row.target_type === 'property' && row.action !== 'olay.property.purged') return `/admin/ilanlar/${id}`;
  if (row.target_type === 'collection' && row.action !== 'olay.collection.deleted') return `/admin/koleksiyonlar/${id}`;
  return null;
}
