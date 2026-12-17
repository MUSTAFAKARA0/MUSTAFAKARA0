import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from '@/components/common/intent-link';
import { Plus } from 'lucide-react';
import { AdminPageHeader, Panel } from '@/components/panel/ui';
import { OfficeMap } from '@/components/platform/office-map';
import { KonsolSkeleton } from '@/components/platform/konsol-skeleton';
import { OrgTable } from '@/components/platform/org-table';
import { Button } from '@/components/ui/button';
import { formatBytes, formatNumber } from '@/lib/format';
import { listPlans } from '@/modules/platform/queries';
import { customerMetrics, listCustomers } from '@/modules/platform/customers';
import { listAuditLogs } from '@/modules/audit/queries';
import { AuditList } from '@/components/panel/audit-list';
import { requireSuperAdminPage } from '@/platform/auth/session';
import { PLATFORM_BRAND } from '@/platform/branding/platform-brand';
import { cn } from '@/lib/utils';

export const metadata: Metadata = { title: 'Genel bakış' };

export default function PlatformOverviewPage() {
  return (
    <>
      <AdminPageHeader
        title="Genel bakış"
        description={`${PLATFORM_BRAND.name} ${PLATFORM_BRAND.product} — müşteri ofisleri, web siteleri, kullanım ve abonelik durumu.`}
        actions={
          <Button asChild>
            <Link href="/platform/organizasyonlar/yeni">
              <Plus /> Yeni organizasyon
            </Link>
          </Button>
        }
      />
      {/* Veri gelene kadar KARAYS iskeleti (route düzeyinde loading.tsx yok, AT-08) */}
      <Suspense fallback={<KonsolSkeleton />}>
        <OverviewBody />
      </Suspense>
    </>
  );
}

async function OverviewBody() {
  const session = await requireSuperAdminPage();
  const [orgs, plans, { data: users }, { data: sitesData }, leadsRes, logs] = await Promise.all([
    listCustomers(session),
    listPlans(session),
    session.supabase.rpc('platform_users', { p_limit: 500 }),
    session.supabase.rpc('platform_sites'),
    session.supabase.from('platform_leads').select('id', { count: 'exact', head: true }).eq('status', 'new'),
    listAuditLogs(session.supabase, { page: 1 }),
  ]);
  const sites = sitesData ?? [];
  const liveSites = sites.filter((x) => x.org_status === 'active' && x.site_status === 'active').length;
  const pausedSites = sites.filter((x) => x.org_status === 'active' && x.site_status !== 'active');
  const pendingDrafts = sites.filter((x) => x.has_unpublished_changes);
  const withDomain = sites.filter((x) => x.primary_domain).length;
  const newLeads = leadsRes.error ? null : (leadsRes.count ?? 0);
  const orgNames = new Map(orgs.map((o) => [o.id, o.name]));
  const sum = (key: 'property_count' | 'published_count' | 'storage_bytes' | 'leads_30d' | 'member_count') => orgs.reduce((acc, o) => acc + Number(o[key] ?? 0), 0);
  const active = orgs.filter((o) => o.status === 'active').length;
  const userCount = users?.length ?? 0;
  const m = customerMetrics(orgs);
  const planNames = new Map(plans.map((p) => [p.id, p.name]));
  const ratio = (a: number, b: number) => (b > 0 ? Math.min(1, a / b) : 0);
  const rulerItems: { label: string; value: string; hint?: string; href?: string; ratio?: number }[] = [
    { label: 'Müşteri ofisi', value: formatNumber(orgs.length), hint: `${formatNumber(active)} aktif · ${formatNumber(orgs.length - active)} pasif`, href: '/platform/organizasyonlar', ratio: ratio(active, orgs.length) },
    { label: 'Kullanıcı hesabı', value: userCount >= 500 ? '500+' : formatNumber(userCount), hint: `${formatNumber(sum('member_count'))} aktif üyelik`, href: '/platform/kullanicilar' },
    { label: 'İlan', value: formatNumber(sum('property_count')), hint: `${formatNumber(sum('published_count'))} yayında`, ratio: ratio(sum('published_count'), sum('property_count')) },
    { label: 'Depolama', value: formatBytes(sum('storage_bytes')), hint: 'orijinaller + boyutlar' },
    { label: 'Talep (30 gün)', value: formatNumber(sum('leads_30d')) },
  ];
  const ops: { label: string; value: number; href: string; hint: string; warn?: boolean; stage: string; life?: boolean }[] = [
    { label: 'Dikkat', value: m.attention, href: '/platform/organizasyonlar?durum=attention', hint: 'süresi dolan davet, ödeme, bekleyen alan adı…', warn: m.attention > 0, stage: 'var(--k-danger)' },
    { label: 'Davet bekliyor', value: m.pendingInvitations, href: '/platform/organizasyonlar?durum=invited', hint: 'sahip hesabı etkinleşmedi', stage: 'var(--k-c5)', life: true },
    { label: 'Kurulumda', value: m.setup, href: '/platform/organizasyonlar?durum=setup', hint: 'kurulum adımları eksik', stage: 'var(--k-c2)', life: true },
    { label: 'Yayına hazır', value: m.ready, href: '/platform/organizasyonlar?durum=ready', hint: 'KARAYS teslimi bekliyor', stage: 'var(--k-c4)', life: true },
    { label: 'Yayında', value: m.live, href: '/platform/organizasyonlar?durum=live', hint: `${formatNumber(m.publishedSites)} yayınlanmış site açık`, stage: 'var(--k-c6)', life: true },
    { label: 'Alan adı bekliyor', value: m.domainsWaiting, href: '/platform/siteler', hint: 'doğrulama veya yönlendirme', stage: 'var(--k-c3)' },
    { label: 'Askıda', value: m.suspended, href: '/platform/organizasyonlar?durum=suspended', hint: 'askıda veya kapatılmış', stage: 'var(--k-line-ui)', life: true },
  ];

  const life = ops.filter((o) => o.life);
  const planRows = [...m.plans.entries()];
  const planMax = Math.max(1, ...planRows.map(([, n]) => n));
  const siteRows = [
    { label: 'Yayında', value: liveSites, stage: 'var(--k-c6)' },
    { label: 'Bakımda / yayında değil', value: pausedSites.length, stage: 'var(--k-c5)' },
    { label: 'Yayınlanmamış taslak', value: pendingDrafts.length, stage: 'var(--k-c4)' },
    { label: 'Özel alan adı bağlı', value: withDomain, stage: 'var(--k-c1)' },
  ];

  return (
    <>
      <OfficeMap orgs={orgs} plans={planNames} />
      <ul className="k-ruler" aria-label="Özet ölçüler">
        {rulerItems.map((r) => {
          const inner = (
            <>
              <span className="k-ruler__k">{r.label}</span>
              <span className="k-ruler__v">{r.value}</span>
              <span className="k-ruler__h">{r.hint ?? '\u00a0'}</span>
              {r.ratio !== undefined && (
                <span className="k-ruler__bar" aria-hidden="true">
                  <i style={{ width: `${Math.round(r.ratio * 100)}%` }} />
                </span>
              )}
            </>
          );
          return <li key={r.label}>{r.href ? <Link href={r.href}>{inner}</Link> : <div>{inner}</div>}</li>;
        })}
      </ul>
      <Panel className="mt-6" title="Müşteri operasyonları" description="Mevcut kayıtlardan hesaplanır: sahip hesabı, site, alan adı ve abonelik durumu">
        {/* Yaşam döngüsü şeridi: davetten yayına ve askıya, her aşamanın ofis sayısıyla orantılı (gerçek sayılar) */}
        <div className="k-pipe" role="img" aria-label={`Müşteri aşamaları: ${life.map((o) => `${o.label} ${o.value}`).join(', ')}`}>
          {life
            .filter((o) => o.value > 0)
            .map((o) => (
              <span key={o.label} style={{ flexGrow: o.value, ['--k-stage' as string]: o.stage }} />
            ))}
        </div>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7" data-customer-metrics>
          {ops.map((o) => (
            <li key={o.label}>
              <Link
                href={o.href}
                className="k-stage-tile block h-full rounded-xl border border-border px-3.5 py-3 hover:border-border-strong"
                style={{ ['--k-stage' as string]: o.stage }}
              >
                <span className="block text-[12.5px] text-muted-foreground">
                  <span className="k-stage-dot" aria-hidden="true" />
                  {o.label}
                </span>
                <span className={cn('numeric mt-1 block text-2xl font-semibold', o.warn && 'text-danger')}>{formatNumber(o.value)}</span>
                <span className="mt-0.5 block text-[11.5px] leading-4 text-muted-foreground">{o.hint}</span>
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-4 border-t border-border pt-4">
          <p className="text-[13px] font-semibold text-muted-foreground">Plan dağılımı (kapatılmış hariç)</p>
          <ul className="k-bars mt-3">
            {planRows.map(([id, n]) => (
              <li key={id}>
                <span className="truncate">{planNames.get(id) ?? id}</span>
                <span className="k-bars__track" aria-hidden="true">
                  <i style={{ width: `${Math.round((n / planMax) * 100)}%` }} />
                </span>
                <b>{formatNumber(n)}</b>
              </li>
            ))}
          </ul>
        </div>
      </Panel>
      <div className="mt-6 grid gap-6 xl:grid-cols-3 xl:items-start">
        <Panel title="Web siteleri" description="Yayın, bakım ve taslak durumu (gerçek kayıtlar)">
          <p className="numeric text-3xl font-semibold">
            {formatNumber(sites.length)} <span className="text-[13px] font-normal text-muted-foreground">site</span>
          </p>
          <ul className="k-bars mt-4">
            {siteRows.map((r) => (
              <li key={r.label} style={{ ['--k-stage' as string]: r.stage }}>
                <span className="text-muted-foreground">{r.label}</span>
                <span className="k-bars__track" aria-hidden="true">
                  <i style={{ width: `${Math.round(ratio(r.value, sites.length) * 100)}%` }} />
                </span>
                <b>{formatNumber(r.value)}</b>
              </li>
            ))}
          </ul>
          {pendingDrafts.length > 0 && (
            <ul className="mt-4 space-y-1.5 border-t border-border pt-4 text-[13.5px]">
              {pendingDrafts.slice(0, 5).map((x) => (
                <li key={x.organization_id}>
                  <Link href={`/platform/siteler/${x.organization_id}`} className="font-semibold hover:underline">
                    {x.name}
                  </Link>{' '}
                  <span className="text-muted-foreground">· taslak bekliyor</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="KARAYS talepleri" description="KARAYS sayfasındaki formdan gelen emlak ofisi adayları">
          {newLeads === null ? (
            <p className="text-sm text-muted-foreground">Talep kaydı henüz kurulmamış (migration 20261002000001).</p>
          ) : (
            <>
              <p className="numeric text-3xl font-semibold">{formatNumber(newLeads)}</p>
              <p className="mt-1 text-[13px] text-muted-foreground">yeni (henüz yanıtlanmamış) talep</p>
              <Button asChild variant="outline" size="sm" className="mt-4">
                <Link href="/platform/talepler">Talepleri aç</Link>
              </Button>
            </>
          )}
        </Panel>
        <Panel title="Son işlemler" description="Tüm platform ve müşteri ofislerinde" bodyClassName="p-0 sm:p-0">
          {logs.rows.length === 0 ? (
            <p className="px-5 py-4 text-sm text-muted-foreground">Henüz kayıt yok.</p>
          ) : (
            <AuditList rows={logs.rows.slice(0, 6)} orgNames={orgNames} linkTargets={false} />
          )}
          <div className="border-t border-border px-5 py-3">
            <Link href="/platform/kayitlar" className="text-[13px] font-semibold text-primary-ink hover:underline">
              Tüm kayıtlar →
            </Link>
          </div>
        </Panel>
      </div>
      <Panel className="mt-6" title="Müşteri ofisleri (organizasyonlar)" bodyClassName="p-0 sm:p-0">
        <OrgTable orgs={orgs} plans={planNames} />
      </Panel>
    </>
  );
}
