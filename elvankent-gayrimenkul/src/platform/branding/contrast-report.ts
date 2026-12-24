/**
 * UI-10 A1 — Renk okunabilirlik raporu (site, panel, giriş ekranı).
 *
 * Ofisin seçtiği ham renk ile sistemin gerçekte kullandığı (otomatik düzeltilmiş) renk ayrı ölçülür:
 * - `raw`: ham ana / vurgu renginin aynı zeminde vereceği oran (düzeltme olmasaydı),
 * - `final`: sistemin kullandığı renkle oran (her zaman hedefin üstünde; panel-theme ve theme garantisi),
 * - `adjusted`: sistem rengi ham renkten farklı mı ("otomatik ayarlandı").
 * Yalnız okur: buildTheme / buildPanelTheme / buildAuthTheme çıktısını değiştirmez.
 */
import { trCevirici, type Locale, type T } from '@/i18n/cekirdek';
import { MARKA_FORMU } from '@/i18n/tr/panel/marka-formu';
import { buildAuthTheme, buildPanelTheme, PANEL_DEFAULT_ACCENT, PANEL_DEFAULT_PRIMARY } from '@/platform/branding/panel-theme';
import { buildTheme, contrastRatio, safeColor } from '@/platform/branding/theme';

export type ContrastSurface = 'site' | 'panel' | 'giris';

export interface ContrastRow {
  surface: ContrastSurface;
  label: string;
  /** Hedef oran (metin 4,5; büyük yazı / çizgi 3) */
  target: number;
  /** Ham rengin aynı zeminde vereceği oran */
  raw: number;
  /** Sistemin kullandığı renkle oran */
  final: number;
  /** Kullanılan ön plan ve zemin (#rrggbb) */
  fg: string;
  bg: string;
  adjusted: boolean;
}

export const yuzeyAdi = (t: T<typeof MARKA_FORMU.tr>): Record<ContrastSurface, string> => ({ site: t('yuzey.site'), panel: t('yuzey.panel'), giris: t('yuzey.giris') });

function row(surface: ContrastSurface, label: string, target: number, rawFg: string, fg: string, bg: string): ContrastRow {
  return { surface, label, target, raw: contrastRatio(rawFg, bg), final: contrastRatio(fg, bg), fg, bg, adjusted: rawFg !== fg };
}

/** Rengin üzerinde düz (beyaz/siyah) yazı: ham durumda hangisi daha iyiyse o sayılır (düzeltme dolgu rengindedir) */
function fillRow(surface: ContrastSurface, label: string, rawFill: string, fill: string, fg: string): ContrastRow {
  const rawBest = Math.max(contrastRatio(rawFill, '#ffffff'), contrastRatio(rawFill, '#000000'));
  return { surface, label, target: 4.5, raw: rawBest, final: contrastRatio(fill, fg), fg, bg: fill, adjusted: rawFill !== fill };
}

export function buildContrastReport(primaryColor: string | null | undefined, accentColor: string | null | undefined, t: T<typeof MARKA_FORMU.tr> = trCevirici(MARKA_FORMU)): ContrastRow[] {
  const P = safeColor(primaryColor, PANEL_DEFAULT_PRIMARY);
  const A = safeColor(accentColor, PANEL_DEFAULT_ACCENT);
  const site = buildTheme(P, A);
  const light = buildPanelTheme(P, A, 'light');
  const dark = buildPanelTheme(P, A, 'dark');
  const auth = buildAuthTheme(P, A);
  return [
    fillRow('site', t('oran.dugme'), P, site.primary, site.primaryFg),
    row('site', t('oran.baglanti'), 4.5, P, site.primaryInk, '#ffffff'),
    row('site', t('oran.vurgu'), 4.5, A, site.accentInk, '#ffffff'),
    fillRow('site', t('oran.rozet'), A, site.accent, site.accentFg),
    row('panel', t('oran.acikMarka'), 4.5, P, light.brandText, light.bg),
    fillRow('panel', t('oran.acikDugme'), P, light.brand, light.onBrand),
    row('panel', t('oran.koyuMarka'), 4.5, P, dark.brandText, dark.bg),
    row('panel', t('oran.yanMenu'), 7, light.sideInk2, light.sideInk2, light.sideBg),
    row('giris', t('oran.cizgi'), 3, P, auth.pl, auth.sideBg),
    fillRow('giris', t('oran.monogram'), P, auth.mark, auth.onMark),
  ];
}

/** Oran etiketi: "4,8:1"; İngilizcede "4.8:1" */
export function formatRatio(ratio: number, locale: Locale = 'tr'): string {
  return `${(Math.floor(ratio * 10) / 10).toLocaleString(locale === 'tr' ? 'tr-TR' : 'en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}:1`;
}
