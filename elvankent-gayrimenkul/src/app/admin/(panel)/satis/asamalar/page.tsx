import type { Metadata } from 'next';
import { KanbanSquare } from 'lucide-react';
import { StageManager } from '@/components/admin/crm/stage-manager';
import { AdminPageHeader, EmptyPanel, Panel } from '@/components/panel/ui';
import { getStages } from '@/modules/crm/pipeline';
import { requirePagePermission } from '@/platform/auth/session';

export const metadata: Metadata = { title: 'Satış aşamaları' };

export default async function StagesPage() {
  const ctx = await requirePagePermission('settings.manage');
  const back = { href: '/admin/satis', label: 'Satış panosu' };
  if (!ctx.hasFeature('crm.stages_custom')) {
    return (
      <>
        <AdminPageHeader back={back} title="Satış aşamaları" />
        <EmptyPanel
          icon={KanbanSquare}
          title="Özelleştirilebilir aşamalar Profesyonel ve Kurumsal paketlerde"
          description="Başlangıç paketinde standart satış aşamaları kullanılır."
        />
      </>
    );
  }
  const { available, stages } = await getStages(ctx, true);
  if (!available) {
    return (
      <>
        <AdminPageHeader back={back} title="Satış aşamaları" />
        <EmptyPanel icon={KanbanSquare} title="Satış aşamaları henüz etkin değil" />
      </>
    );
  }
  // Aşama başına açık talep sayısı (çöp kutusundakiler dahil; arşiv düğmesi için, veritabanı ayrıca denetler)
  const { data: counts, error: countError } = await ctx.supabase
    .from('leads')
    .select('stage_id')
    .eq('organization_id', ctx.org.id)
    .is('outcome', null)
    .not('stage_id', 'is', null)
    .limit(5000);
  if (countError) throw new Error(`Aşama talep sayıları yüklenemedi: ${countError.message}`);
  const open = new Map<string, number>();
  for (const r of counts ?? []) if (r.stage_id) open.set(r.stage_id, (open.get(r.stage_id) ?? 0) + 1);
  const writable = ctx.canUseFeature('crm.stages_custom');
  return (
    <>
      <AdminPageHeader
        back={back}
        title="Satış aşamaları"
        description="Aşamaları ofisinizin çalışma biçimine göre adlandırın ve sıralayın. Kazanıldı ve Kaybedildi sabittir; açık talebi olan aşama arşivlenemez."
      />
      <Panel title="Aşamalar" description={writable ? undefined : 'Aboneliğiniz kısıtlı: aşamalar şu anda değiştirilemez.'}>
        <StageManager
          stages={stages.map((s) => ({
            id: s.id,
            name: s.name,
            kind: s.kind,
            archived: s.archived,
            openLeads: open.get(s.id) ?? 0,
          }))}
        />
      </Panel>
    </>
  );
}
