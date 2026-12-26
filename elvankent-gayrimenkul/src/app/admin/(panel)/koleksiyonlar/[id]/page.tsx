import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CollectionForm } from '@/components/admin/crm/collection-form';
import { CopyLinkButton } from '@/components/admin/crm/copy-link-button';
import { RegenerateLinkButton } from '@/components/admin/crm/regenerate-link-button';
import { AdminPageHeader } from '@/components/panel/ui';
import { formatDate, formatRelativeDate } from '@/lib/format';
import { isFutureDate } from '@/lib/utils';
import Link from '@/components/common/intent-link';
import { getCollection, getCollectionActivity, getPickerOptions } from '@/modules/crm/admin-queries';
import { officeSiteHref, presentationAddressMissing } from '@/modules/properties/site-links';
import { requirePagePermission } from '@/platform/auth/session';
import { getTenant } from '@/platform/tenant/tenant';

export const metadata: Metadata = { title: 'Seçki' };

export default async function CollectionDetailPage({ params }: PageProps<'/admin/koleksiyonlar/[id]'>) {
  const ctx = await requirePagePermission('collections.manage');
  const { id } = await params;
  const collection = await getCollection(ctx, id);
  if (!collection) notFound();
  const [picker, tenant, activity] = await Promise.all([
    getPickerOptions(ctx, { onlyPublic: true, keep: collection.items.map((i) => i.property_id) }),
    getTenant(ctx.org.slug),
    getCollectionActivity(ctx, id),
  ]);
  const linkBase = officeSiteHref(tenant?.siteAddress, '/s#');
  const propertyLabel = new Map(picker.properties.map((p) => [p.id, p.label]));
  const expired = collection.expires_at ? !isFutureDate(collection.expires_at) : false;
  return (
    <>
      <AdminPageHeader
        title={collection.title}
        back={{ href: '/admin/koleksiyonlar', label: 'Koleksiyonlar' }}
        description={`${collection.view_count} açılma · oluşturma ${formatDate(collection.created_at)}${collection.expires_at ? ` · bitiş ${formatDate(collection.expires_at)}` : ''}${collection.revoked_at ? ` · iptal ${formatRelativeDate(collection.revoked_at)}` : ''}`}
        actions={
          !collection.revoked_at &&
          !expired &&
          linkBase &&
          (collection.token ? <CopyLinkButton url={`${linkBase}${collection.token}`} /> : <RegenerateLinkButton id={collection.id} linkBase={linkBase} />)
        }
      />
      {!linkBase && !collection.revoked_at && !expired && (
        <p role="note" className="mb-6 rounded-2xl bg-warning-soft px-5 py-3.5 text-sm font-medium text-warning">
          {presentationAddressMissing(ctx.can('settings.manage'))}
        </p>
      )}
      {activity.available && (
        <section className="mb-6 rounded-2xl border border-border bg-surface p-5 shadow-xs sm:p-6" aria-labelledby="sunum-etkinligi">
          <h2 id="sunum-etkinligi" className="text-[15.5px] font-bold">
            Sunum etkinliği
          </h2>
          <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              ['Tahmini gerçek açılış', String(activity.opens)],
              ['İlan görüntüleme', String(activity.propertyViews)],
              ['Beğenilen ilan', String(activity.feedback.filter((f) => f.reaction === 'like').length)],
              ['Randevu isteği', String(activity.appointmentRequests.length)],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-[12.5px] text-muted-foreground">{label}</dt>
                <dd className="numeric mt-0.5 text-2xl font-bold">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-[12.5px] text-muted-foreground">
            {activity.firstOpenedAt ? `İlk açılış ${formatRelativeDate(activity.firstOpenedAt)}. ` : 'Henüz açılmadı. '}
            Açılış, bağlantı önizlemeleri ve bilinen botlar ayıklanarak ziyaretçi başına günde bir sayılır; kesin insan doğrulaması değildir.
          </p>
          {activity.feedback.length > 0 && (
            <ul className="mt-4 divide-y divide-border border-t border-border" aria-label="Müşteri geri bildirimi">
              {activity.feedback.map((f) => (
                <li key={f.propertyId} className="flex items-center justify-between gap-4 py-2.5 text-[14px]">
                  <span className="min-w-0 truncate">{propertyLabel.get(f.propertyId) ?? 'İlan'}</span>
                  <span className={f.reaction === 'like' ? 'shrink-0 font-semibold text-success' : 'shrink-0 text-muted-foreground'}>
                    {f.reaction === 'like' ? 'Beğendi' : 'İlgilenmiyor'}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {activity.feedback.some((f) => f.reaction === 'not_interested') && (
            <p className="mt-2 text-[12.5px] text-muted-foreground">“İlgilenmiyor” müşterinin beyanıdır; eşleşmeleri kendiliğinden değiştirmez.</p>
          )}
          {activity.appointmentRequests.length > 0 && ctx.can('leads.read') && (
            <ul className="mt-4 space-y-1.5 text-[14px]" aria-label="Randevu istekleri">
              {activity.appointmentRequests.map((r) => (
                <li key={r.id}>
                  {r.leadId ? (
                    <Link href={`/admin/talepler/${r.leadId}`} className="font-semibold underline underline-offset-2">
                      Randevu isteği · {formatRelativeDate(r.createdAt)}
                    </Link>
                  ) : (
                    <span>Randevu isteği · {formatRelativeDate(r.createdAt)}</span>
                  )}
                  {r.propertyId && <span className="text-muted-foreground"> · {propertyLabel.get(r.propertyId) ?? 'İlan'}</span>}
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
    </>
  );
}
