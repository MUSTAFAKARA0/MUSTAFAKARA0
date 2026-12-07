'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, useTransition } from 'react';
import { Save } from 'lucide-react';
import { toast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/form-controls';
import { LostDialog } from '@/components/admin/crm/pipeline-board';
import { moveLead, updateDeal } from '@/app/actions/admin-pipeline';
import { PRIORITIES, PRIORITY_LABELS, type LostReason, type Priority, type StageKind } from '@/modules/crm/constants';

/** P2-B · Talep detayında aşama seçimi (tüm paketler; standart + özel aşamalar) ve satış bilgisi. */
export function LeadStageControl({
  leadId,
  version,
  stageId,
  stages,
  customerName,
  disabled,
}: {
  leadId: string;
  version: number;
  stageId: string | null;
  stages: { id: string; name: string; kind: StageKind }[];
  customerName: string;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [refreshing, start] = useTransition();
  const uid = useId();
  const [current, setCurrent] = useState(stageId ?? '');
  const [ver, setVer] = useState(version);
  const [saving, setBusy] = useState(false);
  // Yenileme bitene kadar kilitli: sayfa yeni sürümü getirmeden ikinci taşıma gönderilmez (kendi kendine sürüm çakışması yok)
  const busy = saving || refreshing;
  const [lostFor, setLostFor] = useState<string | null>(null);

  async function commit(target: string, reason?: LostReason, note?: string) {
    const kind = stages.find((s) => s.id === target)?.kind;
    if (kind === 'lost' && !reason) {
      setLostFor(target);
      return;
    }
    const previous = current;
    setCurrent(target);
    setBusy(true);
    try {
      const res = await moveLead({
        leadId,
        stageId: target,
        version: ver,
        requestId: crypto.randomUUID(),
        lostReason: reason ?? null,
        lostNote: note ?? null,
      });
      if (!res.ok) {
        setCurrent(previous);
        toast.error(res.error);
        if (res.code === 'version_conflict') start(() => router.refresh());
        return;
      }
      setVer(res.data.version);
      toast.success(kind === 'won' ? 'Satış kazanıldı olarak kapatıldı.' : kind === 'lost' ? 'Satış kaybedildi olarak kapatıldı.' : 'Aşama güncellendi.');
      start(() => router.refresh());
    } catch {
      setCurrent(previous);
      toast.error('Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <label htmlFor={`${uid}-stage`} className="mb-1.5 block text-[12.5px] font-semibold text-muted-foreground">
        Satış aşaması
      </label>
      <Select id={`${uid}-stage`} value={current} disabled={disabled || busy} aria-busy={busy || undefined} onChange={(e) => void commit(e.target.value)}>
        {!current && <option value="">Aşama yok (kapanmış talep)</option>}
        {stages.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </Select>
      {!disabled && (
        <div className="grid grid-cols-2 gap-2">
          {stages
            .filter((s) => s.kind !== 'open' && s.id !== current)
            .map((s) => (
              <Button key={s.id} variant={s.kind === 'won' ? 'soft' : 'danger-ghost'} size="sm" disabled={busy} onClick={() => void commit(s.id)}>
                {s.name}
              </Button>
            ))}
        </div>
      )}
      <LostDialog
        key={lostFor ?? 'kapali'}
        open={Boolean(lostFor)}
        name={customerName}
        onClose={() => setLostFor(null)}
        onConfirm={async (reason, note) => {
          const t = lostFor;
          setLostFor(null);
          if (t) await commit(t, reason, note);
        }}
      />
    </div>
  );
}

export function DealForm({
  leadId,
  expectedValue,
  priority,
  disabled,
}: {
  leadId: string;
  expectedValue: number | null;
  priority: Priority;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [refreshing, start] = useTransition();
  const uid = useId();
  const [saving, setBusy] = useState(false);
  const busy = saving || refreshing;
  return (
    <form
      className="grid gap-3 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        // Tam lira; binlik ayırıcı nokta ya da boşluk olabilir ("4.500.000"). Kuruş / ondalık kabul edilmez (yanlış büyütmeyi önler).
        const input = String(fd.get('expected_value') ?? '').trim();
        if (input && !/^\d{1,3}([. ]?\d{3})*$/.test(input)) {
          toast.error('Tahmini değeri tam lira olarak yazın (ör. 4.500.000).');
          return;
        }
        const raw = input.replace(/[. ]/g, '');
        if (busy) return;
        setBusy(true);
        try {
          const res = await updateDeal(leadId, {
            expected_value: raw ? Number(raw) : null,
            priority: String(fd.get('priority')) as Priority,
          });
          if (!res.ok) return void toast.error(res.error);
          toast.success(res.message ?? 'Kaydedildi.');
          start(() => router.refresh());
        } catch {
          toast.error('Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.');
        } finally {
          setBusy(false);
        }
      }}
    >
      <Field label="Tahmini işlem değeri (₺)" htmlFor={`${uid}-value`} optional>
        <Input
          id={`${uid}-value`}
          name="expected_value"
          inputMode="numeric"
          defaultValue={expectedValue ? String(Math.round(expectedValue)) : ''}
          placeholder="ör. 4500000"
          maxLength={17}
          disabled={disabled}
        />
      </Field>
      <Field label="Öncelik" htmlFor={`${uid}-priority`}>
        <Select id={`${uid}-priority`} name="priority" defaultValue={priority} disabled={disabled}>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {PRIORITY_LABELS[p]}
            </option>
          ))}
        </Select>
      </Field>
      {!disabled && (
        <div className="sm:col-span-2">
          <Button type="submit" size="sm" variant="outline" loading={busy}>
            <Save /> Kaydet
          </Button>
        </div>
      )}
    </form>
  );
}
