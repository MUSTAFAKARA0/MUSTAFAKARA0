import { getT } from '#i18n';
import { SITE_YONETIMI } from '@/i18n/tr/panel/site-yonetimi';
import Link from '@/components/common/intent-link';
import { DiscardDraftButton, PreviewButton, PublishButton } from '@/components/site-editor/site-actions';
import { SiteStatusCards } from '@/components/site-editor/site-status';
import { createOfficeSitePreviewLink, discardOfficeSiteDraft, publishOfficeSite } from '@/app/actions/admin-site';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { SITE_CUBUGU_MODULLERI } from '@/i18n/panel-moduller';
import type { SiteAdmin } from '@/modules/platform/sites';

/**
 * Ofis paneli: marka / site içeriği düzenlenen sayfalarda (Marka ve görünüm, Ayarlar › Ana sayfa)
 * taslak durumu ve TEK yayın noktası. /admin/site ile aynı Önizle / Taslağı geri al / Yayınla
 * düğmeleri ve aynı ofis işlemleri (organizasyon oturumdan) kullanılır.
 */
export function SiteDraftStatus({ site, labels }: { site: SiteAdmin; labels: string[] }) {
  const t = getT(SITE_YONETIMI);
  const active = site.org.status === 'active';
  return (
    <PanelSozluk moduller={SITE_CUBUGU_MODULLERI}>
    <section aria-label={t('taslakDurumu')} className="mb-5">
      <SiteStatusCards
        live={site.status === 'active' && active}
        version={site.version}
        publishedAt={site.publishedAt}
        hasUnpublishedChanges={site.hasUnpublishedChanges}
        pendingLabels={labels}
      />
      <div className="flex flex-wrap items-center gap-2">
        {active && <PreviewButton action={createOfficeSitePreviewLink} />}
        {site.hasUnpublishedChanges && <DiscardDraftButton action={discardOfficeSiteDraft} />}
        <PublishButton action={publishOfficeSite} disabled={!site.hasUnpublishedChanges} />
        <Link href="/admin/site/gecmis" className="ml-auto text-[13px] font-semibold text-primary hover:underline">
          {t('yayinGecmisi')}
        </Link>
      </div>
    </section>
    </PanelSozluk>
  );
}

/** Taslakta bekleyen bölümlerin kullanıcıya gösterilen adları */
export function pendingSectionLabels(site: SiteAdmin): string[] {
  const t = getT(SITE_YONETIMI);
  const NAMES: Record<string, string> = {
    brand: t('bolum.brand'),
    theme: t('bolum.tasarim'),
    colors: t('bolum.tasarim'),
    typography: t('bolum.tasarim'),
    style: t('bolum.tasarim'),
    header: t('bolum.header'),
    navigation: t('bolum.navigation'),
    home: t('bolum.home'),
    footer: t('bolum.footer'),
    pages: t('bolum.pages'),
    seo: 'SEO',
  };
  return [...new Set(site.pendingSections.map((k) => NAMES[k]).filter((x): x is string => !!x))];
}
