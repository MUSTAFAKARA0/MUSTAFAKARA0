import type { Metadata, Viewport } from 'next';
import { KONSOL_KABUK_MODULLERI } from '@/i18n/panel-moduller';
import { istemciSozlugu } from '@/i18n/sunucu';
import { KonsolDil, KonsolDogrulama } from '@/components/platform/konsol-dil';
import { RootDocument, rootMetadata, rootViewport } from '@/components/common/root-document';
import { PLATFORM_BRAND, PLATFORM_SCOPE, platformThemeCss } from '@/platform/branding/platform-brand';
import { platformFont } from '@/platform/branding/platform-font';
import { motionBootScript } from '@/lib/motion/level';
import { konsolSecimi } from '@/platform/auth/panel-dili';
import '@/app/globals.css';
import '@/styles/karays-tokens.css';
import '@/styles/karays-ui.css';
import '@/styles/karays-motion.css';
import '@/app/platform/konsol.css';

const title = `${PLATFORM_BRAND.name} · ${PLATFORM_BRAND.consoleName}`;

export const metadata: Metadata = {
  ...rootMetadata,
  title: { default: title, template: `%s | ${title}` },
  applicationName: `${PLATFORM_BRAND.name} ${PLATFORM_BRAND.product}`,
  robots: { index: false, follow: false, nocache: true },
  referrer: 'same-origin',
  // KARAYS simgesi (logo paketi); kiracı simgesi kullanılmaz
  icons: {
    icon: [
      { url: PLATFORM_BRAND.icons.ico, sizes: '64x64' },
      { url: PLATFORM_BRAND.icons.png, sizes: '192x192', type: 'image/png' },
    ],
    apple: PLATFORM_BRAND.icons.apple,
  },
};

/** Hareket seviyesi (data-motion, cihazdan türer) ilk boyamadan önce; tema (açık) sabittir, koyu tema yoktur */
const BOOT = motionBootScript();

export const viewport: Viewport = rootViewport(PLATFORM_BRAND.headerBackground);

/**
 * KARAY platform alanının kökü: platform markası, teması ve yazı tipi (Poppins). Kiracı
 * sitesi tema CSS'i ve tema yazı tipleri yüklenmez (yalnızca site oluşturucunun tema
 * önizlemesi kendi ihtiyacını yükler). Kiracı (emlak ofisi)
 * teması, logosu veya simgesi bu alanda kullanılmaz; platform teması da yalnızca
 * bu kapsayıcının içinde geçerlidir (kiracı sitelerini/panellerini etkilemez).
 * Dil: yalnız çevrilmiş ekranları etkiler (i18n/konsol-yollari.ts); Türkçede sağlayıcı ve sözlük eklenmez.
 */
export default async function PlatformRootLayout({ children }: LayoutProps<'/platform'>) {
  const dil = await konsolSecimi();
  const secili = dil === 'tr' ? undefined : { dil, sozluk: istemciSozlugu(KONSOL_KABUK_MODULLERI) };
  return (
    <RootDocument appToaster surface="platform" headScript={BOOT} dogrulama={secili && <KonsolDogrulama {...secili} />}>
      <div className={`${PLATFORM_SCOPE} ${platformFont.className} min-h-dvh bg-background text-foreground`}>
        <style href="platform-theme" precedence="high">
          {platformThemeCss(platformFont.style.fontFamily)}
        </style>
        {secili ? <KonsolDil {...secili}>{children}</KonsolDil> : children}
      </div>
    </RootDocument>
  );
}
