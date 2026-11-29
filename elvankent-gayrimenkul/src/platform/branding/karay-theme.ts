import { buildTheme, themeCss } from '@/platform/branding/theme';

/**
 * KARAYS tanıtım sayfasının (D "Gün Işığı") paylaşılan bileşen tokenları: sayfadaki ortak bileşenler (çerez bildirimi gibi,
 * Tailwind tokenlarını kullananlar) ve belge köküne taşan pencereler D paletiyle boyanır. Sayfanın kendi renkleri
 * src/app/karay/karay.css içindeki --ky-* jetonlarındadır (ham renk yalnızca orada ve burada).
 * Seçici yalnızca .karay-site kökünün bulunduğu sayfada etkindir; platform konsolu, ofis paneli ve kiracı siteleri etkilenmez.
 */
export const KARAY_THEME = {
  primary: '#004cfa',
  accent: '#f5a524',
  background: '#ffffff',
  foreground: '#0a1a3c',
  mutedForeground: '#50628a',
  surfaceMuted: '#f3f8ff',
  border: '#cfddf0',
  borderStrong: '#b7c9e6',
} as const;

export const KARAY_SCOPE = '.karay-site,:root:has(.karay-site)';

export function karayThemeCss(fontFamily: string): string {
  const font = fontFamily.replace(/[^\w\s,'"-]/g, '');
  const t = KARAY_THEME;
  return `${themeCss(buildTheme(t.primary, t.accent), KARAY_SCOPE)}${KARAY_SCOPE}{--font-sans-face:${font};--font-display-face:${font};--background:${t.background};--foreground:${t.foreground};--muted-foreground:${t.mutedForeground};--surface-muted:${t.surfaceMuted};--border:${t.border};--border-strong:${t.borderStrong};}`;
}
