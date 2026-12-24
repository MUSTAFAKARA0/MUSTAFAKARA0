import type { Metadata } from 'next';
import { getT } from '#i18n';
import { notFound } from 'next/navigation';
import { ChevronDown, Info } from 'lucide-react';
import { PageHeader } from '@/components/common/page-header';
import Link from '@/components/common/site-link';
import { OfisGovdesi, OfisMetni } from '@/components/content/ofis-metni';
import { LazyMap } from '@/components/common/maps/lazy-map';
import { ContextEmptyState } from '@/components/common/empty-state-variants';
import { PropertyGrid } from '@/components/property/property-grid';
import { formatlar } from '@/lib/format';
import { BICIM } from '@/i18n/tr/ortak/bicim';
import { BOLGE } from '@/i18n/tr/site/bolge';
import { MENU } from '@/i18n/tr/site/menu';
import { ILAN } from '@/i18n/tr/taksonomi/ilan';
import { cevrilmisKimlikler } from '@/modules/content/ceviri';
import { getRegionPageBySlug } from '@/modules/content/queries';
import { Markdown } from '@/modules/content/markdown';
import { CURRENCY_SYMBOLS, type CriteriaCurrency } from '@/modules/crm/criteria-schema';
import { publicMapConfig } from '@/modules/maps/providers';
import { findRedirect, getRegionPriceStats, searchProperties } from '@/modules/properties/queries';
import { pageCanonical, pageShare } from '@/modules/seo/og';
import { followRedirect } from '@/modules/seo/redirects';
import { regionListingPath } from '@/modules/properties/routes';
import { getSiteView, requireSiteTenant, siteIsNoindex } from '@/site-config/load';
import { pageRobots } from '@/modules/seo/site-metadata';
import { guardSitePage } from '@/site-config/pages';

export const revalidate = 300;

export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: PageProps<'/t/[tenant]/bolgeler/[slug]'>): Promise<Metadata> {
  const { tenant: key, slug } = await params;
  const tenant = await requireSiteTenant(key, `/bolgeler/${slug}`);
  const region = await getRegionPageBySlug(tenant.id, slug);
  if (!region) return pageRobots(await siteIsNoindex(tenant), { index: false });
  const result = await searchProperties(tenant.id, { city: region.citySlug, district: region.districtSlug ?? undefined, neighborhood: region.neighborhoodSlug ?? undefined, sort: 'yeni', page: 1 }, 1);
  // İnce içerik koruması: ilan yoksa ve metin kısaysa dizine eklenmez. Tanıtımı Türkçe olan İngilizce sayfa da eklenmez.
  const thin = result.total === 0 && region.body.length < 400;
  const t = getT(BOLGE);
  const en = tenant.locale === 'en';
  const ceviriVar = Boolean(region.ceviri) || (await cevrilmisKimlikler(tenant, 'bolge')).has(region.id);
  const title = (en ? null : region.seoTitle) ?? t('bolgeBaslik', { bolge: region.name });
  const description = en ? ((region.ceviri && region.intro) || t('bolgeMeta', { bolge: region.name })) : (region.seoDescription ?? region.intro ?? undefined);
  return {
    title,
    description,
    ...pageCanonical(tenant, `/bolgeler/${region.slug}`, { ceviriVar, dizinDisi: thin }),
    ...pageShare(tenant, { title, description, path: `/bolgeler/${region.slug}` }, (await getSiteView(tenant)).preview),
    ...pageRobots(await siteIsNoindex(tenant), thin || (en && !region.ceviri) ? { index: false, follow: true } : null),
  };
}

export default async function RegionPage({ params }: PageProps<'/t/[tenant]/bolgeler/[slug]'>) {
  const { tenant: key, slug } = await params;
  const tenant = await requireSiteTenant(key, `/bolgeler/${slug}`);
  await guardSitePage(tenant, 'bolgeler');
  const region = await getRegionPageBySlug(tenant.id, slug);
  if (!region) {
    // Adresi değişen / silinen içerik: tanımlı yönlendirme varsa uygula
    const target = await findRedirect(tenant.id, `/bolgeler/${slug}`);
    if (target) followRedirect(target, tenant.locale);
    notFound();
  }

  const location = { city: region.citySlug, district: region.districtSlug ?? undefined, neighborhood: region.neighborhoodSlug ?? undefined };
  const [listings, stats] = await Promise.all([
    searchProperties(tenant.id, { ...location, sort: 'yeni', page: 1 }, 8),
    getRegionPriceStats(tenant.id, region.cityId, region.districtId, region.neighborhoodId),
  ]);
  const listingPath = regionListingPath(region.citySlug, region.districtSlug, region.neighborhoodSlug);
  const map = publicMapConfig();
  const t = getT(BOLGE);
  const tIlan = getT(ILAN);
  const { formatCompact, formatNumber } = formatlar(getT(BICIM));
  const bolge = region.name;
  // Türkçede sonda (₺ ya da kod), İngilizcede başta simge
  const birim = (kod: string) => (kod === 'TRY' ? '₺' : tenant.locale === 'en' ? (CURRENCY_SYMBOLS[kod as CriteriaCurrency] ?? `${kod} `) : kod);

  return (
    <>
      <PageHeader
        tenant={tenant}
        eyebrow={t('bolgeRehberi')}
        title={t('bolgeBaslik', { bolge })}
        description={region.intro ? <OfisMetni ceviri={region.ceviri}>{region.intro}</OfisMetni> : undefined}
        crumbs={[
          { name: getT(MENU)('bolgeler'), path: '/bolgeler' },
          { name: region.name, path: `/bolgeler/${region.slug}` },
        ]}
      />
      <div className="container-page space-y-16 py-12 sm:py-16">
        <section aria-labelledby="fiyatlar">
          <h2 id="fiyatlar" className="font-display text-2xl sm:text-3xl">
            {t('fiyatAraliklari', { bolge })}
          </h2>
          {stats.length > 0 ? (
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              {stats.map((st) => (
                <div key={`${st.listingType}-${st.currency}`} className="rounded-2xl border border-border bg-surface p-6">
                  <p className="text-sm font-semibold text-muted-foreground">
                    {tIlan(`tur.${st.listingType}`)} · <span className="numeric">{t('yayindaIlan', { n: st.count })}</span>
                  </p>
                  <p className="numeric mt-2 font-display text-3xl">
                    {t('tutar', { sayi: formatNumber(st.median), birim: birim(st.currency) })}
                    <span className="ml-2 font-sans text-sm font-medium text-muted-foreground">{t('medyan')}</span>
                  </p>
                  <p className="numeric mt-2 text-sm text-muted-foreground">
                    {t('aralik', { enAz: t.locale === 'tr' ? formatCompact(st.min) : t('tutar', { sayi: formatCompact(st.min), birim: birim(st.currency) }), enCok: t('tutar', { sayi: formatCompact(st.max), birim: birim(st.currency) }) })}
                    {st.medianPerM2 ? ` · ${t('m2Medyani', { tutar: t('tutar', { sayi: formatNumber(st.medianPerM2), birim: '₺' }) })}` : ''}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-4 flex items-start gap-2 text-[15px] text-muted-foreground">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
              {t('azIlan')}
            </p>
          )}
          <p className="mt-4 text-[12.5px] text-muted-foreground">
            {t('hesapNotu')}
          </p>
        </section>

        {region.body && (
          <section className="max-w-3xl">
            <OfisGovdesi ceviri={region.ceviri}>
              <Markdown source={region.body} className="prose-content" />
            </OfisGovdesi>
          </section>
        )}

        <section aria-labelledby="bolge-ilanlari">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 id="bolge-ilanlari" className="font-display text-2xl sm:text-3xl">
              {t('bolgeIlanlari', { bolge })}
            </h2>
            {listings.total > 0 && (
              <Link href={listingPath} className="text-[15px] font-semibold underline-offset-4 hover:underline">
                {t('tumIlanlari', { bolge, adet: listings.total })}
              </Link>
            )}
          </div>
          {listings.items.length > 0 ? (
            <PropertyGrid items={listings.items} columns={4} className="mt-8" />
          ) : (
            <ContextEmptyState variant="no-region-listings" className="mt-6" />
          )}
        </section>

        <div className="grid gap-12 lg:grid-cols-2">
          {region.faqs.length > 0 && (
            <section aria-labelledby="sss">
              <h2 id="sss" className="font-display text-2xl sm:text-3xl">
                {t('sss')}
              </h2>
              <div className="mt-6 divide-y divide-border border-y border-border">
                {region.faqs.map((f) => (
                  <details key={f.q} className="group py-4">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[16px] font-semibold [&::-webkit-details-marker]:hidden">
                      <OfisMetni ceviri={region.ceviri}>{f.q}</OfisMetni>
                      <ChevronDown className="size-5 shrink-0 text-muted-foreground transition group-open:rotate-180" aria-hidden />
                    </summary>
                    <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground"><OfisMetni ceviri={region.ceviri}>{f.a}</OfisMetni></p>
                  </details>
                ))}
              </div>
            </section>
          )}
          {region.latitude !== null && region.longitude !== null && (
            <section aria-label={t('harita', { bolge })}>
              <LazyMap
                center={{ lat: region.latitude, lng: region.longitude }}
                mode="area"
                radiusMeters={region.neighborhoodId ? 900 : 3500}
                zoom={region.neighborhoodId ? 14 : 12}
                attribution={map.attribution}
                maxZoom={map.maxZoom}
                ariaLabel={t('haritaEtiketi', { bolge })}
                className="h-[360px] overflow-hidden rounded-2xl border border-border"
              />
            </section>
          )}
        </div>
      </div>
    </>
  );
}
