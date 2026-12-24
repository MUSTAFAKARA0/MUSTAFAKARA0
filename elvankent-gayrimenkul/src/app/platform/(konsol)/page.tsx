import { getT } from '#i18n';
import { KONSOL_DURUM } from '@/i18n/tr/konsol/durum';
import { KONSOL_GENEL } from '@/i18n/tr/konsol/genel-bakis';
import { planAdi } from '@/i18n/konsol-plan';
import { KONSOL_KABUK } from '@/i18n/tr/konsol/kabuk';
import { KONSOL_OFISLER } from '@/i18n/tr/konsol/ofisler';
import { Suspense } from 'react';
import Link from '@/components/common/intent-link';
import { Plus } from 'lucide-react';
import { AdminPageHeader, Panel } from '@/components/panel/ui';
import { OfficeMap } from '@/components/platform/office-map';
import { KonsolSkeleton } from '@/components/platform/konsol-skeleton';
import { OrgTable } from '@/components/platform/org-table';
import { Button } from '@/components/ui/button';
import { getFormat } from '@/hooks/use-format';
import { customerStatusMeta } from '@/modules/platform/customer-status';
import { listPlans, listPlatformSites } from '@/modules/platform/queries';
import { customerMetrics, listCustomers } from '@/modules/platform/customers';
import { listAuditLogs } from '@/modules/audit/queries';
import { AuditList } from '@/components/panel/audit-list';
import { konsolBasligi, konsolDili } from '@/platform/auth/panel-dili';
import { requireSuperAdminPage } from '@/platform/auth/session';
import { PLATFORM_BRAND } from '@/platform/branding/platform-brand';
import { cn } from '@/lib/utils';

export const generateMetadata = konsolBasligi(KONSOL_KABUK, 'bolum.genel');

export default async function PlatformOverviewPage() {
  await konsolDili();
  const [t, k, f] = [getT(KONSOL_GENEL), getT(KONSOL_KABUK), getT(KONSOL_OFISLER)];
  return (
    <>
      <AdminPageHeader
        title={k('bolum.genel')}
        description={t('aciklama', { marka: `${PLATFORM_BRAND.name} ${k('urun')}` })}
        actions={
          <Button asChild>
            <Link href="/platform/organizasyonlar/yeni">
              <Plus /> {f('yeni')}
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
  const [t, d, k] = [getT(KONSOL_GENEL), getT(KONSOL_DURUM), getT(KONSOL_KABUK)];
  const { formatBytes, formatNumber } = getFormat();
  const durum = customerStatusMeta(d);
  const [orgs, plans, { data: users }, sites, leadsRes, logs] = await Promise.all([
    listCustomers(session, undefined, d),
    listPlans(session),
    session.supabase.rpc('platform_users', { p_limit: 500 }),
    listPlatformSites(session),
    session.supabase.from('platform_leads').select('id', { count: 'exact', head: true }).eq('status', 'new'),
    listAuditLogs(session.supabase, { page: 1 }),
  ]);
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
  const planNames = new Map(plans.map((p) => [p.id, planAdi(k, p)]));
  const rulerItems: { label: string; value: string; hint?: string; href?: string }[] = [
    { label: t('musteriOfisi'), value: formatNumber(orgs.length), hint: t('aktifPasif', { aktif: formatNumber(active), pasif: formatNumber(orgs.length - active) }), href: '/platform/organizasyonlar' },
    { label: t('hesap'), value: userCount >= 500 ? '500+' : formatNumber(userCount), hint: t('aktifUyelik', { sayi: formatNumber(sum('member_count')) }), href: '/platform/kullanicilar' },
    { label: t('ilan'), value: formatNumber(sum('property_count')), hint: t('yayinda', { sayi: formatNumber(sum('published_count')) }) },
    { label: t('depolama'), value: formatBytes(sum('storage_bytes')), hint: t('depolamaIpucu') },
    { label: t('talep30'), value: formatNumber(sum('leads_30d')) },
  ];
  const ops: { label: string; value: number; href: string; hint: string; warn?: boolean }[] = [
    { label: durum.attention.label, value: m.attention, href: '/platform/organizasyonlar?durum=attention', hint: t('is.dikkatIpucu'), warn: m.attention > 0 },
    { label: durum.invited.label, value: m.pendingInvitations, href: '/platform/organizasyonlar?durum=invited', hint: t('is.davetIpucu') },
    { label: durum.setup.label, value: m.setup, href: '/platform/organizasyonlar?durum=setup', hint: t('is.kurulumIpucu') },
    { label: durum.ready.label, value: m.ready, href: '/platform/organizasyonlar?durum=ready', hint: t('is.hazirIpucu') },
    { label: durum.live.label, value: m.live, href: '/platform/organizasyonlar?durum=live', hint: t('is.yayinIpucu', { sayi: formatNumber(m.publishedSites) }) },
    { label: t('is.alanAdi'), value: m.domainsWaiting, href: '/platform/siteler', hint: t('is.alanAdiIpucu') },
    { label: durum.suspended.label, value: m.suspended, href: '/platform/organizasyonlar?durum=suspended', hint: t('is.askidaIpucu') },
  ];

  return (
    <>
      <OfficeMap orgs={orgs} plans={planNames} />
      <ul className="k-ruler" aria-label={t('olculer')}>
        {rulerItems.map((r) => {
          const inner = (
            <>
              <span className="k-ruler__k">{r.label}</span>
              <span className="k-ruler__v">{r.value}</span>
              <span className="k-ruler__h">{r.hint ?? '\u00a0'}</span>
            </>
          );
          return <li key={r.label}>{r.href ? <Link href={r.href}>{inner}</Link> : <div>{inner}</div>}</li>;
        })}
      </ul>
      <Panel className="mt-6" title={t('operasyon')} description={t('operasyonAciklama')}>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7" data-customer-metrics>
          {ops.map((o) => (
            <li key={o.label}>
              <Link href={o.href} className="block h-full rounded-xl border border-border px-3.5 py-3 hover:border-border-strong">
                <span className="block text-[12.5px] text-muted-foreground">{o.label}</span>
                <span className={cn('numeric mt-1 block text-2xl font-semibold', o.warn && 'text-danger')}>{formatNumber(o.value)}</span>
                <span className="mt-0.5 block text-[11.5px] leading-4 text-muted-foreground">{o.hint}</span>
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-4 border-t border-border pt-4">
          <p className="text-[12.5px] font-semibold tracking-wide text-muted-foreground uppercase">{t('planDagilimi')}</p>
          <ul className="mt-2 flex flex-wrap gap-2 text-[13.5px]">
            {[...m.plans.entries()].map(([id, n]) => (
              <li key={id} className="rounded-full bg-surface-muted px-3 py-1">
                {planNames.get(id) ?? id} <span className="numeric font-semibold">{formatNumber(n)}</span>
              </li>
            ))}
          </ul>
        </div>
      </Panel>
      <div className="mt-6 grid gap-6 xl:grid-cols-3 xl:items-start">
        <Panel title={t('siteler')} description={t('sitelerAciklama')}>
          <dl className="grid grid-cols-2 gap-4 text-[14px]">
            <div>
              <dt className="text-[12.5px] text-muted-foreground">{t('siteYayinda')}</dt>
              <dd className="numeric mt-1 text-2xl font-semibold">{formatNumber(liveSites)}</dd>
            </div>
            <div>
              <dt className="text-[12.5px] text-muted-foreground">{t('siteKapali')}</dt>
              <dd className="numeric mt-1 text-2xl font-semibold">{formatNumber(pausedSites.length)}</dd>
            </div>
            <div>
              <dt className="text-[12.5px] text-muted-foreground">{t('siteTaslak')}</dt>
              <dd className="numeric mt-1 text-2xl font-semibold">{formatNumber(pendingDrafts.length)}</dd>
            </div>
            <div>
              <dt className="text-[12.5px] text-muted-foreground">{t('siteAlanAdi')}</dt>
              <dd className="numeric mt-1 text-2xl font-semibold">
                {formatNumber(withDomain)} / {formatNumber(sites.length)}
              </dd>
            </div>
          </dl>
          {pendingDrafts.length > 0 && (
            <ul className="mt-4 space-y-1.5 border-t border-border pt-4 text-[13.5px]">
              {pendingDrafts.slice(0, 5).map((x) => (
                <li key={x.organization_id}>
                  <Link href={`/platform/siteler/${x.organization_id}`} className="font-semibold hover:underline">
                    {x.name}
                  </Link>{' '}
                  <span className="text-muted-foreground">{t('taslakBekliyor')}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={k('bolum.talepler')} description={t('taleplerAciklama')}>
          {newLeads === null ? (
            <p className="text-sm text-muted-foreground">{t('talepYok')}</p>
          ) : (
            <>
              <p className="numeric text-3xl font-semibold">{formatNumber(newLeads)}</p>
              <p className="mt-1 text-[13px] text-muted-foreground">{t('yeniTalep')}</p>
              <Button asChild variant="outline" size="sm" className="mt-4">
                <Link href="/platform/talepler">{t('talepleriAc')}</Link>
              </Button>
            </>
          )}
        </Panel>
        <Panel title={t('sonIslemler')} description={t('sonIslemlerAciklama')} bodyClassName="p-0 sm:p-0">
          {logs.rows.length === 0 ? (
            <p className="px-5 py-4 text-sm text-muted-foreground">{t('kayitYok')}</p>
          ) : (
            <AuditList rows={logs.rows.slice(0, 6)} orgNames={orgNames} linkTargets={false} />
          )}
          <div className="border-t border-border px-5 py-3">
            <Link href="/platform/kayitlar" className="text-[13px] font-semibold text-primary-ink hover:underline">
              {t('tumKayitlar')}
            </Link>
          </div>
        </Panel>
      </div>
      <Panel className="mt-6" title={t('ofisler')} bodyClassName="p-0 sm:p-0">
        <OrgTable orgs={orgs} plans={planNames} />
      </Panel>
    </>
  );
}
