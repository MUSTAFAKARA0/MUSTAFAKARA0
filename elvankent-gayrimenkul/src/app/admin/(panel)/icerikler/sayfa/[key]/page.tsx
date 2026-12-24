import { getT } from '#i18n';
import { notFound } from 'next/navigation';
import { IngilizceMetin } from '@/components/admin/content/ingilizce-metin';
import { PageEditor } from '@/components/admin/content/page-editor';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AdminPageHeader } from '@/components/panel/ui';
import { ICERIK_MODULLERI } from '@/i18n/panel-moduller';
import { ICERIKLER } from '@/i18n/tr/panel/icerikler';
import { getAdminPage } from '@/modules/content/admin-queries';
import { PAGE_DEFINITIONS, type PageKey } from '@/modules/content/default-pages';
import { placeholderValues } from '@/modules/content/queries';
import { officeSiteHost } from '@/modules/properties/site-links';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePagePermission } from '@/platform/auth/session';
import { getTenant } from '@/platform/tenant/tenant';

export const generateMetadata = panelBasligi(ICERIKLER, 'sayfayiDuzenle');

export default async function EditContentPage({ params }: PageProps<'/admin/icerikler/sayfa/[key]'>) {
  const ctx = await requirePagePermission('content.manage');
  const t = getT(ICERIKLER);
  const { key } = await params;
  if (!(key in PAGE_DEFINITIONS)) notFound();
  const def = PAGE_DEFINITIONS[key as PageKey];
  const [page, tenant] = await Promise.all([getAdminPage(ctx, def.key), getTenant(ctx.org.slug)]);
  return (
    <PanelSozluk moduller={ICERIK_MODULLERI}>
      <AdminPageHeader title={t(`sayfaAdi.${def.key}`)} description={t(`sayfaAciklama.${def.key}`)} back={{ href: '/admin/icerikler?sekme=sayfalar', label: t('sekme.sayfalar') }} />
      <PageEditor
        pageKey={def.key}
        path={def.path}
        legal={def.legal}
        initial={page}
        previewValues={tenant ? placeholderValues(tenant) : {}}
        siteBase={tenant?.siteAddress ?? null}
        siteHost={officeSiteHost(tenant?.siteAddress)}
      />
      {/* Yasal sayfanın çevirisi yoktur; kaydedilmemiş sayfanın İngilizcesi sitenin hazır metnidir */}
      {page.id && !def.legal && <IngilizceMetin ctx={ctx} tur="sayfa" id={page.id} />}
    </PanelSozluk>
  );
}
