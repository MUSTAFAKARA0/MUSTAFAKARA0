import { getT } from '#i18n';
import { Suspense } from 'react';
import Link from '@/components/common/intent-link';
import { BarChart3, Eye, Heart, Inbox, MessageCircle, Phone, QrCode, Share2, Users } from 'lucide-react';
import { AreaChart, BarList } from '@/components/admin/charts';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AdminPageHeader, EmptyPanel, ListingStatusBadge, Panel, StatCard, TableWrap, td, Th } from '@/components/panel/ui';
import { CountUp } from '@/components/motion/count-up';
import { Reveal } from '@/components/motion/reveal';
import { cn, firstParam, one } from '@/lib/utils';
import type { ListingStatus } from '@/modules/properties/constants';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePagePermission, type OrgContext } from '@/platform/auth/session';
import { SalesView } from '@/components/admin/analytics/sales-view';
import { TEAM_SORTS, TeamView, type TeamSort } from '@/components/admin/analytics/team-view';
import { PeriodPicker } from '@/components/admin/analytics/parts';
import { canExportTeam, canSeeTeam, getSalesAnalytics, getTeamAnalytics, resolvePeriod } from '@/modules/crm/analytics';
import { MIN_SAMPLE } from '@/modules/crm/analytics-period';
import { getMembers } from '@/modules/crm/admin-queries';
import type { Enums } from '@/types/supabase';
import { RadarFilterForm, RadarGeneral, RadarNotices, RadarProfile, RadarSectionNav, RadarTrendView } from '@/components/admin/radar/radar-sections';
import { canExportDemandRadar, getDemandRadar, getDemandTrend, type RadarResult } from '@/modules/crm/radar';
import { RADAR_TREND_MIN_DAYS, type RadarSnapshot, type RadarTrend } from '@/modules/crm/radar-shared';
import { isGapSection, parseRadarQuery, radarMapPoints, radarRpcFilters, radarSearch, radarView, type RadarQuery } from '@/modules/crm/radar-view';
import { RadarGapSection, RadarGapSkeleton } from '@/components/admin/radar/radar-gap';
import { getFormat } from '@/hooks/use-format';
import { etiketHaritasi } from '@/i18n/cekirdek';
import { RADAR_MODULLERI } from '@/i18n/panel-moduller';
import { ANALITIK } from '@/i18n/tr/panel/analitik';
import { TALEP_RADAR } from '@/i18n/tr/panel/talep-radar';
import { CRM } from '@/i18n/tr/taksonomi/crm';
import { KATALOG } from '@/i18n/tr/taksonomi/katalog';
import { getCrmMode } from '@/modules/crm/customers';
import { getTaxonomy, type Taxonomy } from '@/modules/properties/taxonomy';
import { featureName, propertyTypeName } from '@/modules/properties/taxonomy-labels';
import { publicMapConfig } from '@/modules/maps/providers';

export const generateMetadata = panelBasligi(ANALITIK, 'baslik');

const PERIODS = [7, 30, 90] as const;

const SORTS = {
  goruntulenme: { column: 'view_count', baslik: 'sutun.goruntulenme' },
  whatsapp: { column: 'whatsapp_click_count', baslik: 'sutun.whatsapp' },
  telefon: { column: 'phone_click_count', baslik: 'sutun.telefon' },
  form: { column: 'contact_form_count', baslik: 'sutun.form' },
  favori: { column: 'favorite_count', baslik: 'sutun.favori' },
  paylasim: { column: 'share_count', baslik: 'sutun.paylasim' },
} as const;
type SortKey = keyof typeof SORTS;

interface Period {
  period: Record<'days' | 'views' | 'unique_visitors' | 'phone_clicks' | 'whatsapp_clicks' | 'favorites' | 'shares' | 'qr_visits', number>;
  leads: Record<'new' | 'open' | 'in_period', number>;
  lead_sources: { source: Enums<'lead_source'>; count: number }[];
  daily: { day: string; views: number; visitors: number; leads: number }[];
}

type PropertyRel = { id: string; title: string; reference_no: string; status: ListingStatus; deleted_at: string | null };

// P2-F: Etkileşim oranları da Satış / Ekip ile aynı küçük örneklem kuralına uyar (payda < 5 → "yetersiz veri"); pay ve
// payda her zaman yazılır. Tıklama sayısı kişi sayısı değildir: bir ziyaretçi birden çok kez tıklayabilir, oran %100'ü aşabilir.
const percent = (part: number, whole: number) => {
  const t = getT(ANALITIK);
  const { formatPercent } = getFormat();
  return whole >= MIN_SAMPLE ? formatPercent((part / whole) * 100, { maximumFractionDigits: 1 }) : whole > 0 ? t('yetersizVeriKisa') : '—';
};
const ratioHint = (part: number, whole: number) => {
  const { formatNumber } = getFormat();
  return `${percent(part, whole)} (${formatNumber(part)} / ${formatNumber(whole)})`;
};

/**
 * Ziyaretçi etkileşimleri. Kişisel veri toplanmaz: olaylar yalnızca günlük
 * değişen, geri döndürülemez bir oturum özeti (hash) ile sayılır.
 */
type Tab = 'etkilesim' | 'satis' | 'ekip' | 'talep';
type SP = Record<string, string | string[] | undefined>;

/**
 * Analitik: Etkileşim (ilan ziyaretleri; mevcut), Satış (P2-E; Profesyonel + Kurumsal), Ekip (P2-E; Kurumsal, sahip / yönetici) ve
 * Talep Radar (P5-2; Profesyonel + Kurumsal, talep okuyabilen roller).
 * Bütün sekmeler `analytics.read` izni ister; paket kuralı hem burada hem veritabanı fonksiyonunda uygulanır.
 */
export default async function AnalyticsPage({ searchParams }: PageProps<'/admin/analitik'>) {
  const ctx = await requirePagePermission('analytics.read');
  const t = getT(ANALITIK);
  const tRadar = getT(TALEP_RADAR);
  const sp = await searchParams;
  const requested = firstParam(sp.sekme);
  const tab: Tab = requested === 'satis' || requested === 'ekip' || requested === 'talep' ? requested : 'etkilesim';
  const tabs: { key: Tab; label: string; show: boolean }[] = [
    { key: 'etkilesim', label: t('sekme.etkilesim'), show: true },
    { key: 'satis', label: t('sekme.satis'), show: ctx.can('leads.read') },
    { key: 'ekip', label: t('sekme.ekip'), show: canSeeTeam(ctx) },
    // P5-2: talep verisi (leads.read) gören roller; paket yoksa sekme açılır ve paket kartı gösterilir (editör hiç görmez)
    { key: 'talep', label: tRadar('baslik'), show: ctx.can('leads.read') },
  ];
  const nav = (
    <nav aria-label={t('bolumler')} className="tab-strip scrollbar-none relative -mx-4 mb-5 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      {tabs
        .filter((t) => t.show)
        .map((t) => (
          <Link
            key={t.key}
            href={t.key === 'etkilesim' ? '/admin/analitik' : `/admin/analitik?sekme=${t.key}`}
            aria-current={t.key === tab ? 'page' : undefined}
            className={cn(
              'shrink-0 rounded-lg px-3.5 py-2 text-[13.5px] font-semibold transition',
              t.key === tab ? 'bg-surface-inverse text-white' : 'text-muted-foreground hover:bg-surface-muted hover:text-foreground',
            )}
          >
            {t.label}
          </Link>
        ))}
    </nav>
  );
  if (tab === 'satis') return <SalesTab ctx={ctx} sp={sp} nav={nav} />;
  if (tab === 'ekip') return <TeamTab ctx={ctx} sp={sp} nav={nav} />;
  if (tab === 'talep') return <DemandTab ctx={ctx} sp={sp} nav={nav} />;
  return <EngagementTab ctx={ctx} sp={sp} nav={nav} />;
}

async function EngagementTab({ ctx, sp, nav }: { ctx: OrgContext; sp: SP; nav: React.ReactNode }) {
  const t = getT(ANALITIK);
  const kaynaklar: Record<string, string> = etiketHaritasi(CRM, 'talepKaynagi', getT(CRM));
  const { formatNumber } = getFormat();
  if (!ctx.hasFeature('analytics.engagement')) {
    return (
      <>
        <AdminPageHeader title={t('etkilesim.baslik')} />
        {nav}
        <Panel>
          <EmptyPanel icon={BarChart3} title={t('etkilesim.paketDisi')} description={t('etkilesim.paketDisiAciklama')} />
        </Panel>
      </>
    );
  }
  const requested = Number(firstParam(sp.gun));
  const days = (PERIODS as readonly number[]).includes(requested) ? requested : 30;
  const sort: SortKey = (Object.keys(SORTS) as SortKey[]).includes(firstParam(sp.sirala) as SortKey) ? (firstParam(sp.sirala) as SortKey) : 'goruntulenme';
  const canLeads = ctx.can('leads.read');

  const [periodRes, statsRes] = await Promise.all([
    ctx.supabase.rpc('org_dashboard', { p_org: ctx.org.id, p_days: days }),
    ctx.supabase
      .from('property_stats')
      .select('property_id, view_count, phone_click_count, whatsapp_click_count, contact_form_count, favorite_count, share_count, property:properties(id, title, reference_no, status, deleted_at)')
      .eq('organization_id', ctx.org.id)
      .order(SORTS[sort].column, { ascending: false })
      .order('property_id')
      .limit(50),
  ]);
  const d = periodRes.data as unknown as Period | null;
  const rows = (statsRes.data ?? []).map((r) => ({ ...r, property: one(r.property as PropertyRel | PropertyRel[] | null) })).filter((r) => r.property);
  const hrefFor = (params: { gun?: number; sirala?: SortKey }) => {
    const q = new URLSearchParams();
    const g = params.gun ?? days;
    const s = params.sirala ?? sort;
    if (g !== 30) q.set('gun', String(g));
    if (s !== 'goruntulenme') q.set('sirala', s);
    const qs = q.toString();
    return qs ? `/admin/analitik?${qs}` : '/admin/analitik';
  };

  const p = d?.period;
  const contacts = p ? Number(p.whatsapp_clicks) + Number(p.phone_clicks) : 0;

  return (
    <>
      <AdminPageHeader
        title={t('etkilesim.baslik')}
        description={t('etkilesim.aciklama')}
        actions={
          <div className="inline-flex rounded-xl border border-border bg-surface p-1" role="group" aria-label={t('donem')}>
            {PERIODS.map((n) => (
              <Link
                key={n}
                href={hrefFor({ gun: n })}
                aria-current={n === days ? 'true' : undefined}
                className={cn('inline-flex min-h-9 items-center rounded-lg px-3 py-1.5 text-[0.8125rem] font-semibold transition-colors max-sm:min-h-11', n === days ? 'bg-primary text-primary-fg' : 'text-muted-foreground hover:text-foreground')}
              >
                {t('gun', { n })}
              </Link>
            ))}
          </div>
        }
      />
      {nav}

      {!d || !p ? (
        <Panel>
          <EmptyPanel icon={BarChart3} title={t('yuklenemedi')} description={t('yenileyin')} />
        </Panel>
      ) : (
        <>
          {/* KPI kartları açılışta bir kez sırayla yerine oturur, sayılar gerçek değere sayar (GSAP, ton ui) */}
          <Reveal each when="mount" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard emphasis label={t('etkilesim.ilanGoruntulenmesi')} value={<CountUp value={Number(p.views)} when="mount" />} icon={Eye} tone="primary" hint={t('etkilesim.tekilZiyaretci', { n: formatNumber(p.unique_visitors) })} />
            <StatCard label={t('etkilesim.iletisimTiklamasi')} value={<CountUp value={contacts} when="mount" />} icon={MessageCircle} tone="success" hint={t('etkilesim.iletisimDagilimi', { whatsapp: formatNumber(p.whatsapp_clicks), telefon: formatNumber(p.phone_clicks), oran: ratioHint(contacts, Number(p.unique_visitors)) })} />
            <StatCard label={t('etkilesim.favoriyeEkleme')} value={<CountUp value={Number(p.favorites)} when="mount" />} icon={Heart} tone="accent" hint={t('etkilesim.paylasimSayisi', { n: formatNumber(p.shares) })} />
            {canLeads ? (
              <StatCard label={t('etkilesim.gelenTalep')} value={<CountUp value={Number(d.leads.in_period)} when="mount" />} icon={Inbox} hint={t('etkilesim.acikTalep', { n: formatNumber(d.leads.open) })} href="/admin/talepler" />
            ) : (
              <StatCard label={t('etkilesim.qrZiyaret')} value={<CountUp value={Number(p.qr_visits)} when="mount" />} icon={QrCode} />
            )}
          </Reveal>

          <div className="mt-6 grid gap-6 xl:grid-cols-3">
            <Panel title={t('etkilesim.gunluk')} description={t('etkilesim.gunlukAciklama')} className="xl:col-span-2">
              <AreaChart
                primary={d.daily.map((x) => ({ label: x.day, value: Number(x.views) }))}
                secondary={d.daily.map((x) => ({ label: x.day, value: Number(x.visitors) }))}
                primaryTotal={Number(p.views)}
                // Tekil ziyaretçi günlükleri toplanamaz: toplam olarak dönemin gerçek tekil sayısı gösterilir (üstteki KPI ile aynı)
                secondaryTotal={Number(p.unique_visitors)}
                primaryLabel={t('sutun.goruntulenme')}
                secondaryLabel={t('etkilesim.tekilZiyaretciler')}
                caption={t('etkilesim.gunlukGrafik', { n: days })}
              />
            </Panel>
            <Panel title={t('etkilesim.kaynaklar')} description={t('etkilesim.kaynaklarAciklama', { n: days })}>
              {canLeads ? (
                <BarList total={d.lead_sources.reduce((a, s) => a + Number(s.count), 0)} items={d.lead_sources.map((s) => ({ key: s.source, label: kaynaklar[s.source] ?? s.source, value: Number(s.count) }))} />
              ) : (
                <p className="py-6 text-center text-sm text-muted-foreground">{t('etkilesim.talepYetkisiYok')}</p>
              )}
              <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-border pt-4 text-[13px]">
                <div>
                  <dt className="flex items-center gap-1.5 text-muted-foreground">
                    <QrCode className="size-3.5" aria-hidden /> {t('etkilesim.qrZiyaret')}
                  </dt>
                  <dd className="numeric mt-0.5 text-[15px] font-bold">{formatNumber(p.qr_visits)}</dd>
                </div>
                <div>
                  <dt className="flex items-center gap-1.5 text-muted-foreground">
                    <Share2 className="size-3.5" aria-hidden /> {t('sutun.paylasim')}
                  </dt>
                  <dd className="numeric mt-0.5 text-[15px] font-bold">{formatNumber(p.shares)}</dd>
                </div>
              </dl>
            </Panel>
          </div>
        </>
      )}

      <Panel
        className="mt-6"
        title={t('etkilesim.ilanBazinda')}
        description={t('etkilesim.ilanBazindaAciklama')}
        bodyClassName="p-0 sm:p-0"
      >
        {rows.length === 0 ? (
          <EmptyPanel icon={Users} title={t('etkilesim.bos')} description={t('etkilesim.bosAciklama')} />
        ) : (
          <TableWrap caption={t('etkilesim.ilanBazinda')} zebra className="[&_table]:min-w-[860px]">
            <thead className="border-b border-border bg-surface-muted/50">
              <tr>
                <Th>{t('sutun.ilan')}</Th>
                {(Object.keys(SORTS) as SortKey[]).map((key) => (
                  <Th key={key} className="text-right" sort={key === sort ? 'descending' : undefined}>
                    <Link href={hrefFor({ sirala: key })} className={cn('hover:text-foreground', key === sort && 'text-foreground underline underline-offset-4')}>
                      {t(SORTS[key].baslik)}
                    </Link>
                  </Th>
                ))}
                <Th className="text-right" title={t('etkilesim.tiklamaOraniAciklama', { enAz: MIN_SAMPLE })}>
                  {t('sutun.tiklamaOrani')}
                </Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => {
                const prop = r.property!;
                const contactsTotal = r.whatsapp_click_count + r.phone_click_count + r.contact_form_count;
                return (
                  <tr key={r.property_id} className="hover:bg-surface-muted/40">
                    <td className={cn(td, 'max-w-80')}>
                      <Link href={`/admin/ilanlar/${prop.id}?adim=yayin`} className="block truncate font-semibold hover:underline" title={prop.title}>
                        {prop.title}
                      </Link>
                      <span className="mt-0.5 flex items-center gap-2 text-[12.5px] text-muted-foreground">
                        {prop.reference_no} <ListingStatusBadge status={prop.status} deleted={Boolean(prop.deleted_at)} />
                      </span>
                    </td>
                    {(Object.keys(SORTS) as SortKey[]).map((key) => (
                      <td key={key} className={cn(td, 'numeric text-right', key === sort && 'font-semibold')}>
                        {formatNumber(r[SORTS[key].column])}
                      </td>
                    ))}
                    <td className={cn(td, 'numeric text-right text-muted-foreground')}>{ratioHint(contactsTotal, r.view_count)}</td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        )}
      </Panel>
      <p className="mt-4 flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
        <Phone className="size-3.5" aria-hidden /> {t('etkilesim.tiklamaNotu')}
      </p>
    </>
  );
}

function Upgrade({ nav, title, text }: { nav: React.ReactNode; title: string; text: string }) {
  const t = getT(ANALITIK);
  return (
    <>
      <AdminPageHeader title={t('baslik')} />
      {nav}
      <Panel>
        <EmptyPanel icon={BarChart3} title={title} description={text} />
      </Panel>
    </>
  );
}

function Pending({ nav, title }: { nav: React.ReactNode; title: string }) {
  const t = getT(ANALITIK);
  return (
    <>
      <AdminPageHeader title={title} />
      {nav}
      <Panel>
        <EmptyPanel icon={BarChart3} title={t('bekleyen.baslik')} description={t('bekleyen.aciklama')} />
      </Panel>
    </>
  );
}

function Failed({ nav, title }: { nav: React.ReactNode; title: string }) {
  const t = getT(ANALITIK);
  return (
    <>
      <AdminPageHeader title={title} />
      {nav}
      <Panel>
        <EmptyPanel icon={BarChart3} title={t('yuklenemedi')} description={t('yenileyin')} />
      </Panel>
    </>
  );
}

async function SalesTab({ ctx, sp, nav }: { ctx: OrgContext; sp: SP; nav: React.ReactNode }) {
  const t = getT(ANALITIK);
  if (!ctx.hasFeature('analytics.conversion')) {
    return <Upgrade nav={nav} title={t('satis.paketDisi')} text={t('satis.paketDisiAciklama')} />;
  }
  const asOf = new Date();
  const { period, error: periodError } = resolvePeriod({ donem: firstParam(sp.donem), bas: firstParam(sp.bas), bit: firstParam(sp.bit) }, asOf, t);
  const scope = firstParam(sp.kapsam) === 'benim' ? 'mine' : 'office';
  const res = await getSalesAnalytics(ctx, period, asOf, scope);
  const keep = { sekme: 'satis', kapsam: scope === 'mine' ? 'benim' : undefined };
  const scopeHref = (mine: boolean) => {
    const q = new URLSearchParams({ sekme: 'satis' });
    if (mine) q.set('kapsam', 'benim');
    if (period.preset === null) {
      q.set('bas', period.from);
      q.set('bit', period.to);
    } else if (period.preset !== 30) q.set('donem', String(period.preset));
    return `/admin/analitik?${q.toString()}`;
  };
  if (res.error === 'not_installed') return <Pending nav={nav} title={t('satis.baslik')} />;
  if (res.error === 'feature_unavailable') {
    return <Upgrade nav={nav} title={t('satis.paketDisi')} text={t('satis.paketDisiAciklama')} />;
  }
  if (res.error) return <Failed nav={nav} title={t('satis.baslik')} />;
  return (
    <>
      <AdminPageHeader
        title={t('satis.baslik')}
        description={t('satis.aciklama')}
        actions={<PeriodPicker period={period} base="/admin/analitik" keep={keep} />}
      />
      {nav}
      {periodError && (
        <p role="status" className="mb-4 rounded-xl border border-warning/40 bg-warning-soft px-4 py-2.5 text-[13px] text-warning">
          {periodError}
        </p>
      )}
      <div className="mb-5 inline-flex rounded-xl border border-border bg-surface p-1" role="group" aria-label={t('kapsam')}>
        {[
          { mine: false, label: t('kapsam.ofis') },
          { mine: true, label: t('kapsam.benim') },
        ].map((o) => (
          <Link
            key={o.label}
            href={scopeHref(o.mine)}
            aria-current={(scope === 'mine') === o.mine ? 'true' : undefined}
            className={cn(
              'rounded-lg px-3 py-1.5 text-[13px] font-semibold transition',
              (scope === 'mine') === o.mine ? 'bg-surface-inverse text-white' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {o.label}
          </Link>
        ))}
      </div>
      <SalesView data={res.data} period={period} listBase="/admin/talepler" />
    </>
  );
}

async function TeamTab({ ctx, sp, nav }: { ctx: OrgContext; sp: SP; nav: React.ReactNode }) {
  const t = getT(ANALITIK);
  if (!canSeeTeam(ctx)) {
    return ctx.hasFeature('analytics.agent_performance') ? (
      <Upgrade nav={nav} title={t('ekip.yetkiYok')} text={t('ekip.yetkiYokAciklama')} />
    ) : (
      <Upgrade nav={nav} title={t('ekip.paketDisi')} text={t('ekip.paketDisiAciklama')} />
    );
  }
  const asOf = new Date();
  const { period, error: periodError } = resolvePeriod({ donem: firstParam(sp.donem), bas: firstParam(sp.bas), bit: firstParam(sp.bit) }, asOf, t);
  const sortParam = firstParam(sp.sirala);
  const sort: TeamSort = sortParam && sortParam in TEAM_SORTS ? (sortParam as TeamSort) : 'talep';
  const [res, members] = await Promise.all([getTeamAnalytics(ctx, period, asOf), getMembers(ctx)]);
  if (res.error === 'not_installed') return <Pending nav={nav} title={t('ekip.baslik')} />;
  if (res.error === 'feature_unavailable' || res.error === 'forbidden') {
    return <Upgrade nav={nav} title={t('ekip.kullanilamiyor')} text={t('ekip.kullanilamiyorAciklama')} />;
  }
  if (res.error) return <Failed nav={nav} title={t('ekip.baslik')} />;
  const nameMap = new Map(members.map((m) => [m.id, m.name]));
  const periodQuery = () => {
    const q = new URLSearchParams({ sekme: 'ekip' });
    if (period.preset === null) {
      q.set('bas', period.from);
      q.set('bit', period.to);
    } else if (period.preset !== 30) q.set('donem', String(period.preset));
    return q;
  };
  const sortHref = (k: TeamSort) => {
    const q = periodQuery();
    if (k !== 'talep') q.set('sirala', k);
    return `/admin/analitik?${q.toString()}`;
  };
  const exportHref = canExportTeam(ctx)
    ? `/api/admin/analitik/ekip?${new URLSearchParams({ bas: period.from, bit: period.to, asof: asOf.toISOString() }).toString()}`
    : null;
  return (
    <>
      <AdminPageHeader
        title={t('ekip.baslik')}
        description={t('ekip.aciklama')}
        actions={<PeriodPicker period={period} base="/admin/analitik" keep={{ sekme: 'ekip', sirala: sort === 'talep' ? undefined : sort }} />}
      />
      {nav}
      {periodError && (
        <p role="status" className="mb-4 rounded-xl border border-warning/40 bg-warning-soft px-4 py-2.5 text-[13px] text-warning">
          {periodError}
        </p>
      )}
      <TeamView data={res.data} period={period} nameOf={(id) => nameMap.get(id)} sort={sort} sortHref={sortHref} exportHref={exportHref} />
    </>
  );
}

/** Görünürlük cümlesi (Radar çağıranın RLS'iyle sayar: listede göremediği müşteriyi saymaz) */
async function visibilityText(ctx: OrgContext, q: RadarQuery) {
  const t = getT(TALEP_RADAR);
  if (q.filters.scope === 'mine') return t('gorunurluk.benim');
  const mode = await getCrmMode(ctx);
  const who = mode.seesAll
    ? t('gorunurluk.ofis')
    : mode.scope === 'own_pool'
      ? t('gorunurluk.havuz')
      : t('gorunurluk.kendi');
  return t('gorunurluk.not', { kim: who });
}

/**
 * P5-2 · Talep Radar sekmesi. Karar sırası (radarView): RPC ÖNCE çağrılır → uygulanmamış (Pending) → paket (Upgrade) → yetki →
 * askı → süzgeç / dönem → hata. Bütün sayılar crm_radar / crm_radar_trend çıktısındandır (k-anonim).
 * P5-3: boşluk bölümleri (bosluk, ilanlar) sekme kapısından (crm_radar) sonra crm_radar_gap'i AYRI yükler (Suspense); boşluk
 * hatası yalnız o bölümü etkiler.
 */
async function DemandTab({ ctx, sp, nav }: { ctx: OrgContext; sp: SP; nav: React.ReactNode }) {
  const t = getT(TALEP_RADAR);
  const q = parseRadarQuery(sp, t);
  let tax: Taxonomy | null = null;
  try {
    tax = await getTaxonomy();
  } catch {
    tax = null;
    q.notices.push(t('uyari.yerAdlari'));
  }
  // İl / ilçe referans verisiyle tutarlı olmalı (form il değişince eski ilçeyi gönderebilir)
  if (tax && q.filters.city_id !== null && !tax.cities.some((c) => c.id === q.filters.city_id)) {
    q.notices.push(t('uyari.ilYok'));
    q.filters.city_id = null;
    q.filters.district_id = null;
  }
  if (tax && q.filters.district_id !== null) {
    const d = tax.districts.find((x) => x.id === q.filters.district_id);
    if (!d || d.city_id !== q.filters.city_id) {
      q.notices.push(t('uyari.ilceBaskaIl'));
      q.filters.district_id = null;
    }
  }
  const asOf = new Date();
  const { period, error: periodError } = resolvePeriod({ donem: q.period.donem, bas: q.period.bas, bit: q.period.bit }, asOf, getT(ANALITIK));
  const filters = radarRpcFilters(q.filters);
  let snap: RadarResult<RadarSnapshot> | null = null;
  let trend: RadarResult<RadarTrend> | null = null;
  if (q.section === 'egilim') {
    // Eğilim para birimi kullanmaz (yalnız müşteri sayısı): süzgeçte currency anahtarı gönderilmez
    const trendFilters: Omit<typeof filters, 'currency'> & { currency?: string } = { ...filters };
    delete trendFilters.currency;
    trend = await getDemandTrend(ctx, period, asOf, trendFilters);
  } else snap = await getDemandRadar(ctx, filters);
  const error = (snap ?? trend)!.error;
  const view = radarView(error, ctx.can('leads.read'));
  const title = t('baslik');
  if (view === 'pending') return <Pending nav={nav} title={title} />;
  if (view === 'upgrade')
    return (
      <Upgrade
        nav={nav}
        title={t('paketDisi')}
        text={t('paketDisiAciklama')}
      />
    );
  if (view === 'forbidden') return <Upgrade nav={nav} title={t('yetkiYok')} text={t('yetkiYokAciklama')} />;
  if (view === 'suspended')
    return <Upgrade nav={nav} title={t('askida')} text={t('askidaAciklama')} />;
  if (view === 'failed') return <Failed nav={nav} title={title} />;

  // Referans veri yüklenemezse seçili il / ilçe formdan düşmez (kimlikle seçenek olarak kalır)
  const cities = tax
    ? tax.cities.map((c) => ({ id: c.id, name: c.name }))
    : q.filters.city_id !== null
      ? [{ id: q.filters.city_id, name: t('ilNo', { no: q.filters.city_id }) }]
      : [];
  const districtsOf =
    q.filters.city_id === null
      ? []
      : tax
        ? tax.districts.filter((d) => d.city_id === q.filters.city_id).map((d) => ({ id: d.id, name: d.name }))
        : q.filters.district_id !== null
          ? [{ id: q.filters.district_id, name: t('ilceNo', { no: q.filters.district_id }) }]
          : [];
  const cityName = cities.find((c) => c.id === q.filters.city_id)?.name ?? null;
  const districtName = districtsOf.find((d) => d.id === q.filters.district_id)?.name ?? null;
  const visibility = await visibilityText(ctx, q);
  const exportHref = canExportDemandRadar(ctx) ? `/api/admin/analitik/talep?${radarSearch(q, { bolum: null }, false).toString()}` : null;
  const keep: Record<string, string | undefined> = Object.fromEntries([['sekme', 'talep'], ...radarSearch(q, {}, false).entries()]);

  let body: React.ReactNode;
  if (view === 'invalid_filter' || view === 'invalid_range') {
    body = (
      <Panel>
        <EmptyPanel
          icon={BarChart3}
          title={view === 'invalid_range' ? t('donemGecersiz') : t('suzgecGecersiz')}
          description={
            view === 'invalid_range'
              ? t('donemGecersizAciklama', { n: RADAR_TREND_MIN_DAYS })
              : t('suzgecGecersizAciklama')
          }
        />
      </Panel>
    );
  } else if (isGapSection(q.section) && snap?.data) {
    body = (
      <Suspense key={radarSearch(q, {}, false).toString()} fallback={<RadarGapSkeleton q={q} />}>
        <RadarGapSection ctx={ctx} q={q} visibility={visibility} />
      </Suspense>
    );
  } else if (q.section === 'egilim' && trend?.data) {
    body = <RadarTrendView data={trend.data} visibility={visibility} />;
  } else if (snap?.data && q.section === 'profil') {
    const tKatalog = getT(KATALOG);
    const typeName = (id: number) => {
      const tip = tax?.propertyTypes.find((x) => x.id === id);
      return tip ? propertyTypeName(tip, tKatalog) : t('turNo', { no: id });
    };
    const ozellikAdi = (id: number) => {
      const f = tax?.features.find((x) => x.id === id);
      return f ? featureName(f, tKatalog) : t('ozellikNo', { no: id });
    };
    body = <RadarProfile data={snap.data} q={q} typeName={typeName} featureName={ozellikAdi} visibility={visibility} />;
  } else if (snap?.data) {
    const level = snap.data.meta.level;
    const coords = (id: number) => {
      const r =
        level === 'city'
          ? tax?.cities.find((c) => c.id === id)
          : level === 'district'
            ? tax?.districts.find((d) => d.id === id)
            : tax?.neighborhoods.find((n) => n.id === id);
      return r ? { lat: r.latitude, lng: r.longitude } : undefined;
    };
    const { points, missing } = radarMapPoints(snap.data.regions, coords);
    const mapCfg = publicMapConfig();
    body = (
      <PanelSozluk moduller={RADAR_MODULLERI}>
        <RadarGeneral
          data={snap.data}
          q={q}
          cityName={cityName}
          districtName={districtName}
          visibility={visibility}
          map={{ points, missing, attribution: mapCfg.attribution, maxZoom: mapCfg.maxZoom }}
          exportHref={exportHref}
        />
      </PanelSozluk>
    );
  } else body = null;

  return (
    <>
      <AdminPageHeader
        title={title}
        description={t('aciklama')}
        actions={q.section === 'egilim' ? <PeriodPicker period={period} base="/admin/analitik" keep={keep} /> : undefined}
      />
      {nav}
      <RadarSectionNav q={q} />
      {/* Anahtar: süzgeç değişince form yeniden kurulur (denetimsiz seçimler eski değerde kalmasın) */}
      <RadarFilterForm key={radarSearch(q).toString()} q={q} cities={cities} districts={districtsOf} />
      <RadarNotices notices={q.section === 'egilim' && periodError ? [...q.notices, periodError] : q.notices} />
      {body}
    </>
  );
}
