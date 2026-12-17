import type { Metadata, Viewport } from 'next';
import { RootDocument, rootMetadata, rootViewport } from '@/components/common/root-document';
import { ADMIN_THEME_BOOT_SCRIPT } from '@/lib/admin-theme';
import { motionBootScript } from '@/lib/motion/level';
import { panelFonts } from '@/platform/branding/panel-fonts';
import { buildTheme, themeCss } from '@/platform/branding/theme';
import { getTenantFromRequest } from '@/platform/tenant/tenant';
import '@/app/globals.css';
import '@/styles/karays-tokens.css';
import '@/styles/karays-ui.css';
import '@/styles/karays-motion.css';
import '@/app/admin/panel.css';

/** Tema (data-theme, ky:admin-theme) ve hareket seviyesi (data-motion, cihazdan türer) ilk boyamadan önce */
const BOOT = `${ADMIN_THEME_BOOT_SCRIPT}${motionBootScript()}`;

export const metadata: Metadata = {
  ...rootMetadata,
  title: { default: 'Yönetim Paneli', template: '%s | Yönetim Paneli' },
  robots: { index: false, follow: false, nocache: true },
  referrer: 'same-origin',
  // Bulunulan alan adındaki ofisin simgesi (ofis girişi o ofisin markasını taşır)
  icons: { icon: { url: '/site-icon', type: 'image/svg+xml' } },
};

export const viewport: Viewport = rootViewport('#f5f4f1');

/**
 * Ofis (emlakçı) paneli kökü: yalnızca panel yazı tipleri (Plus Jakarta Sans, DM Sans, Geist Mono) ve ortak
 * stiller yüklenir (panel CSS'i html[data-surface='panel'] kapsamındadır); kiracı sitesi tema CSS'i ve KARAY yazı tipi yüklenmez. Bulunulan alan
 * adındaki ofisin marka renkleri uygulanır.
 */
export default async function AdminRootLayout({ children }: { children: React.ReactNode }) {
  const tenant = await getTenantFromRequest().catch(() => null);
  const css = tenant ? themeCss(buildTheme(tenant.settings.primary_color, tenant.settings.accent_color)) : null;
  return (
    <RootDocument fontClassName={panelFonts.variables} appToaster surface="panel" headScript={BOOT}>
      <div className="min-h-dvh bg-admin-canvas text-foreground">
        {css && tenant && (
          <style href={`theme-${tenant.id}`} precedence="high">
            {css}
          </style>
        )}
        {children}
      </div>
    </RootDocument>
  );
}
