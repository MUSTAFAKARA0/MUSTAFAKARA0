import type { Metadata } from 'next';
import Link from '@/components/common/intent-link';
import { Building2, CalendarClock, CheckCircle2, Eye, FilePen, Inbox, Percent, Plus, Sparkles, Users } from 'lucide-react';
import { OnboardingChecklist } from '@/components/admin/onboarding-checklist';
import { parseOnboardingFlags } from '@/modules/platform/customer-status';
import { AreaChart, BarList } from '@/components/admin/charts';
import { DonutChart } from '@/components/admin/donut-chart';
import { PanelMotion } from '@/components/panel/panel-motion';
import { Sparkline } from '@/components/panel/sparkline';
import { AdminPageHeader, EmptyPanel, ListingStatusBadge, MetricStrip, Panel, StatCard } from '@/components/panel/ui';
import { Monogram } from '@/components/brand/logo';
import { MediaImage } from '@/components/common/media-image';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDateTime, formatListingPrice, formatNumber, formatRelativeDate } from '@/lib/format';
import { cn, firstParam, one } from '@/lib/utils';
import { LEAD_SOURCE_LABELS, LEAD_STATUS_LABELS, LEAD_STATUS_TONES } from '@/modules/crm/constants';
import type { MediaSource } from '@/modules/media/variants';
import type { CurrencyCode, ListingStatus, ListingType } from '@/modules/properties/constants';
import { requirePageContext } from '@/platform/auth/session';
import type { Enums } from '@/types/supabase';

export const metadata: Metadata = { title: 'Genel bakış' };

const PERIODS = [7, 30, 90] as const;

/** Gün anahtarı (YYYY-MM-DD, UTC): org_dashboard günlük serisi de UTC gün başlarıyla kurulur */
const dayKey = (iso: string) => new Date(iso).toISOString().slice(0, 10);

/** Son 14 gün toplamı / önceki 14 gün toplamı - 1 (yüzde). Yetersiz veri (< 28 gün) veya önceki dönem 0 ise null: uydurma yok. */
function deltaPercent(series: number[]): number | null {
  if (series.length < 28) return null;
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const last = sum(series.slice(-14));
  const prev = sum(series.slice(-28, -14));
  return prev > 0 ? ((last - prev) / prev) * 100 : null;
}

interface DashboardData {
  properties: Record<'total' | 'draft' | 'pending' | 'published' | 'sold' | 'rented' | 'archived' | 'trash' | 'featured' | 'demo' | 'new_in_period', number>;
  totals: Record<'views' | 'favorites' | 'whatsapp_clicks' | 'phone_clicks', number>;
  period: Record<'days' | 'views' | 'unique_visitors' | 'phone_clicks' | 'whatsapp_clicks' | 'favorites' | 'shares' | 'qr_visits', number>;
  leads: Record<'new' | 'open' | 'in_period', number>;
  lead_sources: { source: Enums<'lead_source'>; count: number }[];
  appointments: Record<'upcoming' | 'requested', number>;
  daily: { day: string; views: number; visitors: number; leads: number }[];
  top_viewed: {
    id: string;
    reference_no: string;
    title: string;
    slug: string;
    views: number;
  }[];
  top_favorited: {
    id: string;
    reference_no: string;
    title: string;
    slug: string;
    favorites: number;
  }[];
  popular_locations: {
    district: string | null;
    neighborhood: string | null;
    views: number;
  }[];
}

export default async function DashboardPage({ searchParams }: PageProps<'/admin'>) {
  const ctx = await requirePageContext('/admin');
  const requested = Number(firstParam((await searchParams).gun));
  const days = (PERIODS as readonly number[]).includes(requested) ? requested : 30;
  const canLeads = ctx.can('leads.read');
  const canAnalytics = ctx.can('analytics.read');
  const canAppointments = ctx.hasFeature('crm.appointments') && ctx.can('appointments.read');

  // Kurulum listesi yalnızca site ayarlarını yönetebilenlere (sahip / yönetici)
  const canSetup = ctx.can('settings.manage');
  // Dönem başı org_dashboard ile aynı: bugünün UTC gün başı - (gün - 1)
  const todayUtc = new Date();
  todayUtc.setUTCHours(0, 0, 0, 0);
  const since = new Date(todayUtc.getTime() - (days - 1) * 86_400_000).toISOString();
  const [dashboardRes, recentRes, leadsRes, appointmentsRes, onboardingRes, customersTotalRes, customersNewRes, closedRes] = await Promise.all([
    ctx.supabase.rpc('org_dashboard', { p_org: ctx.org.id, p_days: days }),
    ctx.supabase
      .from('properties')
      .select(
        'id, reference_no, title, status, price, currency, listing_type, created_at, is_demo, cover:media_assets!media_assets_property_id_fkey(public_base, legacy_path, variant_widths, width, height)',
      )
      .eq('organization_id', ctx.org.id)
      .is('deleted_at', null)
      .eq('cover.is_cover', true)
      .order('created_at', { ascending: false })
      .limit(5),
    canLeads
      ? ctx.supabase
          .from('leads')
          .select('id, status, source, created_at, customer:customers(full_name), property:properties(title, reference_no)')
          .eq('organization_id', ctx.org.id)
          .is('deleted_at', null)
          .order('created_at', { ascending: false })
          .limit(6)
      : Promise.resolve({ data: [] }),
    canAppointments
      ? ctx.supabase
          .from('appointments')
          .select('id, scheduled_at, status, customer:customers(full_name), property:properties(title, reference_no)')
          .eq('organization_id', ctx.org.id)
          .in('status', ['requested', 'confirmed'])
          .gte('scheduled_at', new Date().toISOString())
          .order('scheduled_at')
          .limit(5)
      : Promise.resolve({ data: [] }),
    canSetup ? ctx.supabase.rpc('org_onboarding', { p_org: ctx.org.id }) : Promise.resolve({ data: null, error: null }),
    // Müşteriler: toplam sayı ve dönem içinde eklenenler (müşteri kazanımı grafiği); talep yetkisiyle okunur
    canLeads
      ? ctx.supabase.from('customers').select('id', { count: 'exact', head: true }).eq('organization_id', ctx.org.id).is('deleted_at', null)
      : Promise.resolve({ count: null, error: null }),
    canLeads
      ? ctx.supabase
          .from('customers')
          .select('created_at')
          .eq('organization_id', ctx.org.id)
          .is('deleted_at', null)
          .gte('created_at', since)
          .order('created_at')
          .limit(5000)
      : Promise.resolve({ data: [], error: null }),
    // Dönüşüm: dönemde gelen taleplerden "Kapandı" durumuna gelenler (gerçek kayıt; tahmin yok)
    canLeads
      ? ctx.supabase
          .from('leads')
          .select('id', { count: 'exact', head: true })
          .eq('organization_id', ctx.org.id)
          .is('deleted_at', null)
          .eq('status', 'closed')
          .gte('created_at', since)
      : Promise.resolve({ count: null, error: null }),
  ]);
  // Hata (ör. migration uygulanmamış) → liste gösterilmez; panel çalışmaya devam eder
  const checklist = canSetup && !onboardingRes.error && onboardingRes.data ? <OnboardingChecklist flags={parseOnboardingFlags(onboardingRes.data)} /> : null;

  const d = dashboardRes.data as unknown as DashboardData | null;
  const firstName = (ctx.profile.fullName ?? '').split(' ')[0];
  const p = d?.properties;

  const header = (
    <AdminPageHeader
      title="Bugün ofisinizde neler oluyor?"
      breadcrumbs={[{ label: ctx.org.name }, { label: 'Genel bakış' }]}
      description={firstName ? `Merhaba ${firstName}, son ${days} günün özeti burada.` : `Son ${days} günün özeti`}
      actions={
        <>
          {/* İmza: ofisin pafta damgası (ofis adı ve baş harfleri; veri uydurulmaz) */}
          <div className="pn-stamp mr-2 hidden xl:flex xl:h-16" aria-hidden>
            <Monogram name={ctx.org.name} className="pn-mono-mark size-11 text-[1rem]" />
            <div>
              <p className="pn-kick text-muted-foreground">Sizin ofisiniz</p>
              <p className="font-display text-[15px] leading-tight font-bold">{ctx.org.name}</p>
            </div>
          </div>
          <div className="inline-flex rounded-xl border border-border bg-surface p-1 xl:h-16 xl:items-stretch" role="group" aria-label="Dönem">
            {PERIODS.map((n) => (
              <Link
                key={n}
                href={n === 30 ? '/admin' : `/admin?gun=${n}`}
                aria-current={n === days ? 'true' : undefined}
                className={cn(
                  'inline-flex min-h-9 items-center rounded-lg px-3 py-1.5 text-[13px] font-semibold transition max-sm:min-h-11',
                  n === days ? 'bg-primary text-primary-fg' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {n} gün
              </Link>
            ))}
          </div>
        </>
      }
    />
  );

  if (!d || !p) {
    return (
      <>
        {header}
        {checklist}
        <Panel>
          <EmptyPanel icon={Sparkles} title="Özet yüklenemedi" description="Sayfayı yenileyerek tekrar deneyin." />
        </Panel>
      </>
    );
  }

  const recent = (recentRes.data ?? []) as unknown as {
    id: string;
    reference_no: string;
    title: string;
    status: ListingStatus;
    price: number | null;
    currency: CurrencyCode;
    listing_type: ListingType;
    created_at: string;
    is_demo: boolean;
    cover: MediaSource[] | null;
  }[];
  const leads = (leadsRes.data ?? []) as unknown as {
    id: string;
    status: Enums<'lead_status'>;
    source: Enums<'lead_source'>;
    created_at: string;
    customer: { full_name: string } | { full_name: string }[] | null;
    property: { title: string; reference_no: string } | { title: string; reference_no: string }[] | null;
  }[];
  const appointments = (appointmentsRes.data ?? []) as unknown as {
    id: string;
    scheduled_at: string;
    status: Enums<'appointment_status'>;
    customer: { full_name: string } | { full_name: string }[] | null;
    property: { title: string; reference_no: string } | { title: string; reference_no: string }[] | null;
  }[];

  // Gerçek günlük seriden son 14 gün / önceki 14 gün değişimi (en az 28 günlük veri yoksa gösterilmez)
  const viewsSeries = d.daily.map((x) => Number(x.views) || 0);
  const leadsSeries = d.daily.map((x) => Number(x.leads) || 0);
  // Müşteri kazanımı: dönemdeki her gün için yeni müşteri sayısı (günlük seriyle aynı günler)
  const customersTotal = customersTotalRes.error ? null : customersTotalRes.count;
  const newCustomers = customersNewRes.error ? null : ((customersNewRes.data ?? []) as { created_at: string }[]);
  const perDay = new Map<string, number>();
  for (const c of newCustomers ?? []) perDay.set(dayKey(c.created_at), (perDay.get(dayKey(c.created_at)) ?? 0) + 1);
  const acquisition = d.daily.map((x) => ({ label: x.day, value: perDay.get(dayKey(x.day)) ?? 0 }));
  const closed = closedRes.error ? null : closedRes.count;
  const conversion = closed !== null && d.leads.in_period > 0 ? Math.round((closed / d.leads.in_period) * 100) : null;

  const heroCards = [
    <StatCard
      key="aktif"
      emphasis
      label="Aktif ilanlar"
      value={p.published}
      icon={CheckCircle2}
      tone="success"
      href="/admin/ilanlar?durum=published"
      hint={`${formatNumber(p.total)} ilan içinde`}
    />,
    canLeads && customersTotal !== null ? (
      <StatCard
        key="musteri"
        label="Müşteriler"
        value={customersTotal}
        icon={Users}
        tone="primary"
        href="/admin/musteriler"
        hint={newCustomers ? `${formatNumber(newCustomers.length)} yeni · son ${days} gün` : undefined}
        sparkline={newCustomers && newCustomers.length > 0 ? <Sparkline values={acquisition.map((x) => x.value)} label="Günlük yeni müşteri" className="w-full" width={160} height={34} /> : undefined}
      />
    ) : canAnalytics ? (
      <StatCard
        key="views"
        label={`Görüntülenme (${days} gün)`}
        value={d.period.views}
        icon={Eye}
        tone="primary"
        trend={deltaPercent(viewsSeries)}
        trendLabel="son 14 gün"
        sparkline={<Sparkline values={viewsSeries} label="Günlük görüntülenme" className="w-full" width={160} height={34} />}
      />
    ) : null,
    canLeads ? (
      <StatCard
        key="leads"
        label="Gelen talepler"
        value={d.leads.in_period}
        icon={Inbox}
        tone="accent"
        href="/admin/talepler"
        hint={`${formatNumber(d.leads.new)} yeni · ${formatNumber(d.leads.open)} açık`}
        trend={deltaPercent(leadsSeries)}
        trendLabel="son 14 gün"
        sparkline={<Sparkline values={leadsSeries} label="Günlük talep" className="w-full" width={160} height={34} />}
      />
    ) : null,
    canLeads ? (
      <StatCard
        key="donusum"
        label="Dönüşüm oranı"
        value={conversion === null ? '—' : `%${conversion}`}
        countTo={conversion ?? undefined}
        countPrefix="%"
        icon={Percent}
        tone="success"
        href="/admin/talepler?durum=closed"
        hint={conversion === null ? 'Bu dönemde talep yok' : `${formatNumber(closed ?? 0)} talep kapandı · son ${days} gün`}
      />
    ) : null,
    canAppointments ? (
      <StatCard
        key="randevu"
        label="Yaklaşan randevular"
        value={d.appointments.upcoming}
        icon={CalendarClock}
        href="/admin/randevular"
        hint={d.appointments.requested ? `${d.appointments.requested} onay bekliyor` : 'Onay bekleyen yok'}
      />
    ) : null,
    <StatCard
      key="taslak"
      label="Taslak / onay bekleyen"
      value={`${formatNumber(p.draft)} / ${formatNumber(p.pending)}`}
      icon={FilePen}
      tone="warning"
      href={p.pending > 0 ? '/admin/ilanlar?durum=pending' : '/admin/ilanlar?durum=draft'}
    />,
  ]
    .filter(Boolean)
    .slice(0, 4);

  return (
    <>
      <PanelMotion />
      {header}
      {checklist}

      {p.demo > 0 && (
        <div
          role="note"
          className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning/25 bg-warning-soft px-5 py-3.5 text-sm text-warning"
        >
          <p>
            <strong>{p.demo} demo ilan</strong> bulunuyor. Gerçek ilanlarınızı ekledikten sonra demo içeriği tek tıkla kaldırabilirsiniz.
          </p>
          {ctx.can('settings.manage') && (
            <Link href="/admin/ayarlar#demo" className="font-semibold underline underline-offset-2">
              Demo içeriği yönet
            </Link>
          )}
        </div>
      )}

      {p.total === 0 && ctx.can('properties.create') ? (
        <Panel className="mb-6">
          <EmptyPanel
            icon={Building2}
            title="İlk ilanınızı ekleyin"
            description="İlan sihirbazı sizi adım adım yönlendirir; yazarken otomatik kaydedilir."
            action={
              <Button asChild>
                <Link href="/admin/ilanlar/yeni">
                  <Plus /> Yeni ilan
                </Link>
              </Button>
            }
          />
        </Panel>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" data-hero-kpis>
        {heroCards}
      </div>

      <div className="mt-4 grid gap-3 sm:gap-4 lg:grid-cols-2" data-overview-section>
        <MetricStrip
          title="Portföy"
          items={[
            {
              label: 'Toplam ilan',
              value: p.total,
              href: '/admin/ilanlar',
              hint: `${p.new_in_period} yeni`,
            },
            {
              label: 'Satılan / kiralanan',
              value: `${formatNumber(p.sold)} / ${formatNumber(p.rented)}`,
              href: '/admin/ilanlar?durum=sold',
            },
            {
              label: 'Taslak / onay bekleyen',
              value: `${formatNumber(p.draft)} / ${formatNumber(p.pending)}`,
              href: p.pending > 0 ? '/admin/ilanlar?durum=pending' : '/admin/ilanlar?durum=draft',
            },
            {
              label: 'Öne çıkan',
              value: p.featured,
              href: '/admin/ilanlar?durum=published',
            },
          ]}
        />
        {canAnalytics && (
          <MetricStrip
            title={`Etkileşim · son ${days} gün`}
            items={[
              {
                label: 'Favoriler',
                value: d.period.favorites,
                hint: `Toplam ${formatNumber(d.totals.favorites)}`,
              },
              {
                label: 'WhatsApp tıklaması',
                value: d.period.whatsapp_clicks,
                hint: `Toplam ${formatNumber(d.totals.whatsapp_clicks)}`,
              },
              {
                label: 'Telefon tıklaması',
                value: d.period.phone_clicks,
                hint: `Toplam ${formatNumber(d.totals.phone_clicks)}`,
              },
              { label: 'Tekil ziyaretçi', value: d.period.unique_visitors },
            ]}
          />
        )}
      </div>

      {canAnalytics && (
        <div className="mt-6 grid gap-6 xl:grid-cols-3" data-overview-section>
          <Panel title="Ziyaret ve talep performansı" description={`Son ${days} gün, günlük`} className="xl:col-span-2">
            <AreaChart
              area={false}
              primary={d.daily.map((x) => ({ label: x.day, value: x.views }))}
              secondary={canLeads ? d.daily.map((x) => ({ label: x.day, value: x.leads })) : undefined}
              primaryLabel="Ziyaret"
              secondaryLabel={canLeads ? 'Talep' : undefined}
              secondaryColor="var(--pn-c3)"
              caption={`Son ${days} günde günlük ilan ziyaretleri${canLeads ? ' ve gelen talepler' : ''}`}
            />
          </Panel>
          <Panel title="Talep kaynakları" description={`Son ${days} gün`}>
            <DonutChart
              items={(canLeads ? d.lead_sources : []).map((s) => ({
                key: s.source,
                label: LEAD_SOURCE_LABELS[s.source] ?? s.source,
                value: Number(s.count),
              }))}
              centerLabel="talep"
              caption={`Son ${days} günde taleplerin geldiği kanallar`}
              emptyText={canLeads ? 'Bu dönemde talep gelmedi. Talepler geldikçe hangi kanaldan geldikleri burada görünür.' : 'Talepleri görüntüleme yetkiniz yok.'}
            />
          </Panel>
        </div>
      )}

      {(canLeads || canAnalytics) && (
        <div className="mt-6 grid gap-6 xl:grid-cols-3" data-overview-section>
          {canLeads && newCustomers && (
            <Panel title="Müşteri kazanımı" description={`Son ${days} günde eklenen müşteriler`} className="xl:col-span-2">
              <AreaChart
                primary={acquisition}
                primaryLabel="Yeni müşteri"
                color="var(--pn-c3)"
                caption={`Son ${days} günde günlük yeni müşteri sayısı`}
                emptyText="Bu dönemde yeni müşteri eklenmedi. Müşteri ekledikçe ya da talepler geldikçe grafik burada oluşur."
              />
            </Panel>
          )}
          {canAnalytics && (
            <Panel title="İlan performansı" description="En çok ziyaret alan ilanlar" className={canLeads && newCustomers ? undefined : 'xl:col-span-3'}>
              <BarList
                items={d.top_viewed.map((t) => ({
                  key: t.id,
                  label: t.title,
                  value: Number(t.views),
                  href: `/admin/ilanlar/${t.id}`,
                  hint: t.reference_no,
                }))}
                emptyText="Bu dönemde ilanlarınız henüz ziyaret almadı."
              />
            </Panel>
          )}
        </div>
      )}

      {canAnalytics && (
        <div className="mt-6 grid gap-6 lg:grid-cols-2" data-overview-section>
          <Panel title="En çok favorilenen ilanlar">
            <BarList
              tone="accent"
              items={d.top_favorited.map((t) => ({
                key: t.id,
                label: t.title,
                value: Number(t.favorites),
                href: `/admin/ilanlar/${t.id}`,
                hint: t.reference_no,
              }))}
              emptyText="Henüz favorilere eklenen ilan yok."
            />
          </Panel>
          <Panel title="Popüler konumlar" description="Ziyaretlere göre">
            <BarList
              items={d.popular_locations.map((l, i) => ({
                key: `${l.district}-${l.neighborhood}-${i}`,
                label: [l.neighborhood, l.district].filter(Boolean).join(', ') || 'Belirtilmemiş',
                value: Number(l.views),
              }))}
              emptyText="Konum verisi ziyaretler geldikçe oluşur."
            />
          </Panel>
        </div>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-2" data-overview-section>
        <Panel
          title="Son eklenen ilanlar"
          actions={
            <Link href="/admin/ilanlar" className="text-[13px] font-semibold text-primary-ink hover:underline">
              Tümü
            </Link>
          }
          bodyClassName="p-0 sm:p-0"
        >
          {recent.length === 0 ? (
            <EmptyPanel icon={Building2} title="Henüz ilanınız yok" description="İlk ilanınızı ekleyerek dijital vitrininizi oluşturmaya başlayın." />
          ) : (
            <ul className="divide-y divide-border">
              {recent.map((r) => (
                <li key={r.id}>
                  <Link href={`/admin/ilanlar/${r.id}`} className="flex items-center gap-4 px-5 py-3.5 transition hover:bg-surface-muted/60 sm:px-6">
                    <span className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-surface-muted">
                      {r.cover?.[0] && <MediaImage media={r.cover[0]} alt="" fill sizes="56px" className="object-cover" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-semibold">{r.title}</span>
                      <span className="mt-0.5 block text-[12.5px] text-muted-foreground">
                        <span className="numeric">{r.reference_no}</span> · {formatRelativeDate(r.created_at)}
                        {r.is_demo && ' · Demo'}
                      </span>
                    </span>
                    <span className="hidden text-right sm:block">
                      <span className="numeric block text-[13.5px] font-semibold">{formatListingPrice(r.price, r.currency, r.listing_type)}</span>
                      <span className="mt-1 block">
                        <ListingStatusBadge status={r.status} />
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {canLeads && (
          <Panel
            title="Son talepler"
            actions={
              <Link href="/admin/talepler" className="text-[13px] font-semibold text-primary-ink hover:underline">
                Tümü
              </Link>
            }
            bodyClassName="p-0 sm:p-0"
          >
            {leads.length === 0 ? (
              <EmptyPanel icon={Inbox} title="Henüz talep yok" description="Sitedeki formlardan gelen talepler burada görünür." />
            ) : (
              <ul className="divide-y divide-border">
                {leads.map((l) => {
                  const property = one(l.property);
                  return (
                    <li key={l.id}>
                      <Link href={`/admin/talepler/${l.id}`} className="flex items-center gap-4 px-5 py-3.5 transition hover:bg-surface-muted/60 sm:px-6">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-semibold">{one(l.customer)?.full_name ?? 'İsimsiz'}</span>
                          <span className="mt-0.5 block truncate text-[12.5px] text-muted-foreground">
                            {LEAD_SOURCE_LABELS[l.source]}
                            {property ? ` · ${property.reference_no}` : ''} · {formatRelativeDate(l.created_at)}
                          </span>
                        </span>
                        <Badge variant={LEAD_STATUS_TONES[l.status]}>{LEAD_STATUS_LABELS[l.status]}</Badge>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        )}

        {canAppointments && appointments.length > 0 && (
          <Panel title="Yaklaşan randevular" bodyClassName="p-0 sm:p-0">
            <ul className="divide-y divide-border">
              {appointments.map((a) => (
                <li key={a.id} className="flex items-center gap-4 px-5 py-3.5 sm:px-6">
                  <CalendarClock className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold">{one(a.customer)?.full_name ?? 'Müşteri'}</span>
                    <span className="block truncate text-[12.5px] text-muted-foreground">{one(a.property)?.title ?? 'Genel görüşme'}</span>
                  </span>
                  <span className="numeric shrink-0 text-[13px] font-semibold">{formatDateTime(a.scheduled_at)}</span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </div>
    </>
  );
}
