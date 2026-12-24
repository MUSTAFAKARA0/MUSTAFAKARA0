import { getT } from '#i18n';
import type { Metadata } from 'next';
import { ArrowRight, ExternalLink, Search, Trash2, Waypoints } from 'lucide-react';
import { ActionButton } from '@/components/panel/action-controls';
import { removeBrandingImage } from '@/app/actions/admin-settings';
import { BrandingImageField } from '@/components/panel/branding-image-field';
import { RedirectDialog } from '@/components/admin/seo/redirect-dialog';
import { SeoSettingsForm } from '@/components/admin/seo/seo-settings-form';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AdminPageHeader, EmptyPanel, Panel, TableWrap, td, Th } from '@/components/panel/ui';
import { Pagination } from '@/components/common/pagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/form-controls';
import { deleteRedirect } from '@/app/actions/admin-content';
import { vurgula } from '@/i18n/vurgula';
import { firstParam, parsePositiveInt } from '@/lib/utils';
import { listRedirects } from '@/modules/content/admin-queries';
import { getSiteAdmin } from '@/modules/platform/sites';
import { SiteStatusCards } from '@/components/site-editor/site-status';
import { pendingSectionLabels } from '@/components/admin/site-draft-status';
import Link from '@/components/common/intent-link';
import { getFormat } from '@/hooks/use-format';
import { SEO_MODULLERI } from '@/i18n/panel-moduller';
import { PANEL_SEO } from '@/i18n/tr/panel/seo';
import { notFound } from 'next/navigation';
import { brandingUrl } from '@/modules/media/variants';
import { officeSiteHost, officeSiteHref, SITE_ADDRESS_MISSING_HINT } from '@/modules/properties/site-links';
import { requirePagePermission } from '@/platform/auth/session';
import { getTenant } from '@/platform/tenant/tenant';

export const metadata: Metadata = { title: 'SEO' };

export default async function SeoPage({ searchParams }: PageProps<'/admin/seo'>) {
  const ctx = await requirePagePermission('seo.manage');
  const t = getT(PANEL_SEO);
  const { formatDate, formatNumber } = getFormat();
  const sp = await searchParams;
  const q = firstParam(sp.q);
  const page = Math.max(1, parsePositiveInt(firstParam(sp.sayfa), 10_000) ?? 1);
  // P0.3: değerler TASLAKTAN (canlı + bekleyen) okunur; yayındaki değer ayrıca gösterilir
  const [site, redirects, tenant] = await Promise.all([getSiteAdmin(ctx, ctx.org.id), listRedirects(ctx, q, page), getTenant(ctx.org.slug)]);
  if (!site) notFound();
  // Ofisin KENDİ adresi (siteAddress); yoksa null: başka ofisin (varsayılan sitenin) adresi yazılmaz
  const siteLink = (path: string) => officeSiteHref(tenant?.siteAddress, path);
  const siteHost = officeSiteHost(tenant?.siteAddress);
  const name = site.brand.display_name;
  const ogUrl = brandingUrl(site.brand.og_image_url);
  const ogPending = 'og_image_url' in site.draft.brand;
  const canPublish = ctx.can('settings.manage');
  const hrefFor = (p: number) => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (p > 1) params.set('sayfa', String(p));
    const qs = params.toString();
    return qs ? `/admin/seo?${qs}#yonlendirmeler` : '/admin/seo#yonlendirmeler';
  };

  return (
    <PanelSozluk moduller={SEO_MODULLERI}>
      <AdminPageHeader
        title="SEO"
        description={t('aciklama')}
      />
      {/* SEO de site taslağının parçasıdır: ayrı yayın düğmesi yok; yayın Site yönetimindedir */}
      <SiteStatusCards
        live={site.status === 'active' && site.org.status === 'active'}
        version={site.version}
        publishedAt={site.publishedAt}
        hasUnpublishedChanges={site.hasUnpublishedChanges}
        pendingLabels={pendingSectionLabels(site)}
      />
      <p className="-mt-2 mb-5 text-[13px] text-muted-foreground">
        {t('taslakNotu')}{' '}
        {canPublish ? (
          <>
            {vurgula(
              t('taslakYonlendirme', { yer: t('siteYonetimi') }),
              t('siteYonetimi'),
              <Link href="/admin/site" className="font-semibold text-primary hover:underline">
                {t('siteYonetimi')}
              </Link>,
            )}
          </>
        ) : (
          t('yayinYetkisi')
        )}
      </p>
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-6">
          <Panel title={t('genel')} description={t('genelAciklama')}>
            <SeoSettingsForm
              draftToken={site.draftUpdatedAt}
              initial={{ seoTitle: site.draft.seo.title ?? null, seoDescription: site.draft.seo.description ?? null, googleSiteVerification: site.brand.google_site_verification ?? null }}
              live={{ seoTitle: site.published.seo.title ?? null, seoDescription: site.published.seo.description ?? null, googleSiteVerification: site.settings.google_site_verification ?? null }}
              siteHost={siteHost}
              // i18n-disi: Türkçe sitenin kendiliğinden ürettiği başlık ve açıklama
              fallbackTitle={`${name} | Satılık ve kiralık gayrimenkuller`}
              // i18n-disi: aynı
              fallbackDescription={site.brand.description ?? `${name}: satılık ve kiralık daire, villa, ticari gayrimenkul ve arsa ilanları.`}
            />
          </Panel>

          <Panel
            id="yonlendirmeler"
            title={t('yonlendirmeler')}
            description={t('yonlendirmelerAciklama')}
            actions={<RedirectDialog />}
            bodyClassName="p-0 sm:p-0"
          >
            <form action="/admin/seo#yonlendirmeler" role="search" className="relative border-b border-border p-4 sm:px-6">
              <Search className="pointer-events-none absolute top-1/2 left-7 size-4 -translate-y-1/2 text-muted-foreground sm:left-9" aria-hidden />
              <label htmlFor="redirect-search" className="sr-only">
                {t('yonlendirmeAra')}
              </label>
              <Input id="redirect-search" name="q" defaultValue={q} placeholder={t('adresAra')} className="h-10 pl-10" />
            </form>
            {redirects.rows.length === 0 ? (
              <EmptyPanel icon={Waypoints} title={q ? t('bosSuzgec') : t('bos')} description={t('bosAciklama')} />
            ) : (
              <TableWrap caption={t('denetim')} zebra>
                <thead className="border-b border-border bg-surface-muted/50">
                  <tr>
                    <Th>{t('eskiAdres')}</Th>
                    <Th>{t('yeniAdres')}</Th>
                    <Th>{t('tur')}</Th>
                    <Th>{t('tarih')}</Th>
                    <Th>
                      <span className="sr-only">{t('islemler')}</span>
                    </Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {redirects.rows.map((r) => (
                    <tr key={r.id}>
                      <td className={`${td} max-w-72 min-w-44 font-mono text-[12.5px] [overflow-wrap:anywhere]`}>{r.fromPath}</td>
                      <td className={`${td} max-w-72 min-w-44 font-mono text-[12.5px] [overflow-wrap:anywhere]`}>
                        <span className="inline-flex items-start gap-1.5">
                          <ArrowRight className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                          {r.toPath}
                        </span>
                      </td>
                      <td className={td}>
                        {r.statusCode === 302 || r.statusCode === 307 ? <Badge variant="warning">{t('gecici')}</Badge> : <Badge>{t('kalici')}</Badge>}
                      </td>
                      <td className={`${td} whitespace-nowrap text-muted-foreground`}>{formatDate(r.createdAt)}</td>
                      <td className={`${td} text-right whitespace-nowrap`}>
                        <RedirectDialog initial={r} />
                        <ActionButton
                          size="xs"
                          variant="danger-ghost"
                          confirm={{ title: t('silSoru'), description: t('silAciklama', { adres: r.fromPath }), confirmLabel: t('sil'), destructive: true }}
                          action={async () => {
                            'use server';
                            return deleteRedirect(r.id);
                          }}
                        >
                          <Trash2 /> {t('sil')}
                        </ActionButton>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            )}
            {redirects.total > 0 && <p className="border-t border-border px-6 py-3 text-[12.5px] text-muted-foreground">{t('yonlendirmeSayisi', { n: formatNumber(redirects.total) })}</p>}
          </Panel>
          <Pagination page={page} pageCount={redirects.pageCount} hrefFor={hrefFor} />
        </div>

        <aside className="space-y-6">
          <Panel title={t('paylasimGorseli')} description={t('paylasimAciklama')}>
            <BrandingImageField removeAction={removeBrandingImage}
              kind="og"
              label={t('sitePaylasimGorseli')}
              url={ogUrl}
              stacked
              previewClassName="aspect-[1200/630] w-full"
              hint={t('paylasimIpucu', { ek: ogPending ? t('paylasimTaslakta') : '' })}
            />
          </Panel>
          <Panel title={t('dosyalar')}>
            <ul className="space-y-3 text-[13.5px]">
              {[
                { path: '/sitemap.xml', href: siteLink('/sitemap.xml'), label: t('siteHaritasi'), desc: t('siteHaritasiAciklama') },
                { path: '/robots.txt', href: siteLink('/robots.txt'), label: 'robots.txt', desc: t('robotsAciklama') },
              ].map((f) => (
                <li key={f.path}>
                  {f.href ? (
                    <a href={f.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-semibold hover:underline">
                      {f.label} <ExternalLink className="size-3.5" aria-hidden />
                    </a>
                  ) : (
                    <span className="font-semibold">{f.label}</span>
                  )}
                  <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">{f.href ? f.desc : SITE_ADDRESS_MISSING_HINT}</p>
                </li>
              ))}
            </ul>
            <Button asChild variant="outline" size="sm" className="mt-4 w-full">
              <a href="https://search.google.com/search-console" target="_blank" rel="noopener noreferrer">
                {/* i18n-disi: ürün adı */}
                <ExternalLink /> Google Search Console
              </a>
            </Button>
          </Panel>
        </aside>
      </div>
    </PanelSozluk>
  );
}
