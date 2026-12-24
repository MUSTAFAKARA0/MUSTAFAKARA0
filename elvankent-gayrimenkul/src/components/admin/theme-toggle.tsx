'use client';

import { Moon, Sun } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { useT } from '#i18n';
import { KABUK } from '@/i18n/tr/panel/kabuk';
import { ADMIN_THEME_KEY, parseAdminTheme, type AdminTheme } from '@/lib/admin-theme';

function subscribe(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => mo.disconnect();
}
const read = (): AdminTheme => parseAdminTheme(document.documentElement.getAttribute('data-theme'));

/**
 * Açık/koyu tema anahtarı (varsayılan açık). Tercih yalnızca bu cihazda (ky:admin-theme) saklanır ve ilk boyamadan önce
 * kök betikle uygulanır (src/lib/admin-theme.ts). Düğme durumu aria-pressed ile bildirilir.
 */
export function ThemeToggle() {
  const t = useT(KABUK);
  const theme = useSyncExternalStore(subscribe, read, (): AdminTheme => 'light');
  const dark = theme === 'dark';
  return (
    <button
      type="button"
      aria-pressed={dark}
      aria-label={t('koyuTema')}
      title={dark ? t('acikTemayaGec') : t('koyuTemayaGec')}
      onClick={() => {
        const next: AdminTheme = dark ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        try {
          localStorage.setItem(ADMIN_THEME_KEY, next);
        } catch {
          /* depolama kapalı: tercih yalnızca bu oturumda */
        }
      }}
      className="inline-flex size-11 items-center justify-center rounded-xl border border-border-strong bg-surface text-foreground transition hover:bg-surface-muted lg:size-10"
    >
      {dark ? <Sun className="size-5" aria-hidden /> : <Moon className="size-5" aria-hidden />}
    </button>
  );
}
