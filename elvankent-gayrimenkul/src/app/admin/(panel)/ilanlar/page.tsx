import { getT } from '#i18n';
import Link from '@/components/common/intent-link';
import { Suspense } from 'react';
import { Building2, Plus, Trash2 } from 'lucide-react';
import { ListingsFilters, ListingsFiltersSkeleton } from '@/components/admin/listings/listings-filters';
import { ListingsTable } from '@/components/admin/listings/listings-table';
import { EmptyFiltered } from '@/components/panel/empty-filtered';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AdminPageHeader, EmptyPanel } from '@/components/panel/ui';
import { Pagination } from '@/components/common/pagination';
import { Button } from '@/components/ui/button';
import { getFormat } from '@/hooks/use-format';
import { etiketHaritasi } from '@/i18n/cekirdek';
import { ILAN_LISTESI_MODULLERI } from '@/i18n/panel-moduller';
import { ILANLAR } from '@/i18n/tr/panel/ilanlar';
import { PANEL_ORTAK } from '@/i18n/tr/panel/ortak';
import { ILAN } from '@/i18n/tr/taksonomi/ilan';
import { KATALOG } from '@/i18n/tr/taksonomi/katalog';
import { cn, firstParam, parsePositiveInt } from '@/lib/utils';
import { adminStatusCounts, listAdminProperties, type AdminListFilters, type AdminStatusFilter } from '@/modules/properties/admin-queries';
import type { ListingType, PropertyCategory } from '@/modules/properties/constants';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePagePermission } from '@/platform/auth/session';
import { getTenant } from '@/platform/tenant/tenant';

export const generateMetadata = panelBasligi(ILANLAR, 'baslik');

const TABS: AdminStatusFilter[] = ['all', 'draft', 'pending', 'published', 'sold', 'rented', 'archived', 'cop'];

const SORTS = ['guncel', 'yeni', 'eski', 'fiyat-artan', 'fiyat-azalan', 'baslik'] as const;

export default async function ListingsPage({ searchParams }: PageProps<'/admin/ilanlar'>) {
  const ctx = await requirePagePermission('properties.read');
  const t = getT(ILANLAR);
  const { formatNumber } = getFormat();
  const etiketler: Record<AdminStatusFilter, string> = { all: getT(PANEL_ORTAK)('tumu'), ...etiketHaritasi(ILAN, 'durum', getT(ILAN)), cop: t('copKutusu') };
  const sp = await searchParams;
  const status = ((TABS as string[]).includes(firstParam(sp.durum) ?? '') ? firstParam(sp.durum) : 'all') as AdminStatusFilter;
  const sort = (SORTS as readonly string[]).includes(firstParam(sp.sirala) ?? '') ? (firstParam(sp.sirala) as AdminListFilters['sort']) : 'guncel';
  const listingType = ['sale', 'rent'].includes(firstParam(sp.tip) ?? '') ? (firstParam(sp.tip) as ListingType) : undefined;
  const category = ['konut', 'ticari', 'arsa', 'diger'].includes(firstParam(sp.kategori) ?? '') ? (firstParam(sp.kategori) as PropertyCategory) : undefined;
  const days = [7, 30, 90, 365].includes(Number(firstParam(sp.tarih))) ? Number(firstParam(sp.tarih)) : undefined;
  const filters: AdminListFilters = {
    q: firstParam(sp.q),
    status,
    listingType,
    category,
    sort,
    days,
    minPrice: parsePositiveInt(firstParam(sp.fiyat_min)),
    maxPrice: parsePositiveInt(firstParam(sp.fiyat_max)),
    page: Math.max(1, parsePositiveInt(firstParam(sp.sayfa), 10_000) ?? 1),
  };

  const [{ rows, total, pageCount }, counts, tenant] = await Promise.all([
    listAdminProperties(ctx, filters, getT(KATALOG)),
    adminStatusCounts(ctx),
    getTenant(ctx.org.slug).catch(() => null),
  ]);
  const trash = status === 'cop';
  const filtersActive = Boolean(filters.q || listingType || category || days || filters.minPrice || filters.maxPrice);
  const visibleTabs = TABS.filter((tab) => tab !== 'cop' || ctx.can('properties.delete') || counts.cop > 0);

  const hrefFor = (page: number) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      const value = firstParam(v);
      if (value && k !== 'sayfa') params.set(k, value);
    }
    if (page > 1) params.set('sayfa', String(page));
    const qs = params.toString();
    return qs ? `/admin/ilanlar?${qs}` : '/admin/ilanlar';
  };

  return (
    <PanelSozluk moduller={ILAN_LISTESI_MODULLERI}>
      <AdminPageHeader
        title={t('baslik')}
        breadcrumbs={[{ label: t('ofisPaneli'), href: '/admin' }, { label: t('baslik') }]}
        description={
          filtersActive
            ? t('ozetSonuclu', { toplam: formatNumber(counts.all), yayinda: formatNumber(counts.published), sonuc: formatNumber(total) })
            : t('ozet', { toplam: formatNumber(counts.all), yayinda: formatNumber(counts.published) })
        }
      />

      <nav aria-label={t('durumGezintisi')} className="tab-strip scrollbar-none relative -mx-4 mb-5 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {visibleTabs.map((tab) => {
          const active = tab === status;
          return (
            <Link
              key={tab}
              href={tab === 'all' ? '/admin/ilanlar' : `/admin/ilanlar?durum=${tab}`}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-[13.5px] font-semibold transition sm:min-h-10',
                active ? 'bg-surface-inverse text-white' : 'text-muted-foreground hover:bg-surface hover:text-foreground',
              )}
            >
              {tab === 'cop' && <Trash2 className="size-3.5" aria-hidden />}
              {etiketler[tab]}
              <span className={cn('numeric rounded-full px-1.5 text-[11.5px]', active ? 'bg-white/15' : 'bg-surface-muted')}>{counts[tab] ?? 0}</span>
            </Link>
          );
        })}
      </nav>

      <div className="rounded-2xl border border-border bg-surface shadow-[var(--shadow-1)]">
        <div className="border-b border-border p-4 sm:p-5">
          <Suspense fallback={<ListingsFiltersSkeleton active={filtersActive} />}>
            <ListingsFilters />
          </Suspense>
        </div>
        {trash && rows.length > 0 && (
          <p className="border-b border-border bg-warning-soft px-5 py-2.5 text-[13px] text-warning">
            {t('copAciklama')}
          </p>
        )}
        {rows.length === 0 && filtersActive && !trash ? (
          <EmptyFiltered clearHref={status === 'all' ? '/admin/ilanlar' : `/admin/ilanlar?durum=${status}`} title={t('suzgecBos')} />
        ) : rows.length === 0 ? (
          <EmptyPanel
            icon={trash ? Trash2 : Building2}
            title={trash ? t('copBos') : total === 0 && status === 'all' && !filters.q ? t('bos') : t('suzgecBos')}
            description={trash ? undefined : t('bosAciklama')}
            action={
              !trash && ctx.can('properties.create') ? (
                <Button asChild>
                  <Link href="/admin/ilanlar/yeni">
                    <Plus /> {t('yeniIlan')}
                  </Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ListingsTable
            rows={rows}
            trash={trash}
            siteBase={tenant?.siteAddress ?? null}
            perms={{ publish: ctx.can('properties.publish'), delete: ctx.can('properties.delete'), create: ctx.can('properties.create'), pdf: ctx.hasFeature('pdf.brochure') }}
          />
        )}
      </div>
      <Pagination page={filters.page} pageCount={pageCount} hrefFor={hrefFor} />
    </PanelSozluk>
  );
}
