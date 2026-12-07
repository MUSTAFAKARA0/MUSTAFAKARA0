"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  Check,
  Lock,
  Plus,
} from "lucide-react";
import { toast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form-controls";
import {
  createStage,
  renameStage,
  reorderStages,
  setStageArchived,
} from "@/app/actions/admin-pipeline";
import type { ActionResult } from "@/platform/actions";
import type { StageKind } from "@/modules/crm/constants";

/**
 * P2-B · Satış aşamaları yönetimi (Profesyonel / Kurumsal). Sıralama düğmelerle yapılır (klavye ve dokunmatikte eşit kullanım);
 * Kazanıldı / Kaybedildi sabittir. Veritabanı paket, yetki, abonelik ve açık talepli aşama kurallarını ayrıca denetler.
 */
interface ManagedStage {
  id: string;
  name: string;
  kind: StageKind;
  archived: boolean;
  openLeads: number;
}

export function StageManager({ stages }: { stages: ManagedStage[] }) {
  const router = useRouter();
  const [, start] = useTransition();
  const uid = useId();
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const open = stages.filter((s) => s.kind === "open" && !s.archived);
  const terminal = stages.filter((s) => s.kind !== "open");
  const archived = stages.filter((s) => s.archived);

  async function run(p: Promise<ActionResult<unknown>>) {
    setBusy(true);
    try {
      const res = await p;
      if (!res.ok) {
        toast.error(res.error);
        return false;
      }
      toast.success(res.message ?? "Kaydedildi.");
      start(() => router.refresh());
      return true;
    } finally {
      setBusy(false);
    }
  }

  function move(index: number, delta: number) {
    const ids = open.map((s) => s.id);
    const j = index + delta;
    if (j < 0 || j >= ids.length) return;
    [ids[index], ids[j]] = [ids[j]!, ids[index]!];
    void run(reorderStages(ids));
  }

  return (
    <div className="space-y-6">
      <ol
        className="divide-y divide-border rounded-2xl border border-border"
        aria-label="Açık aşamalar (sıralı)"
      >
        {open.map((s, i) => (
          <li
            key={s.id}
            className="flex flex-wrap items-center gap-2 px-3 py-2.5 sm:flex-nowrap sm:px-4"
          >
            <span className="numeric w-6 shrink-0 text-center text-[13px] font-semibold text-muted-foreground">
              {i + 1}
            </span>
            <RenameField
              stage={s}
              disabled={busy}
              onSave={(v) => run(renameStage(s.id, v))}
            />
            <span className="numeric shrink-0 text-[12.5px] text-muted-foreground">
              {s.openLeads} açık
            </span>
            <div className="flex shrink-0 gap-1">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`${s.name} yukarı`}
                disabled={busy || i === 0}
                onClick={() => move(i, -1)}
              >
                <ArrowUp />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`${s.name} aşağı`}
                disabled={busy || i === open.length - 1}
                onClick={() => move(i, 1)}
              >
                <ArrowDown />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`${s.name} aşamasını arşivle`}
                title={
                  s.openLeads > 0 ? "Önce açık talepleri taşıyın" : "Arşivle"
                }
                disabled={busy || s.openLeads > 0 || open.length <= 1}
                onClick={() => void run(setStageArchived(s.id, true))}
              >
                <Archive />
              </Button>
            </div>
          </li>
        ))}
        {terminal.map((s) => (
          <li
            key={s.id}
            className="flex items-center gap-2 bg-surface-muted/40 px-3 py-2.5 sm:px-4"
          >
            <Lock
              className="mx-1 size-4 shrink-0 text-muted-foreground"
              aria-hidden
            />
            <RenameField
              stage={s}
              disabled={busy}
              onSave={(v) => run(renameStage(s.id, v))}
            />
            <span className="shrink-0 text-[12.5px] text-muted-foreground">
              {s.kind === "won"
                ? "Satış kazanıldı (sabit)"
                : "Satış kaybedildi (sabit)"}
            </span>
          </li>
        ))}
      </ol>

      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await run(createStage(name))) setName("");
        }}
      >
        <label htmlFor={`${uid}-new`} className="sr-only">
          Yeni aşama adı
        </label>
        <Input
          id={`${uid}-new`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Yeni aşama (ör. Ekspertiz)"
          maxLength={40}
          className="flex-1"
        />
        <Button type="submit" disabled={busy || !name.trim()}>
          <Plus /> Ekle
        </Button>
      </form>

      {archived.length > 0 && (
        <div>
          <h3 className="mb-2 text-[13.5px] font-bold">Arşivlenmiş aşamalar</h3>
          <ul className="divide-y divide-border rounded-2xl border border-border">
            {archived.map((s) => (
              <li
                key={s.id}
                className="flex items-center justify-between gap-3 px-4 py-2.5"
              >
                <span className="text-[14px] text-muted-foreground">
                  {s.name}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => void run(setStageArchived(s.id, false))}
                >
                  <ArchiveRestore /> Geri al
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function RenameField({
  stage,
  disabled,
  onSave,
}: {
  stage: ManagedStage;
  disabled: boolean;
  onSave: (v: string) => Promise<boolean>;
}) {
  const [value, setValue] = useState(stage.name);
  const id = useId();
  const dirty = value.trim() !== stage.name && value.trim().length > 0;
  return (
    <form
      className="flex min-w-0 flex-1 items-center gap-1.5"
      onSubmit={async (e) => {
        e.preventDefault();
        if (dirty && !(await onSave(value))) setValue(stage.name);
      }}
    >
      <label htmlFor={id} className="sr-only">
        {stage.name} aşamasının adı
      </label>
      <Input
        id={id}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        maxLength={40}
        className="h-10 min-w-0 flex-1"
        disabled={disabled}
      />
      {dirty && (
        <Button
          type="submit"
          variant="soft"
          size="icon-sm"
          aria-label="Adı kaydet"
          disabled={disabled}
        >
          <Check />
        </Button>
      )}
    </form>
  );
}
