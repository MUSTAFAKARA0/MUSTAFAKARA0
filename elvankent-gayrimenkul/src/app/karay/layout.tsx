import type { Metadata, Viewport } from 'next';
import { getT } from '#i18n';
import { rootMetadata, rootViewport } from '@/components/common/root-meta';
import { RootDocumentLite } from '@/components/common/root-document-lite';
import { KarayFooter } from '@/components/karay/karay-footer';
import { KarayHeader } from '@/components/karay/karay-header';
import { CookieConsent } from '@/components/common/cookie-consent';
import { KARAY_ISTEMCI_MODULLERI } from '@/i18n/istemci-moduller';
import { karayDiliAcik } from '@/i18n/karay-dil';
import { DilSaglayici } from '@/i18n/saglayici';
import { istemciSozlugu } from '@/i18n/sunucu';
import { KARAY_TANITIM } from '@/i18n/tr/karay/tanitim';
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

/**
 * KARAY'ın herkese açık şirket/ürün sayfası. Platform sahibinin sitesidir: emlak ofisi
 * (kiracı) sitelerinden, KARAY süper admin panelinden ve ofis panellerinden ayrıdır.
 * SEO kiracı SEO'sundan ayrıdır (Platform › KARAY ayarları); oradaki başlık ve açıklama Türkçedir, İngilizce sayfa kendi metnini kullanır.
 * İngilizcesi app/karay-en: aynı düzen, dil İngilizce. KARAY_DIL kapalıyken dille ilgili hiçbir etiket ya da öğe yazılmaz.
 */

/** İki dilin kanonik adresi; İngilizcesi kapalıysa null */
async function dilAdresleri() {
  if (!karayDiliAcik()) return null;
  const base = await karaySiteUrl();
  return { tr: base.path('/'), en: base.path('/en') };
}

export async function generateMetadata(): Promise<Metadata> {
  const adresler = await dilAdresleri();
  const profile = await getKarayProfile();
  const base = await karaySiteUrl();
  const t = getT(KARAY_TANITIM);
  const urun = `${PLATFORM_BRAND.name} ${t('urun')}`;
  const tr = t.locale === 'tr';
  const title = (tr && profile.seoTitle) || t('baslik', { marka: PLATFORM_BRAND.name, urun: t('urun') });
  const description = (tr && profile.seoDescription) || t('aciklama');
  return {
    ...rootMetadata,
    metadataBase: new URL(base.origin),
    title: { default: title, template: `%s | ${PLATFORM_BRAND.name}` },
    description,
    applicationName: urun,
    alternates: { canonical: base.path('/') },
    ...(adresler && { alternates: { canonical: adresler[t.locale], languages: { ...adresler, 'x-default': adresler.tr } } }),
    robots: profile.indexable && karayIndexableHere() ? { index: true, follow: true } : { index: false, follow: false },
    openGraph: {
      type: 'website',
      locale: 'tr_TR',
      ...(adresler && (tr ? { alternateLocale: 'en_GB' } : { locale: 'en_GB', alternateLocale: 'tr_TR' })),
      siteName: PLATFORM_BRAND.name,
      title,
      description,
      url: adresler ? adresler[t.locale] : base.path('/'),
      images: [{ ...PLATFORM_BRAND.ogImage, alt: urun }],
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

export default async function KarayLayout({ children }: { children: React.ReactNode }) {
  const profile = await getKarayProfile();
  const t = getT(KARAY_TANITIM);
  const adresler = await dilAdresleri();
  const sayfa = (
    <div className={`${systemFonts.className} karay-site min-h-dvh`}>
      <style href="karay-theme" precedence="high">
        {karayThemeCss(systemFonts.bodyFamily, systemFonts.displayFamily)}
      </style>
      <a href="#icerik" className="ky-skip">
        {t('icerigeGec')}
      </a>
      <KarayHeader {...(adresler && { dilAdresleri: adresler })} />
      <main id="icerik">{children}</main>
      <KarayFooter profile={profile} />
      {/* Vercel Web Analytics / Speed Insights (RootDocument) bu sayfada da yalnızca onayla yüklenir */}
      <CookieConsent policyHref={KARAY_COOKIE_POLICY_HREF} />
    </div>
  );
  return (
    // KARAY sayfası örnek (demo) veri içermez: demo şeridi gösterilmez
    <RootDocumentLite lang={t.locale}>
      {/* Türkçede sağlayıcı ÇİZİLMEZ: Türkçe sayfaya sözlük verisi eklenmez */}
      {t.locale === 'tr' ? (
        sayfa
      ) : (
        <DilSaglayici locale={t.locale} sozluk={istemciSozlugu(KARAY_ISTEMCI_MODULLERI)}>
          {sayfa}
        </DilSaglayici>
      )}
    </RootDocumentLite>
  );
}
