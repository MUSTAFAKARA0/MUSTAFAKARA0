import { getT } from '#i18n';
import Link from '@/components/common/intent-link';
import { Download } from 'lucide-react';
import { cn } from '@/lib/utils';
import { vurgulaCok } from '@/i18n/vurgula';
import type { AgentRow, Period, SalesAnalytics, TeamAnalytics } from '@/modules/crm/analytics-period';
import { Panel, TableWrap, Th, td } from '@/components/panel/ui';
import { getFormat } from '@/hooks/use-format';
import { ANALITIK } from '@/i18n/tr/panel/analitik';
import { HowCalculated, RatioValue, duration, sampleNote } from './parts';

export const TEAM_SORTS = {
  talep: { baslik: 'talep', value: (r: AgentRow) => r.leads },
  yanit: { baslik: 'ekip.ilkYanit', value: (r: AgentRow) => r.response_hours?.median ?? null },
  yanitsiz: { baslik: 'ekip.yanitlanmamis', value: (r: AgentRow) => r.unanswered_open },
  randevu: { baslik: 'randevuyaDonusum', value: (r: AgentRow) => r.appointment.rate },
  kazanilan: { baslik: 'kazanilan', value: (r: AgentRow) => r.won_current },
  gorev: { baslik: 'ekip.gorevZamaninda', value: (r: AgentRow) => r.tasks?.on_time.rate ?? null },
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
  const t = getT(ANALITIK);
  const { formatDate, formatNumber } = getFormat();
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
          {vurgulaCok(
            t('ekip.dagilim', {
              bas: formatDate(`${period.from}T12:00:00Z`),
              bit: formatDate(`${period.to}T12:00:00Z`),
              sorumlu: t('ekip.guncelSorumlu'),
              kaydeden: t('ekip.kaydeden'),
              not: sampleNote(),
            }),
            [t('ekip.guncelSorumlu'), t('ekip.kaydeden')].map((x) => [x, <strong key={x} className="text-foreground">{x}</strong>] as const),
          )}
        </p>
        {exportHref && (
          <a
            href={exportHref}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[13px] font-semibold hover:bg-surface-muted"
            download
          >
            <Download className="size-4" aria-hidden /> {t('csvIndir')}
          </a>
        )}
      </div>

      <Panel bodyClassName="p-0 sm:p-0">
        <TableWrap caption={t('ekip.tablo')} zebra className="[&_table]:min-w-[960px]">
          <thead className="border-b border-border bg-surface-muted/50">
            <tr>
              <Th>{t('ekip.danisman')}</Th>
              {(Object.keys(TEAM_SORTS) as TeamSort[]).map((k) => (
                <Th key={k} className="text-right" sort={k === sort ? (asc ? 'ascending' : 'descending') : undefined}>
                  <Link href={sortHref(k)} className={cn('hover:text-foreground', k === sort && 'text-foreground underline underline-offset-4')}>
                    {t(TEAM_SORTS[k].baslik)}
                    {k === sort && (
                      <>
                        <span aria-hidden> {asc ? '▲' : '▼'}</span>
                        <span className="sr-only"> {t(asc ? 'ekip.artan' : 'ekip.azalan')}</span>
                      </>
                    )}
                  </Link>
                </Th>
              ))}
              <Th className="text-right" title={t('ekip.kapanistakiSorumluIpucu')}>
                {t('ekip.kapanistakiSorumlu')}
              </Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {sorted.map((r) => (
              <Row key={r.user_id} r={r} name={(nameOf(r.user_id!) ?? t('ekip.eskiUye')) + (r.active ? '' : ' (pasif)')} />
            ))}
            {unassigned && <Row r={unassigned} name={t('csv.atanmamis')} muted />}
          </tbody>
          <tfoot className="border-t-2 border-border bg-surface-muted/40 text-[13.5px] font-semibold">
            <tr>
              <th scope="row" className={cn(td, 'text-left')}>
                {t('ekip.ofisToplami')}
              </th>
              <td className={cn(td, 'numeric text-right')}>{formatNumber(o.cohort.leads)}</td>
              <td className={cn(td, 'numeric text-right')}>
                {o.cohort.response_hours.median === null ? t('ekip.yetersizOrneklem', { n: o.cohort.response_hours.n }) : duration(o.cohort.response_hours.median, t)}{' '}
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
                {o.closing.lost > 0 && <span className="ml-1 text-[12px] font-normal text-muted-foreground">{t('ekip.kayip', { n: formatNumber(o.closing.lost) })}</span>}
              </td>
              <td className={td} />
              <td className={td} />
            </tr>
          </tfoot>
        </TableWrap>
        <div className="px-5 pb-4">
          <HowCalculated>
            <p>
              {t('ekip.notDonusum')}
            </p>
            <p>
              {t('ekip.notIlkYanit')}
            </p>
            <p>
              {t('ekip.notKapanis', { ek: since ? t('ekip.notKapanisEk', { tarih: formatDate(since) }) : '' })}
            </p>
            <p>{t('ekip.notGorev')}</p>
          </HowCalculated>
        </div>
      </Panel>
    </div>
  );
}

function Row({ r, name, muted = false }: { r: AgentRow; name: string; muted?: boolean }) {
  const t = getT(ANALITIK);
  const { formatNumber } = getFormat();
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
          <span className="text-[12.5px]">{t('ekip.yetersizOrneklem', { n: r.response_hours.n })}</span>
        ) : (
          <>
            {duration(r.response_hours.median, t)} <span className="text-[12px] text-muted-foreground">n={r.response_hours.n}</span>
          </>
        )}
      </td>
      <td className={cn(td, 'numeric text-right')}>{formatNumber(r.unanswered_open)}</td>
      <td className={cn(td, 'text-right')}>
        <RatioValue r={r.appointment} className="justify-end" />
      </td>
      <td className={cn(td, 'numeric text-right')}>
        {formatNumber(r.won_current)}
        {r.lost_current > 0 && <span className="ml-1 text-[12px] text-muted-foreground">{t('ekip.kayip', { n: formatNumber(r.lost_current) })}</span>}
      </td>
      <td className={cn(td, 'text-right')}>{r.tasks ? <RatioValue r={r.tasks.on_time} className="justify-end" /> : '—'}</td>
      <td className={cn(td, 'numeric text-right')}>{r.won_at_close === null ? '—' : formatNumber(r.won_at_close)}</td>
    </tr>
  );
}
