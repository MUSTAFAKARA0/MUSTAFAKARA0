/**
 * UI-10 A1 — Renk okunabilirlik raporu (site, panel, giriş ekranı).
 *
 * Ofisin seçtiği ham renk ile sistemin gerçekte kullandığı (otomatik düzeltilmiş) renk ayrı ölçülür:
 * - `raw`: ham ana / vurgu renginin aynı zeminde vereceği oran (düzeltme olmasaydı),
 * - `final`: sistemin kullandığı renkle oran (her zaman hedefin üstünde; panel-theme ve theme garantisi),
 * - `adjusted`: sistem rengi ham renkten farklı mı ("otomatik ayarlandı").
 * Yalnız okur: buildTheme / buildPanelTheme / buildAuthTheme çıktısını değiştirmez.
 */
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

export const SURFACE_LABEL: Record<ContrastSurface, string> = { site: 'Site', panel: 'Panel', giris: 'Giriş ekranı' };

function row(surface: ContrastSurface, label: string, target: number, rawFg: string, fg: string, bg: string): ContrastRow {
  return { surface, label, target, raw: contrastRatio(rawFg, bg), final: contrastRatio(fg, bg), fg, bg, adjusted: rawFg !== fg };
}

/** Rengin üzerinde düz (beyaz/siyah) yazı: ham durumda hangisi daha iyiyse o sayılır (düzeltme dolgu rengindedir) */
function fillRow(surface: ContrastSurface, label: string, rawFill: string, fill: string, fg: string): ContrastRow {
  const rawBest = Math.max(contrastRatio(rawFill, '#ffffff'), contrastRatio(rawFill, '#000000'));
  return { surface, label, target: 4.5, raw: rawBest, final: contrastRatio(fill, fg), fg, bg: fill, adjusted: rawFill !== fill };
}

export function buildContrastReport(primaryColor: string | null | undefined, accentColor: string | null | undefined): ContrastRow[] {
  const P = safeColor(primaryColor, PANEL_DEFAULT_PRIMARY);
  const A = safeColor(accentColor, PANEL_DEFAULT_ACCENT);
  const site = buildTheme(P, A);
  const light = buildPanelTheme(P, A, 'light');
  const dark = buildPanelTheme(P, A, 'dark');
  const auth = buildAuthTheme(P, A);
  return [
    fillRow('site', 'Buton yazısı', P, site.primary, site.primaryFg),
    row('site', 'Beyaz zeminde bağlantı', 4.5, P, site.primaryInk, '#ffffff'),
    row('site', 'Beyaz zeminde vurgu yazısı', 4.5, A, site.accentInk, '#ffffff'),
    fillRow('site', 'Vurgu rozeti yazısı', A, site.accent, site.accentFg),
    row('panel', 'Açık temada marka yazısı', 4.5, P, light.brandText, light.bg),
    fillRow('panel', 'Açık temada buton yazısı', P, light.brand, light.onBrand),
    row('panel', 'Koyu temada marka yazısı', 4.5, P, dark.brandText, dark.bg),
    row('panel', 'Yan menü yazısı', 7, light.sideInk2, light.sideInk2, light.sideBg),
    row('giris', 'Pafta çizgisi', 3, P, auth.pl, auth.sideBg),
    fillRow('giris', 'Monogram yazısı', P, auth.mark, auth.onMark),
  ];
}

/** Türkçe oran etiketi: "4,8:1" */
export function formatRatio(ratio: number): string {
  return `${(Math.floor(ratio * 10) / 10).toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}:1`;
}
