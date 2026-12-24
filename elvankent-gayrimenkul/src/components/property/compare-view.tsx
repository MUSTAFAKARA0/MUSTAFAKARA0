'use client';

import Link from '@/components/common/site-link';
import { useEffect, useState } from 'react';
import { AlertCircle, GitCompareArrows, X } from 'lucide-react';
import { useT } from '#i18n';
import { EmptyState } from '@/components/common/empty-state';
import { MediaImage } from '@/components/common/media-image';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { getCompareDetails } from '@/app/actions/public';
import { useCompare, useHydrated } from '@/hooks/use-local-list';
import { useIlanMetniDili } from '@/components/property/use-ilan-metni-dili';
import { useIlanEtiket } from '@/components/property/use-ilan-etiket';
import { useFormat } from '@/hooks/use-format';
import type { T } from '@/i18n/cekirdek';
import { ILAN_ALANLARI } from '@/i18n/tr/site/ilan-alanlari';
import { KARSILASTIR } from '@/i18n/tr/site/karsilastir';
import { vurgula } from '@/i18n/vurgula';
import { cn } from '@/lib/utils';
import type { PropertyDetail } from '@/modules/properties/types';

type LoadState = { key: string; status: 'error' } | { key: string; status: 'ready'; items: PropertyDetail[] };

interface Row {
  id: string;
  label: string;
  value: (p: PropertyDetail) => string | null;
  /** En iyi değeri vurgula (en düşük fiyat, en geniş alan...) */
  best?: 'min' | 'max';
  numeric?: (p: PropertyDetail) => number | null;
}

type AlanT = T<typeof ILAN_ALANLARI.tr>;

const satirlar = (t: AlanT, etiket: ReturnType<typeof useIlanEtiket>, { formatArea, formatListingPrice, formatNumber, formatPrice, formatRooms, yesNo }: ReturnType<typeof useFormat>): Row[] => [
  { id: 'fiyat', label: t('fiyat'), value: (p) => formatListingPrice(p.price, p.currency, p.listingType), best: 'min', numeric: (p) => p.price },
  {
    id: 'm2',
    label: t('m2Fiyati'),
    value: (p) => (p.price && p.grossM2 && p.listingType === 'sale' ? formatPrice(Math.round(p.price / p.grossM2), p.currency) : null),
    best: 'min',
    numeric: (p) => (p.price && p.grossM2 && p.listingType === 'sale' ? p.price / p.grossM2 : null),
  },
  { id: 'brut', label: t('brutAlan'), value: (p) => formatArea(p.grossM2), best: 'max', numeric: (p) => p.grossM2 },
  { id: 'net', label: t('netAlan'), value: (p) => formatArea(p.netM2), best: 'max', numeric: (p) => p.netM2 },
  { id: 'oda', label: t('oda'), value: (p) => formatRooms(p.roomsLabel) },
  { id: 'banyo', label: t('banyo'), value: (p) => (p.bathroomCount ? String(p.bathroomCount) : null) },
  { id: 'kat', label: t('kat'), value: (p) => etiket.kat(p.floor, p.totalFloors) },
  {
    id: 'yas',
    label: t('binaYasi'),
    value: (p) => (p.buildingAge === null ? null : p.buildingAge === 0 ? t('sifir') : String(p.buildingAge)),
    best: 'min',
    numeric: (p) => p.buildingAge,
  },
  { id: 'isitma', label: t('isitma'), value: (p) => (p.heating ? etiket.kod('isitma', p.heating) : null) },
  { id: 'otopark', label: t('otopark'), value: (p) => (p.parking ? etiket.kod('otopark', p.parking) : null) },
  { id: 'asansor', label: t('asansor'), value: (p) => yesNo(p.hasElevator) },
  { id: 'esyali', label: t('esyali'), value: (p) => yesNo(p.isFurnished) },
  { id: 'site', label: t('siteIcinde'), value: (p) => yesNo(p.inComplex) },
  { id: 'kredi', label: t('krediyeUygun'), value: (p) => (p.listingType === 'sale' ? yesNo(p.creditEligible) : null) },
  { id: 'tapu', label: t('tapu'), value: (p) => (p.deedStatus ? etiket.kod('tapu', p.deedStatus) : null) },
  { id: 'aidat', label: t('aidat'), value: (p) => (p.dues ? t('tutar', { tutar: formatNumber(p.dues) }) : null) },
  { id: 'konum', label: t('konum'), value: (p) => [p.neighborhoodName, p.districtName].filter(Boolean).join(', ') || null },
  { id: 'ozellikler', label: t('ozellikler'), value: (p) => p.features.map(etiket.ozellik).join(', ') || null },
];

function bestIndex(items: PropertyDetail[], row: Row): number | null {
  if (!row.best || !row.numeric || items.length < 2) return null;
  const values = items.map((p) => row.numeric?.(p) ?? null);
  const valid = values.filter((v): v is number => v !== null);
  if (valid.length < 2) return null;
  const target = row.best === 'min' ? Math.min(...valid) : Math.max(...valid);
  const idx = values.indexOf(target);
  return values.filter((v) => v === target).length === 1 ? idx : null;
}

/** Karşılaştırma tablosu. Mobilde yatay kaydırılır, özellik sütunu sabit kalır. */
export function CompareView() {
  const t = useT(KARSILASTIR);
  const tAlan = useT(ILAN_ALANLARI);
  const etiket = useIlanEtiket();
  const bicim = useFormat();
  const metinDili = useIlanMetniDili();
  const { items: ids, remove, clear } = useCompare();
  const hydrated = useHydrated();
  const key = ids.join(',');
  const [loaded, setLoaded] = useState<LoadState | null>(null);
  const covered = loaded !== null && key.split(',').every((id) => loaded.key.split(',').includes(id));

  useEffect(() => {
    if (!key || covered) return;
    let active = true;
    getCompareDetails(key.split(','))
      .then((res) => active && setLoaded(res.ok ? { key, status: 'ready', items: res.items } : { key, status: 'error' }))
      .catch(() => active && setLoaded({ key, status: 'error' }));
    return () => {
      active = false;
    };
  }, [key, covered]);

  const state: LoadState | null = !hydrated ? null : !key ? { key, status: 'ready', items: [] } : covered ? loaded : null;
  if (!state) {
    return (
      <div role="status" aria-label={t('yukleniyor')} className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-72 rounded-2xl" />
        ))}
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      <EmptyState
        icon={AlertCircle}
        title={t('karsilastirmaYuklenemedi')}
        description={t('baglantiKontrol')}
        action={<Button onClick={() => window.location.reload()}>{t('sayfayiYenile')}</Button>}
      />
    );
  }

  const items = ids.map((id) => state.items.find((p) => p.id === id)).filter((p): p is PropertyDetail => Boolean(p));
  if (items.length === 0) {
    return (
      <EmptyState
        icon={GitCompareArrows}
        title={t('bosBaslik')}
        description={t('bosAciklama')}
        action={
          <Button asChild>
            <Link href="/ilanlar">{t('ilanlaraGoz')}</Link>
          </Button>
        }
      />
    );
  }

  const rows = satirlar(tAlan, etiket, bicim).filter((r) => items.some((p) => r.value(p)));
  const colWidth = 'min-w-[11.5rem] sm:min-w-[14rem]';

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {vurgula(t('karsilastiriliyor', { n: items.length }), items.length, <strong className="text-foreground">{items.length}</strong>)}
          {items.length < 2 && t('birTaneDaha')}
        </p>
        <Button variant="ghost" size="sm" onClick={clear}>
          {t('listeyiTemizle')}
        </Button>
      </div>
      <div className="relative overflow-x-auto rounded-2xl border border-border bg-surface">
        <table className="w-full border-collapse text-left text-[14.5px]">
          <caption className="sr-only">{t('tablo')}</caption>
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-10 w-36 min-w-[7.5rem] bg-surface p-4 align-bottom text-[13px] font-bold text-muted-foreground sm:w-44">
                {t('ilan')}
              </th>
              {items.map((p) => (
                <th key={p.id} scope="col" className={cn('p-4 align-top font-normal', colWidth)}>
                  <div className="relative aspect-[4/3] overflow-hidden rounded-xl bg-surface-muted">
                    {p.cover && <MediaImage media={p.cover} alt="" fill sizes="240px" className="object-cover" />}
                    <button
                      type="button"
                      onClick={() => remove(p.id)}
                      aria-label={t('cikar', { baslik: p.title })}
                      className="absolute top-2 right-2 flex size-8 items-center justify-center rounded-full bg-white/92 text-foreground shadow-xs hover:bg-white"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                  <p className="mt-3 text-[12px] font-bold tracking-wide text-accent-ink uppercase">
                    {etiket.tur(p.listingType)} · {etiket.tip(p)}
                  </p>
                  <Link href={`/ilan/${p.slug}`} className="mt-1 line-clamp-2 block text-[15px] leading-snug font-semibold hover:underline" lang={metinDili(p)}>
                    {p.title}
                  </Link>
                  <p className="numeric mt-1 text-[12.5px] text-muted-foreground">{p.referenceNo}</p>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const best = bestIndex(items, row);
              return (
                <tr key={row.id} className="border-t border-border">
                  <th scope="row" className="sticky left-0 z-10 bg-surface p-4 text-[13px] font-semibold text-muted-foreground">
                    {row.label}
                  </th>
                  {items.map((p, i) => (
                    <td key={p.id} className={cn('numeric p-4 align-top text-foreground', i === best && 'bg-success-soft/60')}>
                      {row.value(p) ?? <span className="text-muted-foreground">—</span>}
                      {i === best && (
                        <span className="mt-1 block text-[11.5px] font-bold text-success">
                          {row.best === 'min' ? (row.id === 'yas' ? t('enYeni') : t('enUygun')) : t('enGenis')}
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-[12.5px] text-muted-foreground">
        {t('vurguNotu')}
      </p>
    </div>
  );
}
