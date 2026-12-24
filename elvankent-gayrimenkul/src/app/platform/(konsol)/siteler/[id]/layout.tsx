import { getT } from '#i18n';
import { SITE_AYRINTI } from '@/i18n/tr/konsol/site-ayrinti';
import type { T } from '@/i18n/cekirdek';
import { SITE_CUBUGU_MODULLERI } from '@/i18n/panel-moduller';
import { KONSOL_DURUM } from '@/i18n/tr/konsol/durum';
import { SITE_SEKMELERI } from '@/i18n/tr/konsol/site-sekmeleri';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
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
import { getFormat } from '@/hooks/use-format';
import { isUuid } from '@/lib/utils';
import { orgStatusLabels } from '@/modules/platform/queries';
import { getSiteAdmin, siteStatusMeta } from '@/modules/platform/sites';
import { konsolDili } from '@/platform/auth/panel-dili';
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

const sekmeler = (t: T<typeof SITE_SEKMELERI.tr>) => [
  { slug: '', label: t('genel') },
  { slug: 'marka', label: t('marka') },
  { slug: 'tema', label: t('tema') },
  { slug: 'renkler', label: t('renkler') },
  { slug: 'tipografi', label: t('tipografi') },
  { slug: 'header', label: t('header') },
  { slug: 'ana-sayfa', label: t('anaSayfa') },
  { slug: 'sayfalar', label: t('sayfalar') },
  { slug: 'menu', label: t('menu') },
  { slug: 'footer', label: t('footer') },
  { slug: 'seo', label: 'SEO' },
  { slug: 'alan-adi', label: t('alanAdi') },
  { slug: 'ozellikler', label: t('ozellikler') },
  { slug: 'gecmis', label: t('gecmis') },
];

/**
 * Site Kontrol Merkezi: bir müşterinin (kiracı) web sitesi. Üstte kimlik ve yayın durumu,
 * altında bölüm sekmeleri. Görünüm ayarları taslağa kaydedilir; "Değişiklikleri yayınla"
 * ile canlıya alınır (yarım tasarım yanlışlıkla yayına çıkmaz).
 */
export default async function SiteControlLayout({ children, params }: LayoutProps<'/platform/siteler/[id]'>) {
  await konsolDili();
  const [t, d] = [getT(SITE_AYRINTI), getT(KONSOL_DURUM)];
  const { formatRelativeDate } = getFormat();
  const tabs = sekmeler(getT(SITE_SEKMELERI));
  const session = await requireSuperAdminPage();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const site = await getSiteAdmin(session, id);
  if (!site) notFound();
  const status = siteStatusMeta(d)[site.status];
  const orgStatus = orgStatusLabels(d)[site.org.status];
  const domain = site.primaryDomain ?? (site.org.isDefault ? new URL(publicEnv.siteUrl).host : null);
  const siteUrl = domain ? (site.primaryDomain ? `https://${domain}` : publicEnv.siteUrl) : null;
  const pending = [...new Set(site.pendingSections.map((k) => SECTION_TAB[k]).filter(Boolean))];
  const pendingLabels = pending.map((slug) => tabs.find((s) => s.slug === slug)?.label).filter((x): x is string => !!x);
  return (
    <PanelSozluk moduller={SITE_CUBUGU_MODULLERI}>
      <>
        <AdminPageHeader
          title={site.org.name}
          breadcrumbs={[{ label: t('siteler'), href: '/platform/siteler' }, { label: site.org.name }]}
          status={
            <span className="inline-flex flex-wrap items-center gap-2">
              {site.org.status !== 'active' && orgStatus ? <Badge variant={orgStatus.tone} size="lg">{orgStatus.label}</Badge> : <Badge variant={status.tone} size="lg">● {status.label}</Badge>}
              {site.hasUnpublishedChanges && <Badge variant="info" size="lg">{t('yayinlanmamis')}</Badge>}
            </span>
          }
          description={
            <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
              {domain && (
                <span className="inline-flex items-center gap-1">
                  <Globe className="size-3.5" aria-hidden /> {domain}
                </span>
              )}
              <span>{site.version > 0 ? `${t('surum', { surum: site.version })}${site.publishedAt ? ` · ${formatRelativeDate(site.publishedAt)}` : ''}` : t('varsayilanGorunum')}</span>
            </span>
          }
          actions={
            <div className="flex flex-wrap gap-2">
              {siteUrl && site.org.status === 'active' && (
                <Button asChild variant="outline" size="sm">
                  <a href={siteUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLink /> {t('siteyiGor')}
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
        <SiteTabs base={`/platform/siteler/${site.org.id}`} tabs={tabs} pending={pending} />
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
    </PanelSozluk>
  );
}
