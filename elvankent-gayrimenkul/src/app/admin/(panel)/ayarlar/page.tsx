import { panelBasligi, panelT } from '@/platform/auth/panel-dili';
import type { T } from '@/i18n/cekirdek';
import { AYARLAR } from '@/i18n/tr/panel/ayarlar';
import Link from '@/components/common/intent-link';
import { Building, Check, ChevronRight, Download, FlaskConical, Minus, Search, Trash2, UserCog } from 'lucide-react';
import { ActionButton } from '@/components/panel/action-controls';
import { BrandingImageField } from '@/components/panel/branding-image-field';
import { NotificationSettingsForm } from '@/components/admin/settings/notification-settings-form';
import { SiteSettingsForm } from '@/components/admin/settings/site-settings-form';
import { AdminPageHeader, MetricStrip, Panel } from '@/components/panel/ui';
import { ActiveSectionNav } from '@/components/panel/active-section-nav';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { trashDemoListings, removeBrandingImage } from '@/app/actions/admin-settings';
import { getT } from '#i18n';
import { trCevirici } from '@/i18n/cekirdek';
import { planAdi } from '@/i18n/konsol-plan';
import { KONSOL_KABUK } from '@/i18n/tr/konsol/kabuk';
import { ANASAYFA } from '@/i18n/tr/site/anasayfa';
import { getFormat } from '@/hooks/use-format';
import { vurgula } from '@/i18n/vurgula';
import { brandingUrl } from '@/modules/media/variants';
import { isEmailConfigured } from '@/modules/notifications/email';
import { getSiteAdmin } from '@/modules/platform/sites';
import { requirePagePermission } from '@/platform/auth/session';
import { EXPORT_ANCHOR } from '@/modules/billing/subscription-strip';
import { pendingSectionLabels, SiteDraftStatus } from '@/components/admin/site-draft-status';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AYAR_FORMU_MODULLERI, KAYIT_DEVRI_MODULLERI, MARKA_GORSELI_MODULLERI } from '@/i18n/panel-moduller';
import { AgentScopeForm } from '@/components/admin/crm/agent-scope-form';
import { getCrmMode } from '@/modules/crm/customers';

export const generateMetadata = panelBasligi(AYARLAR, 'baslik');

interface Usage {
  plan_id: string | null;
  subscription_status: string | null;
  limits: { users: number | null; properties: number | null; storage_mb: number | null };
  features: { crm: boolean; analytics: boolean; pdf: boolean; custom_domain: boolean };
  usage: { users: number; properties: number; storage_bytes: number };
}

const SUBSCRIPTION_LABELS = (t: T<typeof AYARLAR.tr>): Record<string, { label: string; tone: 'success' | 'info' | 'warning' | 'danger' | 'neutral' }> => ({
  trialing: { label: t('abonelik.trialing'), tone: 'info' },
  active: { label: t('abonelik.active'), tone: 'success' },
  past_due: { label: t('abonelik.past_due'), tone: 'warning' },
  cancelled: { label: t('abonelik.cancelled'), tone: 'danger' },
  expired: { label: t('abonelik.expired'), tone: 'danger' },
});

const FEATURES = (t: T<typeof AYARLAR.tr>): { key: keyof Usage['features']; label: string }[] => [
  { key: 'crm', label: t('ozellik.crm') },
  { key: 'analytics', label: t('ozellik.analytics') },
  { key: 'pdf', label: t('ozellik.pdf') },
  { key: 'custom_domain', label: t('ozellik.custom_domain') },
];

const EXPORTS = (t: T<typeof AYARLAR.tr>) => ([
  { entity: 'ilanlar', label: t('veri.ilanlar'), permission: 'properties.read' },
  { entity: 'musteriler', label: t('veri.musteriler'), permission: 'leads.read' },
  { entity: 'talepler', label: t('veri.talepler'), permission: 'leads.read' },
] as const);

function UsageRow({ label, used, limit, format }: { label: string; used: number; limit: number | null; format: (n: number) => string }) {
  const t = getT(AYARLAR);
  const ratio = limit ? used / limit : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-[13.5px]">
        <span className="font-semibold">{label}</span>
        <span className="numeric text-muted-foreground">
          {format(used)} / {limit ? format(limit) : t('sinirsiz')}
        </span>
      </div>
      {limit ? <Progress value={ratio * 100} label={t('kullanimi', { ad: label })} tone={ratio >= 0.9 ? 'danger' : 'primary'} className="mt-2" /> : null}
    </div>
  );
}

export default async function SettingsPage() {
  const t = await panelT(AYARLAR);
  const ctx = await requirePagePermission('settings.manage');
  const { formatBytes, formatDate, formatDateTime, formatNumber } = getFormat();
  const site_ = trCevirici(ANASAYFA); // sitenin varsayılan metni: ziyaretçinin gördüğü içerik, panel diline göre değişmez
  const [site, { data: usageRaw }, { data: sub }, { data: plan }, { count: demoCount }] = await Promise.all([
    // P0.2: ana sayfa metinleri ve görseli taslaktan okunur (canlı + bekleyen değişiklikler)
    getSiteAdmin(ctx, ctx.org.id),
    ctx.supabase.rpc('org_usage', { p_org: ctx.org.id }),
    ctx.supabase.from('subscriptions').select('status, trial_ends_at, renewal_at, started_at').eq('organization_id', ctx.org.id).in('status', ['trialing', 'active', 'past_due']).maybeSingle(),
    ctx.plan.id ? ctx.supabase.from('plans').select('name').eq('id', ctx.plan.id).maybeSingle() : Promise.resolve({ data: null }),
    ctx.supabase.from('properties').select('id', { count: 'exact', head: true }).eq('organization_id', ctx.org.id).eq('is_demo', true).is('deleted_at', null),
  ]);
  const [{ data: notify }, { data: company }, { data: deliveries }] = await Promise.all([
    ctx.supabase.from('organization_notification_settings').select('notify_new_lead, emails').eq('organization_id', ctx.org.id).maybeSingle(),
    ctx.supabase.from('organization_settings').select('email').eq('organization_id', ctx.org.id).maybeSingle(),
    ctx.supabase
      .from('notification_deliveries')
      .select('id, event, status, recipients, error, created_at')
      .eq('organization_id', ctx.org.id)
      .order('created_at', { ascending: false })
      .limit(8),
  ]);
  const s = site?.brand ?? null;
  const pendingHero = site ? ['hero_title', 'hero_subtitle', 'hero_image_url'].some((k) => k in site.draft.brand) : false;
  const usage = usageRaw as unknown as Usage | null;
  const subStatus = SUBSCRIPTION_LABELS(t)[sub?.status ?? usage?.subscription_status ?? ''];
  const planAd = plan && ctx.plan.id ? planAdi(await panelT(KONSOL_KABUK), { id: ctx.plan.id, name: plan.name }) : (usage?.plan_id ?? t('planYok'));
  const canExport = ctx.can('data.export');
  const crmMode = await getCrmMode(ctx);
  const showScope = crmMode.available && ctx.hasFeature('crm.customers') && ctx.can('settings.manage');

  return (
    <>
      <AdminPageHeader title={t('baslik')} breadcrumbs={[{ label: t('ofisPaneli'), href: '/admin' }, { label: t('baslik') }]} description={t('aciklama')} />
      {/* Plan özeti sayfanın başında (xl altı): telefonda/tablette en altta kalan plan kartına inmeden kullanım görünür;
          geniş ekranda plan kartı zaten yan sütunun başında olduğu için gizlenir (tekrar yok) */}
      {usage && (
        <div className="mb-5 xl:hidden">
          <MetricStrip
            title={t('planOzeti')}
            items={[
              { label: t('plan'), value: planAd, hint: subStatus?.label, href: '#plan-ve-kullanim' },
              { label: t('kullanici'), value: `${formatNumber(usage.usage.users)} / ${usage.limits.users ? formatNumber(usage.limits.users) : t('sinirsiz')}` },
              { label: t('ilan'), value: `${formatNumber(usage.usage.properties)} / ${usage.limits.properties ? formatNumber(usage.limits.properties) : t('sinirsiz')}` },
              {
                label: t('depolama'),
                value: formatBytes(usage.usage.storage_bytes),
                hint: usage.limits.storage_mb ? t('depolamaSiniri', { sinir: formatBytes(usage.limits.storage_mb * 1024 * 1024) }) : t('sinirsizBaslik'),
              },
            ]}
          />
        </div>
      )}
      <ActiveSectionNav
        items={[
          { id: 'ana-sayfa', label: t('anaSayfa') },
          { id: 'bildirimler', label: t('bildirimler') },
          ...(showScope ? [{ id: 'danisman-gorunurlugu', label: t('gorunurluk') }] : []),
          ...(canExport ? [{ id: EXPORT_ANCHOR, label: t('disaAktarma') }] : []),
          ...((demoCount ?? 0) > 0 && ctx.can('properties.delete') ? [{ id: 'demo', label: t('demoIlanlar') }] : []),
          { id: 'plan-ve-kullanim', label: t('planVeKullanim') },
        ]}
      />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-6">
          <Panel id="ana-sayfa" variant="form-section" split title={t('anaSayfa')} description={t('anaSayfaAciklama')}>
            <div className="space-y-6">
              {site && <SiteDraftStatus site={site} labels={pendingSectionLabels(site)} />}
              {pendingHero && <p className="text-[13px] font-semibold text-amber-900">{t('taslakta')}</p>}
              <PanelSozluk moduller={AYAR_FORMU_MODULLERI}>
              <SiteSettingsForm
                draftToken={site?.draftUpdatedAt ?? null}
                initial={{
                  hero_title: s?.hero_title ?? '',
                  hero_subtitle: s?.hero_subtitle ?? '',
                  default_location_precision: site?.settings.default_location_precision ?? 'approximate',
                }}
                defaults={{
                  title: site_('heroBaslik'),
                  subtitle: s?.service_area ? site_('heroAciklamaBolge', { bolge: s.service_area }) : site_('heroAciklama'),
                }}
              />
              </PanelSozluk>
              <div className="border-t border-border pt-6">
                <PanelSozluk moduller={MARKA_GORSELI_MODULLERI}>
                <BrandingImageField removeAction={removeBrandingImage}
                  kind="hero"
                  label={t('anaSayfaGorseli')}
                  url={brandingUrl(s?.hero_image_url)}
                  stacked
                  previewClassName="aspect-[16/7] w-full max-w-sm"
                  hint={t('gorselIpucu')}
                />
                </PanelSozluk>
              </div>
            </div>
          </Panel>

          <Panel id="bildirimler" variant="form-section" split title={t('bildirimler')} description={t('bildirimlerAciklama')}>
            <PanelSozluk moduller={AYAR_FORMU_MODULLERI}>
            <NotificationSettingsForm
              initial={{ notify_new_lead: notify?.notify_new_lead ?? true, emails: notify?.emails ?? [] }}
              fallbackEmail={company?.email ?? null}
              emailReady={isEmailConfigured()}
            />
            </PanelSozluk>
            {deliveries && deliveries.length > 0 && (
              <div className="mt-6 border-t border-border pt-5">
                <h3 className="text-[13.5px] font-bold">{t('sonBildirimler')}</h3>
                <ul className="mt-2 divide-y divide-border text-[13px]">
                  {deliveries.map((d) => (
                    <li key={d.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
                      <span className="min-w-0">
                        {d.event === 'test' ? t('testEpostasi') : t('yeniTalep')} · <span className="numeric text-muted-foreground">{formatDateTime(d.created_at)}</span>
                      </span>
                      <Badge variant={d.status === 'sent' ? 'success' : d.status === 'failed' ? 'danger' : 'neutral'}>
                        {d.status === 'sent' ? t('gonderildi') : d.status === 'failed' ? t('basarisiz') : d.error === 'disabled' ? t('kapali') : t('gonderilmedi')}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Panel>

          {showScope && (
            <Panel
              id="danisman-gorunurlugu"
              variant="form-section" split
              title={t('gorunurluk')}
              description={t('gorunurlukAciklama')}
            >
              <PanelSozluk moduller={KAYIT_DEVRI_MODULLERI}>
                <AgentScopeForm initial={crmMode.scope} />
              </PanelSozluk>
            </Panel>
          )}

          {canExport && (
            <Panel id={EXPORT_ANCHOR} split title={t('disaAktarma')} description={t('disaAktarmaAciklama')}>
              <ul className="divide-y divide-border">
                {EXPORTS(t).filter((e) => ctx.can(e.permission)).map((e) => (
                  <li key={e.entity} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <span className="text-[14.5px] font-semibold">{e.label}</span>
                    <span className="flex gap-2">
                      <Button asChild size="sm" variant="outline">
                        <a href={`/api/admin/export/${e.entity}?format=csv`} download>
                          <Download /> {t('csv')}
                        </a>
                      </Button>
                      <Button asChild size="sm" variant="ghost">
                        <a href={`/api/admin/export/${e.entity}?format=json`} download>
                          <Download /> JSON
                        </a>
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-[12.5px] leading-relaxed text-muted-foreground">
                {t('disaAktarmaNotu')}
              </p>
            </Panel>
          )}

          {(demoCount ?? 0) > 0 && ctx.can('properties.delete') && (
            <Panel id="demo" split title={t('demoIlanlar')} description={t('demoAciklama')}>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="flex items-center gap-2.5 text-[14px]">
                  <FlaskConical className="size-5 text-accent-ink" aria-hidden />
                  <span>
                    {vurgula(t('demoYayinda', { n: formatNumber(demoCount ?? 0) }), formatNumber(demoCount ?? 0), <span className="numeric font-bold">{formatNumber(demoCount ?? 0)}</span>)}
                  </span>
                </p>
                <ActionButton
                  variant="outline"
                  confirm={{
                    title: t('demoTasiBaslik'),
                    description: t('demoTasiAciklama'),
                    confirmLabel: t('tasi'),
                  }}
                  action={async () => {
                    'use server';
                    return trashDemoListings();
                  }}
                >
                  <Trash2 /> {t('demoKaldir')}
                </ActionButton>
              </div>
            </Panel>
          )}
        </div>

        <aside className="space-y-6">
          <Panel id="plan-ve-kullanim" title={t('planVeKullanim')}>
            {usage ? (
              <div className="space-y-5">
                <div className="pn-plan flex flex-wrap items-center gap-2">
                  <span className="pn-plan__name">{planAd}</span>
                  {subStatus && <Badge variant={subStatus.tone}>{subStatus.label}</Badge>}
                </div>
                {sub?.trial_ends_at && sub.status === 'trialing' && <p className="-mt-3 text-[12.5px] text-muted-foreground">{t('denemeBitisi', { tarih: formatDate(sub.trial_ends_at) })}</p>}
                {sub?.renewal_at && <p className="-mt-3 text-[12.5px] text-muted-foreground">{t('yenileme', { tarih: formatDate(sub.renewal_at) })}</p>}
                <UsageRow label={t('kullanici')} used={usage.usage.users} limit={usage.limits.users} format={formatNumber} />
                <UsageRow label={t('ilan')} used={usage.usage.properties} limit={usage.limits.properties} format={formatNumber} />
                <UsageRow label={t('depolama')} used={usage.usage.storage_bytes} limit={usage.limits.storage_mb ? usage.limits.storage_mb * 1024 * 1024 : null} format={formatBytes} />
                <ul className="space-y-1.5 border-t border-border pt-4 text-[13.5px]">
                  {FEATURES(t).map((f) => (
                    <li key={f.key} className="flex items-center gap-2">
                      {usage.features[f.key] ? <Check className="size-4 text-success" aria-hidden /> : <Minus className="size-4 text-muted-foreground" aria-hidden />}
                      <span className={usage.features[f.key] ? '' : 'text-muted-foreground'}>{f.label}</span>
                      <span className="sr-only">{usage.features[f.key] ? t('plandaVar') : t('plandaYok')}</span>
                    </li>
                  ))}
                </ul>
                <p className="text-[12.5px] text-muted-foreground">{t('planDegisikligi')}</p>
                {ctx.can('billing.manage') && (
                  <Link href="/admin/abonelik" className="inline-block text-[13.5px] font-semibold hover:underline">
                    {t('abonelikSayfasi')}
                  </Link>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">{t('planYuklenemedi')}</p>
            )}
          </Panel>
          <Panel title={t('digerAyarlar')} bodyClassName="p-0 sm:p-0">
            <ul className="divide-y divide-border">
              {[
                { href: '/admin/sirket', label: t('sirketAyarlari'), hint: t('sirketIpucu'), icon: Building, show: true },
                { href: '/admin/seo', label: 'SEO', hint: t('seoIpucu'), icon: Search, show: ctx.can('seo.manage') },
                { href: '/admin/kullanicilar', label: t('kullanicilar'), hint: t('kullanicilarIpucu'), icon: UserCog, show: ctx.can('users.manage') },
              ]
                .filter((l) => l.show)
                .map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="group flex min-h-14 items-center gap-3 px-5 py-3 transition-colors hover:bg-surface-muted/60 sm:px-6">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-ink">
                        <l.icon className="size-[18px]" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] font-semibold text-foreground">{l.label}</span>
                        <span className="block text-[12.5px] text-muted-foreground">{l.hint}</span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
                    </Link>
                  </li>
                ))}
            </ul>
          </Panel>
        </aside>
      </div>
    </>
  );
}
