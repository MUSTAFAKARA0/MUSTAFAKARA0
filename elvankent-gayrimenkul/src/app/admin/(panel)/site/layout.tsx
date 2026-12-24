import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { SITE_CUBUGU_MODULLERI } from '@/i18n/panel-moduller';
import { panelT } from '@/platform/auth/panel-dili';
import type { T } from '@/i18n/cekirdek';
import { SITE_YONETIMI } from '@/i18n/tr/panel/site-yonetimi';
import { Globe } from 'lucide-react';
import { AdminPageHeader } from '@/components/panel/ui';
import { DiscardDraftButton, PreviewButton, PublishButton, SiteEditorProvider } from '@/components/site-editor/site-actions';
import { SiteStatusCards } from '@/components/site-editor/site-status';
import { SiteTabs } from '@/components/site-editor/site-tabs';
import {
  applyOfficeDesignFamily,
  createOfficeSitePreviewLink,
  discardOfficeSiteDraft,
  publishOfficeSite,
  saveOfficeSiteSection,
  updateOfficeSiteBrand,
} from '@/app/actions/admin-site';
import { getOfficeSite } from '@/app/admin/(panel)/site/site-data';
import { getOrgSetup } from '@/site-editor/setup';
import { designLocked } from '@/modules/onboarding/setup-state';

const sekmeler = (t: T<typeof SITE_YONETIMI.tr>) => [
  { slug: '', label: t('sekme.genel') },
  { slug: 'tasarim', label: t('sekme.tasarim') },
  { slug: 'ana-sayfa', label: t('sekme.anaSayfa') },
  { slug: 'header', label: t('sekme.header') },
  { slug: 'footer', label: t('sekme.footer') },
  { slug: 'menu', label: t('sekme.menu') },
  { slug: 'sayfalar', label: t('sekme.sayfalar') },
  { slug: 'seo', label: 'SEO' },
  { slug: 'iletisim', label: t('sekme.iletisim') },
  { slug: 'alan-adi', label: t('sekme.alanAdi') },
  { slug: 'gecmis', label: t('sekme.gecmis') },
];

/** Taslakta değişen bölüm → sekme */
const SECTION_TABS: Record<string, string[]> = {
  theme: ['tasarim'],
  colors: ['tasarim'],
  typography: ['tasarim'],
  style: ['tasarim'],
  header: ['header'],
  navigation: ['menu'],
  home: ['ana-sayfa'],
  footer: ['footer'],
  pages: ['sayfalar'],
  seo: ['seo'],
  brand: ['', 'iletisim'],
};

/**
 * Ofis paneli › Site yönetimi. KARAY Site Builder ile AYNI formlar, aynı taslak/yayın servisi ve
 * aynı önizleme kullanılır; işlemler ofisin kendi yetkisiyle (settings.manage) çalışır ve
 * organizasyon oturumdan gelir. Değişiklikler önce taslağa kaydedilir; "Yayınla" ile canlıya çıkar.
 */
export default async function OfficeSiteLayout({ children }: LayoutProps<'/admin/site'>) {
  const metin = await panelT(SITE_YONETIMI);
  const TABS = sekmeler(metin);
  const { ctx, site } = await getOfficeSite();
  // PILOT · ilk kurulumda seçilen tasarım kilitliyse Tasarım sekmesi menüde yok (adres yine kilit bildirimi gösterir)
  const locked = designLocked((await getOrgSetup(ctx.supabase, ctx.org.id)).setup);
  const tabs = locked ? TABS.filter((t) => t.slug !== 'tasarim') : TABS;
  const pending = [...new Set(site.pendingSections.flatMap((k) => SECTION_TABS[k] ?? []))];
  const pendingLabels = [...new Set(pending.map((slug) => TABS.find((t) => t.slug === slug)?.label).filter((x): x is string => !!x))];
  const active = site.org.status === 'active';
  return (
    <PanelSozluk moduller={SITE_CUBUGU_MODULLERI}>
      <>
        <AdminPageHeader
          title={metin('siteYonetimi')}
          description={
            <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>{metin('siteYonetimiAciklama')}</span>
              {site.primaryDomain && (
                <span className="inline-flex items-center gap-1">
                  <Globe className="size-3.5" aria-hidden /> {site.primaryDomain}
                </span>
              )}
            </span>
          }
          actions={
            <div className="flex flex-wrap gap-2">
              {active && <PreviewButton action={createOfficeSitePreviewLink} />}
              {site.hasUnpublishedChanges && <DiscardDraftButton action={discardOfficeSiteDraft} />}
              <PublishButton action={publishOfficeSite} disabled={!site.hasUnpublishedChanges} />
            </div>
          }
        />
        <SiteStatusCards
          live={site.status === 'active' && active}
          version={site.version}
          publishedAt={site.publishedAt}
          hasUnpublishedChanges={site.hasUnpublishedChanges}
          pendingLabels={pendingLabels}
        />
        <SiteTabs base="/admin/site" tabs={tabs} pending={pending} />
        <SiteEditorProvider draftToken={site.draftUpdatedAt} actions={{ saveSection: saveOfficeSiteSection, saveBrand: updateOfficeSiteBrand, applyFamily: applyOfficeDesignFamily }}>
          <div className="pt-6">{children}</div>
        </SiteEditorProvider>
      </>
    </PanelSozluk>
  );
}
