'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { useT } from '#i18n';
import { Archive, ArchiveRestore, ArrowDown, ArrowUp, Check, Lock, Plus } from 'lucide-react';
import { toast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/form-controls';
import { ASAMA_YONETIMI } from '@/i18n/tr/panel/asama-yonetimi';
import { PANEL_ORTAK } from '@/i18n/tr/panel/ortak';
import { createStage, renameStage, reorderStages, setStageArchived } from '@/app/actions/admin-pipeline';
import type { ActionResult } from '@/platform/actions';
import type { StageKind } from '@/modules/crm/constants';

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
  const t = useT(ASAMA_YONETIMI);
  const tOrtak = useT(PANEL_ORTAK);
  const router = useRouter();
  const [, start] = useTransition();
  const uid = useId();
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const open = stages.filter((s) => s.kind === 'open' && !s.archived);
  const terminal = stages.filter((s) => s.kind !== 'open');
  const archived = stages.filter((s) => s.archived);

  const inFlight = useRef(false);
  const focusKey = useRef<string | null>(null);
  // Sıralamadan sonra odak taşınan aşamanın aynı düğmesine döner (satır yeniden çizilir)
  useEffect(() => {
    const key = focusKey.current;
    if (!key) return;
    const el = document.querySelector<HTMLElement>(`[data-focus-key="${key}"]`);
    if (el && !el.hasAttribute('disabled')) {
      el.focus();
      focusKey.current = null;
    }
  });

  async function run(action: () => Promise<ActionResult<unknown>>) {
    if (inFlight.current) return false; // çift gönderim yok
    inFlight.current = true;
    setBusy(true);
    try {
      const res = await action();
      if (!res.ok) {
        toast.error(res.error);
        return false;
      }
      toast.success(res.message ?? tOrtak('kaydedildi'));
      start(() => router.refresh());
      return true;
    } catch {
      toast.error(t('baglantiYok'));
      return false;
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function move(index: number, delta: number) {
    const ids = open.map((s) => s.id);
    const j = index + delta;
    if (j < 0 || j >= ids.length) return;
    [ids[index], ids[j]] = [ids[j]!, ids[index]!];
    const moved = open[index]!;
    // Uçlara gelince o yöndeki düğme kapanır; odak karşı yöndekine gider
    const dir = (delta < 0 && j === 0) || (delta > 0 && j === ids.length - 1) ? (delta < 0 ? 'down' : 'up') : delta < 0 ? 'up' : 'down';
    focusKey.current = `${moved.id}-${dir}`;
    void run(() => reorderStages(ids));
  }

  return (
    <div className="space-y-6">
      <ol className="divide-y divide-border rounded-2xl border border-border" aria-label={t('acikAsamalar')}>
        {open.map((s, i) => (
          <li key={s.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5 sm:flex-nowrap sm:px-4">
            <span className="numeric w-6 shrink-0 text-center text-[13px] font-semibold text-muted-foreground">{i + 1}</span>
            <RenameField key={s.name} stage={s} disabled={busy} onSave={(v) => run(() => renameStage(s.id, v))} />
            <span id={`${uid}-${s.id}-kilit`} className="numeric shrink-0 text-[12.5px] text-muted-foreground">
              {t('acik', { n: s.openLeads })}
              {s.openLeads > 0 ? <span className="sr-only"> {t('acikUyarisi')}</span> : null}
            </span>
            <div className="flex shrink-0 gap-1">
              <Button variant="ghost" size="icon-sm" aria-label={t('yukari', { asama: s.name })} data-focus-key={`${s.id}-up`} disabled={busy || i === 0} onClick={() => move(i, -1)}>
                <ArrowUp />
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label={t('asagi', { asama: s.name })} data-focus-key={`${s.id}-down`} disabled={busy || i === open.length - 1} onClick={() => move(i, 1)}>
                <ArrowDown />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t('arsivle', { asama: s.name })}
                aria-describedby={s.openLeads > 0 ? `${uid}-${s.id}-kilit` : undefined}
                disabled={busy || s.openLeads > 0 || open.length <= 1}
                onClick={() => void run(() => setStageArchived(s.id, true))}
              >
                <Archive />
              </Button>
            </div>
          </li>
        ))}
        {terminal.map((s) => (
          <li key={s.id} className="flex items-center gap-2 bg-surface-muted/40 px-3 py-2.5 sm:px-4">
            <Lock className="mx-1 size-4 shrink-0 text-muted-foreground" aria-hidden />
            <RenameField key={s.name} stage={s} disabled={busy} onSave={(v) => run(() => renameStage(s.id, v))} />
            <span className="shrink-0 text-[12.5px] text-muted-foreground">{s.kind === 'won' ? t('kazanildiSabit') : t('kaybedildiSabit')}</span>
          </li>
        ))}
      </ol>

      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return;
          if (await run(() => createStage(name))) setName('');
        }}
      >
        <label htmlFor={`${uid}-new`} className="sr-only">
          {t('yeniAd')}
        </label>
        <Input
          id={`${uid}-new`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('yeniIpucu')}
          maxLength={40}
          className="flex-1"
        />
        <Button type="submit" disabled={busy || !name.trim()}>
          <Plus /> {t('ekle')}
        </Button>
      </form>

      {archived.length > 0 && (
        <div>
          <h3 className="mb-2 text-[13.5px] font-bold">{t('arsivlenmis')}</h3>
          <ul className="divide-y divide-border rounded-2xl border border-border">
            {archived.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span className="text-[14px] text-muted-foreground">{s.name}</span>
                <Button variant="ghost" size="sm" disabled={busy} onClick={() => void run(() => setStageArchived(s.id, false))}>
                  <ArchiveRestore /> {t('geriAl')}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function RenameField({ stage, disabled, onSave }: { stage: ManagedStage; disabled: boolean; onSave: (v: string) => Promise<boolean> }) {
  const t = useT(ASAMA_YONETIMI);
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
        {t('asamaAdi', { asama: stage.name })}
      </label>
      <Input id={id} value={value} onChange={(e) => setValue(e.target.value)} maxLength={40} className="h-10 min-w-0 flex-1" disabled={disabled} />
      {dirty && (
        <Button type="submit" variant="soft" size="icon-sm" aria-label={t('adiKaydet')} disabled={disabled}>
          <Check />
        </Button>
      )}
    </form>
  );
}
