import { getT } from '#i18n';
import Link from '@/components/common/intent-link';
import { Ban, ExternalLink, FolderHeart, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { ActionButton } from '@/components/panel/action-controls';
import { CopyLinkButton } from '@/components/admin/crm/copy-link-button';
import { RegenerateLinkButton } from '@/components/admin/crm/regenerate-link-button';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AdminPageHeader, EmptyPanel } from '@/components/panel/ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { deleteCollection, setCollectionRevoked } from '@/app/actions/admin-crm';
import { getFormat } from '@/hooks/use-format';
import { SECKI_MODULLERI } from '@/i18n/panel-moduller';
import { SECKILER } from '@/i18n/tr/panel/seckiler';
import { SITE_ADRESI } from '@/i18n/tr/panel/site-adresi';
import { isFutureDate } from '@/lib/utils';
import { listCollections } from '@/modules/crm/admin-queries';
import { sunumYolu } from '@/modules/presentations/link';
import { ingilizceYayinda } from '@/modules/seo/diller';
import { officeSiteHref, presentationAddressMissing } from '@/modules/properties/site-links';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePagePermission } from '@/platform/auth/session';
import { getTenant } from '@/platform/tenant/tenant';

export const generateMetadata = panelBasligi(SECKILER, 'baslik');

export default async function CollectionsPage() {
  const ctx = await requirePagePermission('collections.manage');
  const t = getT(SECKILER);
  const { formatDate, formatRelativeDate } = getFormat();
  if (!ctx.hasFeature('crm.collections')) {
    return (
      <>
        <AdminPageHeader title={t('baslik')} />
        <EmptyPanel icon={FolderHeart} title={t('paketDisi')} description={t('paketDisiAciklama')} />
      </>
    );
  }
  const [rows, tenant] = await Promise.all([listCollections(ctx), getTenant(ctx.org.slug)]);
  // P4-2: anahtar URL parçasında taşınır (/s#anahtar): sunucuya, günlüklere ve Referer'a gitmez
  // Ofisin KENDİ adresi yoksa null: müşteriye başka ofisin sitesine giden bağlantı verilmez
  const linkBase = officeSiteHref(tenant?.siteAddress, '/s#');
  // Ofisin İngilizcesi yayındaysa danışman sunumun dilini seçebilir; dil yalnız adrestedir (aynı anahtar)
  const linkBaseEn = tenant && ingilizceYayinda(tenant) ? officeSiteHref(tenant.siteAddress, sunumYolu('en')) : null;

  return (
    <PanelSozluk moduller={SECKI_MODULLERI}>
      <AdminPageHeader
        title={t('baslik')}
        description={t('aciklama')}
        actions={
          <Button asChild>
            <Link href="/admin/koleksiyonlar/yeni">
              <Plus /> {t('yeniSecki')}
            </Link>
          </Button>
        }
      />
      {!linkBase && (
        <p role="note" className="mb-5 rounded-2xl bg-warning-soft px-5 py-3.5 text-sm font-medium text-warning">
          {presentationAddressMissing(ctx.can('settings.manage'), getT(SITE_ADRESI))}
        </p>
      )}
      <div className="rounded-2xl border border-border bg-surface shadow-xs">
        {rows.length === 0 ? (
          <EmptyPanel icon={FolderHeart} title={t('bos')} description={t('bosAciklama')} />
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((c) => {
              const expired = c.expiresAt ? !isFutureDate(c.expiresAt) : false;
              const state = c.revokedAt ? { label: t('durum.iptal'), variant: 'neutral' as const } : expired ? { label: t('durum.doldu'), variant: 'warning' as const } : { label: t('durum.aktif'), variant: 'success' as const };
              return (
                <li key={c.id} className="flex flex-col gap-3 px-5 py-4 sm:px-6 lg:flex-row lg:items-center lg:gap-6">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <Link href={`/admin/koleksiyonlar/${c.id}`} className="text-[15px] font-semibold hover:underline">
                        {c.title}
                      </Link>
                      <Badge variant={state.variant}>{state.label}</Badge>
                    </p>
                    <p className="mt-0.5 text-[13px] text-muted-foreground">
                      {[c.customer?.name, t('ilanSayisi', { n: c.items }), t('acilma', { n: c.viewCount }), c.lastViewedAt ? t('sonAcilma', { zaman: formatRelativeDate(c.lastViewedAt) }) : null, c.expiresAt ? t('bitis', { tarih: formatDate(c.expiresAt) }) : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {/* Düz anahtar veritabanında tutulmaz: bağlantı yalnız üretildiği anda gösterilir (geçiş öncesi kayıtta token doludur) */}
                    {!c.revokedAt && !expired && linkBase && c.token && <CopyLinkButton url={`${linkBase}${c.token}`} />}
                    {!c.revokedAt && !expired && linkBaseEn && c.token && <CopyLinkButton url={`${linkBaseEn}${c.token}`} dil="en" />}
                    {!c.revokedAt && !expired && linkBase && !c.token && <RegenerateLinkButton id={c.id} linkBase={linkBase} linkBaseEn={linkBaseEn} />}
                    {!c.revokedAt && !expired && linkBase && c.token && (
                      <Button asChild size="xs" variant="ghost">
                        <a href={`${linkBase}${c.token}`} target="_blank" rel="noopener noreferrer">
                          <ExternalLink /> {t('ac')}
                        </a>
                      </Button>
                    )}
                    {c.revokedAt ? (
                      <ActionButton
                        size="xs"
                        action={async () => {
                          'use server';
                          return setCollectionRevoked(c.id, false);
                        }}
                      >
                        <RotateCcw /> {t('etkinlestir')}
                      </ActionButton>
                    ) : (
                      <ActionButton
                        size="xs"
                        variant="ghost"
                        confirm={{ title: t('iptalSoru'), description: t('iptalAciklama'), confirmLabel: t('iptalEt') }}
                        action={async () => {
                          'use server';
                          return setCollectionRevoked(c.id, true);
                        }}
                      >
                        <Ban /> {t('iptalEt')}
                      </ActionButton>
                    )}
                    <ActionButton
                      size="xs"
                      variant="danger-ghost"
                      confirm={{ title: t('silSoru'), description: t('silAciklama'), confirmLabel: t('sil'), destructive: true }}
                      action={async () => {
                        'use server';
                        return deleteCollection(c.id);
                      }}
                    >
                      <Trash2 /> {t('sil')}
                    </ActionButton>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </PanelSozluk>
  );
}
