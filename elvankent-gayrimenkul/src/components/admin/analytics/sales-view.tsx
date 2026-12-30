import Link from '@/components/common/intent-link';
import { formatDate, formatDateTime, formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { LEAD_SOURCE_LABELS, LOST_REASON_LABELS, isLostReason } from '@/modules/crm/constants';
import type { Period, SalesAnalytics } from '@/modules/crm/analytics-period';
import { Panel, TableWrap, Th, td } from '@/components/panel/ui';
import { Bars, HowCalculated, MetricCard, RatioValue, SAMPLE_NOTE, StatValue, duration, pct } from './parts';

const day = (iso: string | null) => (iso ? formatDate(iso) : null);

/**
 * Satış sekmesi. Kohort (dönemde OLUŞTURULAN talepler) ve kapanış (dönemde KAPANAN talepler) bölümleri başlıklarıyla ayrılır.
 * Bağlantılar yalnız liste ekranının birebir aynı süzgeci uygulayabildiği yerlerde verilir (dönem + kaynak + kapsam).
 */
export function SalesView({ data, period, listBase }: { data: SalesAnalytics; period: Period; listBase: string }) {
  const c = data.cohort;
  const since = data.data_since;
  const listHref = (extra: Record<string, string> = {}) => {
    const q = new URLSearchParams({ bas: period.from, bit: period.to, ...extra });
    return `${listBase}?${q.toString()}`;
  };
  const integrityNote = since.activity_integrity
    ? c.response_unverified > 0
      ? `${formatNumber(c.response_unverified)} temas, kayıt güvenliği kuralının yürürlüğe girdiği ${day(since.activity_integrity)} tarihinden önce girildi; bunların zamanı ve kaydedeni doğrulanmamıştır.`
      : null
    : 'Kayıt güvenliği kuralı henüz uygulanmadı; temas kayıtlarının zamanı ve kaydedeni doğrulanmamıştır.';
  const stagesBefore = since.pipeline_events && Date.parse(since.pipeline_events) > Date.parse(data.window.start);

  return (
    <div className="space-y-6">
      <p className="text-[13px] text-muted-foreground">
        {data.scope === 'mine' ? 'Kendi taleplerim · ' : ''}
        {formatDate(`${period.from}T12:00:00Z`)} – {formatDate(`${period.to}T12:00:00Z`)} · Sayılar {formatDateTime(data.as_of)} itibarıyla. {SAMPLE_NOTE}
      </p>

      <section aria-labelledby="kohort-baslik" className="space-y-4">
        <div>
          <h2 id="kohort-baslik" className="text-[15px] font-bold">
            Dönemde gelen talepler
          </h2>
          <p className="text-[12.5px] text-muted-foreground">
            Bu dönemde oluşturulan talepler ve bugüne kadar başlarına gelenler. Geçmiş bir dönem yeniden açıldığında, sonradan gerçekleşen randevu ve satışlar
            sayıları değiştirebilir.
          </p>
        </div>
        <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            label="Yeni talep"
            value={formatNumber(c.leads)}
            href={c.leads > 0 ? listHref(data.scope === 'mine' ? { atanan: 'me' } : {}) : undefined}
            sub={`${formatNumber(c.customers)} farklı müşteri`}
            how={
              <>
                <p>Dönem içinde oluşturulan talep sayısı. Silinen talepler sayılmaz; kişisel bilgileri silinen ve birleştirilen müşterilerin talepleri sayılır.</p>
                <p>Birim taleptir: aynı müşterinin iki talebi iki talep sayılır.</p>
              </>
            }
          />
          <MetricCard
            label="İlk yanıt süresi (medyan)"
            value={<StatValue s={c.response_hours} unit="hours" />}
            sub={
              <>
                {formatNumber(c.response_hours.n)} yanıtlanan talep
                {c.response_hours.p90 !== null && <> · %90&apos;ı {duration(c.response_hours.p90)} içinde</>}
              </>
            }
            how={
              <>
                <p>Talebin oluşturulmasından ilk kaydedilmiş müşteri temasına kadar geçen süre: arama, WhatsApp, e-posta veya görüşme kaydı.</p>
                <p>İç not, sistem kaydı, durum ve aşama değişikliği temas sayılmaz.</p>
                <p>
                  Danışmanın sisteme kaydettiği etkinliğe dayanır; doğrulanmış bir telefon görüşmesi değildir. Sistem dışında yapılıp kaydedilmeyen görüşmeler
                  ölçülemez. Temas zamanı, kaydın girildiği andır.
                </p>
                {integrityNote && <p>{integrityNote}</p>}
              </>
            }
          />
          <MetricCard
            label="Yanıtlanmamış açık talep"
            value={formatNumber(c.unanswered_open)}
            tone={c.unanswered_open > 0 ? 'warning' : 'default'}
            sub={
              c.closed_without_contact > 0 ? `${formatNumber(c.closed_without_contact)} talep temas kaydı olmadan kapandı` : 'Temas kaydı olmayan açık talepler'
            }
            how={<p>Dönemin talepleri içinde, kayıtlı müşteri teması olmayan ve henüz kazanılmamış / kaybedilmemiş talepler.</p>}
          />
          <MetricCard
            label="Randevuya dönüşüm"
            value={pct(c.appointment) ?? <span className="text-[1.1rem] font-semibold text-muted-foreground">Yetersiz veri</span>}
            sub={`${formatNumber(c.appointment.num)} / ${formatNumber(c.appointment.den)} talep`}
            how={
              <>
                <p>Dönemin talepleri içinde en az bir randevusu (iptal edilmemiş) olan taleplerin oranı.</p>
                <p>Bir talebin birden fazla randevusu olsa da bir kez sayılır.</p>
                <p>
                  Tamamlanan randevusu olan: <RatioValue r={c.appointment_completed} />
                </p>
              </>
            }
          />
        </div>

        <div className="grid items-start gap-6 xl:grid-cols-2">
          <Panel title="Satış hunisi" description="Dönemin talepleri hangi aşamaya kadar ulaştı">
            {c.leads === 0 ? (
              <p className="py-4 text-[13.5px] text-muted-foreground">Bu dönemde talep yok.</p>
            ) : (
              <>
                <ol className="space-y-3" aria-label="Satış hunisi aşamaları">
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
                              Önceki aşamadan geçiş: <RatioValue r={s.from_previous} />
                            </>
                          ) : (
                            'Başlangıç aşaması'
                          )}
                          {s.skipped > 0 && <> · {formatNumber(s.skipped)} talep bu aşamayı atladı</>}
                        </p>
                      </li>
                    );
                  })}
                </ol>
                <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-border pt-3 text-[13px]">
                  <div>
                    <dt className="text-muted-foreground">Kazanılan</dt>
                    <dd className="numeric font-bold">{formatNumber(data.funnel.won)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Kaybedilen</dt>
                    <dd className="numeric font-bold">{formatNumber(data.funnel.lost)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Açık</dt>
                    <dd className="numeric font-bold">{formatNumber(data.funnel.open)}</dd>
                  </div>
                </dl>
              </>
            )}
            <HowCalculated>
              <p>Çubuk: aşamaya en az bir kez ulaşmış talep sayısı (dönemin taleplerine göre, eksen sıfırdan başlar).</p>
              <p>
                Önceki aşamadan geçiş: hem önceki aşamaya hem bu aşamaya ulaşmış taleplerin, önceki aşamaya ulaşan taleplere oranı. Aşama atlayan talepler oranı
                şişirmez; ayrıca &quot;atladı&quot; olarak sayılır. Geri taşınan talep aşamaya ikinci kez sayılmaz.
              </p>
              <p>Kazanılan: şu anda kazanılmış durumda olan talepler (yeniden açılan talep sayılmaz).</p>
              {stagesBefore && <p>Aşama geçmişi {day(since.pipeline_events)} tarihinden itibaren tutuluyor; daha önceki geçişler bilinmiyor.</p>}
            </HowCalculated>
          </Panel>

          <Panel title="İlk yanıt süresi dağılımı" description="Dönemin talepleri, ilk kayıtlı temasa kadar geçen süreye göre">
            <Bars
              label="İlk yanıt süresi dağılımı"
              items={[
                { key: 'lt1h', label: '1 saatten kısa', value: c.response_buckets.lt1h },
                { key: 'h1_4', label: '1–4 saat', value: c.response_buckets.h1_4 },
                { key: 'h4_24', label: '4–24 saat', value: c.response_buckets.h4_24 },
                { key: 'gt24h', label: '1 günden uzun', value: c.response_buckets.gt24h },
                { key: 'none', label: 'Kayıtlı temas yok', value: c.response_buckets.none },
              ]}
            />
            <HowCalculated>
              <p>Her talep tek bir dilime girer. &quot;Kayıtlı temas yok&quot;: kapanmış olsa da temas kaydı bulunmayan talepler dahildir.</p>
              {integrityNote && <p>{integrityNote}</p>}
            </HowCalculated>
          </Panel>
        </div>

        <Panel title="Kaynağa göre talepler ve dönüşüm" description="Aynı talep kümesi: dönemde gelen talepler" bodyClassName="p-0 sm:p-0">
          {data.sources.length === 0 ? (
            <p className="p-5 text-[13.5px] text-muted-foreground">Bu dönemde talep yok.</p>
          ) : (
            <TableWrap caption="Kaynağa göre talepler" zebra>
              <thead className="border-b border-border bg-surface-muted/50">
                <tr>
                  <Th>Kaynak</Th>
                  <Th className="text-right">Talep</Th>
                  <Th className="text-right">Randevuya dönüşüm</Th>
                  <Th className="text-right">Kazanılan</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.sources.map((s) => (
                  <tr key={s.source}>
                    <td className={td}>
                      {s.source in LEAD_SOURCE_LABELS ? (
                        <Link
                          href={listHref({ kaynak: s.source, ...(data.scope === 'mine' ? { atanan: 'me' } : {}) })}
                          className="font-semibold hover:underline"
                        >
                          {LEAD_SOURCE_LABELS[s.source as keyof typeof LEAD_SOURCE_LABELS]}
                        </Link>
                      ) : (
                        <span className="font-semibold">Bilinmeyen kaynak</span>
                      )}
                      {s.source === 'manual' && <span className="mt-0.5 block text-[12px] text-muted-foreground">Panelden girildi, kaynak belirtilmedi</span>}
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
                Talep sayısı, randevu ve kazanılan aynı talep kümesinden (dönemde gelen talepler) hesaplanır; bu yüzden satırlar birbiriyle karşılaştırılabilir.
              </p>
              <p>&quot;Manuel giriş&quot; panelden kaynak belirtilmeden girilen taleplerdir.</p>
            </HowCalculated>
          </div>
        </Panel>
      </section>

      <section aria-labelledby="kapanis-baslik" className="space-y-4">
        <div>
          <h2 id="kapanis-baslik" className="text-[15px] font-bold">
            Dönemde kapanan talepler
          </h2>
          <p className="text-[12.5px] text-muted-foreground">Ne zaman gelmiş olursa olsun, bu dönemde kazanılan veya kaybedilen talepler.</p>
        </div>
        <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <MetricCard
            label="Kazanma oranı"
            value={pct(data.closing.win_rate) ?? <span className="text-[1.1rem] font-semibold text-muted-foreground">Yetersiz veri</span>}
            sub={
              <>
                {formatNumber(data.closing.won)} kazanıldı · {formatNumber(data.closing.lost)} kaybedildi
              </>
            }
            how={<p>Kazanılan ÷ (kazanılan + kaybedilen), yalnız bu dönemde kapanan talepler.</p>}
          />
          <MetricCard
            label="Kapanış süresi (medyan)"
            value={<StatValue s={data.closing.days_to_win} unit="days" />}
            sub={`${formatNumber(data.closing.days_to_win.n)} kazanılan talep`}
            how={<p>Kazanılan talepler için talebin oluşturulmasından kazanılmasına kadar geçen gün sayısının ortancası (medyan).</p>}
          />
          <Panel title="Kayıp nedenleri" className="min-w-0">
            <Bars
              label="Kayıp nedenleri"
              empty="Bu dönemde kaybedilen talep yok."
              items={data.closing.lost_reasons.map((r) => ({
                key: r.reason,
                label: isLostReason(r.reason) ? LOST_REASON_LABELS[r.reason] : 'Belirtilmedi',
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
              Görev disiplini
            </h2>
            <p className="text-[12.5px] text-muted-foreground">Vadesi bu dönemde olan görevler (iptal edilenler hariç).</p>
          </div>
          <div className="grid items-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Zamanında tamamlanan"
              value={pct(data.tasks.on_time_rate) ?? <span className="text-[1.1rem] font-semibold text-muted-foreground">Yetersiz veri</span>}
              sub={`${formatNumber(data.tasks.on_time_rate.num)} / ${formatNumber(data.tasks.on_time_rate.den)} görev`}
              how={
                <p>
                  Vadesinden önce tamamlanan ÷ (tamamlanan + vadesi geçmiş açık). Henüz vadesi gelmemiş görevler paydaya girmez. Tüm gün görevlerde vade, o
                  günün sonudur (İstanbul saati).
                </p>
              }
            />
            <MetricCard label="Geç tamamlanan" value={formatNumber(data.tasks.late)} how={<p>Vadesi geçtikten sonra tamamlanan görevler.</p>} />
            <MetricCard
              label="Gecikmiş açık görev"
              value={formatNumber(data.tasks.overdue_open)}
              tone={data.tasks.overdue_open > 0 ? 'warning' : 'default'}
              how={<p>Vadesi geçmiş ve hâlâ açık görevler.</p>}
            />
            <MetricCard
              label="Henüz vadesi gelmedi"
              value={formatNumber(data.tasks.not_yet_due)}
              sub={data.tasks.cancelled > 0 ? `${formatNumber(data.tasks.cancelled)} görev iptal edildi (sayılmaz)` : undefined}
              how={<p>Vadesi dönem içinde ama henüz gelmemiş açık görevler.</p>}
            />
          </div>
        </section>
      )}
    </div>
  );
}
