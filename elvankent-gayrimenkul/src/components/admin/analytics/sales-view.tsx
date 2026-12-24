import { getT } from '#i18n';
import Link from '@/components/common/intent-link';
import { cn } from '@/lib/utils';
import { isLostReason } from '@/modules/crm/constants';
import type { Period, SalesAnalytics } from '@/modules/crm/analytics-period';
import { Panel, TableWrap, Th, td } from '@/components/panel/ui';
import { getFormat } from '@/hooks/use-format';
import { etiketHaritasi } from '@/i18n/cekirdek';
import { ANALITIK } from '@/i18n/tr/panel/analitik';
import { CRM } from '@/i18n/tr/taksonomi/crm';
import { Bars, HowCalculated, MetricCard, RatioValue, sampleNote, StatValue, duration, pct } from './parts';

/**
 * Satış sekmesi. Kohort (dönemde OLUŞTURULAN talepler) ve kapanış (dönemde KAPANAN talepler) bölümleri başlıklarıyla ayrılır.
 * Bağlantılar yalnız liste ekranının birebir aynı süzgeci uygulayabildiği yerlerde verilir (dönem + kaynak + kapsam).
 */
export function SalesView({ data, period, listBase }: { data: SalesAnalytics; period: Period; listBase: string }) {
  const t = getT(ANALITIK);
  const kaynaklar = etiketHaritasi(CRM, 'talepKaynagi', getT(CRM));
  const nedenler = etiketHaritasi(CRM, 'kayipNedeni', getT(CRM));
  const { formatDate, formatDateTime, formatNumber } = getFormat();
  const c = data.cohort;
  const since = data.data_since;
  const listHref = (extra: Record<string, string> = {}) => {
    const q = new URLSearchParams({ bas: period.from, bit: period.to, ...extra });
    return `${listBase}?${q.toString()}`;
  };
  const integrityNote = since.activity_integrity
    ? c.response_unverified > 0
      ? t('satis.dogrulanmamis', { n: formatNumber(c.response_unverified), tarih: formatDate(since.activity_integrity) })
      : null
    : t('satis.kuralYok');
  const stagesBefore = since.pipeline_events && Date.parse(since.pipeline_events) > Date.parse(data.window.start);

  return (
    <div className="space-y-6">
      <p className="text-[13px] text-muted-foreground">
        {t('satis.ozet', { kapsam: data.scope === 'mine' ? t('satis.ozetBenim') : '', bas: formatDate(`${period.from}T12:00:00Z`), bit: formatDate(`${period.to}T12:00:00Z`), an: formatDateTime(data.as_of), not: sampleNote() })}
      </p>

      <section aria-labelledby="kohort-baslik" className="space-y-4">
        <div>
          <h2 id="kohort-baslik" className="text-[15px] font-bold">
            {t('satis.gelenler')}
          </h2>
          <p className="text-[12.5px] text-muted-foreground">
            {t('satis.gelenlerAciklama')}
          </p>
        </div>
        <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label={t('satis.yeniTalep')}
            value={formatNumber(c.leads)}
            href={c.leads > 0 ? listHref(data.scope === 'mine' ? { atanan: 'me' } : {}) : undefined}
            sub={t('satis.farkliMusteri', { n: formatNumber(c.customers) })}
            how={
              <>
                <p>{t('satis.yeniTalepNasil')}</p>
                <p>{t('satis.birimTalep')}</p>
              </>
            }
          />
          <MetricCard
            label={t('satis.ilkYanit')}
            value={<StatValue s={c.response_hours} unit="hours" />}
            sub={
              <>
                {t('satis.yanitlanan', { n: formatNumber(c.response_hours.n) })}
                {c.response_hours.p90 !== null && <> {t('satis.yuzde90', { sure: duration(c.response_hours.p90, t) ?? '' })}</>}
              </>
            }
            how={
              <>
                <p>{t('satis.ilkYanitNasil')}</p>
                <p>{t('satis.temasSayilmayan')}</p>
                <p>
                  {t('satis.temasDayanak')}
                </p>
                {integrityNote && <p>{integrityNote}</p>}
              </>
            }
          />
          <MetricCard
            label={t('satis.yanitlanmamisAcik')}
            value={formatNumber(c.unanswered_open)}
            tone={c.unanswered_open > 0 ? 'warning' : 'default'}
            sub={
              c.closed_without_contact > 0 ? t('satis.temassizKapanan', { n: formatNumber(c.closed_without_contact) }) : t('satis.temassizAcik')
            }
            how={<p>{t('satis.yanitlanmamisNasil')}</p>}
          />
          <MetricCard
            label={t('randevuyaDonusum')}
            value={pct(c.appointment, t.locale) ?? <span className="text-[1.1rem] font-semibold text-muted-foreground">{t('yetersizVeri')}</span>}
            sub={t('satis.talepOrani', { pay: formatNumber(c.appointment.num), payda: formatNumber(c.appointment.den) })}
            how={
              <>
                <p>{t('satis.randevuNasil')}</p>
                <p>{t('satis.randevuBirKez')}</p>
                <p>
                  {t('satis.tamamlananRandevu')} <RatioValue r={c.appointment_completed} />
                </p>
              </>
            }
          />
        </div>

        <div className="grid items-start gap-6 xl:grid-cols-2">
          <Panel title={t('satis.huni')} description={t('satis.huniAciklama')}>
            {c.leads === 0 ? (
              <p className="py-4 text-[13.5px] text-muted-foreground">{t('satis.talepYok')}</p>
            ) : (
              <>
                <ol className="space-y-3" aria-label={t('satis.huniAsamalari')}>
                  {data.funnel.stages.map((s, i) => {
                    const w = c.leads > 0 ? (s.reached / c.leads) * 100 : 0;
                    return (
                      <li key={s.id}>
                        <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
                          <span className="min-w-0 truncate font-medium">{s.name}</span>
                          <span className="numeric shrink-0 font-semibold">{formatNumber(s.reached)}</span>
                        </div>
                        <div className="mt-1.5 h-2.5 w-full rounded-full bg-surface-muted" aria-hidden>
                          {s.reached > 0 && <div className="h-2.5 rounded-full bg-primary" style={{ width: `${w}%` }} />}
                        </div>
                        <p className="mt-1 text-[12px] text-muted-foreground">
                          {i > 0 && s.from_previous ? (
                            <>
                              {t('satis.oncekiAsamadan')} <RatioValue r={s.from_previous} />
                            </>
                          ) : (
                            t('satis.baslangicAsamasi')
                          )}
                          {s.skipped > 0 && <> {t('satis.atlayan', { n: formatNumber(s.skipped) })}</>}
                        </p>
                      </li>
                    );
                  })}
                </ol>
                <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-border pt-3 text-[13px]">
                  <div>
                    <dt className="text-muted-foreground">{t('kazanilan')}</dt>
                    <dd className="numeric font-bold">{formatNumber(data.funnel.won)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{t('kaybedilen')}</dt>
                    <dd className="numeric font-bold">{formatNumber(data.funnel.lost)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">{t('acik')}</dt>
                    <dd className="numeric font-bold">{formatNumber(data.funnel.open)}</dd>
                  </div>
                </dl>
              </>
            )}
            <HowCalculated>
              <p>{t('satis.huniCubuk')}</p>
              <p>
                {t('satis.huniGecis')}
              </p>
              <p>{t('satis.huniKazanilan')}</p>
              {stagesBefore && <p>{t('satis.asamaGecmisi', { tarih: since.pipeline_events ? formatDate(since.pipeline_events) : '' })}</p>}
            </HowCalculated>
          </Panel>

          <Panel title={t('satis.yanitDagilimi')} description={t('satis.yanitDagilimiAciklama')}>
            <Bars
              label={t('satis.yanitDagilimi')}
              items={[
                { key: 'lt1h', label: t('satis.dilim1'), value: c.response_buckets.lt1h },
                { key: 'h1_4', label: t('satis.dilim2'), value: c.response_buckets.h1_4 },
                { key: 'h4_24', label: t('satis.dilim3'), value: c.response_buckets.h4_24 },
                { key: 'gt24h', label: t('satis.dilim4'), value: c.response_buckets.gt24h },
                { key: 'none', label: t('satis.dilimYok'), value: c.response_buckets.none },
              ]}
            />
            <HowCalculated>
              <p>{t('satis.dilimNotu')}</p>
              {integrityNote && <p>{integrityNote}</p>}
            </HowCalculated>
          </Panel>
        </div>

        <Panel title={t('satis.kaynakDonusum')} description={t('satis.kaynakDonusumAciklama')} bodyClassName="p-0 sm:p-0">
          {data.sources.length === 0 ? (
            <p className="p-5 text-[13.5px] text-muted-foreground">{t('satis.talepYok')}</p>
          ) : (
            <TableWrap caption={t('satis.kaynagaGore')} zebra>
              <thead className="border-b border-border bg-surface-muted/50">
                <tr>
                  <Th>{t('satis.kaynak')}</Th>
                  <Th className="text-right">{t('talep')}</Th>
                  <Th className="text-right">{t('randevuyaDonusum')}</Th>
                  <Th className="text-right">{t('kazanilan')}</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.sources.map((s) => (
                  <tr key={s.source}>
                    <td className={td}>
                      {s.source in kaynaklar ? (
                        <Link
                          href={listHref({ kaynak: s.source, ...(data.scope === 'mine' ? { atanan: 'me' } : {}) })}
                          className="font-semibold hover:underline"
                        >
                          {kaynaklar[s.source as keyof typeof kaynaklar]}
                        </Link>
                      ) : (
                        <span className="font-semibold">{t('satis.bilinmeyenKaynak')}</span>
                      )}
                      {s.source === 'manual' && <span className="mt-0.5 block text-[12px] text-muted-foreground">{t('satis.manuelKaynak')}</span>}
                    </td>
                    <td className={cn(td, 'numeric text-right font-semibold')}>{formatNumber(s.leads)}</td>
                    <td className={cn(td, 'text-right')}>
                      <RatioValue r={s.appointment} className="justify-end" />
                    </td>
                    <td className={cn(td, 'text-right')}>
                      <RatioValue r={s.won} className="justify-end" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
          <div className="px-5 pb-4">
            <HowCalculated>
              <p>
                {t('satis.kaynakNotu')}
              </p>
              <p>{t('satis.manuelNotu')}</p>
            </HowCalculated>
          </div>
        </Panel>
      </section>

      <section aria-labelledby="kapanis-baslik" className="space-y-4">
        <div>
          <h2 id="kapanis-baslik" className="text-[15px] font-bold">
            {t('satis.kapananlar')}
          </h2>
          <p className="text-[12.5px] text-muted-foreground">{t('satis.kapananlarAciklama')}</p>
        </div>
        <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <MetricCard
            label={t('satis.kazanmaOrani')}
            value={pct(data.closing.win_rate, t.locale) ?? <span className="text-[1.1rem] font-semibold text-muted-foreground">{t('yetersizVeri')}</span>}
            sub={
              <>
                {t('satis.kazanildiKaybedildi', { kazanilan: formatNumber(data.closing.won), kaybedilen: formatNumber(data.closing.lost) })}
              </>
            }
            how={<p>{t('satis.kazanmaNasil')}</p>}
          />
          <MetricCard
            label={t('satis.kapanisSuresi')}
            value={<StatValue s={data.closing.days_to_win} unit="days" />}
            sub={t('satis.kazanilanTalep', { n: formatNumber(data.closing.days_to_win.n) })}
            how={<p>{t('satis.kapanisNasil')}</p>}
          />
          <Panel title={t('satis.kayipNedenleri')} className="min-w-0">
            <Bars
              label={t('satis.kayipNedenleri')}
              empty={t('satis.kaybedilenYok')}
              items={data.closing.lost_reasons.map((r) => ({
                key: r.reason,
                label: isLostReason(r.reason) ? nedenler[r.reason] : t('satis.belirtilmedi'),
                value: r.count,
              }))}
            />
          </Panel>
        </div>
      </section>

      {data.tasks && (
        <section aria-labelledby="gorev-baslik" className="space-y-4">
          <div>
            <h2 id="gorev-baslik" className="text-[15px] font-bold">
              {t('satis.gorevler')}
            </h2>
            <p className="text-[12.5px] text-muted-foreground">{t('satis.gorevlerAciklama')}</p>
          </div>
          <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label={t('satis.zamaninda')}
              value={pct(data.tasks.on_time_rate, t.locale) ?? <span className="text-[1.1rem] font-semibold text-muted-foreground">{t('yetersizVeri')}</span>}
              sub={t('satis.gorevOrani', { pay: formatNumber(data.tasks.on_time_rate.num), payda: formatNumber(data.tasks.on_time_rate.den) })}
              how={
                <p>
                  {t('satis.zamanindaNasil')}
                </p>
              }
            />
            <MetricCard label={t('satis.gecTamamlanan')} value={formatNumber(data.tasks.late)} how={<p>{t('satis.gecTamamlananNasil')}</p>} />
            <MetricCard
              label={t('satis.gecikmisAcik')}
              value={formatNumber(data.tasks.overdue_open)}
              tone={data.tasks.overdue_open > 0 ? 'warning' : 'default'}
              how={<p>{t('satis.gecikmisAcikNasil')}</p>}
            />
            <MetricCard
              label={t('satis.vadesiGelmedi')}
              value={formatNumber(data.tasks.not_yet_due)}
              sub={data.tasks.cancelled > 0 ? t('satis.iptalGorev', { n: formatNumber(data.tasks.cancelled) }) : undefined}
              how={<p>{t('satis.vadesiGelmediNasil')}</p>}
            />
          </div>
        </section>
      )}
    </div>
  );
}
