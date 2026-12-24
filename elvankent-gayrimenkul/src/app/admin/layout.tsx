import type { Metadata, Viewport } from 'next';
import { PANEL_KABUK_MODULLERI } from '@/i18n/panel-moduller';
import { DilSaglayici } from '@/i18n/saglayici';
import { istemciSozlugu } from '@/i18n/sunucu';
import { KABUK } from '@/i18n/tr/panel/kabuk';
import { RootDocument, rootMetadata, rootViewport } from '@/components/common/root-document';
import { ADMIN_THEME_BOOT_SCRIPT } from '@/lib/admin-theme';
import { motionBootScript } from '@/lib/motion/level';
import { panelDili, panelT } from '@/platform/auth/panel-dili';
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

export async function generateMetadata(): Promise<Metadata> {
  const ad = (await panelT(KABUK))('panelAdi');
  return {
    ...rootMetadata,
    title: { default: ad, template: `%s | ${ad}` },
    robots: { index: false, follow: false, nocache: true },
    referrer: 'same-origin',
    // Bulunulan alan adındaki ofisin simgesi (ofis girişi o ofisin markasını taşır)
    icons: { icon: { url: '/site-icon', type: 'image/svg+xml' } },
  };
}

export const viewport: Viewport = rootViewport('#f5f4f1');

/**
 * Ofis (emlakçı) paneli kökü: yalnızca panel yazı tipleri (Plus Jakarta Sans, DM Sans, Geist Mono) ve ortak
 * stiller yüklenir (panel CSS'i html[data-surface='panel'] kapsamındadır); kiracı sitesi tema CSS'i ve KARAY yazı tipi yüklenmez. Bulunulan alan
 * adındaki ofisin marka renkleri uygulanır. Panel dili kullanıcının seçimidir (platform/auth/panel-dili.ts); sözlük yalnız
 * Türkçe dışındaki dilde sayfaya eklenir.
 */
export default async function AdminRootLayout({ children }: { children: React.ReactNode }) {
  const [tenant, dil] = await Promise.all([getTenantFromRequest().catch(() => null), panelDili()]);
  const sozluk = dil === 'tr' ? undefined : istemciSozlugu(PANEL_KABUK_MODULLERI);
  const css = tenant ? themeCss(buildTheme(tenant.settings.primary_color, tenant.settings.accent_color)) : null;
  return (
    <RootDocument fontClassName={panelFonts.variables} appToaster surface="panel" headScript={BOOT} lang={dil} sozluk={sozluk}>
      <div className="min-h-dvh bg-admin-canvas text-foreground">
        {css && tenant && (
          <style href={`theme-${tenant.id}`} precedence="high">
            {css}
          </style>
        )}
        {sozluk ? (
          <DilSaglayici locale={dil} sozluk={sozluk}>
            {children}
          </DilSaglayici>
        ) : (
          children
        )}
      </div>
    </RootDocument>
  );
}
