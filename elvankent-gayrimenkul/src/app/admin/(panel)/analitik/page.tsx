import type { Metadata } from 'next';
import Link from '@/components/common/intent-link';
import { BarChart3, Eye, Heart, Inbox, MessageCircle, Phone, QrCode, Share2, Users } from 'lucide-react';
import { AreaChart, BarList } from '@/components/admin/charts';
import { AdminPageHeader, EmptyPanel, ListingStatusBadge, Panel, StatCard, TableWrap, td, Th } from '@/components/panel/ui';
import { CountUp } from '@/components/motion/count-up';
import { Reveal } from '@/components/motion/reveal';
import { formatNumber } from '@/lib/format';
import { cn, firstParam, one } from '@/lib/utils';
import { LEAD_SOURCE_LABELS } from '@/modules/crm/constants';
import type { ListingStatus } from '@/modules/properties/constants';
import { requirePagePermission, type OrgContext } from '@/platform/auth/session';
import { SalesView } from '@/components/admin/analytics/sales-view';
import { TEAM_SORTS, TeamView, type TeamSort } from '@/components/admin/analytics/team-view';
import { PeriodPicker } from '@/components/admin/analytics/parts';
import { canExportTeam, canSeeTeam, getSalesAnalytics, getTeamAnalytics, resolvePeriod } from '@/modules/crm/analytics';
import { MIN_SAMPLE } from '@/modules/crm/analytics-period';
import { getMembers } from '@/modules/crm/admin-queries';
import type { Enums } from '@/types/supabase';

export const metadata: Metadata = { title: 'Analitik' };

const PERIODS = [7, 30, 90] as const;

const SORTS = {
  goruntulenme: { column: 'view_count', label: 'Görüntülenme' },
  whatsapp: { column: 'whatsapp_click_count', label: 'WhatsApp' },
  telefon: { column: 'phone_click_count', label: 'Telefon' },
  form: { column: 'contact_form_count', label: 'Form' },
  favori: { column: 'favorite_count', label: 'Favori' },
  paylasim: { column: 'share_count', label: 'Paylaşım' },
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
const percent = (part: number, whole: number) =>
  whole >= MIN_SAMPLE ? `%${((part / whole) * 100).toLocaleString('tr-TR', { maximumFractionDigits: 1 })}` : whole > 0 ? 'yetersiz veri' : '—';
const ratioHint = (part: number, whole: number) => `${percent(part, whole)} (${formatNumber(part)} / ${formatNumber(whole)})`;

/**
 * Ziyaretçi etkileşimleri. Kişisel veri toplanmaz: olaylar yalnızca günlük
 * değişen, geri döndürülemez bir oturum özeti (hash) ile sayılır.
 */
type Tab = 'etkilesim' | 'satis' | 'ekip';
type SP = Record<string, string | string[] | undefined>;

/**
 * Analitik: Etkileşim (ilan ziyaretleri; mevcut), Satış (P2-E; Profesyonel + Kurumsal) ve Ekip (P2-E; Kurumsal, sahip / yönetici).
 * Bütün sekmeler `analytics.read` izni ister; paket kuralı hem burada hem veritabanı fonksiyonunda uygulanır.
 */
export default async function AnalyticsPage({ searchParams }: PageProps<'/admin/analitik'>) {
  const ctx = await requirePagePermission('analytics.read');
  const sp = await searchParams;
  const requested = firstParam(sp.sekme);
  const tab: Tab = requested === 'satis' || requested === 'ekip' ? requested : 'etkilesim';
  const tabs: { key: Tab; label: string; show: boolean }[] = [
    { key: 'etkilesim', label: 'Etkileşim', show: true },
    { key: 'satis', label: 'Satış', show: ctx.can('leads.read') },
    { key: 'ekip', label: 'Ekip', show: canSeeTeam(ctx) },
  ];
  const nav = (
    <nav aria-label="Analitik bölümleri" className="tab-strip scrollbar-none relative -mx-4 mb-5 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0">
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
  return <EngagementTab ctx={ctx} sp={sp} nav={nav} />;
}

async function EngagementTab({ ctx, sp, nav }: { ctx: OrgContext; sp: SP; nav: React.ReactNode }) {
  if (!ctx.hasFeature('analytics.engagement')) {
    return (
      <>
        <AdminPageHeader title="Etkileşim analitiği" />
        {nav}
        <Panel>
          <EmptyPanel icon={BarChart3} title="Analitik planınızda bulunmuyor" description="İlan bazında görüntülenme, WhatsApp, telefon ve favori raporları için planınızı yükseltin." />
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
        title="Etkileşim analitiği"
        description="Ziyaretçilerin ilanlarınızla nasıl etkileşime girdiği. Kişisel veri toplanmaz; tekil ziyaretçi sayısı günlük değişen anonim bir özetle hesaplanır."
        actions={
          <div className="inline-flex rounded-xl border border-border bg-surface p-1" role="group" aria-label="Dönem">
            {PERIODS.map((n) => (
              <Link
                key={n}
                href={hrefFor({ gun: n })}
                aria-current={n === days ? 'true' : undefined}
                className={cn('inline-flex min-h-9 items-center rounded-lg px-3 py-1.5 text-[0.8125rem] font-semibold transition-colors max-sm:min-h-11', n === days ? 'bg-primary text-primary-fg' : 'text-muted-foreground hover:text-foreground')}
              >
                {n} gün
              </Link>
            ))}
          </div>
        }
      />
      {nav}

      {!d || !p ? (
        <Panel>
          <EmptyPanel icon={BarChart3} title="Veriler yüklenemedi" description="Sayfayı yenileyerek tekrar deneyin." />
        </Panel>
      ) : (
        <>
          {/* KPI kartları açılışta bir kez sırayla yerine oturur, sayılar gerçek değere sayar (GSAP, ton ui) */}
          <Reveal each when="mount" pre className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard emphasis label="İlan görüntülenmesi" value={<CountUp value={Number(p.views)} when="mount" />} icon={Eye} tone="primary" hint={`${formatNumber(p.unique_visitors)} tekil ziyaretçi`} />
            <StatCard label="İletişim tıklaması" value={<CountUp value={contacts} when="mount" />} icon={MessageCircle} tone="success" hint={`WhatsApp ${formatNumber(p.whatsapp_clicks)} · telefon ${formatNumber(p.phone_clicks)} · tekil ziyaretçi başına tıklama ${ratioHint(contacts, Number(p.unique_visitors))}`} />
            <StatCard label="Favoriye ekleme" value={<CountUp value={Number(p.favorites)} when="mount" />} icon={Heart} tone="accent" hint={`Paylaşım ${formatNumber(p.shares)}`} />
            {canLeads ? (
              <StatCard label="Gelen talep" value={<CountUp value={Number(d.leads.in_period)} when="mount" />} icon={Inbox} hint={`${formatNumber(d.leads.open)} açık talep`} href="/admin/talepler" />
            ) : (
              <StatCard label="QR ile ziyaret" value={<CountUp value={Number(p.qr_visits)} when="mount" />} icon={QrCode} />
            )}
          </Reveal>

          <div className="mt-6 grid gap-6 xl:grid-cols-3">
            <Panel title="Günlük görüntülenme" description="İlan görüntülenmeleri ve tekil ziyaretçiler" className="xl:col-span-2">
              <AreaChart
                primary={d.daily.map((x) => ({ label: x.day, value: Number(x.views) }))}
                secondary={d.daily.map((x) => ({ label: x.day, value: Number(x.visitors) }))}
                primaryLabel="Görüntülenme"
                secondaryLabel="Tekil ziyaretçi"
                caption={`Son ${days} günde günlük görüntülenme ve tekil ziyaretçi sayıları`}
              />
            </Panel>
            <Panel title="Talepler nereden geliyor?" description={`Son ${days} gün · talep kaynağına göre`}>
              {canLeads ? (
                <BarList items={d.lead_sources.map((s) => ({ key: s.source, label: LEAD_SOURCE_LABELS[s.source] ?? s.source, value: Number(s.count) }))} />
              ) : (
                <p className="py-6 text-center text-sm text-muted-foreground">Talepleri görüntüleme yetkiniz yok.</p>
              )}
              <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-border pt-4 text-[13px]">
                <div>
                  <dt className="flex items-center gap-1.5 text-muted-foreground">
                    <QrCode className="size-3.5" aria-hidden /> QR ile ziyaret
                  </dt>
                  <dd className="numeric mt-0.5 text-[15px] font-bold">{formatNumber(p.qr_visits)}</dd>
                </div>
                <div>
                  <dt className="flex items-center gap-1.5 text-muted-foreground">
                    <Share2 className="size-3.5" aria-hidden /> Paylaşım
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
        title="İlan bazında etkileşim"
        description="Yayına alındığından bu yana toplam sayılar (ilk 50). Sütun başlığına tıklayarak sıralayın."
        bodyClassName="p-0 sm:p-0"
      >
        {rows.length === 0 ? (
          <EmptyPanel icon={Users} title="Henüz etkileşim verisi yok" description="İlanlarınız görüntülendikçe burada ilan bazında sayılar görünür." />
        ) : (
          <TableWrap caption="İlan bazında etkileşim" zebra className="[&_table]:min-w-[860px]">
            <thead className="border-b border-border bg-surface-muted/50">
              <tr>
                <Th>İlan</Th>
                {(Object.keys(SORTS) as SortKey[]).map((key) => (
                  <Th key={key} className="text-right" sort={key === sort ? 'descending' : undefined}>
                    <Link href={hrefFor({ sirala: key })} className={cn('hover:text-foreground', key === sort && 'text-foreground underline underline-offset-4')}>
                      {SORTS[key].label}
                    </Link>
                  </Th>
                ))}
                <Th className="text-right" title={`(WhatsApp + telefon + form tıklaması) / görüntülenme; ${MIN_SAMPLE}'ten az görüntülenmede oran gösterilmez`}>
                  Tıklama / görüntülenme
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
        <Phone className="size-3.5" aria-hidden /> Telefon ve WhatsApp tıklamaları, ziyaretçinin ilgili düğmeye bastığı anlamına gelir; aramanın gerçekleştiğini göstermez.
      </p>
    </>
  );
}

function Upgrade({ nav, title, text }: { nav: React.ReactNode; title: string; text: string }) {
  return (
    <>
      <AdminPageHeader title="Analitik" />
      {nav}
      <Panel>
        <EmptyPanel icon={BarChart3} title={title} description={text} />
      </Panel>
    </>
  );
}

function Pending({ nav, title }: { nav: React.ReactNode; title: string }) {
  return (
    <>
      <AdminPageHeader title={title} />
      {nav}
      <Panel>
        <EmptyPanel icon={BarChart3} title="Güncelleme uygulandığında açılacak" description="Bu analiz için veritabanı güncellemesi henüz uygulanmadı. Etkileşim analitiği çalışmaya devam ediyor." />
      </Panel>
    </>
  );
}

function Failed({ nav, title }: { nav: React.ReactNode; title: string }) {
  return (
    <>
      <AdminPageHeader title={title} />
      {nav}
      <Panel>
        <EmptyPanel icon={BarChart3} title="Veriler yüklenemedi" description="Sayfayı yenileyerek tekrar deneyin." />
      </Panel>
    </>
  );
}

async function SalesTab({ ctx, sp, nav }: { ctx: OrgContext; sp: SP; nav: React.ReactNode }) {
  if (!ctx.hasFeature('analytics.conversion')) {
    return <Upgrade nav={nav} title="Satış analitiği Profesyonel ve Kurumsal pakette" text="Satış hunisi, ilk yanıt süresi, kaynak dönüşümü ve görev disiplini için paketinizi yükseltin." />;
  }
  const asOf = new Date();
  const { period, error: periodError } = resolvePeriod({ donem: firstParam(sp.donem), bas: firstParam(sp.bas), bit: firstParam(sp.bit) }, asOf);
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
  if (res.error === 'not_installed') return <Pending nav={nav} title="Satış analitiği" />;
  if (res.error === 'feature_unavailable') {
    return <Upgrade nav={nav} title="Satış analitiği Profesyonel ve Kurumsal pakette" text="Satış hunisi, ilk yanıt süresi, kaynak dönüşümü ve görev disiplini için paketinizi yükseltin." />;
  }
  if (res.error) return <Failed nav={nav} title="Satış analitiği" />;
  return (
    <>
      <AdminPageHeader
        title="Satış analitiği"
        description="Talepler nereden geliyor, ne kadar hızlı dönülüyor, nerede tıkanıyor? Bütün sayılar paneldeki kayıtlardan hesaplanır."
        actions={<PeriodPicker period={period} base="/admin/analitik" keep={keep} />}
      />
      {nav}
      {periodError && (
        <p role="status" className="mb-4 rounded-xl border border-warning/40 bg-warning-soft px-4 py-2.5 text-[13px] text-warning">
          {periodError}
        </p>
      )}
      <div className="mb-5 inline-flex rounded-xl border border-border bg-surface p-1" role="group" aria-label="Kapsam">
        {[
          { mine: false, label: 'Ofis geneli' },
          { mine: true, label: 'Kendi taleplerim' },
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
  if (!canSeeTeam(ctx)) {
    return ctx.hasFeature('analytics.agent_performance') ? (
      <Upgrade nav={nav} title="Ekip analitiği yöneticilere açık" text="Danışman karşılaştırmasını yalnız ofis sahibi ve yöneticiler görür." />
    ) : (
      <Upgrade nav={nav} title="Ekip analitiği Kurumsal pakette" text="Danışman bazında yanıt süresi, dönüşüm ve görev disiplini için Kurumsal pakete geçin." />
    );
  }
  const asOf = new Date();
  const { period, error: periodError } = resolvePeriod({ donem: firstParam(sp.donem), bas: firstParam(sp.bas), bit: firstParam(sp.bit) }, asOf);
  const sortParam = firstParam(sp.sirala);
  const sort: TeamSort = sortParam && sortParam in TEAM_SORTS ? (sortParam as TeamSort) : 'talep';
  const [res, members] = await Promise.all([getTeamAnalytics(ctx, period, asOf), getMembers(ctx)]);
  if (res.error === 'not_installed') return <Pending nav={nav} title="Ekip analitiği" />;
  if (res.error === 'feature_unavailable' || res.error === 'forbidden') {
    return <Upgrade nav={nav} title="Ekip analitiği kullanılamıyor" text="Bu analiz paketinizde ya da rolünüzde bulunmuyor." />;
  }
  if (res.error) return <Failed nav={nav} title="Ekip analitiği" />;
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
        title="Ekip analitiği"
        description="Danışman bazında yanıt süresi, randevu dönüşümü, kazanılan talep ve görev disiplini."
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
