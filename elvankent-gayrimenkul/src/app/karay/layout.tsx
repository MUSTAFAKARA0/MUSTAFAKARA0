import type { Metadata, Viewport } from 'next';
import { rootMetadata, rootViewport } from '@/components/common/root-meta';
import { RootDocumentLite } from '@/components/common/root-document-lite';
import { KarayFooter } from '@/components/karay/karay-footer';
import { KarayHeader } from '@/components/karay/karay-header';
import { CookieConsent } from '@/components/common/cookie-consent';
import { karayIndexableHere, karaySiteUrl } from '@/modules/karay/site';
import { getKarayProfile } from '@/modules/karay/profile';
import { karayThemeCss } from '@/platform/branding/karay-theme';
import { PLATFORM_BRAND } from '@/platform/branding/platform-brand';
import { systemFonts } from '@/platform/branding/system-fonts';
import '@/app/globals.css';
import '@/styles/karays-tokens.css';
import '@/styles/karays-ui.css';
import '@/styles/karays-motion.css';
import './karay.css';

const DEFAULT_TITLE = `${PLATFORM_BRAND.name} · ${PLATFORM_BRAND.product} ve SaaS Platformu`;
const DEFAULT_DESCRIPTION =
  'Emlak ofisleri için web sitesi, ilan yönetimi, CRM, müşteri talepleri, marka ve tema yönetimini tek platformda toplayan gayrimenkul teknolojileri altyapısı.';

/**
 * KARAY'ın herkese açık şirket/ürün sayfası. Platform sahibinin sitesidir: emlak ofisi
 * (kiracı) sitelerinden, KARAY süper admin panelinden ve ofis panellerinden ayrıdır.
 * SEO kiracı SEO'sundan ayrıdır (Platform › KARAY ayarları).
 */
export async function generateMetadata(): Promise<Metadata> {
  const profile = await getKarayProfile();
  const base = await karaySiteUrl();
  const title = profile.seoTitle || DEFAULT_TITLE;
  const description = profile.seoDescription || DEFAULT_DESCRIPTION;
  return {
    ...rootMetadata,
    metadataBase: new URL(base.origin),
    title: { default: title, template: `%s | ${PLATFORM_BRAND.name}` },
    description,
    applicationName: `${PLATFORM_BRAND.name} ${PLATFORM_BRAND.product}`,
    alternates: { canonical: base.path('/') },
    robots: profile.indexable && karayIndexableHere() ? { index: true, follow: true } : { index: false, follow: false },
    openGraph: {
      type: 'website',
      locale: 'tr_TR',
      siteName: PLATFORM_BRAND.name,
      title,
      description,
      url: base.path('/'),
      images: [{ ...PLATFORM_BRAND.ogImage, alt: `${PLATFORM_BRAND.name} ${PLATFORM_BRAND.product}` }],
    },
    twitter: { card: 'summary_large_image', title, description, images: [PLATFORM_BRAND.ogImage.url] },
    icons: {
      icon: [
        { url: PLATFORM_BRAND.icons.ico, sizes: '64x64' },
        { url: PLATFORM_BRAND.icons.png, sizes: '192x192', type: 'image/png' },
      ],
      apple: PLATFORM_BRAND.icons.apple,
    },
  };
}

/** KARAYS çerez politikası (metni modules/karay/legal.ts içinde 'cerez-politikasi' belgesidir) */
const KARAY_COOKIE_POLICY_HREF = '/karay/yasal/cerez-politikasi';

export const viewport: Viewport = rootViewport('#ffffff');

export default async function KarayLayout({ children }: LayoutProps<'/karay'>) {
  const profile = await getKarayProfile();
  return (
    // KARAY sayfası örnek (demo) veri içermez: demo şeridi gösterilmez
    <RootDocumentLite>
      <div className={`${systemFonts.className} karay-site min-h-dvh`}>
        <style href="karay-theme" precedence="high">
          {karayThemeCss(systemFonts.bodyFamily, systemFonts.displayFamily)}
        </style>
        <a href="#icerik" className="ky-skip">
          İçeriğe geç
        </a>
        <KarayHeader />
        <main id="icerik">{children}</main>
        <KarayFooter profile={profile} />
        {/* Vercel Web Analytics / Speed Insights (RootDocument) bu sayfada da yalnızca onayla yüklenir */}
        <CookieConsent policyHref={KARAY_COOKIE_POLICY_HREF} />
      </div>
    </RootDocumentLite>
  );
}
