import type { Metadata } from 'next';
import { Suspense } from 'react';
import Link from '@/components/common/intent-link';
import { Building2, FileText, HardDrive, Inbox, Plus, Users } from 'lucide-react';
import { AdminPageHeader } from '@/components/panel/ui';
import { Card, StatCard } from '@/components/ks';
import { CountUp } from '@/components/motion/count-up';
import { Reveal } from '@/components/motion/reveal';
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
import { CUSTOMER_STATUS_META, type CustomerStatusKey } from '@/modules/platform/customer-status';
import { StatusBadge } from '@/components/platform/status-badge';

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

/** Müşteri hattı sırası: işin aktığı yön (davet → kurulum → hazır → yayında), sonra dikkat ve askıda */
const PIPELINE: CustomerStatusKey[] = ['invited', 'setup', 'ready', 'live', 'attention', 'suspended'];
const CHART = ['var(--ks-chart-1)', 'var(--ks-chart-3)', 'var(--ks-chart-4)', 'var(--ks-chart-5)', 'var(--ks-chart-2)', 'var(--ks-chart-6)'];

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
  const byStatus = PIPELINE.map((k) => ({ key: k, count: orgs.filter((o) => o.customer.key === k).length })).filter((x) => x.count > 0);
  const planRows = [...m.plans.entries()].sort((a, b) => b[1] - a[1]);
  const planMax = Math.max(1, ...planRows.map(([, n]) => n));
  const ops: { label: string; value: number; href: string; hint: string; warn?: boolean }[] = [
    { label: 'Dikkat', value: m.attention, href: '/platform/organizasyonlar?durum=attention', hint: 'süresi dolan davet, ödeme, bekleyen alan adı…', warn: m.attention > 0 },
    { label: 'Davet bekliyor', value: m.pendingInvitations, href: '/platform/organizasyonlar?durum=invited', hint: 'sahip hesabı etkinleşmedi' },
    { label: 'Kurulumda', value: m.setup, href: '/platform/organizasyonlar?durum=setup', hint: 'kurulum adımları eksik' },
    { label: 'Yayına hazır', value: m.ready, href: '/platform/organizasyonlar?durum=ready', hint: 'KARAYS teslimi bekliyor' },
    { label: 'Yayında', value: m.live, href: '/platform/organizasyonlar?durum=live', hint: `${formatNumber(m.publishedSites)} yayınlanmış site açık` },
    { label: 'Alan adı bekliyor', value: m.domainsWaiting, href: '/platform/siteler', hint: 'doğrulama veya yönlendirme' },
    { label: 'Askıda', value: m.suspended, href: '/platform/organizasyonlar?durum=suspended', hint: 'askıda veya kapatılmış' },
  ];

  return (
    <>
      {/* Özet ölçüler: yalnız gerçek toplamlar (sayaç sunucudaki değerle biter; "hareketi azalt"ta baştan yerinde) */}
      <section aria-label="Özet ölçüler">
      <Reveal as="ul" when="mount" each pre className="k-kpis">
        <li>
          <StatCard
            emphasis
            label="Müşteri ofisi"
            icon={<Building2 className="size-[18px]" />}
            value={<CountUp value={orgs.length} when="mount" />}
            hint={`${formatNumber(active)} aktif · ${formatNumber(orgs.length - active)} pasif`}
            extra={<Link href="/platform/organizasyonlar">Organizasyonlar</Link>}
          />
        </li>
        <li>
          <StatCard
            label="Kullanıcı hesabı"
            icon={<Users className="size-[18px]" />}
            value={userCount >= 500 ? '500+' : <CountUp value={userCount} when="mount" />}
            hint={`${formatNumber(sum('member_count'))} aktif üyelik`}
            extra={<Link href="/platform/kullanicilar">Kullanıcılar</Link>}
          />
        </li>
        <li>
          <StatCard label="İlan" icon={<FileText className="size-[18px]" />} value={<CountUp value={sum('property_count')} when="mount" />} hint={`${formatNumber(sum('published_count'))} yayında`} />
        </li>
        <li>
          <StatCard label="Depolama" icon={<HardDrive className="size-[18px]" />} value={formatBytes(sum('storage_bytes'))} hint="orijinaller + boyutlar" />
        </li>
        <li>
          <StatCard label="Talep (30 gün)" icon={<Inbox className="size-[18px]" />} value={<CountUp value={sum('leads_30d')} when="mount" />} hint="ofislerin sitelerinden gelen" />
        </li>
      </Reveal>
      </section>

      <div className="k-grid k-grid--ops">
        <Card title="Müşteri operasyonları" description="Mevcut kayıtlardan hesaplanır: sahip hesabı, site, alan adı ve abonelik durumu">
          {byStatus.length > 0 && (
            <>
              <Reveal effect="wipe" when="mount" className="k-pipe__bar">
                {byStatus.map((x) => (
                  <span key={x.key} className="k-pipe__seg" data-k={x.key} style={{ flexGrow: x.count }} title={`${CUSTOMER_STATUS_META[x.key].label}: ${formatNumber(x.count)}`} />
                ))}
              </Reveal>
              <ul className="k-pipe__legend" aria-label="Müşteri durumu dağılımı">
                {byStatus.map((x) => (
                  <li key={x.key}>
                    <StatusBadge status={x.key} label={`${CUSTOMER_STATUS_META[x.key].label} · ${formatNumber(x.count)}`} />
                  </li>
                ))}
              </ul>
            </>
          )}
          <ul className="k-ops" data-customer-metrics>
            {ops.map((o) => (
              <li key={o.label}>
                <Link href={o.href} data-warn={o.warn ? '' : undefined}>
                  <span className="k-ops__k">{o.label}</span>
                  <span className="k-ops__v">{formatNumber(o.value)}</span>
                  <span className="k-ops__h">{o.hint}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Plan dağılımı" description="Kapatılmış ofisler hariç, plana göre ofis sayısı">
          {planRows.length === 0 ? (
            <p className="ks-small">Henüz abonelik yok.</p>
          ) : (
            <Reveal as="ul" effect="wipe" when="mount" className="k-bars">
              {planRows.map(([id, n], i) => (
                <li key={id} className="k-bars__row">
                  <span className="k-bars__label">{planNames.get(id) ?? id}</span>
                  <span className="k-bars__v">{formatNumber(n)}</span>
                  <span className="k-bars__track" aria-hidden>
                    <span className="k-bars__fill" style={{ width: `${(n / planMax) * 100}%`, ['--c' as string]: CHART[i % CHART.length] }} />
                  </span>
                </li>
              ))}
            </Reveal>
          )}
          <p className="k-note">Planların sınırları ve fiyatları Planlar ve abonelikler ekranındadır.</p>
        </Card>
      </div>

      <OfficeMap orgs={orgs} plans={planNames} />

      <div className="k-grid k-grid--3">
        <Card title="Web siteleri" description="Yayın, bakım ve taslak durumu (gerçek kayıtlar)">
          <dl className="k-facts">
            <div>
              <dt>Yayında</dt>
              <dd>{formatNumber(liveSites)}</dd>
            </div>
            <div>
              <dt>Bakımda / yayında değil</dt>
              <dd>{formatNumber(pausedSites.length)}</dd>
            </div>
            <div>
              <dt>Yayınlanmamış taslak</dt>
              <dd>{formatNumber(pendingDrafts.length)}</dd>
            </div>
            <div>
              <dt>Özel alan adı bağlı</dt>
              <dd>
                {formatNumber(withDomain)} / {formatNumber(sites.length)}
              </dd>
            </div>
          </dl>
          {pendingDrafts.length > 0 && (
            <ul className="k-list">
              {pendingDrafts.slice(0, 5).map((x) => (
                <li key={x.organization_id}>
                  <Link href={`/platform/siteler/${x.organization_id}`}>{x.name}</Link> · taslak bekliyor
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="KARAYS talepleri" description="KARAYS sayfasındaki formdan gelen emlak ofisi adayları">
          {newLeads === null ? (
            <p className="ks-small">Talep kaydı henüz kurulmamış (migration 20261002000001).</p>
          ) : (
            <>
              <p className="k-big">{formatNumber(newLeads)}</p>
              <p className="ks-small mt-1">yeni (henüz yanıtlanmamış) talep</p>
              <Button asChild variant="outline" size="sm" className="mt-4 min-h-11">
                <Link href="/platform/talepler">Talepleri aç</Link>
              </Button>
            </>
          )}
        </Card>
        <Card title="Son işlemler" description="Tüm platform ve müşteri ofislerinde" flush>
          {logs.rows.length === 0 ? (
            <p className="ks-small px-5 pb-4">Henüz kayıt yok.</p>
          ) : (
            <AuditList rows={logs.rows.slice(0, 6)} orgNames={orgNames} linkTargets={false} />
          )}
          <div className="border-t border-border px-5">
            <Link href="/platform/kayitlar" className="k-lnk">
              Tüm kayıtlar
            </Link>
          </div>
        </Card>
      </div>
      <Card title="Müşteri ofisleri (organizasyonlar)" flush>
        <OrgTable orgs={orgs} plans={planNames} />
      </Card>
    </>
  );
}
