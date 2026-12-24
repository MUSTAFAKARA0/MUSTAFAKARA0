import { getT } from '#i18n';
import { notFound } from 'next/navigation';
import { CollectionForm } from '@/components/admin/crm/collection-form';
import { CopyLinkButton } from '@/components/admin/crm/copy-link-button';
import { RegenerateLinkButton } from '@/components/admin/crm/regenerate-link-button';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AdminPageHeader } from '@/components/panel/ui';
import { getFormat } from '@/hooks/use-format';
import { SECKI_MODULLERI } from '@/i18n/panel-moduller';
import { SECKILER } from '@/i18n/tr/panel/seckiler';
import { SITE_ADRESI } from '@/i18n/tr/panel/site-adresi';
import { isFutureDate } from '@/lib/utils';
import Link from '@/components/common/intent-link';
import { getCollection, getCollectionActivity, getPickerOptions } from '@/modules/crm/admin-queries';
import { sunumYolu } from '@/modules/presentations/link';
import { ingilizceYayinda } from '@/modules/seo/diller';
import { officeSiteHref, presentationAddressMissing } from '@/modules/properties/site-links';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePagePermission } from '@/platform/auth/session';
import { getTenant } from '@/platform/tenant/tenant';

export const generateMetadata = panelBasligi(SECKILER, 'secki');

export default async function CollectionDetailPage({ params }: PageProps<'/admin/koleksiyonlar/[id]'>) {
  const ctx = await requirePagePermission('collections.manage');
  const t = getT(SECKILER);
  const { formatDate, formatRelativeDate } = getFormat();
  const { id } = await params;
  const [collection, picker, tenant, activity] = await Promise.all([
    getCollection(ctx, id),
    getPickerOptions(ctx, { onlyPublic: true }),
    getTenant(ctx.org.slug),
    getCollectionActivity(ctx, id),
  ]);
  if (!collection) notFound();
  const linkBase = officeSiteHref(tenant?.siteAddress, '/s#');
  const linkBaseEn = tenant && ingilizceYayinda(tenant) ? officeSiteHref(tenant.siteAddress, sunumYolu('en')) : null;
  const propertyLabel = new Map(picker.properties.map((p) => [p.id, p.label]));
  const expired = collection.expires_at ? !isFutureDate(collection.expires_at) : false;
  return (
    <PanelSozluk moduller={SECKI_MODULLERI}>
      <AdminPageHeader
        title={collection.title}
        back={{ href: '/admin/koleksiyonlar', label: t('baslik') }}
        description={[
          t('acilma', { n: collection.view_count }),
          t('olusturma', { tarih: formatDate(collection.created_at) }),
          collection.expires_at ? t('bitisTarihi', { tarih: formatDate(collection.expires_at) }) : null,
          collection.revoked_at ? t('iptalZamani', { zaman: formatRelativeDate(collection.revoked_at) }) : null,
        ]
          .filter(Boolean)
          .join(' · ')}
        actions={
          !collection.revoked_at &&
          !expired &&
          linkBase &&
          (collection.token ? (
            <>
              <CopyLinkButton url={`${linkBase}${collection.token}`} />
              {linkBaseEn && <CopyLinkButton url={`${linkBaseEn}${collection.token}`} dil="en" />}
            </>
          ) : (
            <RegenerateLinkButton id={collection.id} linkBase={linkBase} linkBaseEn={linkBaseEn} />
          ))
        }
      />
      {!linkBase && !collection.revoked_at && !expired && (
        <p role="note" className="mb-6 rounded-2xl bg-warning-soft px-5 py-3.5 text-sm font-medium text-warning">
          {presentationAddressMissing(ctx.can('settings.manage'), getT(SITE_ADRESI))}
        </p>
      )}
      {activity.available && (
        <section className="mb-6 rounded-2xl border border-border bg-surface p-5 shadow-xs sm:p-6" aria-labelledby="sunum-etkinligi">
          <h2 id="sunum-etkinligi" className="text-[15.5px] font-bold">
            {t('etkinlik')}
          </h2>
          <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              [t('acilis'), String(activity.opens)],
              [t('goruntuleme'), String(activity.propertyViews)],
              [t('begenilen'), String(activity.feedback.filter((f) => f.reaction === 'like').length)],
              [t('randevuIstegi'), String(activity.appointmentRequests.length)],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-[12.5px] text-muted-foreground">{label}</dt>
                <dd className="numeric mt-0.5 text-2xl font-bold">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-[12.5px] text-muted-foreground">
            {activity.firstOpenedAt ? t('ilkAcilis', { zaman: formatRelativeDate(activity.firstOpenedAt) }) : t('acilmadi')} {t('acilisNotu')}
          </p>
          {activity.feedback.length > 0 && (
            <ul className="mt-4 divide-y divide-border border-t border-border" aria-label={t('geriBildirim')}>
              {activity.feedback.map((f) => (
                <li key={f.propertyId} className="flex items-center justify-between gap-4 py-2.5 text-[14px]">
                  <span className="min-w-0 truncate">{propertyLabel.get(f.propertyId) ?? t('ilan')}</span>
                  <span className={f.reaction === 'like' ? 'shrink-0 font-semibold text-success' : 'shrink-0 text-muted-foreground'}>
                    {f.reaction === 'like' ? t('begendi') : t('ilgilenmiyor')}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {activity.feedback.some((f) => f.reaction === 'not_interested') && (
            <p className="mt-2 text-[12.5px] text-muted-foreground">{t('ilgilenmiyorNotu')}</p>
          )}
          {activity.appointmentRequests.length > 0 && ctx.can('leads.read') && (
            <ul className="mt-4 space-y-1.5 text-[14px]" aria-label={t('randevuIstekleri')}>
              {activity.appointmentRequests.map((r) => (
                <li key={r.id}>
                  {r.leadId ? (
                    <Link href={`/admin/talepler/${r.leadId}`} className="font-semibold underline underline-offset-2">
                      {t('randevuSatiri', { zaman: formatRelativeDate(r.createdAt) })}
                    </Link>
                  ) : (
                    <span>{t('randevuSatiri', { zaman: formatRelativeDate(r.createdAt) })}</span>
                  )}
                  {r.propertyId && <span className="text-muted-foreground"> · {propertyLabel.get(r.propertyId) ?? t('ilan')}</span>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <CollectionForm
        initial={{ id: collection.id, title: collection.title, message: collection.message, customer_id: collection.customer_id, items: collection.items }}
        customers={picker.customers}
        properties={picker.properties}
        siteBase={tenant?.siteAddress ?? null}
        canManageSite={ctx.can('settings.manage')}
      />
    </PanelSozluk>
  );
}
