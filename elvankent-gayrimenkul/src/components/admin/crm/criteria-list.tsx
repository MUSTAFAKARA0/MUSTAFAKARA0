'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { Columns3, History, LayoutList, Pencil, Plus, Search } from 'lucide-react';
import { useT } from '#i18n';
import { etiketHaritasi } from '@/i18n/cekirdek';
import { KRITER } from '@/i18n/tr/ortak/kriter';
import { KRITER_PANELI } from '@/i18n/tr/panel/kriter-paneli';
import { PANEL_ORTAK } from '@/i18n/tr/panel/ortak';
import { CRM } from '@/i18n/tr/taksonomi/crm';
import { toast } from '@/components/ui/toast';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/choice';
import { Select } from '@/components/ui/form-controls';
import type { CriteriaTaxonomy } from '@/components/crm/criteria-fields';
import { CriteriaEditor } from '@/components/admin/crm/criteria-editor';
import { setCriteriaStatus } from '@/app/actions/admin-criteria';
import { useFormat } from '@/hooks/use-format';
import { cn } from '@/lib/utils';
import {
  CRITERIA_STATUS_TONES,
  CRITERIA_STATUSES,
  EMPTY_CRITERIA,
  formatMoney,
  makeRoomLabel,
  rangeText,
  type CriteriaCategory,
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
  const t = useT(KRITER_PANELI);
  const tKriter = useT(KRITER);
  const { formatNumber, formatRooms } = useFormat();
  return useMemo(() => {
    const type = new Map(taxonomy.propertyTypes.map((p) => [p.id, p.name]));
    const city = new Map(taxonomy.cities.map((c) => [c.id, c.name]));
    const district = new Map(taxonomy.districts.map((d) => [d.id, d.name]));
    const feature = new Map(taxonomy.features.map((f) => [f.id, f.label]));
    const [belirtilmedi, farkEtmez, roomLabel] = [tKriter('belirtilmedi'), tKriter('farkEtmez'), makeRoomLabel(tKriter, formatRooms)];
    return {
      purpose: (c: CriteriaView) =>
        `${t(`amac.${c.listingType}`)} · ${c.category ? tKriter(`kategori.${c.category as CriteriaCategory}`) : t('turBelirtilmedi')}`,
      types: (c: CriteriaView) =>
        c.propertyTypeIds === null
          ? belirtilmedi
          : c.propertyTypeIds.length === 0
            ? farkEtmez
            : c.propertyTypeIds.map((id) => type.get(id) ?? '—').join(', '),
      locations: (c: CriteriaView) =>
        c.locationAny
          ? farkEtmez
          : c.locations.length === 0
            ? belirtilmedi
            : c.locations
                .map((l) =>
                  [
                    city.get(l.cityId),
                    l.districtId ? district.get(l.districtId) : null,
                    l.neighborhoodId ? (neighborhoodNames[l.neighborhoodId] ?? t('mahalle')) : null,
                  ]
                    .filter(Boolean)
                    .join(' › '),
                )
                .join('; '),
      budget: (c: CriteriaView) => rangeText(c.budgetMin, c.budgetMax, c.budgetAny, (v) => formatMoney(v, c.currency, t.locale) ?? '—', tKriter),
      m2: (c: CriteriaView) => rangeText(c.m2Min, c.m2Max, c.m2Any, (v) => `${formatNumber(v)} m²`, tKriter),
      rooms: (c: CriteriaView) =>
        c.category !== 'konut'
          ? '—'
          : c.roomCounts === null
            ? belirtilmedi
            : c.roomCounts.length === 0
              ? farkEtmez
              : c.roomCounts.map(roomLabel).join(', '),
      required: (c: CriteriaView) => c.requiredFeatureIds.map((id) => feature.get(id) ?? '—'),
      preferred: (c: CriteriaView) => c.preferredFeatureIds.map((id) => feature.get(id) ?? '—'),
    };
  }, [taxonomy, neighborhoodNames, t, tKriter, formatNumber, formatRooms]);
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
  const t = useT(KRITER_PANELI);
  const tKriter = useT(KRITER);
  const tOrtak = useT(PANEL_ORTAK);
  const tCrm = useT(CRM);
  const { formatDate, formatDateTime } = useFormat();
  const islemler: Record<string, string> = etiketHaritasi(KRITER_PANELI, 'islem', t);
  const bos = tKriter('belirtilmedi');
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
      toast.success(res.message ?? tOrtak('kaydedildi'));
      start(() => router.refresh());
    } catch {
      toast.error(t('baglanti'));
    } finally {
      setBusy(null);
    }
  }

  const rows: { label: string; get: (c: CriteriaView) => React.ReactNode }[] = [
    { label: t('amac'), get: L.purpose },
    { label: t('altTur'), get: L.types },
    { label: t('konum'), get: L.locations },
    { label: t('butce'), get: L.budget },
    { label: t('alan'), get: L.m2 },
    { label: t('oda'), get: L.rooms },
    {
      label: t('zorunlu'),
      get: (c) => <Chips items={L.required(c)} tone="required" />,
    },
    {
      label: t('tercih'),
      get: (c) => <Chips items={L.preferred(c)} tone="preferred" />,
    },
    { label: t('oncelik'), get: (c) => tCrm(`oncelik.${c.priority}`) },
    { label: t('gecerlilik'), get: (c) => (c.validUntil ? formatDate(`${c.validUntil}T12:00:00Z`) : '—') },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {items.length > 1 ? (
          <SegmentedControl<'cards' | 'compare'>
            label={t('gorunum')}
            size="sm"
            value={view}
            onValueChange={setView}
            options={[
              { value: 'cards', label: t('kartlar') },
              { value: 'compare', label: t('karsilastir') },
            ]}
          />
        ) : (
          <span />
        )}
        {canCreate && (
          <Button size="sm" onClick={() => setEditing({ item: null, key: Date.now() })}>
            <Plus /> {t('yeniKriter')}
          </Button>
        )}
      </div>

      {items.length === 0 && (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-border px-6 py-10 text-center">
          <Search className="size-8 text-muted-foreground" aria-hidden />
          <p className="mt-3 font-semibold">{t('bos')}</p>
          <p className="mt-1 max-w-md text-[13.5px] text-muted-foreground">
            {t('bosAciklama')}
          </p>
        </div>
      )}

      {view === 'compare' && items.length > 1 ? (
        <div className="overflow-x-auto rounded-2xl border border-border" role="region" aria-label={t('karsilastirmaBolgesi')} tabIndex={0}>
          <table className="w-full min-w-[40rem] text-[13.5px]">
            <caption className="sr-only">{t('karsilastirmaBaslik')}</caption>
            <thead>
              <tr className="bg-surface-muted/60">
                <th
                  scope="col"
                  className="sticky left-0 z-10 w-32 bg-surface-muted px-4 py-3 text-left text-[12px] font-bold tracking-wide text-muted-foreground uppercase"
                >
                  {t('olcut')}
                </th>
                {items.map((c, i) => (
                  <th key={c.id} scope="col" className="px-4 py-3 text-left align-top">
                    <span className="block font-semibold">{c.title ?? t('kriterNo', { no: i + 1 })}</span>
                    <Badge variant={CRITERIA_STATUS_TONES[c.status]} className="mt-1">
                      {tKriter(`durum.${c.status}`)}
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
                      <Value v={r.get(c)} bos={bos} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="grid gap-4 xl:grid-cols-2" aria-label={t('kriterler')}>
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
                    <h3 className="truncate text-[15px] font-bold">{c.title ?? t('kriterNo', { no: i + 1 })}</h3>
                    <p className="text-[13px] text-muted-foreground">
                      {L.purpose(c)} · {t(`kaynak.${c.source}`)} · v{c.version}
                    </p>
                  </div>
                  <Badge variant={CRITERIA_STATUS_TONES[c.status]}>{tKriter(`durum.${c.status}`)}</Badge>
                </div>
                <dl className="mt-4 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-[13.5px]">
                  {rows.slice(1).map((r) => (
                    <div key={r.label} className="contents">
                      <dt className="text-muted-foreground">{r.label}</dt>
                      <dd className="min-w-0 break-words">
                        <Value v={r.get(c)} bos={bos} />
                      </dd>
                    </div>
                  ))}
                </dl>
                {c.notes && <p className="mt-3 rounded-xl bg-surface-muted/70 px-3 py-2 text-[13px] whitespace-pre-line">{c.notes}</p>}
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3">
                  {canWrite && (
                    <>
                      <label htmlFor={`st-${c.id}`} className="sr-only">
                        {t('durumu', { ad: c.title ?? t('kriterNo', { no: i + 1 }) })}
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
                            {tKriter(`durum.${s}`)}
                          </option>
                        ))}
                      </Select>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setEditing({ item: c, key: Date.now() })}
                        aria-label={t('duzenleAdli', { ad: c.title ?? t('kriterNo', { no: i + 1 }) })}
                      >
                        <Pencil /> {t('duzenle')}
                      </Button>
                    </>
                  )}
                  {h.length > 0 && (
                    <details className="w-full">
                      <summary className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 text-[13px] font-semibold text-primary-ink">
                        <History className="size-4" aria-hidden /> {t('gecmis', { adet: h.length })}
                      </summary>
                      <ol className="mt-2 space-y-1 border-l-2 border-border pl-3 text-[12.5px] text-muted-foreground">
                        {h.map((e) => (
                          <li key={e.id}>
                            <span className="font-semibold text-foreground">v{e.version}</span> · {islemler[e.action] ?? e.action} · {formatDateTime(e.at)}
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
          {t('kurNotu')}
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
  const t = useT(KRITER_PANELI);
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
          <span className="sr-only">{`${t(tone === 'required' ? 'zorunluOnek' : 'tercihOnek')} `}</span>
          {x}
        </span>
      ))}
    </span>
  );
}

/** "Belirtilmedi" (bilgi yok) soluk; "Fark etmez" ve değerler normal yazılır: ikisi görsel olarak ayrılır */
function Value({ v, bos }: { v: React.ReactNode; bos: string }) {
  if (v === null || v === undefined || v === '') return <span className="text-muted-foreground">—</span>;
  if (v === bos) return <span className="text-muted-foreground italic">{bos}</span>;
  return <>{v}</>;
}
