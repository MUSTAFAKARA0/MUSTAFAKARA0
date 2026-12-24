import { getT } from '#i18n';
import { notFound, redirect } from 'next/navigation';
import { IngilizceMetin } from '@/components/admin/content/ingilizce-metin';
import { PostEditor } from '@/components/admin/content/post-editor';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AdminPageHeader } from '@/components/panel/ui';
import { ICERIK_MODULLERI } from '@/i18n/panel-moduller';
import { ICERIKLER } from '@/i18n/tr/panel/icerikler';
import { getAdminPost } from '@/modules/content/admin-queries';
import { officeSiteHost } from '@/modules/properties/site-links';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePagePermission } from '@/platform/auth/session';
import { getTenant } from '@/platform/tenant/tenant';

export const generateMetadata = panelBasligi(ICERIKLER, 'yaziyiDuzenle');

export const maxDuration = 60;

export default async function EditPostPage({ params }: PageProps<'/admin/icerikler/[id]'>) {
  const ctx = await requirePagePermission('content.manage');
  const t = getT(ICERIKLER);
  const { id } = await params;
  const [post, tenant] = await Promise.all([getAdminPost(ctx, id), getTenant(ctx.org.slug)]);
  if (!post) notFound();
  if (post.deletedAt) redirect('/admin/icerikler?durum=cop');
  return (
    <PanelSozluk moduller={ICERIK_MODULLERI}>
      <AdminPageHeader title={t('yaziyiDuzenle')} back={{ href: '/admin/icerikler', label: t('baslik') }} />
      <PostEditor
        initial={{
          id: post.id,
          slug: post.slug,
          title: post.title,
          excerpt: post.excerpt,
          body: post.body,
          status: post.status,
          publishedAt: post.publishedAt,
          updatedAt: post.updatedAt,
          seoTitle: post.seoTitle,
          seoDescription: post.seoDescription,
          cover: post.cover,
        }}
        siteBase={tenant?.siteAddress ?? null}
        siteHost={officeSiteHost(tenant?.siteAddress)}
        canUpload={ctx.can('media.manage')}
      />
      <IngilizceMetin ctx={ctx} tur="yazi" id={post.id} />
    </PanelSozluk>
  );
}
