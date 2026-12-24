import { getT } from '#i18n';
import { CollectionForm } from '@/components/admin/crm/collection-form';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AdminPageHeader } from '@/components/panel/ui';
import { SECKI_MODULLERI } from '@/i18n/panel-moduller';
import { SECKILER } from '@/i18n/tr/panel/seckiler';
import { getPickerOptions } from '@/modules/crm/admin-queries';
import { ingilizceYayinda } from '@/modules/seo/diller';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requireFeatureKey, requirePagePermission } from '@/platform/auth/session';
import { getTenant } from '@/platform/tenant/tenant';

export const generateMetadata = panelBasligi(SECKILER, 'yeniSecki');

export default async function NewCollectionPage() {
  const ctx = await requirePagePermission('collections.manage');
  requireFeatureKey(ctx, 'crm.collections');
  const t = getT(SECKILER);
  const [picker, tenant] = await Promise.all([getPickerOptions(ctx, { onlyPublic: true }), getTenant(ctx.org.slug)]);
  return (
    <PanelSozluk moduller={SECKI_MODULLERI}>
      <AdminPageHeader title={t('yeniSecki')} back={{ href: '/admin/koleksiyonlar', label: t('baslik') }} description={t('yeniAciklama')} />
      <CollectionForm customers={picker.customers} properties={picker.properties} siteBase={tenant?.siteAddress ?? null} canManageSite={ctx.can('settings.manage')} ingilizce={tenant ? ingilizceYayinda(tenant) : false} />
    </PanelSozluk>
  );
}
