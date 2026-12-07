"use client";

import Link from "@/components/common/intent-link";
import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState, useTransition } from "react";
import { ArrowUpRight, Flag, GripVertical } from "lucide-react";
import { toast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Select, Textarea } from "@/components/ui/form-controls";
import { moveLead } from "@/app/actions/admin-pipeline";
import { cn } from "@/lib/utils";
import {
  LEAD_INTENT_LABELS,
  LOST_REASON_LABELS,
  LOST_REASONS,
  PRIORITY_LABELS,
  type LostReason,
  type Priority,
  type StageKind,
} from "@/modules/crm/constants";

/**
 * P2-B · Satış panosu. Üç eşdeğer taşıma yolu (hepsi aynı sunucu eylemine gider; sürüm ve istek kimliğiyle):
 *   1. Masaüstü: kartı sürükleyip sütuna bırakma
 *   2. Klavye: kartta Boşluk / Enter ile seç → ← → ile hedef aşama → Enter ile bırak, Esc ile vazgeç (ekran okuyucuya duyurulur)
 *   3. Her kartta "Aşamaya taşı" seçimi (mobil ve yardımcı teknolojiler)
 * Mobilde (md altı) pano yerine aşama sekmeleri ve liste gösterilir. Hareketler `prefers-reduced-motion` ile kapanır.
 */
export interface BoardStage {
  id: string;
  name: string;
  kind: StageKind;
}

export interface BoardCardView {
  id: string;
  version: number;
  stageId: string;
  priority: Priority;
  expectedValue: number | null;
  currency: string;
  intent: keyof typeof LEAD_INTENT_LABELS | null;
  assignee: string | null;
  stageChangedAt: string | null;
  outcome: "won" | "lost" | null;
  lostReason: LostReason | null;
  customerName: string;
  propertyRef: string | null;
}

const money = (v: number, currency: string) =>
  new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: currency || "TRY",
    maximumFractionDigits: 0,
  }).format(v);

function daysSince(iso: string | null): number | null {
  if (!iso) return null;
  return Math.max(
    0,
    Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000),
  );
}

const initials = (name: string | null) =>
  (name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toLocaleUpperCase("tr"))
    .join("") || "—";

export function PipelineBoard({
  stages,
  cards: initial,
  canMove,
}: {
  stages: BoardStage[];
  cards: BoardCardView[];
  canMove: boolean;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [cards, setCards] = useState(initial);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ id: string; target: number } | null>(
    null,
  );
  const [lost, setLost] = useState<{
    card: BoardCardView;
    stageId: string;
  } | null>(null);
  const [announce, setAnnounce] = useState("");
  const [mobileStage, setMobileStage] = useState(
    stages.find((s) => s.kind === "open")?.id ?? stages[0]?.id,
  );
  const pending = useRef(new Set<string>());

  // Sunucudan yeni veri gelince (yenileme, çakışma) yerel durum güncellenir (render sırasında türetme; efekt yok)
  const [base, setBase] = useState(initial);
  if (base !== initial) {
    setBase(initial);
    setCards(initial);
  }

  const byStage = useMemo(() => {
    const m = new Map<string, BoardCardView[]>(stages.map((s) => [s.id, []]));
    for (const c of cards) m.get(c.stageId)?.push(c);
    return m;
  }, [cards, stages]);
  const stageName = (id: string) => stages.find((s) => s.id === id)?.name ?? "";

  async function commit(
    card: BoardCardView,
    stageId: string,
    lostReason?: LostReason,
    lostNote?: string,
  ) {
    if (stageId === card.stageId || pending.current.has(card.id)) return;
    const target = stages.find((s) => s.id === stageId);
    if (!target) return;
    if (target.kind === "lost" && !lostReason) {
      setLost({ card, stageId });
      return;
    }
    pending.current.add(card.id);
    const before = cards;
    setCards((cs) =>
      cs.map((c) =>
        c.id === card.id
          ? {
              ...c,
              stageId,
              outcome: target.kind === "open" ? null : target.kind,
              lostReason: lostReason ?? null,
            }
          : c,
      ),
    );
    setAnnounce(
      `${card.customerName} talebi ${target.name} aşamasına taşınıyor.`,
    );
    try {
      const res = await moveLead({
        leadId: card.id,
        stageId,
        version: card.version,
        requestId: crypto.randomUUID(),
        lostReason: lostReason ?? null,
        lostNote: lostNote ?? null,
      });
      if (!res.ok) {
        setCards(before);
        toast.error(res.error);
        setAnnounce(`Taşınamadı: ${res.error}`);
        if (res.code === "version_conflict")
          startTransition(() => router.refresh());
        return;
      }
      setCards((cs) =>
        cs.map((c) =>
          c.id === card.id ? { ...c, version: res.data.version } : c,
        ),
      );
      setAnnounce(
        `${card.customerName} talebi ${target.name} aşamasına taşındı.`,
      );
      startTransition(() => router.refresh());
    } finally {
      pending.current.delete(card.id);
    }
  }

  function onCardKey(e: React.KeyboardEvent, card: BoardCardView) {
    // Kartın içindeki seçim kutusu ve bağlantı kendi tuşlarını kullanır; yalnız kartın kendisi odaktayken taşıma modu
    if (!canMove || e.target !== e.currentTarget) return;
    const current = stages.findIndex((s) => s.id === card.stageId);
    if (!picked || picked.id !== card.id) {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        setPicked({ id: card.id, target: current });
        setAnnounce(
          `${card.customerName} seçildi. Sol ve sağ oklarla aşama seçin, Enter ile bırakın, Esc ile vazgeçin.`,
        );
      }
      return;
    }
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const next = Math.min(
        stages.length - 1,
        Math.max(0, picked.target + (e.key === "ArrowRight" ? 1 : -1)),
      );
      setPicked({ id: card.id, target: next });
      setAnnounce(`Hedef: ${stages[next]!.name}`);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const target = stages[picked.target]!;
      setPicked(null);
      void commit(card, target.id);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setPicked(null);
      setAnnounce("Taşıma iptal edildi.");
    }
  }

  const pickedTarget = picked ? stages[picked.target]?.id : null;

  return (
    <>
      <p className="sr-only" aria-live="assertive" role="status">
        {announce}
      </p>

      {/* Mobil: aşama sekmeleri + liste */}
      <div className="md:hidden">
        <div
          role="tablist"
          aria-label="Satış aşamaları"
          className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-3"
        >
          {stages.map((s) => (
            <button
              key={s.id}
              role="tab"
              type="button"
              aria-selected={mobileStage === s.id}
              onClick={() => setMobileStage(s.id)}
              className={cn(
                "inline-flex min-h-11 shrink-0 snap-start items-center gap-2 rounded-full border px-4 text-[13.5px] font-semibold transition-colors motion-reduce:transition-none",
                mobileStage === s.id
                  ? "border-primary bg-primary text-primary-fg"
                  : "border-border bg-surface text-foreground",
              )}
            >
              {s.name}
              <span
                className={cn(
                  "numeric rounded-full px-1.5 text-[12px]",
                  mobileStage === s.id ? "bg-white/20" : "bg-surface-muted",
                )}
              >
                {byStage.get(s.id)?.length ?? 0}
              </span>
            </button>
          ))}
        </div>
        <ul
          className="space-y-3"
          role="tabpanel"
          aria-label={stageName(mobileStage ?? "")}
        >
          {(byStage.get(mobileStage ?? "") ?? []).map((c) => (
            <li key={c.id}>
              <Card
                card={c}
                stages={stages}
                canMove={canMove}
                onMove={(sid) => void commit(c, sid)}
              />
            </li>
          ))}
          {(byStage.get(mobileStage ?? "") ?? []).length === 0 && (
            <li className="rounded-2xl border border-dashed border-border p-6 text-center text-[13.5px] text-muted-foreground">
              Bu aşamada talep yok.
            </li>
          )}
        </ul>
      </div>

      {/* Masaüstü: Kanban */}
      <div
        className="hidden gap-4 overflow-x-auto pb-4 md:flex"
        aria-label="Satış panosu"
      >
        {stages.map((s) => {
          const list = byStage.get(s.id) ?? [];
          const isOver = overStage === s.id || pickedTarget === s.id;
          const value = list.reduce(
            (acc, c) => acc + (c.expectedValue ?? 0),
            0,
          );
          return (
            <section
              key={s.id}
              aria-label={`${s.name}: ${list.length} talep`}
              data-stage={s.id}
              onDragOver={(e) => {
                if (!canMove || !dragId) return;
                e.preventDefault();
                setOverStage(s.id);
              }}
              onDragLeave={() => setOverStage((o) => (o === s.id ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                setOverStage(null);
                const card = cards.find((c) => c.id === dragId);
                setDragId(null);
                if (card) void commit(card, s.id);
              }}
              className={cn(
                "flex w-[18.5rem] shrink-0 flex-col rounded-2xl border bg-surface-muted/50 transition-[box-shadow,border-color] duration-150 motion-reduce:transition-none",
                isOver
                  ? "border-primary shadow-[0_0_0_3px_color-mix(in_oklab,var(--primary)_18%,transparent)]"
                  : "border-border",
                s.kind === "won" && "bg-success/5",
                s.kind === "lost" && "bg-danger/5",
              )}
            >
              <header className="flex items-start justify-between gap-2 px-4 pt-3.5 pb-2">
                <div className="min-w-0">
                  <h2 className="truncate text-[14px] font-bold">{s.name}</h2>
                  <p className="numeric text-[12px] text-muted-foreground">
                    {list.length} talep
                    {value > 0 ? ` · ${money(value, "TRY")}` : ""}
                    {s.kind !== "open" ? " · son 30 gün" : ""}
                  </p>
                </div>
                <span
                  aria-hidden
                  className={cn(
                    "mt-1.5 size-2.5 shrink-0 rounded-full",
                    s.kind === "won"
                      ? "bg-success"
                      : s.kind === "lost"
                        ? "bg-danger"
                        : "bg-primary/60",
                  )}
                />
              </header>
              <ol className="flex min-h-24 flex-1 flex-col gap-2.5 px-3 pb-3">
                {list.map((c) => (
                  <li
                    key={c.id}
                    draggable={canMove}
                    onDragStart={(e) => {
                      setDragId(c.id);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", c.id);
                    }}
                    onDragEnd={() => {
                      setDragId(null);
                      setOverStage(null);
                    }}
                    className={cn(
                      "transition-opacity duration-150 motion-reduce:transition-none",
                      dragId === c.id && "opacity-50",
                    )}
                  >
                    <Card
                      card={c}
                      stages={stages}
                      canMove={canMove}
                      picked={picked?.id === c.id}
                      onKeyDown={(e) => onCardKey(e, c)}
                      onMove={(sid) => void commit(c, sid)}
                      draggable={canMove}
                    />
                  </li>
                ))}
              </ol>
            </section>
          );
        })}
      </div>

      <LostDialog
        key={lost ? `${lost.card.id}-${lost.stageId}` : "kapali"}
        open={Boolean(lost)}
        name={lost?.card.customerName ?? ""}
        onClose={() => setLost(null)}
        onConfirm={async (reason, note) => {
          if (!lost) return;
          const l = lost;
          setLost(null);
          await commit(l.card, l.stageId, reason, note);
        }}
      />
    </>
  );
}

function Card({
  card,
  stages,
  canMove,
  picked,
  draggable,
  onMove,
  onKeyDown,
}: {
  card: BoardCardView;
  stages: BoardStage[];
  canMove: boolean;
  picked?: boolean;
  draggable?: boolean;
  onMove: (stageId: string) => void;
  onKeyDown?: (e: React.KeyboardEvent) => void;
}) {
  const uid = useId();
  const days = daysSince(card.stageChangedAt);
  return (
    <article
      tabIndex={0}
      aria-roledescription={canMove ? "taşınabilir talep kartı" : undefined}
      aria-label={`${card.customerName}, ${stages.find((s) => s.id === card.stageId)?.name ?? ""}${picked ? ", taşımak için seçildi" : ""}`}
      data-picked={picked || undefined}
      onKeyDown={onKeyDown}
      className={cn(
        "group relative rounded-xl border bg-surface p-3.5 shadow-xs outline-none transition-[transform,box-shadow] duration-150 hover:-translate-y-px hover:shadow-sm focus-visible:ring-4 focus-visible:ring-primary/20 motion-reduce:transition-none motion-reduce:hover:translate-y-0",
        picked ? "border-primary ring-4 ring-primary/20" : "border-border",
      )}
    >
      <div className="flex items-start gap-2">
        {draggable && (
          <GripVertical
            className="mt-0.5 hidden size-4 shrink-0 cursor-grab text-muted-foreground/60 md:block"
            aria-hidden
          />
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold">
            {card.customerName}
          </p>
          <p className="truncate text-[12.5px] text-muted-foreground">
            {card.intent ? LEAD_INTENT_LABELS[card.intent] : "Genel talep"}
            {card.propertyRef ? ` · ${card.propertyRef}` : ""}
          </p>
        </div>
        <span
          className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-[11px] font-bold text-primary-ink"
          title={card.assignee ?? "Atanmamış"}
          aria-label={`Sorumlu: ${card.assignee ?? "atanmamış"}`}
        >
          {initials(card.assignee)}
        </span>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
        {card.priority !== "normal" && (
          <span
            className={cn(
              "inline-flex items-center gap-1 font-semibold",
              card.priority === "high"
                ? "text-danger"
                : "text-muted-foreground",
            )}
          >
            <Flag className="size-3.5" aria-hidden />{" "}
            {PRIORITY_LABELS[card.priority]}
          </span>
        )}
        {card.expectedValue !== null && card.expectedValue > 0 && (
          <span className="numeric font-semibold text-foreground">
            {money(card.expectedValue, card.currency)}
          </span>
        )}
        {card.outcome === "lost" && card.lostReason && (
          <span>{LOST_REASON_LABELS[card.lostReason]}</span>
        )}
        {days !== null && card.outcome === null && (
          <span className="numeric">
            {days === 0 ? "bugün" : `${days} gündür`}
          </span>
        )}
      </div>
      <div className="mt-3 flex items-center gap-2">
        {canMove && (
          <>
            <label htmlFor={`${uid}-move`} className="sr-only">
              {card.customerName} talebini aşamaya taşı
            </label>
            <Select
              id={`${uid}-move`}
              value={card.stageId}
              onChange={(e) => onMove(e.target.value)}
              wrapperClassName="flex-1"
              className="h-9 text-[13px] pointer-coarse:h-11"
            >
              {stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </>
        )}
        <Button
          asChild
          variant="ghost"
          size="icon-sm"
          aria-label={`${card.customerName} talebini aç`}
        >
          <Link href={`/admin/talepler/${card.id}`}>
            <ArrowUpRight />
          </Link>
        </Button>
      </div>
    </article>
  );
}

export function LostDialog({
  open,
  name,
  onClose,
  onConfirm,
}: {
  open: boolean;
  name: string;
  onClose: () => void;
  onConfirm: (reason: LostReason, note: string) => Promise<void>;
}) {
  const uid = useId();
  // Her açılışta temiz form: çağıran bileşen `key` ile yeniden oluşturur
  const [reason, setReason] = useState<LostReason | "">("");
  const [note, setNote] = useState("");
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent
        title="Satış kaybedildi"
        description={`${name} talebi kapatılır. Neden istatistikte kullanılır.`}
        size="sm"
      >
        <form
          className="mt-5 space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (reason) await onConfirm(reason, note);
          }}
        >
          <Field label="Neden" htmlFor={`${uid}-reason`} required>
            <Select
              id={`${uid}-reason`}
              value={reason}
              onChange={(e) => setReason(e.target.value as LostReason)}
              required
            >
              <option value="">Seçin</option>
              {LOST_REASONS.map((r) => (
                <option key={r} value={r}>
                  {LOST_REASON_LABELS[r]}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Not"
            htmlFor={`${uid}-note`}
            optional
            hint="Kişisel veri yazmayın."
          >
            <Textarea
              id={`${uid}-note`}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={300}
              rows={3}
            />
          </Field>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose}>
              Vazgeç
            </Button>
            <Button type="submit" variant="danger" disabled={!reason}>
              Kaybedildi olarak kapat
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
