'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { Columns3, History, LayoutList, Pencil, Plus, Search } from 'lucide-react';
import { toast } from '@/components/ui/toast';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/choice';
import { Select } from '@/components/ui/form-controls';
import type { CriteriaTaxonomy } from '@/components/crm/criteria-fields';
import { CriteriaEditor } from '@/components/admin/crm/criteria-editor';
import { setCriteriaStatus } from '@/app/actions/admin-criteria';
import { formatDate, formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  CATEGORY_LABELS,
  CRITERIA_STATUS_LABELS,
  CRITERIA_STATUS_TONES,
  CRITERIA_STATUSES,
  EMPTY_CRITERIA,
  formatMoney,
  rangeText,
  roomLabel,
  type CriteriaInput,
  type CriteriaStatus,
} from '@/modules/crm/criteria-schema';

/** Sunucudan gelen kriter (P2-D) — düz nesne */
export interface CriteriaView {
  id: string;
  leadId: string | null;
  title: string | null;
  listingType: 'sale' | 'rent';
  category: string | null;
  propertyTypeIds: number[] | null;
  locationAny: boolean;
  locations: { cityId: number; districtId: number | null; neighborhoodId: number | null }[];
  budgetMin: number | null;
  budgetMax: number | null;
  currency: string;
  budgetAny: boolean;
  m2Min: number | null;
  m2Max: number | null;
  m2Any: boolean;
  roomCounts: number[] | null;
  requiredFeatureIds: number[];
  preferredFeatureIds: number[];
  priority: 'low' | 'normal' | 'high';
  validUntil: string | null;
  status: CriteriaStatus;
  notes: string | null;
  source: 'panel' | 'web' | 'lead';
  version: number;
  updatedAt: string;
}

export interface CriteriaHistoryView {
  id: number;
  criteriaId: string;
  version: number;
  action: string;
  at: string;
  by: string | null;
}

const ACTION_LABELS: Record<string, string> = {
  created: 'Oluşturuldu',
  updated: 'Güncellendi',
  status: 'Durum değişti',
  merged: 'Birleştirmeyle taşındı',
  anonymized: 'Kişisel bilgiler silindi',
};
const SOURCE_LABELS: Record<string, string> = { panel: 'Panel', web: 'Web formu', lead: 'Talepten' };
const PRIORITY_LABELS: Record<string, string> = { high: 'Yüksek', normal: 'Normal', low: 'Düşük' };

export function toInput(c: CriteriaView): CriteriaInput {
  return {
    title: c.title,
    listing_type: c.listingType,
    category: (c.category as CriteriaInput['category']) ?? null,
    property_type_ids: c.propertyTypeIds,
    location_any: c.locationAny,
    locations: c.locations.map((l) => ({ city_id: l.cityId, district_id: l.districtId, neighborhood_id: l.neighborhoodId })),
    budget_min: c.budgetMin,
    budget_max: c.budgetMax,
    currency: c.currency as CriteriaInput['currency'],
    budget_any: c.budgetAny,
    m2_min: c.m2Min,
    m2_max: c.m2Max,
    m2_any: c.m2Any,
    room_counts: c.roomCounts,
    required_feature_ids: c.requiredFeatureIds,
    preferred_feature_ids: c.preferredFeatureIds,
    priority: c.priority,
    valid_until: c.validUntil,
    notes: c.notes,
  };
}

function useLabels(taxonomy: CriteriaTaxonomy, neighborhoodNames: Record<number, string>) {
  return useMemo(() => {
    const type = new Map(taxonomy.propertyTypes.map((t) => [t.id, t.name]));
    const city = new Map(taxonomy.cities.map((c) => [c.id, c.name]));
    const district = new Map(taxonomy.districts.map((d) => [d.id, d.name]));
    const feature = new Map(taxonomy.features.map((f) => [f.id, f.label]));
    const nf = new Intl.NumberFormat('tr-TR');
    return {
      purpose: (c: CriteriaView) =>
        `${c.listingType === 'sale' ? 'Satılık' : 'Kiralık'} · ${c.category ? CATEGORY_LABELS[c.category as keyof typeof CATEGORY_LABELS] : 'tür belirtilmedi'}`,
      types: (c: CriteriaView) =>
        c.propertyTypeIds === null
          ? 'Belirtilmedi'
          : c.propertyTypeIds.length === 0
            ? 'Fark etmez'
            : c.propertyTypeIds.map((id) => type.get(id) ?? '—').join(', '),
      locations: (c: CriteriaView) =>
        c.locationAny
          ? 'Fark etmez'
          : c.locations.length === 0
            ? 'Belirtilmedi'
            : c.locations
                .map((l) =>
                  [
                    city.get(l.cityId),
                    l.districtId ? district.get(l.districtId) : null,
                    l.neighborhoodId ? (neighborhoodNames[l.neighborhoodId] ?? 'mahalle') : null,
                  ]
                    .filter(Boolean)
                    .join(' › '),
                )
                .join('; '),
      budget: (c: CriteriaView) => rangeText(c.budgetMin, c.budgetMax, c.budgetAny, (v) => formatMoney(v, c.currency) ?? '—'),
      m2: (c: CriteriaView) => rangeText(c.m2Min, c.m2Max, c.m2Any, (v) => `${nf.format(v)} m²`),
      rooms: (c: CriteriaView) =>
        c.category !== 'konut'
          ? '—'
          : c.roomCounts === null
            ? 'Belirtilmedi'
            : c.roomCounts.length === 0
              ? 'Fark etmez'
              : c.roomCounts.map(roomLabel).join(', '),
      required: (c: CriteriaView) => c.requiredFeatureIds.map((id) => feature.get(id) ?? '—'),
      preferred: (c: CriteriaView) => c.preferredFeatureIds.map((id) => feature.get(id) ?? '—'),
    };
  }, [taxonomy, neighborhoodNames]);
}

export function CriteriaList({
  customerId,
  items,
  history,
  taxonomy,
  neighborhoodNames,
  canWrite,
  canCreate,
}: {
  customerId: string;
  items: CriteriaView[];
  history: CriteriaHistoryView[];
  taxonomy: CriteriaTaxonomy;
  neighborhoodNames: Record<number, string>;
  canWrite: boolean;
  canCreate: boolean;
}) {
  const router = useRouter();
  const [, start] = useTransition();
  const [editing, setEditing] = useState<{ item: CriteriaView | null; key: number } | null>(null);
  const [view, setView] = useState<'cards' | 'compare'>('cards');
  const [busy, setBusy] = useState<string | null>(null);
  const L = useLabels(taxonomy, neighborhoodNames);

  async function changeStatus(c: CriteriaView, status: CriteriaStatus) {
    if (busy) return;
    setBusy(c.id);
    try {
      const res = await setCriteriaStatus(c.id, c.version, status, customerId);
      if (!res.ok) {
        toast.error(res.error);
        if (res.code === 'version_conflict') start(() => router.refresh());
        return;
      }
      toast.success(res.message ?? 'Kaydedildi.');
      start(() => router.refresh());
    } catch {
      toast.error('Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.');
    } finally {
      setBusy(null);
    }
  }

  const rows: { label: string; get: (c: CriteriaView) => React.ReactNode }[] = [
    { label: 'Amaç', get: L.purpose },
    { label: 'Alt tür', get: L.types },
    { label: 'Konum', get: L.locations },
    { label: 'Bütçe', get: L.budget },
    { label: 'Alan', get: L.m2 },
    { label: 'Oda', get: L.rooms },
    {
      label: 'Zorunlu',
      get: (c) => <Chips items={L.required(c)} tone="required" />,
    },
    {
      label: 'Tercih',
      get: (c) => <Chips items={L.preferred(c)} tone="preferred" />,
    },
    { label: 'Öncelik', get: (c) => PRIORITY_LABELS[c.priority] },
    { label: 'Geçerlilik', get: (c) => (c.validUntil ? formatDate(`${c.validUntil}T12:00:00Z`) : '—') },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {items.length > 1 ? (
          <SegmentedControl<'cards' | 'compare'>
            label="Görünüm"
            size="sm"
            value={view}
            onValueChange={setView}
            options={[
              { value: 'cards', label: 'Kartlar' },
              { value: 'compare', label: 'Karşılaştır' },
            ]}
          />
        ) : (
          <span />
        )}
        {canCreate && (
          <Button size="sm" onClick={() => setEditing({ item: null, key: Date.now() })}>
            <Plus /> Yeni kriter
          </Button>
        )}
      </div>

      {items.length === 0 && (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-border px-6 py-10 text-center">
          <Search className="size-8 text-muted-foreground" aria-hidden />
          <p className="mt-3 font-semibold">Henüz arama kriteri yok</p>
          <p className="mt-1 max-w-md text-[13.5px] text-muted-foreground">
            Müşterinin aradığı gayrimenkulü yapılandırılmış olarak kaydedin: amaç, tür, konum, bütçe, alan ve özellikler. Bir müşteriye birden çok bağımsız
            kriter eklenebilir.
          </p>
        </div>
      )}

      {view === 'compare' && items.length > 1 ? (
        <div className="overflow-x-auto rounded-2xl border border-border" role="region" aria-label="Kriter karşılaştırması (yatay kaydırılabilir)" tabIndex={0}>
          <table className="w-full min-w-[40rem] text-[13.5px]">
            <caption className="sr-only">Arama kriterlerinin karşılaştırması</caption>
            <thead>
              <tr className="bg-surface-muted/60">
                <th
                  scope="col"
                  className="sticky left-0 z-10 w-32 bg-surface-muted px-4 py-3 text-left text-[12px] font-bold tracking-wide text-muted-foreground uppercase"
                >
                  Ölçüt
                </th>
                {items.map((c, i) => (
                  <th key={c.id} scope="col" className="px-4 py-3 text-left align-top">
                    <span className="block font-semibold">{c.title ?? `Kriter ${i + 1}`}</span>
                    <Badge variant={CRITERIA_STATUS_TONES[c.status]} className="mt-1">
                      {CRITERIA_STATUS_LABELS[c.status]}
                    </Badge>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => (
                <tr key={r.label}>
                  <th scope="row" className="sticky left-0 z-10 bg-surface px-4 py-2.5 text-left align-top text-[12.5px] font-semibold text-muted-foreground">
                    {r.label}
                  </th>
                  {items.map((c) => (
                    <td key={c.id} className="px-4 py-2.5 align-top">
                      <Value v={r.get(c)} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="grid gap-4 xl:grid-cols-2" aria-label="Arama kriterleri">
          {items.map((c, i) => {
            const h = history.filter((e) => e.criteriaId === c.id);
            return (
              <li
                key={c.id}
                className={cn(
                  'rounded-2xl border border-border bg-surface p-5 shadow-xs',
                  (c.status === 'cancelled' || c.status === 'fulfilled') && 'bg-surface-muted/50',
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-[15px] font-bold">{c.title ?? `Kriter ${i + 1}`}</h3>
                    <p className="text-[13px] text-muted-foreground">
                      {L.purpose(c)} · {SOURCE_LABELS[c.source]} · v{c.version}
                    </p>
                  </div>
                  <Badge variant={CRITERIA_STATUS_TONES[c.status]}>{CRITERIA_STATUS_LABELS[c.status]}</Badge>
                </div>
                <dl className="mt-4 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-[13.5px]">
                  {rows.slice(1).map((r) => (
                    <div key={r.label} className="contents">
                      <dt className="text-muted-foreground">{r.label}</dt>
                      <dd className="min-w-0 break-words">
                        <Value v={r.get(c)} />
                      </dd>
                    </div>
                  ))}
                </dl>
                {c.notes && <p className="mt-3 rounded-xl bg-surface-muted/70 px-3 py-2 text-[13px] whitespace-pre-line">{c.notes}</p>}
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3">
                  {canWrite && (
                    <>
                      <label htmlFor={`st-${c.id}`} className="sr-only">
                        {c.title ?? `Kriter ${i + 1}`} durumu
                      </label>
                      <Select
                        id={`st-${c.id}`}
                        value={c.status}
                        disabled={busy === c.id}
                        onChange={(e) => void changeStatus(c, e.target.value as CriteriaStatus)}
                        wrapperClassName="w-40"
                        className="h-9 text-[13px] pointer-coarse:h-11"
                      >
                        {CRITERIA_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {CRITERIA_STATUS_LABELS[s]}
                          </option>
                        ))}
                      </Select>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setEditing({ item: c, key: Date.now() })}
                        aria-label={`${c.title ?? `Kriter ${i + 1}`} düzenle`}
                      >
                        <Pencil /> Düzenle
                      </Button>
                    </>
                  )}
                  {h.length > 0 && (
                    <details className="w-full">
                      <summary className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 text-[13px] font-semibold text-primary-ink">
                        <History className="size-4" aria-hidden /> Değişiklik geçmişi ({h.length})
                      </summary>
                      <ol className="mt-2 space-y-1 border-l-2 border-border pl-3 text-[12.5px] text-muted-foreground">
                        {h.map((e) => (
                          <li key={e.id}>
                            <span className="font-semibold text-foreground">v{e.version}</span> · {ACTION_LABELS[e.action] ?? e.action} · {formatDateTime(e.at)}
                            {e.by ? ` · ${e.by}` : ''}
                          </li>
                        ))}
                      </ol>
                    </details>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {items.length > 1 && (
        <p className="flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
          {view === 'cards' ? <Columns3 className="size-4" aria-hidden /> : <LayoutList className="size-4" aria-hidden />}
          Farklı para birimindeki bütçeler kur dönüşümü yapılmadan olduğu gibi gösterilir.
        </p>
      )}

      {editing && (
        <CriteriaEditor
          key={editing.key}
          open
          onClose={() => setEditing(null)}
          customerId={customerId}
          leadId={editing.item?.leadId ?? null}
          criteriaId={editing.item?.id ?? null}
          version={editing.item?.version ?? null}
          initial={editing.item ? toInput(editing.item) : EMPTY_CRITERIA}
          taxonomy={taxonomy}
          neighborhoodNames={neighborhoodNames}
        />
      )}
    </div>
  );
}

function Chips({ items, tone }: { items: string[]; tone: 'required' | 'preferred' }) {
  if (items.length === 0) return <>—</>;
  return (
    <span className="flex flex-wrap gap-1">
      {items.map((x) => (
        <span
          key={x}
          className={cn(
            'rounded-full px-2 py-0.5 text-[12px] font-semibold',
            tone === 'required' ? 'bg-danger-soft text-danger' : 'bg-primary-soft text-primary-ink',
          )}
        >
          <span aria-hidden>{tone === 'required' ? '● ' : '○ '}</span>
          <span className="sr-only">{tone === 'required' ? 'Zorunlu: ' : 'Tercih: '}</span>
          {x}
        </span>
      ))}
    </span>
  );
}

/** "Belirtilmedi" (bilgi yok) soluk; "Fark etmez" ve değerler normal yazılır: ikisi görsel olarak ayrılır */
function Value({ v }: { v: React.ReactNode }) {
  if (v === null || v === undefined || v === '') return <span className="text-muted-foreground">—</span>;
  if (v === 'Belirtilmedi') return <span className="text-muted-foreground italic">Belirtilmedi</span>;
  return <>{v}</>;
}
