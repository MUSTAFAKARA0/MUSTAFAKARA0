import { getT } from '#i18n';
import { KanbanSquare } from 'lucide-react';
import { StageManager } from '@/components/admin/crm/stage-manager';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AdminPageHeader, EmptyPanel, Panel } from '@/components/panel/ui';
import { ASAMA_MODULLERI } from '@/i18n/panel-moduller';
import { ASAMA } from '@/i18n/tr/panel/asama';
import { SATIS } from '@/i18n/tr/panel/satis';
import { asamaAdi } from '@/lib/asama-adi';
import { getStages, openLeadCounts } from '@/modules/crm/pipeline';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePagePermission } from '@/platform/auth/session';

export const generateMetadata = panelBasligi(SATIS, 'asamalarBaslik');

export default async function StagesPage() {
  const ctx = await requirePagePermission('settings.manage');
  const t = getT(SATIS);
  const back = { href: '/admin/satis', label: t('baslik') };
  if (!ctx.hasFeature('crm.stages_custom')) {
    return (
      <>
        <AdminPageHeader back={back} title={t('asamalarBaslik')} />
        <EmptyPanel
          icon={KanbanSquare}
          title={t('asamaPaketBaslik')}
          description={t('asamaPaketAciklama')}
        />
      </>
    );
  }
  const { available, stages } = await getStages(ctx, true);
  if (!available) {
    return (
      <>
        <AdminPageHeader back={back} title={t('asamalarBaslik')} />
        <EmptyPanel icon={KanbanSquare} title={t('asamaEtkinDegil')} />
      </>
    );
  }
  // Aşama başına açık talep sayısı (çöp kutusundakiler dahil; arşiv düğmesi için, veritabanı ayrıca denetler)
  const open = await openLeadCounts(ctx, stages);
  const writable = ctx.canUseFeature('crm.stages_custom');
  return (
    <>
      <AdminPageHeader
        back={back}
        title={t('asamalarBaslik')}
        description={t('asamaAciklama')}
      />
      <Panel title={t('asamalar')} description={writable ? undefined : t('asamaKisitli')}>
        <PanelSozluk moduller={ASAMA_MODULLERI}>
          <StageManager
            stages={stages.map((s) => ({
              id: s.id,
              name: asamaAdi(s, getT(ASAMA)),
              kind: s.kind,
              archived: s.archived,
              openLeads: open.get(s.id) ?? 0,
            }))}
          />
        </PanelSozluk>
      </Panel>
    </>
  );
}
