import { AdminPageHeader } from '@/components/panel/ui';
import { notFound } from 'next/navigation';
import { ExternalLink, Globe } from 'lucide-react';
import { DiscardDraftButton, PreviewButton, PublishButton, SiteEditorProvider } from '@/components/site-editor/site-actions';
import { SiteStatusCards } from '@/components/site-editor/site-status';
import { SiteTabs } from '@/components/site-editor/site-tabs';
import { applyDesignFamily, createSitePreviewLink, discardSiteDraft, publishSite, saveSiteSection, updateSiteBrand } from '@/app/actions/site-builder';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { publicEnv } from '@/lib/env';
import { formatRelativeDate } from '@/lib/format';
import { isUuid } from '@/lib/utils';
import { ORG_STATUS_LABELS } from '@/modules/platform/queries';
import { getSiteAdmin, SITE_STATUS_META } from '@/modules/platform/sites';
import { requireSuperAdminPage } from '@/platform/auth/session';

/** Taslakta özelleştirilmiş bölümler → sekmede işaret */
const SECTION_TAB: Record<string, string> = {
  theme: 'tema',
  colors: 'renkler',
  typography: 'tipografi',
  header: 'header',
  navigation: 'menu',
  home: 'ana-sayfa',
  footer: 'footer',
  pages: 'sayfalar',
  seo: 'seo',
  brand: 'marka',
  style: 'tema',
};

const PLATFORM_SITE_TABS = [
  { slug: '', label: 'Genel' },
  { slug: 'marka', label: 'Marka' },
  { slug: 'tema', label: 'Tema' },
  { slug: 'renkler', label: 'Renkler' },
  { slug: 'tipografi', label: 'Tipografi' },
  { slug: 'header', label: 'Üst bölüm' },
  { slug: 'ana-sayfa', label: 'Ana Sayfa' },
  { slug: 'sayfalar', label: 'Sayfalar' },
  { slug: 'menu', label: 'Menü' },
  { slug: 'footer', label: 'Alt bölüm' },
  { slug: 'seo', label: 'SEO' },
  { slug: 'alan-adi', label: 'Domain' },
  { slug: 'ozellikler', label: 'Özellikler' },
  { slug: 'gecmis', label: 'Geçmiş' },
];

const TAB_LABEL: Record<string, string> = { marka: 'Marka', tema: 'Tema', renkler: 'Renkler', tipografi: 'Tipografi', header: 'Üst bölüm', menu: 'Menü', 'ana-sayfa': 'Ana Sayfa', footer: 'Alt bölüm', sayfalar: 'Sayfalar', seo: 'SEO' };

/**
 * Site Kontrol Merkezi: bir müşterinin (kiracı) web sitesi. Üstte kimlik ve yayın durumu,
 * altında bölüm sekmeleri. Görünüm ayarları taslağa kaydedilir; "Değişiklikleri yayınla"
 * ile canlıya alınır (yarım tasarım yanlışlıkla yayına çıkmaz).
 */
export default async function SiteControlLayout({ children, params }: LayoutProps<'/platform/siteler/[id]'>) {
  const session = await requireSuperAdminPage();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const site = await getSiteAdmin(session, id);
  if (!site) notFound();
  const status = SITE_STATUS_META[site.status];
  const orgStatus = ORG_STATUS_LABELS[site.org.status];
  const domain = site.primaryDomain ?? (site.org.isDefault ? new URL(publicEnv.siteUrl).host : null);
  const siteUrl = domain ? (site.primaryDomain ? `https://${domain}` : publicEnv.siteUrl) : null;
  const pending = [...new Set(site.pendingSections.map((k) => SECTION_TAB[k]).filter(Boolean))];
  const pendingLabels = pending.map((t) => TAB_LABEL[t]).filter(Boolean);
  return (
    <>
      <AdminPageHeader
        title={site.org.name}
        breadcrumbs={[{ label: 'Web Siteleri', href: '/platform/siteler' }, { label: site.org.name }]}
        status={
          <span className="inline-flex flex-wrap items-center gap-2">
            {site.org.status !== 'active' && orgStatus ? <Badge variant={orgStatus.tone} size="lg">{orgStatus.label}</Badge> : <Badge variant={status.tone} size="lg">● {status.label}</Badge>}
            {site.hasUnpublishedChanges && <Badge variant="info" size="lg">Yayınlanmamış değişiklik</Badge>}
          </span>
        }
        description={
          <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
            {domain && (
              <span className="inline-flex items-center gap-1">
                <Globe className="size-3.5" aria-hidden /> {domain}
              </span>
            )}
            <span>{site.version > 0 ? `Sürüm ${site.version}${site.publishedAt ? ` · ${formatRelativeDate(site.publishedAt)}` : ''}` : 'Varsayılan görünüm'}</span>
          </span>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {siteUrl && site.org.status === 'active' && (
              <Button asChild variant="outline" size="sm">
                <a href={siteUrl} target="_blank" rel="noopener noreferrer">
                  <ExternalLink /> Siteyi gör
                </a>
              </Button>
            )}
            {site.org.status === 'active' && <PreviewButton action={createSitePreviewLink.bind(null, site.org.id)} />}
            {site.hasUnpublishedChanges && <DiscardDraftButton action={discardSiteDraft.bind(null, site.org.id)} />}
            <PublishButton action={publishSite.bind(null, site.org.id)} disabled={!site.hasUnpublishedChanges} />
          </div>
        }
      />
      <SiteStatusCards
        live={site.status === 'active' && site.org.status === 'active'}
        version={site.version}
        publishedAt={site.publishedAt}
        hasUnpublishedChanges={site.hasUnpublishedChanges}
        pendingLabels={pendingLabels}
      />
      <SiteTabs base={`/platform/siteler/${site.org.id}`} tabs={PLATFORM_SITE_TABS} pending={pending} />
      {/* Formlar KARAY işlemlerini çağırır; site kimliği sunucuda bağlanır (istemci değiştiremez) */}
      <SiteEditorProvider
        draftToken={site.draftUpdatedAt}
        actions={{
          saveSection: saveSiteSection.bind(null, site.org.id),
          saveBrand: updateSiteBrand.bind(null, site.org.id),
          applyFamily: applyDesignFamily.bind(null, site.org.id),
        }}
      >
        <div className="pt-6">{children}</div>
      </SiteEditorProvider>
    </>
  );
}
