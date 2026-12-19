import { buildTheme, themeCss } from '@/platform/branding/theme';

/**
 * KARAYS tanıtım sayfasının (APEX + SIGNATURE, 2027) paylaşılan bileşen tokenları: sayfadaki ortak bileşenler (çerez bildirimi gibi,
 * Tailwind tokenlarını kullananlar) ve belge köküne taşan pencereler D paletiyle boyanır. Sayfanın kendi renkleri
 * src/app/karay/karay.css içindeki --ky-* jetonlarındadır (ham renk yalnızca orada ve burada).
 * Seçici yalnızca .karay-site kökünün bulunduğu sayfada etkindir; platform konsolu, ofis paneli ve kiracı siteleri etkilenmez.
 */
export const KARAY_THEME = {
  primary: '#004cfa',
  accent: '#14213d',
  background: '#ffffff',
  foreground: '#111827',
  mutedForeground: '#5a697d',
  surfaceMuted: '#f5f7fb',
  border: '#dce2eb',
  borderStrong: '#c5cedb',
} as const;

export const KARAY_SCOPE = '.karay-site,:root:has(.karay-site)';

export function karayThemeCss(fontFamily: string, displayFamily: string = fontFamily): string {
  const clean = (f: string) => f.replace(/[^\w\s,'"-]/g, '');
  const font = clean(fontFamily);
  const display = clean(displayFamily);
  const t = KARAY_THEME;
  return `${themeCss(buildTheme(t.primary, t.accent), KARAY_SCOPE)}${KARAY_SCOPE}{--font-sans-face:${font};--font-display-face:${display};--background:${t.background};--foreground:${t.foreground};--muted-foreground:${t.mutedForeground};--surface-muted:${t.surfaceMuted};--border:${t.border};--border-strong:${t.borderStrong};}`;
}
