/**
 * PILOT · İlk kurulum (bekleyen migration I: supabase/pending/20261108000005_org_setup.sql) — saf durum modülü.
 * Veritabanına / ortama bakmaz; sunucu (setup.ts), panel düzeni, kurulum sayfası ve KARAYS konsolu AYNI kuralları kullanır.
 *
 * Durum veritabanındadır (organization_setup); tarayıcı belleği kullanılmaz. Kurallar:
 *   • Satır yok (migration uygulanmamış ya da konsol dışı açılmış ofis) → eski davranış: akış yok, kilit yok
 *   • setup_completed + origin 'legacy' (migration'dan önce var olan ofis) → akış yok, kilit yok
 *   • setup_completed + origin 'onboarding' → akış yok, tasarım ailesi / tema / palet (renkler) / yazı tipi / ana-vurgu marka
 *     rengi ofis için KİLİTLİ (logo, favicon, ad, slogan, iletişim, metinler, menü, SEO serbest)
 *   • diğer durumlar → settings.manage yetkili kullanıcı /admin/kurulum'a yönlenir
 */
import { KURULUM } from '@/i18n/tr/panel/kurulum';

export const SETUP_STATES = ['setup_pending', 'theme_selection_pending', 'theme_selected', 'setup_completed', 'reopened_by_platform'] as const;
export type SetupState = (typeof SETUP_STATES)[number];
export type SetupOrigin = 'legacy' | 'onboarding';

export interface OrgSetup {
  state: SetupState;
  origin: SetupOrigin;
  /** Kalınan adım (0–5): devam edildiğinde buradan açılır */
  step: number;
  /** Aday ya da kurulumda seçilmiş aile */
  selectedFamily: string | null;
  completedAt: string | null;
  reopenedAt: string | null;
}

/** Kurulum adımları (sıra = adım numarası); etiket Türkçesidir, ekranda `t(`adim.${key}`)` (sözlük panel/kurulum) */
const STEP_KEYS = ['welcome', 'office', 'design', 'palette', 'preview', 'confirm'] as const;
export const SETUP_STEPS = STEP_KEYS.map((key) => ({ key, label: KURULUM.tr[`adim.${key}`] }));
export const LAST_SETUP_STEP = SETUP_STEPS.length - 1;

const FAMILY_ID = /^[a-z0-9-]{1,40}$/;
/** Palet kimliği (theme-engine/palettes whitelist'i sunucuda ayrıca doğrulanır) */
export const PALETTE_ID = /^[a-z0-9-]{1,40}$/;

/** Veritabanı satırını güvenle çözer; bozuk / bilinmeyen değer → null (eski davranış, kimse akışa zorlanmaz) */
export function parseOrgSetup(raw: unknown): OrgSetup | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const state = SETUP_STATES.find((s) => s === r.state);
  if (!state) return null;
  const origin: SetupOrigin = r.origin === 'legacy' ? 'legacy' : 'onboarding';
  const step = typeof r.step === 'number' && Number.isInteger(r.step) ? Math.min(Math.max(r.step, 0), LAST_SETUP_STEP) : 0;
  const family = typeof r.selected_family === 'string' && FAMILY_ID.test(r.selected_family) ? r.selected_family : null;
  return {
    state,
    origin,
    step,
    selectedFamily: family,
    completedAt: typeof r.completed_at === 'string' ? r.completed_at : null,
    reopenedAt: typeof r.reopened_at === 'string' ? r.reopened_at : null,
  };
}

/** Kurulum akışı açık mı (tamamlanmamış) */
export function setupRequired(setup: OrgSetup | null): boolean {
  return !!setup && setup.state !== 'setup_completed';
}

/** Kullanıcı ilk girişte kurulum akışına yönlenmeli mi: yalnız ayar yetkisi olan (sahip / yönetici) */
export function shouldRedirectToSetup(setup: OrgSetup | null, canManageSettings: boolean): boolean {
  return canManageSettings && setupRequired(setup);
}

/** Tasarım ailesi / tema ofis kullanıcıları için kilitli mi */
export function designLocked(setup: OrgSetup | null): boolean {
  return !!setup && setup.state === 'setup_completed' && setup.origin === 'onboarding';
}

/**
 * Kilit kapsamı (veritabanındaki site_configs_design_lock ile AYNI): tema (theme), tasarım ailesi (style.origin.family),
 * palet (colors), yazı tipi (typography) ve ana / vurgu marka rengi (brand.primary_color, brand.accent_color).
 * Serbest kalanlar: logo, favicon, ofis adı, slogan, iletişim, metinler, menü, SEO, bileşen stilleri (style'ın diğer anahtarları).
 */
export const LOCKED_DESIGN_KEYS = ['theme', 'style.origin.family', 'colors', 'typography', 'brand.primary_color', 'brand.accent_color'] as const;

/** Bölüm yazımı kilitli değeri değiştirebilecek mi (yalnız bu bölümlerde mevcut değer okunur) */
export function sectionTouchesLockedKeys(section: string): boolean {
  return section === 'theme' || section === 'style' || section === 'colors' || section === 'typography';
}

export interface LockedDesignValues {
  draftTheme: string | null;
  publishedTheme: string | null;
  draftFamily: string | null;
  publishedFamily: string | null;
  /** colors / typography bölümleri (ham jsonb; yok = null) */
  draftColors?: unknown;
  publishedColors?: unknown;
  draftTypography?: unknown;
  publishedTypography?: unknown;
}

/** Anahtar sırasından bağımsız, undefined = null karşılaştırma anahtarı */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v as object)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v === undefined ? null : v);
}

/** Yazılan değer mevcut taslak ya da yayın değerinden biri mi (yayınla / taslağı geri al serbest) */
function isKnownValue(value: unknown, draft: unknown, published: unknown): boolean {
  const c = canonical(value);
  return c === canonical(draft) || c === canonical(published);
}

/**
 * Marka ana / vurgu rengi bu değere çevrilir mi: değer canlı (organization_settings) ya da bekleyen taslak
 * değerinden biriyse değişiklik değildir (form aynı değerleri geri gönderir). Renk karşılaştırması harf büyüklüğünden bağımsız.
 */
export function isLockedBrandColorChange(
  input: { primary_color?: string | null; accent_color?: string | null },
  current: { livePrimary: string | null; liveAccent: string | null; draftPrimary?: string | null; draftAccent?: string | null },
): boolean {
  const same = (value: string | null | undefined, live: string | null, draft: string | null | undefined) => {
    if (value === undefined) return true; // alan gönderilmedi: değişmez
    const v = (value ?? '').toLowerCase();
    return v === (live ?? '').toLowerCase() || (draft != null && v === draft.toLowerCase());
  };
  return !same(input.primary_color, current.livePrimary, current.draftPrimary) || !same(input.accent_color, current.liveAccent, current.draftAccent);
}

function familyOf(style: unknown): string | null {
  const origin = style && typeof style === 'object' ? (style as { origin?: unknown }).origin : null;
  const family = origin && typeof origin === 'object' ? (origin as { family?: unknown }).family : null;
  return typeof family === 'string' ? family : null;
}

/**
 * Bu yazım kilitli bir değeri YENİ bir değere çevirir mi. Veritabanıyla aynı kural: mevcut taslak ya da yayındaki
 * değerden biri yazılabilir (yayınla / taslağı geri al), başka bir tema / aile yazılamaz.
 */
export function isLockedDesignChange(section: string, value: unknown, current: LockedDesignValues): boolean {
  if (section === 'theme') {
    const theme = typeof value === 'string' ? value : null;
    return theme !== current.draftTheme && theme !== current.publishedTheme;
  }
  if (section === 'style') {
    const family = familyOf(value);
    return family !== current.draftFamily && family !== current.publishedFamily;
  }
  if (section === 'colors') return !isKnownValue(value, current.draftColors, current.publishedColors);
  if (section === 'typography') return !isKnownValue(value, current.draftTypography, current.publishedTypography);
  return false;
}

/**
 * Akışın açılacağı adım: kaydedilmiş adım; aday aile yoksa tasarım adımına döner. Palet sunucuda ADAY olarak saklanmaz
 * (yalnız onayda yazılır): palet adımından sonra kalınmışsa akış palet adımında açılır, palet yeniden onaylanır.
 */
export function resumeStep(setup: OrgSetup): number {
  if (setup.step > DESIGN_STEP && !setup.selectedFamily) return DESIGN_STEP;
  return Math.min(setup.step, PALETTE_STEP);
}

/** Tasarım adımının numarası (SETUP_STEPS içinde 'design') */
export const DESIGN_STEP = SETUP_STEPS.findIndex((s) => s.key === 'design');
/** Palet adımının numarası (tasarımdan hemen sonra) */
export const PALETTE_STEP = SETUP_STEPS.findIndex((s) => s.key === 'palette');

/**
 * Sunucuya "seçim" olarak yazılacak aile. Ekranda önceden işaretli gelen aile (ofisin mevcut / varsayılan tasarımı) bir
 * SEÇİM DEĞİLDİR: emlakçı tasarım adımından ileri geçtiğinde (önizleme / tamamla) onaylanmış olur. Tasarım adımına
 * girerken ya da geri dönerken aile gönderilmez; durum 'theme_selection_pending' kalır (veritabanı önceki onaylı seçimi
 * korur). İstemci ve sunucu işlemi aynı kuralı uygular.
 */
export function familyToRecord(step: number, family: string | null): string | null {
  return step > DESIGN_STEP ? family : null;
}

/** İlk açılışta seçili gelecek aile: aday (izinliyse) → sitenin mevcut ailesi (izinliyse) → ilk izinli */
export function initialFamily(allowed: readonly string[], candidate: string | null, current: string | null): string | null {
  if (candidate && allowed.includes(candidate)) return candidate;
  if (current && allowed.includes(current)) return current;
  return allowed[0] ?? null;
}

/** Konsolda gösterilen durum etiketi */
export const SETUP_STATE_LABELS: Record<SetupState, string> = {
  setup_pending: 'Kurulum bekliyor',
  theme_selection_pending: 'Tasarım seçimi bekliyor',
  theme_selected: 'Tasarım seçildi, onay bekliyor',
  setup_completed: 'Kurulum tamamlandı',
  reopened_by_platform: 'KARAYS tarafından yeniden açıldı',
};
