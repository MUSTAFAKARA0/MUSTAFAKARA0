import type { Metadata } from 'next';
import Link from '@/components/common/intent-link';
import { KanbanSquare, Settings2 } from 'lucide-react';
import { PipelineBoard, type BoardCardView } from '@/components/admin/crm/pipeline-board';
import { AdminPageHeader, EmptyPanel } from '@/components/panel/ui';
import { Button } from '@/components/ui/button';
import { firstParam } from '@/lib/utils';
import { getMembers } from '@/modules/crm/admin-queries';
import { canMoveStages, getBoard, getPipelineSummary, getStages, summaryTiles } from '@/modules/crm/pipeline';
import { requirePagePermission } from '@/platform/auth/session';

export const metadata: Metadata = { title: 'Satış panosu' };

export default async function PipelinePage({ searchParams }: PageProps<'/admin/satis'>) {
  const ctx = await requirePagePermission('leads.read');
  if (!ctx.hasFeature('crm.kanban')) {
    return (
      <>
        <AdminPageHeader title="Satış panosu" />
        <EmptyPanel
          icon={KanbanSquare}
          title="Kanban satış panosu Profesyonel ve Kurumsal paketlerde"
          description="Başlangıç paketinde talepleri standart satış aşamalarına talep listesinden ve talep detayından taşıyabilirsiniz."
        />
      </>
    );
  }
  const sp = await searchParams;
  const mine = firstParam(sp.benim) === '1';
  const { available, stages } = await getStages(ctx);
  if (!available) {
    return (
      <>
        <AdminPageHeader title="Satış panosu" />
        <EmptyPanel icon={KanbanSquare} title="Satış panosu henüz etkin değil" description="Satış aşamaları güncellemesi uygulandığında pano burada görünür." />
      </>
    );
  }
  const [{ cards, truncated }, summary, members] = await Promise.all([getBoard(ctx, { mine }), getPipelineSummary(ctx, mine), getMembers(ctx)]);
  const names = new Map(members.map((m) => [m.id, m.name]));
  const view: BoardCardView[] = cards.map((c) => ({
    id: c.id,
    version: c.version,
    stageId: c.stageId,
    priority: c.priority,
    expectedValue: c.expectedValue,
    currency: c.currency,
    intent: c.intent,
    assignee: c.assignedTo ? (names.get(c.assignedTo) ?? 'Ekip üyesi') : null,
    stageChangedAt: c.stageChangedAt,
    outcome: c.outcome,
    lostReason: c.lostReason,
    customerName: c.customerName,
    propertyRef: c.propertyRef,
  }));
  const tiles = summaryTiles(summary, cards.filter((c) => !c.outcome).length, truncated);
  const canMove = canMoveStages(ctx);
  const canManageStages = ctx.can('settings.manage') && ctx.hasFeature('crm.stages_custom');

  return (
    <>
      <AdminPageHeader
        title="Satış panosu"
        description="Talepleri aşamalar arasında sürükleyin ya da kartın üzerinde aşama seçin. Kazanılan ve kaybedilenler son 30 gün için görünür."
        actions={
          <>
            <Button asChild variant={mine ? 'soft' : 'outline'} size="sm">
              <Link href={mine ? '/admin/satis' : '/admin/satis?benim=1'}>
                {mine ? 'Tüm talepler' : 'Bana atananlar'}
              </Link>
            </Button>
            {canManageStages && (
              <Button asChild variant="outline" size="sm">
                <Link href="/admin/satis/asamalar">
                  <Settings2 /> Aşamalar
                </Link>
              </Button>
            )}
          </>
        }
      />
      <dl className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((m) => (
          <div key={m.label} className="rounded-2xl border border-border bg-surface px-4 py-3 shadow-xs">
            <dt className="text-[12px] font-semibold text-muted-foreground">{m.label}</dt>
            <dd className="numeric mt-0.5 line-clamp-2 text-[15.5px] font-semibold break-words">{m.value}</dd>
          </div>
        ))}
      </dl>
      {!summary && (
        <p className="mb-4 text-[13px] text-muted-foreground">
          {ctx.canUseFeature('crm.kanban') ? 'Tahmini değer ile 90 günlük sonuçlar şu anda gösterilemiyor.' : 'Tahmini değer ile 90 günlük sonuçlar, paketiniz yenilendiğinde görünür. Talepleriniz aşağıda durur.'}
        </p>
      )}
      {truncated && <p className="mb-4 text-[13px] text-muted-foreground">Panoda en çok 500 açık talep gösterilir; diğerleri talep listesindedir.</p>}
      <PipelineBoard stages={stages.map((s) => ({ id: s.id, name: s.name, kind: s.kind }))} cards={view} canMove={canMove} />
    </>
  );
}
