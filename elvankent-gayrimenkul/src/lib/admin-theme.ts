/**
 * Ofis paneli açık/koyu tema tercihi (KARAYS 2.0, PR-3). Varsayılan AÇIK; koyu isteğe bağlıdır.
 * Yalnızca ofis paneli kökü (src/app/admin/layout.tsx) <html data-theme> yazar; platform ve karay kökleri bu betiği
 * yüklemez. Hareket seviyesi saklanmaz; cihazdan ve "hareketi azalt" ayarından türer (src/lib/motion/level.ts).
 */
export type AdminTheme = 'light' | 'dark';

export const ADMIN_THEME_KEY = 'ky:admin-theme';

export function parseAdminTheme(raw: string | null | undefined): AdminTheme {
  return raw === 'dark' ? 'dark' : 'light';
}

/** Hidratasyondan ÖNCE çalışan satır içi betik: tercih <html data-theme> olarak yazılır (ilk boyamada yanlış tema yok) */
export const ADMIN_THEME_BOOT_SCRIPT = `try{var t=null;try{t=localStorage.getItem('${ADMIN_THEME_KEY}')}catch(e){}document.documentElement.setAttribute('data-theme',t==='dark'?'dark':'light')}catch(e){}`;
