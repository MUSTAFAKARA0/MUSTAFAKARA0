import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { RootDocument, rootMetadata, rootViewport } from '@/components/common/root-document';
import { rootNotFoundMetadata } from '@/components/common/root-not-found';
import { SITE_ISTEMCI_MODULLERI } from '@/i18n/istemci-moduller';
import { DilSaglayici } from '@/i18n/saglayici';
import { ceviriciSunucu, istemciSozlugu } from '@/i18n/sunucu';
import { SEO } from '@/i18n/tr/site/seo';
import { isIndexable } from '@/lib/site-env';
import { getPublishedPosts, getRegionPages } from '@/modules/content/queries';
import { buildSiteMetadata } from '@/modules/seo/site-metadata';
import { MaintenancePage } from '@/components/layout/site-status';
import { SiteFrame, siteRuntime } from '@/components/site/site-frame';
import { isRealOffice } from '@/platform/tenant/real-office';
import type { Tenant } from '@/platform/tenant/tenant';
import { cozSiteTenant, getSiteView, type SiteView } from '@/site-config/load';
import '@/app/globals.css';
import '@/styles/site-ui.css';

/*
 * Kiracı (emlak ofisi) sitelerinin KÖK düzeni — Site Engine (<html lang> kiracı ve dile bağlıdır). Yazı tipi veya
 * tema CSS'i dosyadan YÜKLENMEZ: sitenin manifestinden yalnızca seçili tipografi paketi (typography/font-css.ts) ve
 * seçili tema/varyant CSS'i satır içi yazılır. Katalogdaki diğer yazı tipleri ve temalar bu sitenin sayfasına girmez.
 *
 * Kök düzen notFound() ATMAZ (404 çerçevesiz kalırdı): cozSiteTenant kullanır; 404'ü sayfa (requireSiteTenant) verir.
 */
export const viewport: Viewport = rootViewport('#fbfaf8');

export async function generateMetadata({ params }: LayoutProps<'/t/[tenant]'>): Promise<Metadata> {
  // Önizlemede tenant taslak markayı, view taslak seo bölümünü taşır; yayında ikisi de canlıdır.
  // Metadata tek, saf üreticiden gelir (modules/seo/site-metadata).
  const { tenant } = await cozSiteTenant((await params).tenant);
  if (!tenant) return { ...rootMetadata, ...rootNotFoundMetadata };
  const view = await getSiteView(tenant);
  return { ...rootMetadata, ...siteMetadata(tenant, view) };
}

const siteMetadata = (tenant: Tenant, view: SiteView) =>
  buildSiteMetadata({
    settings: tenant.settings,
    seo: view.config.seo,
    baseUrl: tenant.baseUrl,
    indexable: isIndexable(),
    active: view.status === 'active',
    preview: view.preview,
    ownAddress: tenant.siteAddress !== null,
    envVerification: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION ?? null,
    t: ceviriciSunucu(SEO, tenant.locale ?? 'tr'),
  });

export default async function TenantLayout({ children, params }: LayoutProps<'/t/[tenant]'>) {
  const { tenant, locale } = await cozSiteTenant((await params).tenant);
  // Bu adreste kiracı yok / askıda: çerçevesiz kök; 404 sayfadan gelir (not-found.tsx › RootNotFound)
  if (!tenant) return <RootDocument>{children}</RootDocument>;
  // Demo şeridi varsayılan olarak görünür (ofis bulunamazsa da); yalnız "gerçek ofis" diye işaretlenen ofiste yazılmaz
  const [content, realOffice] = await Promise.all([siteContent(tenant, children), isRealOffice(tenant.id)]);
  const sozluk = locale === 'tr' ? undefined : istemciSozlugu(SITE_ISTEMCI_MODULLERI);
  return (
    <RootDocument lang={locale} sozluk={sozluk} demoNotice={!realOffice}>
      {/* Türkçede sağlayıcı ÇİZİLMEZ: Türkçe sayfaya sözlük verisi eklenmez */}
      {locale === 'tr' ? (
        content
      ) : (
        <DilSaglayici locale={locale} sozluk={sozluk ?? {}}>
          {content}
        </DilSaglayici>
      )}
    </RootDocument>
  );
}

async function siteContent(tenant: Tenant, children: ReactNode) {
  const [posts, regions, view] = await Promise.all([getPublishedPosts(tenant.id, 1), getRegionPages(tenant.id), getSiteView(tenant)]);
  // Site Engine görsel sistemi kendisi çözmez: tema verisi (theme_id + ayarlar) Theme Engine'e
  // verilir (siteRuntime); dönen CSS, yazı tipi paketi ve öznitelikler olduğu gibi uygulanır.
  const version = view.preview ? 'onizleme' : tenant.site.version;
  const hasBlog = posts.length > 0 && view.features.blog;

  // Bakım / yayında değil: ziyaretçiye bakım sayfası (panel ve önizleme etkilenmez)
  if (view.status !== 'active' && !view.preview) {
    return (
      <>
        {siteRuntime(tenant, view, version).head}
        <MaintenancePage tenant={tenant} status={view.status} message={view.maintenanceMessage} />
      </>
    );
  }

  return (
    <SiteFrame tenant={tenant} view={view} hasBlog={hasBlog} regions={regions.map((r) => ({ slug: r.slug, name: r.name }))} version={version}>
      {children}
    </SiteFrame>
  );
}
