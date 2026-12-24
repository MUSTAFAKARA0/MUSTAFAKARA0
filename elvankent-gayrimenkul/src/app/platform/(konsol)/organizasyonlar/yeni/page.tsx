import { getT } from '#i18n';
import { YENI_OFIS_MODULLERI } from '@/i18n/panel-moduller';
import { planAdi } from '@/i18n/konsol-plan';
import { KONSOL_KABUK } from '@/i18n/tr/konsol/kabuk';
import { KONSOL_OFISLER } from '@/i18n/tr/konsol/ofisler';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AdminPageHeader, Panel } from '@/components/panel/ui';
import { CreateOrgForm } from '@/components/platform/org-controls';
import { listPlans } from '@/modules/platform/queries';
import { konsolBasligi, konsolDili } from '@/platform/auth/panel-dili';
import { requireSuperAdminPage } from '@/platform/auth/session';

export const generateMetadata = konsolBasligi(KONSOL_OFISLER, 'yeni');

export default async function NewOrgPage() {
  await konsolDili();
  const t = getT(KONSOL_OFISLER);
  const session = await requireSuperAdminPage();
  const plans = await listPlans(session);
  return (
    <>
      <AdminPageHeader
        title={t('yeni')}
        description={t('yeniAciklama')}
        back={{ href: '/platform/organizasyonlar', label: getT(KONSOL_KABUK)('bolum.organizasyonlar') }}
      />
      <Panel className="max-w-3xl">
        <PanelSozluk moduller={YENI_OFIS_MODULLERI}>
          <CreateOrgForm plans={plans.map((p) => ({ id: p.id, name: planAdi(getT(KONSOL_KABUK), p) }))} />
        </PanelSozluk>
      </Panel>
    </>
  );
}
