import Link from '@/components/common/intent-link';
import { Download } from 'lucide-react';
import { formatDate, formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { AgentRow, Period, SalesAnalytics, TeamAnalytics } from '@/modules/crm/analytics-period';
import { Panel, TableWrap, Th, td } from '@/components/panel/ui';
import { HowCalculated, RatioValue, SAMPLE_NOTE, duration } from './parts';

export const TEAM_SORTS = {
  talep: { label: 'Talep', value: (r: AgentRow) => r.leads },
  yanit: { label: 'İlk yanıt (medyan)', value: (r: AgentRow) => r.response_hours?.median ?? null },
  yanitsiz: { label: 'Yanıtlanmamış', value: (r: AgentRow) => r.unanswered_open },
  randevu: { label: 'Randevuya dönüşüm', value: (r: AgentRow) => r.appointment.rate },
  kazanilan: { label: 'Kazanılan', value: (r: AgentRow) => r.won_current },
  gorev: { label: 'Görev zamanında', value: (r: AgentRow) => r.tasks?.on_time.rate ?? null },
} as const;
export type TeamSort = keyof typeof TEAM_SORTS;

/**
 * Ekip sekmesi (Kurumsal; yalnız sahip / yönetici). Puan, sıralama rozeti ya da "en iyi" etiketi yoktur; tablo seçilen sütuna
 * göre sıralanır, değeri olmayan (yetersiz veri) satırlar sona gider. Atanmamış talepler ayrı satır, ofis toplamı en altta.
 */
export function TeamView({
  data,
  period,
  nameOf,
  sort,
  sortHref,
  exportHref,
}: {
  data: TeamAnalytics & { office: Pick<SalesAnalytics, 'cohort' | 'closing'> };
  period: Period;
  nameOf: (id: string) => string | undefined;
  sort: TeamSort;
  sortHref: (s: TeamSort) => string;
  exportHref: string | null;
}) {
  const get = TEAM_SORTS[sort].value;
  const people = data.rows.filter((r) => r.user_id !== null);
  const unassigned = data.rows.find((r) => r.user_id === null);
  const asc = sort === 'yanit';
  const sorted = [...people].sort((a, b) => {
    const x = get(a);
    const y = get(b);
    if (x === null && y === null) return (nameOf(a.user_id!) ?? '').localeCompare(nameOf(b.user_id!) ?? '', 'tr');
    if (x === null) return 1;
    if (y === null) return -1;
    return asc ? x - y : y - x;
  });
  const o = data.office;
  const since = data.data_since.activity_integrity;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-3xl text-[13px] text-muted-foreground">
          {formatDate(`${period.from}T12:00:00Z`)} – {formatDate(`${period.to}T12:00:00Z`)}. Talep, yanıtlanmamış, randevu ve kazanılan sayıları talebin{' '}
          <strong className="text-foreground">güncel sorumlusuna</strong>; ilk yanıt teması <strong className="text-foreground">kaydeden danışmana</strong>;
          görevler görevin sorumlusuna yazılır. {SAMPLE_NOTE}
        </p>
        {exportHref && (
          <a
            href={exportHref}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[13px] font-semibold hover:bg-surface-muted"
            download
          >
            <Download className="size-4" aria-hidden /> CSV indir
          </a>
        )}
      </div>

      <Panel bodyClassName="p-0 sm:p-0">
        <TableWrap caption="Danışman bazında satış ve görev sayıları" zebra className="[&_table]:min-w-[960px]">
          <thead className="border-b border-border bg-surface-muted/50">
            <tr>
              <Th>Danışman</Th>
              {(Object.keys(TEAM_SORTS) as TeamSort[]).map((k) => (
                <Th key={k} className="text-right" sort={k === sort ? (asc ? 'ascending' : 'descending') : undefined}>
                  <Link href={sortHref(k)} className={cn('hover:text-foreground', k === sort && 'text-foreground underline underline-offset-4')}>
                    {TEAM_SORTS[k].label}
                    {k === sort && (
                      <>
                        <span aria-hidden> {asc ? '▲' : '▼'}</span>
                        <span className="sr-only"> ({asc ? 'artan' : 'azalan'} sıralı)</span>
                      </>
                    )}
                  </Link>
                </Th>
              ))}
              <Th className="text-right" title="Yalnız devir geçmişi eksiksiz olan taleplerde">
                Kapanış anındaki sorumlu
              </Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {sorted.map((r) => (
              <Row key={r.user_id} r={r} name={(nameOf(r.user_id!) ?? 'Eski üye') + (r.active ? '' : ' (pasif)')} />
            ))}
            {unassigned && <Row r={unassigned} name="Atanmamış talepler" muted />}
          </tbody>
          <tfoot className="border-t-2 border-border bg-surface-muted/40 text-[13.5px] font-semibold">
            <tr>
              <th scope="row" className={cn(td, 'text-left')}>
                Ofis toplamı
              </th>
              <td className={cn(td, 'numeric text-right')}>{formatNumber(o.cohort.leads)}</td>
              <td className={cn(td, 'numeric text-right')}>
                {o.cohort.response_hours.median === null ? `Yetersiz veri (n=${o.cohort.response_hours.n})` : duration(o.cohort.response_hours.median)}{' '}
                {o.cohort.response_hours.median !== null && (
                  <span className="text-[12px] font-normal text-muted-foreground">n={o.cohort.response_hours.n}</span>
                )}
              </td>
              <td className={cn(td, 'numeric text-right')}>{formatNumber(o.cohort.unanswered_open)}</td>
              <td className={cn(td, 'text-right')}>
                <RatioValue r={o.cohort.appointment} className="justify-end" />
              </td>
              <td className={cn(td, 'numeric text-right')}>
                {formatNumber(o.closing.won)}
                {o.closing.lost > 0 && <span className="ml-1 text-[12px] font-normal text-muted-foreground">/ {formatNumber(o.closing.lost)} kayıp</span>}
              </td>
              <td className={td} />
              <td className={td} />
            </tr>
          </tfoot>
        </TableWrap>
        <div className="px-5 pb-4">
          <HowCalculated>
            <p>
              Talep ve randevuya dönüşüm: dönemde gelen talepler, talebin şu anki sorumlusuna göre. Kazanılan: dönemde kazanılan talepler, şu anki sorumluya
              göre.
            </p>
            <p>
              İlk yanıt: talebe ilk müşteri temasını (arama, WhatsApp, e-posta, görüşme) kaydeden danışmana yazılır; talep başkasına atanmış olsa da. Danışmanın
              kaydettiği etkinliğe dayanır, doğrulanmış görüşme değildir.
            </p>
            <p>
              Kapanışta sorumlu: talep kazanıldığı anda sorumlu olan kişi. Yalnız devir geçmişi eksiksiz tutulan taleplerde hesaplanır
              {since ? ` (${formatDate(since)} sonrasında oluşturulanlar)` : ''}; daha eski talepler için uydurulmaz ve sayılmaz.
            </p>
            <p>Görev zamanında: vadesinden önce tamamlanan ÷ (tamamlanan + vadesi geçmiş açık). İptal edilen ve vadesi gelmemiş görevler sayılmaz.</p>
          </HowCalculated>
        </div>
      </Panel>
    </div>
  );
}

function Row({ r, name, muted = false }: { r: AgentRow; name: string; muted?: boolean }) {
  return (
    <tr className={cn(muted && 'text-muted-foreground')}>
      <th scope="row" className={cn(td, 'text-left font-semibold')}>
        {name}
      </th>
      <td className={cn(td, 'numeric text-right')}>{formatNumber(r.leads)}</td>
      <td className={cn(td, 'numeric text-right')}>
        {r.response_hours === null ? (
          '—'
        ) : r.response_hours.median === null ? (
          <span className="text-[12.5px]">Yetersiz veri (n={r.response_hours.n})</span>
        ) : (
          <>
            {duration(r.response_hours.median)} <span className="text-[12px] text-muted-foreground">n={r.response_hours.n}</span>
          </>
        )}
      </td>
      <td className={cn(td, 'numeric text-right')}>{formatNumber(r.unanswered_open)}</td>
      <td className={cn(td, 'text-right')}>
        <RatioValue r={r.appointment} className="justify-end" />
      </td>
      <td className={cn(td, 'numeric text-right')}>
        {formatNumber(r.won_current)}
        {r.lost_current > 0 && <span className="ml-1 text-[12px] text-muted-foreground">/ {formatNumber(r.lost_current)} kayıp</span>}
      </td>
      <td className={cn(td, 'text-right')}>{r.tasks ? <RatioValue r={r.tasks.on_time} className="justify-end" /> : '—'}</td>
      <td className={cn(td, 'numeric text-right')}>{r.won_at_close === null ? '—' : formatNumber(r.won_at_close)}</td>
    </tr>
  );
}
