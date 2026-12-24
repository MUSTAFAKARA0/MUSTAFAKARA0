import { getT } from '#i18n';
import { KONSOL_SAYFALARI } from '@/i18n/tr/konsol/sayfalar';
import Link from '@/components/common/intent-link';
import { AdminPageHeader, Panel } from '@/components/panel/ui';
import { PlanForm } from '@/components/platform/plan-form';
import { getPlanMatrix, listPlans, listPlatformOrgs } from '@/modules/platform/queries';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { etiketHaritasi } from '@/i18n/cekirdek';
import { planAdi } from '@/i18n/konsol-plan';
import { PLAN_FORMU_MODULLERI } from '@/i18n/panel-moduller';
import { KONSOL_KABUK } from '@/i18n/tr/konsol/kabuk';
import { OZELLIKLER } from '@/i18n/tr/panel/ozellikler';
import { konsolBasligi, konsolDili } from '@/platform/auth/panel-dili';
import { requireSuperAdminPage } from '@/platform/auth/session';

export const generateMetadata = konsolBasligi(KONSOL_SAYFALARI, 'planlar.baslik');

export default async function PlatformPlansPage() {
  await konsolDili();
  const t = getT(KONSOL_SAYFALARI);
  const ozellikler = etiketHaritasi(OZELLIKLER, 'ozellik', getT(OZELLIKLER));
  const session = await requireSuperAdminPage();
  const [plans, orgs, matrix] = await Promise.all([listPlans(session), listPlatformOrgs(session), getPlanMatrix(session)]);
  return (
    <PanelSozluk moduller={PLAN_FORMU_MODULLERI}>
      <>
        <AdminPageHeader
          title={t('planlar.baslik')}
          description={t('planlar.aciklama')}
          actions={
            <Link href="/platform/odemeler" className="text-[13.5px] font-semibold text-primary-ink hover:underline">
              {t('planlar.odemeler')}
            </Link>
          }
        />
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {plans.map((p) => (
            <Panel key={p.id} title={planAdi(getT(KONSOL_KABUK), p)} description={t('planlar.ofisSayisi', { id: p.id, n: orgs.filter((o) => o.plan_id === p.id).length })}>
              <PlanForm
                plan={{ ...p, price_monthly: p.price_monthly === null ? null : Number(p.price_monthly) }}
                features={matrix ? (matrix.get(p.id) ?? []).map((k) => ozellikler[k]) : undefined}
              />
            </Panel>
          ))}
        </div>
      </>
    </PanelSozluk>
  );
}
