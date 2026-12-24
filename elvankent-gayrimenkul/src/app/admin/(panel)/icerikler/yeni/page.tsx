import { getT } from '#i18n';
import { PostEditor } from '@/components/admin/content/post-editor';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AdminPageHeader } from '@/components/panel/ui';
import { ICERIK_MODULLERI } from '@/i18n/panel-moduller';
import { ICERIKLER } from '@/i18n/tr/panel/icerikler';
import { officeSiteHost } from '@/modules/properties/site-links';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePagePermission } from '@/platform/auth/session';
import { getTenant } from '@/platform/tenant/tenant';

export const generateMetadata = panelBasligi(ICERIKLER, 'yeniYazi');

// Kapak görselinin işlenmesi (varyant üretimi) için sunucu işlem süresi
export const maxDuration = 60;

export default async function NewPostPage() {
  const ctx = await requirePagePermission('content.manage');
  const t = getT(ICERIKLER);
  const tenant = await getTenant(ctx.org.slug);
  return (
    <PanelSozluk moduller={ICERIK_MODULLERI}>
      <AdminPageHeader title={t('yeniYazi')} back={{ href: '/admin/icerikler', label: t('baslik') }} />
      <PostEditor initial={null} siteBase={tenant?.siteAddress ?? null} siteHost={officeSiteHost(tenant?.siteAddress)} canUpload={ctx.can('media.manage')} />
    </PanelSozluk>
  );
}
