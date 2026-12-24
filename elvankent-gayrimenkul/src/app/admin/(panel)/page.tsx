import { getT } from '#i18n';
import { vurgula } from '@/i18n/vurgula';
import { GENEL_BAKIS } from '@/i18n/tr/panel/genel-bakis';
import { PANEL_ORTAK } from '@/i18n/tr/panel/ortak';
import { CRM } from '@/i18n/tr/taksonomi/crm';
import Link from '@/components/common/intent-link';
import { Building2, CalendarClock, CheckCircle2, Eye, FilePen, Inbox, Plus, Sparkles } from 'lucide-react';
import { OnboardingChecklist } from '@/components/admin/onboarding-checklist';
import { parseOnboardingFlags } from '@/modules/platform/customer-status';
import { AreaChart, BarList } from '@/components/admin/charts';
import { Sparkline } from '@/components/panel/sparkline';
import { AdminPageHeader, EmptyPanel, ListingStatusBadge, MetricStrip, Panel, StatCard, ToneStatus } from '@/components/panel/ui';
import { CountUp } from '@/components/motion/count-up';
import { Reveal } from '@/components/motion/reveal';
import { MediaImage } from '@/components/common/media-image';
import { Button } from '@/components/ui/button';
import { getFormat } from '@/hooks/use-format';
import { cn, firstParam, one } from '@/lib/utils';
import { LEAD_STATUS_TONES } from '@/modules/crm/constants';
import type { MediaSource } from '@/modules/media/variants';
import type { CurrencyCode, ListingStatus, ListingType } from '@/modules/properties/constants';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePageContext } from '@/platform/auth/session';
import type { Enums } from '@/types/supabase';

export const generateMetadata = panelBasligi(GENEL_BAKIS, 'baslik');

const PERIODS = [7, 30, 90] as const;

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
  const [t, tOrtak, tCrm] = [getT(GENEL_BAKIS), getT(PANEL_ORTAK), getT(CRM)];
  const { formatDateTime, formatListingPrice, formatNumber, formatRelativeDate } = getFormat();
  const requested = Number(firstParam((await searchParams).gun));
  const days = (PERIODS as readonly number[]).includes(requested) ? requested : 30;
  const canLeads = ctx.can('leads.read');
  const canAnalytics = ctx.can('analytics.read');
  const canAppointments = ctx.hasFeature('crm.appointments') && ctx.can('appointments.read');

  // Kurulum listesi yalnızca site ayarlarını yönetebilenlere (sahip / yönetici)
  const canSetup = ctx.can('settings.manage');
  const [dashboardRes, recentRes, leadsRes, appointmentsRes, onboardingRes] = await Promise.all([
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
  ]);
  // Hata (ör. migration uygulanmamış) → liste gösterilmez; panel çalışmaya devam eder
  const checklist = canSetup && !onboardingRes.error && onboardingRes.data ? <OnboardingChecklist flags={parseOnboardingFlags(onboardingRes.data)} /> : null;

  const d = dashboardRes.data as unknown as DashboardData | null;
  const firstName = (ctx.profile.fullName ?? '').split(' ')[0];
  const p = d?.properties;

  const header = (
    <AdminPageHeader
      title={firstName ? t('merhaba', { ad: firstName }) : t('baslik')}
      breadcrumbs={[{ label: ctx.org.name }, { label: t('baslik') }]}
      description={t('ozet', { ofis: ctx.org.name, n: days })}
      overlap={Boolean(d && p)}
      actions={
        <div className="inline-flex rounded-xl border border-border bg-surface p-1" role="group" aria-label={t('donem')}>
          {PERIODS.map((n) => (
            <Link
              key={n}
              href={n === 30 ? '/admin' : `/admin?gun=${n}`}
              aria-current={n === days ? 'true' : undefined}
              className={cn(
                'inline-flex min-h-9 items-center rounded-lg px-3 py-1.5 text-[0.8125rem] font-semibold transition-colors max-sm:min-h-11',
                n === days ? 'bg-primary text-primary-fg' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {t('gun', { n })}
            </Link>
          ))}
        </div>
      }
    />
  );

  if (!d || !p) {
    return (
      <>
        {header}
        {checklist}
        <Panel>
          <EmptyPanel icon={Sparkles} title={t('ozetYok')} description={t('ozetYokAciklama')} />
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
  const heroCards = [
    <StatCard
      key="aktif"
      emphasis
      label={t('aktifIlan')}
      value={<CountUp value={p.published} when="mount" />}
      icon={CheckCircle2}
      tone="success"
      href="/admin/ilanlar?durum=published"
      hint={t('ilanIcinde', { sayi: formatNumber(p.total) })}
    />,
    canAnalytics ? (
      <StatCard
        key="views"
        label={t('goruntulenmeDonem', { n: days })}
        value={<CountUp value={d.period.views} when="mount" />}
        icon={Eye}
        tone="primary"
        trend={deltaPercent(viewsSeries)}
        trendLabel={t('son14')}
        sparkline={<Sparkline values={viewsSeries} label={t('gunlukGoruntulenme')} className="w-full" width={160} height={34} />}
      />
    ) : null,
    canLeads ? (
      <StatCard
        key="leads"
        label={t('taleplerDonem', { n: days })}
        value={<CountUp value={d.leads.in_period} when="mount" />}
        icon={Inbox}
        tone="primary"
        href="/admin/talepler"
        hint={t('yeniAcik', { yeni: formatNumber(d.leads.new), acik: formatNumber(d.leads.open) })}
        trend={deltaPercent(leadsSeries)}
        trendLabel={t('son14')}
        sparkline={<Sparkline values={leadsSeries} label={t('gunlukTalep')} className="w-full" width={160} height={34} />}
      />
    ) : null,
    canAppointments ? (
      <StatCard
        key="randevu"
        label={t('yaklasanRandevular')}
        value={<CountUp value={d.appointments.upcoming} when="mount" />}
        icon={CalendarClock}
        href="/admin/randevular"
        hint={d.appointments.requested ? t('onayBekliyor', { n: d.appointments.requested }) : t('onayYok')}
      />
    ) : null,
    <StatCard
      key="taslak"
      label={t('taslakOnay')}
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
      {header}
      {/* KPI kartları başlık şeridine biner; açılışta bir kez sırayla yerine oturur (GSAP, ton ui), sayılar gerçek değere sayar.
          `pre` kullanılmaz: ortak Reveal'de sıralı girişte biten kart (clearProps) tüm grup bitene kadar CSS ön-durumuna
          (+14 px) geri düşüyordu (PR #86, TT-01 CI kırmızısının kök nedeni) */}
      <div className="pn-overlap" data-hero-kpis>
        <Reveal each when="mount" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          {heroCards}
        </Reveal>
      </div>
      {checklist}

      {p.demo > 0 && (
        <div
          role="note"
          className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning/25 bg-warning-soft px-5 py-3.5 text-sm text-warning"
        >
          <p>
            {vurgula(t('demoVar', { demo: t('demoIlan', { n: p.demo }) }), t('demoIlan', { n: p.demo }), <strong>{t('demoIlan', { n: p.demo })}</strong>)}
          </p>
          {ctx.can('settings.manage') && (
            <Link href="/admin/ayarlar#demo" className="font-semibold underline underline-offset-2">
              {t('demoYonet')}
            </Link>
          )}
        </div>
      )}

      {p.total === 0 && ctx.can('properties.create') ? (
        <Panel className="mb-6">
          <EmptyPanel
            icon={Building2}
            title={t('ilkIlan')}
            description={t('ilkIlanAciklama')}
            action={
              <Button asChild>
                <Link href="/admin/ilanlar/yeni">
                  <Plus /> {t('yeniIlan')}
                </Link>
              </Button>
            }
          />
        </Panel>
      ) : null}

      <div className="mt-4 grid gap-3 sm:gap-4 lg:grid-cols-2">
        <MetricStrip
          title={t('portfoy')}
          items={[
            {
              label: t('toplamIlan'),
              value: p.total,
              href: '/admin/ilanlar',
              hint: t('yeniSayi', { n: p.new_in_period }),
            },
            {
              label: t('satilanKiralanan'),
              value: `${formatNumber(p.sold)} / ${formatNumber(p.rented)}`,
              href: '/admin/ilanlar?durum=sold',
            },
            {
              label: t('taslakOnay'),
              value: `${formatNumber(p.draft)} / ${formatNumber(p.pending)}`,
              href: p.pending > 0 ? '/admin/ilanlar?durum=pending' : '/admin/ilanlar?durum=draft',
            },
            {
              label: t('oneCikan'),
              value: p.featured,
              href: '/admin/ilanlar?durum=published',
            },
          ]}
        />
        {canAnalytics && (
          <MetricStrip
            title={t('etkilesim', { n: days })}
            items={[
              {
                label: t('favoriler'),
                value: d.period.favorites,
                hint: t('toplam', { sayi: formatNumber(d.totals.favorites) }),
              },
              {
                label: t('whatsapp'),
                value: d.period.whatsapp_clicks,
                hint: t('toplam', { sayi: formatNumber(d.totals.whatsapp_clicks) }),
              },
              {
                label: t('telefon'),
                value: d.period.phone_clicks,
                hint: t('toplam', { sayi: formatNumber(d.totals.phone_clicks) }),
              },
              { label: t('tekil'), value: d.period.unique_visitors },
            ]}
          />
        )}
      </div>

      {canAnalytics && (
        <div className="mt-6 grid gap-6 xl:grid-cols-3">
          <Panel title={t('grafikBaslik')} description={t('grafikAciklama')} className="xl:col-span-2">
            <AreaChart
              primary={d.daily.map((x) => ({ label: x.day, value: x.views }))}
              secondary={canLeads ? d.daily.map((x) => ({ label: x.day, value: x.leads })) : undefined}
              primaryLabel={t('goruntulenme')}
              secondaryLabel={canLeads ? t('talep') : undefined}
              primaryTotal={Number(d.period.views)}
              secondaryTotal={canLeads ? Number(d.leads.in_period) : undefined}
              caption={t(canLeads ? 'grafikYaziTalep' : 'grafikYazi', { n: days })}
            />
          </Panel>
          <Panel title={t('kaynaklar')} description={t('sonGun', { n: days })}>
            <BarList
              tone="accent"
              // Kaynak listesi dönemin TAMAMIDIR (sınırsız gruplama): pay paydası listenin toplamı
              total={(canLeads ? d.lead_sources : []).reduce((a, s) => a + Number(s.count), 0)}
              items={(canLeads ? d.lead_sources : []).map((s) => ({
                key: s.source,
                label: tCrm(`talepKaynagi.${s.source}`) ?? s.source,
                value: Number(s.count),
              }))}
              emptyText={canLeads ? t('donemTalepYok') : t('talepYetkisiYok')}
            />
          </Panel>
        </div>
      )}

      {canAnalytics && (
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          <Panel title={t('cokGoruntulenen')}>
            <BarList
              items={d.top_viewed.map((t) => ({
                key: t.id,
                label: t.title,
                value: Number(t.views),
                href: `/admin/ilanlar/${t.id}`,
                hint: t.reference_no,
              }))}
            />
          </Panel>
          <Panel title={t('cokFavori')}>
            <BarList
              tone="accent"
              items={d.top_favorited.map((t) => ({
                key: t.id,
                label: t.title,
                value: Number(t.favorites),
                href: `/admin/ilanlar/${t.id}`,
                hint: t.reference_no,
              }))}
            />
          </Panel>
          <Panel title={t('konumlar')} description={t('konumAciklama')}>
            <BarList
              items={d.popular_locations.map((l, i) => ({
                key: `${l.district}-${l.neighborhood}-${i}`,
                label: [l.neighborhood, l.district].filter(Boolean).join(', ') || t('belirtilmemis'),
                value: Number(l.views),
              }))}
            />
          </Panel>
        </div>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Panel
          title={t('sonIlanlar')}
          actions={
            <Link href="/admin/ilanlar" className="text-[13px] font-semibold text-primary-ink hover:underline">
              {tOrtak('tumu')}
            </Link>
          }
          bodyClassName="p-0 sm:p-0"
        >
          {recent.length === 0 ? (
            <EmptyPanel icon={Building2} title={t('ilanYok')} />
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
                        {r.is_demo && ` · ${t('demo')}`}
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
            title={t('sonTalepler')}
            actions={
              <Link href="/admin/talepler" className="text-[13px] font-semibold text-primary-ink hover:underline">
                {tOrtak('tumu')}
              </Link>
            }
            bodyClassName="p-0 sm:p-0"
          >
            {leads.length === 0 ? (
              <EmptyPanel icon={Inbox} title={t('talepYok')} description={t('talepYokAciklama')} />
            ) : (
              <ul className="divide-y divide-border">
                {leads.map((l) => {
                  const property = one(l.property);
                  return (
                    <li key={l.id}>
                      <Link href={`/admin/talepler/${l.id}`} className="flex items-center gap-4 px-5 py-3.5 transition hover:bg-surface-muted/60 sm:px-6">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-semibold">{one(l.customer)?.full_name ?? t('isimsiz')}</span>
                          <span className="mt-0.5 block truncate text-[12.5px] text-muted-foreground">
                            {tCrm(`talepKaynagi.${l.source}`)}
                            {property ? ` · ${property.reference_no}` : ''} · {formatRelativeDate(l.created_at)}
                          </span>
                        </span>
                        <ToneStatus tone={LEAD_STATUS_TONES[l.status]}>{tCrm(`talepDurumu.${l.status}`)}</ToneStatus>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        )}

        {canAppointments && appointments.length > 0 && (
          <Panel title={t('yaklasanRandevular')} bodyClassName="p-0 sm:p-0">
            <ul className="divide-y divide-border">
              {appointments.map((a) => (
                <li key={a.id} className="flex items-center gap-4 px-5 py-3.5 sm:px-6">
                  <CalendarClock className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold">{one(a.customer)?.full_name ?? t('musteri')}</span>
                    <span className="block truncate text-[12.5px] text-muted-foreground">{one(a.property)?.title ?? t('genelGorusme')}</span>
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
