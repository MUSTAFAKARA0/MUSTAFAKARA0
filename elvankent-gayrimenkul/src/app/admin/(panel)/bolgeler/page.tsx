import { getT } from '#i18n';
import Link from '@/components/common/intent-link';
import { MapPinned, PencilLine, Plus, Trash2 } from 'lucide-react';
import { ActionButton } from '@/components/panel/action-controls';
import { SiteLinkButton } from '@/components/panel/site-link-button';
import { AdminPageHeader, EmptyPanel } from '@/components/panel/ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { deleteRegionPage } from '@/app/actions/admin-content';
import { getFormat } from '@/hooks/use-format';
import { ICERIKLER } from '@/i18n/tr/panel/icerikler';
import { listAdminRegions } from '@/modules/content/admin-queries';
import { officeSiteHref } from '@/modules/properties/site-links';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePagePermission } from '@/platform/auth/session';
import { getTenant } from '@/platform/tenant/tenant';

export const generateMetadata = panelBasligi(ICERIKLER, 'bolge.baslik');

export default async function RegionsPage() {
  const ctx = await requirePagePermission('content.manage');
  const t = getT(ICERIKLER);
  const { formatRelativeDate } = getFormat();
  const [rows, tenant] = await Promise.all([listAdminRegions(ctx), getTenant(ctx.org.slug)]);
  // Ofisin KENDİ adresi (siteAddress); yoksa null: başka ofisin (varsayılan sitenin) adresi yazılmaz
  const siteLink = (path: string) => officeSiteHref(tenant?.siteAddress, path);

  return (
    <>
      <AdminPageHeader
        title={t('bolge.baslik')}
        description={t('bolge.aciklama')}
        actions={
          <Button asChild>
            <Link href="/admin/bolgeler/yeni">
              <Plus /> {t('bolge.yeni')}
            </Link>
          </Button>
        }
      />
      <div className="rounded-2xl border border-border bg-surface shadow-xs">
        {rows.length === 0 ? (
          <EmptyPanel
            icon={MapPinned}
            title={t('bolge.bos')}
            description={t('bolge.bosAciklama')}
            action={
              <Button asChild>
                <Link href="/admin/bolgeler/yeni">
                  <Plus /> {t('bolge.yeni')}
                </Link>
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-5">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <Link href={`/admin/bolgeler/${r.id}`} className="text-[15px] font-semibold hover:underline">
                      {r.name}
                    </Link>
                    {r.status === 'published' ? <Badge variant="success">{t('durum.yayinda')}</Badge> : <Badge>{t('durum.taslak')}</Badge>}
                  </p>
                  <p className="mt-0.5 text-[13px] text-muted-foreground">
                    {[r.location, `/bolgeler/${r.slug}`, t('bolge.soru', { n: r.faqCount }), r.bodyLength < 400 ? t('bolge.metinKisa') : null, t('guncellendi', { zaman: formatRelativeDate(r.updatedAt) })]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button asChild size="xs" variant="outline">
                    <Link href={`/admin/bolgeler/${r.id}`}>
                      <PencilLine /> {t('duzenle')}
                    </Link>
                  </Button>
                  {r.status === 'published' && (
                    <SiteLinkButton size="xs" variant="ghost" href={siteLink(`/bolgeler/${r.slug}`)}>
                      {t('goruntule')}
                    </SiteLinkButton>
                  )}
                  <ActionButton
                    size="xs"
                    variant="danger-ghost"
                    confirm={{ title: t('bolge.silSoru', { ad: r.name }), description: t('bolge.silAciklama'), confirmLabel: t('sil'), destructive: true }}
                    action={async () => {
                      'use server';
                      return deleteRegionPage(r.id);
                    }}
                  >
                    <Trash2 /> {t('sil')}
                  </ActionButton>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
