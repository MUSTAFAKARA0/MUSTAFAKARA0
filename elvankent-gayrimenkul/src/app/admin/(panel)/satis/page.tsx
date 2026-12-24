import { getT } from '#i18n';
import Link from '@/components/common/intent-link';
import { KanbanSquare, Settings2 } from 'lucide-react';
import { PipelineBoard, type BoardCardView } from '@/components/admin/crm/pipeline-board';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AdminPageHeader, EmptyPanel } from '@/components/panel/ui';
import { Button } from '@/components/ui/button';
import { getFormat } from '@/hooks/use-format';
import { etiketHaritasi } from '@/i18n/cekirdek';
import { SATIS_MODULLERI } from '@/i18n/panel-moduller';
import { ASAMA } from '@/i18n/tr/panel/asama';
import { SATIS } from '@/i18n/tr/panel/satis';
import { CRM } from '@/i18n/tr/taksonomi/crm';
import { asamaAdi } from '@/lib/asama-adi';
import { firstParam } from '@/lib/utils';
import { getMembers } from '@/modules/crm/admin-queries';
import type { LostReason } from '@/modules/crm/constants';
import { canMoveStages, getBoard, getPipelineSummary, getStages } from '@/modules/crm/pipeline';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePagePermission } from '@/platform/auth/session';

export const generateMetadata = panelBasligi(SATIS, 'baslik');

export default async function PipelinePage({ searchParams }: PageProps<'/admin/satis'>) {
  const ctx = await requirePagePermission('leads.read');
  const t = getT(SATIS);
  const { formatNumber, formatPrice } = getFormat();
  if (!ctx.hasFeature('crm.kanban')) {
    return (
      <>
        <AdminPageHeader title={t('baslik')} />
        <EmptyPanel
          icon={KanbanSquare}
          title={t('paketBaslik')}
          description={t('paketAciklama')}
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
        <AdminPageHeader title={t('baslik')} />
        <EmptyPanel icon={KanbanSquare} title={t('etkinDegil')} description={t('etkinDegilAciklama')} />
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
    assignee: c.assignedTo ? (names.get(c.assignedTo) ?? t('ekipUyesi')) : null,
    stageChangedAt: c.stageChangedAt,
    outcome: c.outcome,
    lostReason: c.lostReason,
    customerName: c.customerName,
    propertyRef: c.propertyRef,
  }));
  const openCount = summary?.stages.reduce((a, s) => a + s.count, 0) ?? cards.filter((c) => !c.outcome).length;
  const openValue = summary?.stages.reduce((a, s) => a + s.value, 0) ?? 0;
  const topLost = Object.entries(summary?.lostReasons ?? {}).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0];
  const canMove = canMoveStages(ctx);
  const canManageStages = ctx.can('settings.manage') && ctx.hasFeature('crm.stages_custom');

  return (
    <>
      <AdminPageHeader
        title={t('baslik')}
        description={t('aciklama')}
        actions={
          <>
            <Button asChild variant={mine ? 'soft' : 'outline'} size="sm">
              <Link href={mine ? '/admin/satis' : '/admin/satis?benim=1'}>
                {mine ? t('tumTalepler') : t('banaAtananlar')}
              </Link>
            </Button>
            {canManageStages && (
              <Button asChild variant="outline" size="sm">
                <Link href="/admin/satis/asamalar">
                  <Settings2 /> {t('asamalar')}
                </Link>
              </Button>
            )}
          </>
        }
      />
      <dl className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: t('acikTalep'), value: formatNumber(openCount) },
          {
            label: t('hattakiDeger'),
            value: openValue > 0 ? formatPrice(openValue) : '—',
          },
          {
            label: t('kazanilan'),
            value: `${formatNumber(summary?.won.count ?? 0)}${summary?.won.value ? ` · ${formatPrice(summary.won.value)}` : ''}`,
          },
          {
            label: t('kaybedilen'),
            value: topLost
              ? t('enSik', { adet: formatNumber(summary?.lost.count ?? 0), neden: etiketHaritasi(CRM, 'kayipNedeni', getT(CRM))[topLost[0] as LostReason] })
              : formatNumber(summary?.lost.count ?? 0),
          },
        ].map((m) => (
          <div key={m.label} className="rounded-2xl border border-border bg-surface px-4 py-3 shadow-xs">
            <dt className="text-[12px] font-semibold text-muted-foreground">{m.label}</dt>
            <dd className="numeric mt-0.5 line-clamp-2 text-[15.5px] font-semibold break-words">{m.value}</dd>
          </div>
        ))}
      </dl>
      {truncated && <p className="mb-4 text-[13px] text-muted-foreground">{t('panoSiniri')}</p>}
      <PanelSozluk moduller={SATIS_MODULLERI}>
        <PipelineBoard stages={stages.map((s) => ({ id: s.id, name: asamaAdi(s, getT(ASAMA)), kind: s.kind }))} cards={view} canMove={canMove} />
      </PanelSozluk>
    </>
  );
}
