import type { Metadata } from "next";
import Link from "@/components/common/intent-link";
import { KanbanSquare, Settings2 } from "lucide-react";
import {
  PipelineBoard,
  type BoardCardView,
} from "@/components/admin/crm/pipeline-board";
import { AdminPageHeader, EmptyPanel } from "@/components/panel/ui";
import { Button } from "@/components/ui/button";
import { formatNumber, formatPrice } from "@/lib/format";
import { firstParam } from "@/lib/utils";
import { getMembers } from "@/modules/crm/admin-queries";
import { LOST_REASON_LABELS, type LostReason } from "@/modules/crm/constants";
import {
  canMoveStages,
  getBoard,
  getPipelineSummary,
  getStages,
} from "@/modules/crm/pipeline";
import { requirePagePermission } from "@/platform/auth/session";

export const metadata: Metadata = { title: "Satış panosu" };

export default async function PipelinePage({
  searchParams,
}: PageProps<"/admin/satis">) {
  const ctx = await requirePagePermission("leads.read");
  if (!ctx.hasFeature("crm.kanban")) {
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
  const mine = firstParam(sp.benim) === "1";
  const { available, stages } = await getStages(ctx);
  if (!available) {
    return (
      <>
        <AdminPageHeader title="Satış panosu" />
        <EmptyPanel
          icon={KanbanSquare}
          title="Satış panosu henüz etkin değil"
          description="Satış aşamaları güncellemesi uygulandığında pano burada görünür."
        />
      </>
    );
  }
  const [{ cards, truncated }, summary, members] = await Promise.all([
    getBoard(ctx, { mine }),
    getPipelineSummary(ctx),
    getMembers(ctx),
  ]);
  const names = new Map(members.map((m) => [m.id, m.name]));
  const view: BoardCardView[] = cards.map((c) => ({
    id: c.id,
    version: c.version,
    stageId: c.stageId,
    priority: c.priority,
    expectedValue: c.expectedValue,
    currency: c.currency,
    intent: c.intent,
    assignee: c.assignedTo ? (names.get(c.assignedTo) ?? "Ekip üyesi") : null,
    stageChangedAt: c.stageChangedAt,
    outcome: c.outcome,
    lostReason: c.lostReason,
    customerName: c.customerName,
    propertyRef: c.propertyRef,
  }));
  const openCount =
    summary?.stages.reduce((a, s) => a + s.count, 0) ??
    cards.filter((c) => !c.outcome).length;
  const openValue = summary?.stages.reduce((a, s) => a + s.value, 0) ?? 0;
  const topLost = Object.entries(summary?.lostReasons ?? {}).sort(
    (a, b) => (b[1] ?? 0) - (a[1] ?? 0),
  )[0];
  const canMove = canMoveStages(ctx);
  const canManageStages =
    ctx.can("settings.manage") && ctx.hasFeature("crm.stages_custom");

  return (
    <>
      <AdminPageHeader
        title="Satış panosu"
        description="Talepleri aşamalar arasında sürükleyin ya da kartın üzerinde aşama seçin. Kazanılan ve kaybedilenler son 30 gün için görünür."
        actions={
          <>
            <Button asChild variant={mine ? "soft" : "outline"} size="sm">
              <Link
                href={mine ? "/admin/satis" : "/admin/satis?benim=1"}
                aria-pressed={mine}
              >
                {mine ? "Tüm talepler" : "Bana atananlar"}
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
        {[
          { label: "Açık talep", value: formatNumber(openCount) },
          {
            label: "Hattaki tahmini değer",
            value: openValue > 0 ? formatPrice(openValue) : "—",
          },
          {
            label: "Kazanılan (90 gün)",
            value: `${formatNumber(summary?.won.count ?? 0)}${summary?.won.value ? ` · ${formatPrice(summary.won.value)}` : ""}`,
          },
          {
            label: "Kaybedilen (90 gün)",
            value: `${formatNumber(summary?.lost.count ?? 0)}${topLost ? ` · en sık: ${LOST_REASON_LABELS[topLost[0] as LostReason]}` : ""}`,
          },
        ].map((m) => (
          <div
            key={m.label}
            className="rounded-2xl border border-border bg-surface px-4 py-3 shadow-xs"
          >
            <dt className="text-[12px] font-semibold text-muted-foreground">
              {m.label}
            </dt>
            <dd className="numeric mt-0.5 truncate text-[15.5px] font-semibold">
              {m.value}
            </dd>
          </div>
        ))}
      </dl>
      {truncated && (
        <p className="mb-4 text-[13px] text-muted-foreground">
          Panoda en çok 500 açık talep gösterilir; diğerleri talep
          listesindedir.
        </p>
      )}
      <PipelineBoard
        stages={stages.map((s) => ({ id: s.id, name: s.name, kind: s.kind }))}
        cards={view}
        canMove={canMove}
      />
    </>
  );
}
