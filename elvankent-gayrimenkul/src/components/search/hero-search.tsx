'use client';

import { useId, useState, useTransition } from 'react';
import { useT } from '#i18n';
import { Search, SlidersHorizontal } from 'lucide-react';
import Link from '@/components/common/site-link';
import { useSiteRouter } from '@/components/common/use-site-router';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/choice';
import { useFormTasima } from '@/hooks/use-form-tasima';
import { useFormat } from '@/hooks/use-format';
import { etiketHaritasi } from '@/i18n/cekirdek';
import { ARAMA } from '@/i18n/tr/site/arama';
import { ILAN } from '@/i18n/tr/taksonomi/ilan';
import { KATALOG } from '@/i18n/tr/taksonomi/katalog';
import type { SearchOptions } from '@/modules/properties/search-types';
import { cn } from '@/lib/utils';
import { ROOM_FILTER_OPTIONS, type ListingType, type PropertyCategory, type RoomFilter } from '@/modules/properties/constants';
import { listingHref, type ListingQuery } from '@/modules/properties/filters';
import { propertyTypeName } from '@/modules/properties/taxonomy-labels';

const SALE_BUDGETS = [2_000_000, 3_000_000, 4_000_000, 5_000_000, 7_500_000, 10_000_000, 15_000_000, 25_000_000];
const RENT_BUDGETS = [15_000, 20_000, 25_000, 30_000, 40_000, 60_000, 100_000];

function FieldShell({ label, htmlFor, children, className }: { label: string; htmlFor: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('hs-field relative flex min-w-0 flex-col justify-center gap-0.5 px-4 py-3 focus-within:bg-surface focus-within:ring-2 focus-within:ring-ring focus-within:ring-inset @4xl:px-5', className)}>
      <label htmlFor={htmlFor} className="text-[13px] font-medium text-muted-foreground">
        {label}
      </label>
      {children}
    </div>
  );
}

const selectClass =
  'w-full cursor-pointer appearance-none truncate bg-transparent py-1 pr-2 text-base font-semibold text-foreground outline-none sm:py-0';

/**
 * Ana sayfa arama kutusu: satılık/kiralık, konum, tip, oda ve bütçe.
 * Sonuç sayfası URL ile senkronize olduğundan arama paylaşılabilir.
 * Görünüm (2027 yenilemesi): tek parça arama paneli — üst satırda satılık/kiralık seçimi ve "Detaylı arama",
 * altında alanlar ve düğme. Panel her zeminde dolu yüzeydir (fotoğraf üzerinde okunurluk görüntüye bağlı kalmaz).
 * tone: "photo" (fotoğraf üzerinde; derin gölge) · "surface" (açık zemin; çizgi + hafif gölge). Temalar panele
 * .hero-search kancasıyla kendi biçimini verir. initialListingType: açılışta seçili sekme (varsayılan satılık).
 */
export function HeroSearch({ options, tone = 'photo', initialListingType = 'sale' }: { options: SearchOptions; tone?: 'photo' | 'surface'; initialListingType?: ListingType }) {
  const id = useId();
  const t = useT(ARAMA);
  const tIlan = useT(ILAN);
  const tKatalog = useT(KATALOG);
  const { formatCompact, formatRooms } = useFormat();
  const router = useSiteRouter();
  const [pending, startTransition] = useTransition();
  const [listingType, setListingType] = useState<ListingType>(initialListingType);
  const [location, setLocation] = useState('');
  const [type, setType] = useState('');
  const [rooms, setRooms] = useState<'' | RoomFilter>('');
  const [budget, setBudget] = useState('');
  useFormTasima(
    'hero-arama',
    () => ({ listingType, location, type, rooms, budget }),
    (v) => {
      setListingType(v.listingType);
      setLocation(v.location);
      setType(v.type);
      setRooms(v.rooms);
      setBudget(v.budget);
    },
  );

  const budgets = listingType === 'rent' ? RENT_BUDGETS : SALE_BUDGETS;
  const categories = Object.entries(etiketHaritasi(ILAN, 'kategori', tIlan)) as [PropertyCategory, string][];

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const q: Partial<ListingQuery> = { listingType, sort: 'yeni', page: 1 };
    if (location.startsWith('d:')) {
      const [, city, district] = location.split(':');
      Object.assign(q, { city, district });
    } else if (location.startsWith('n:')) {
      const [, city, district, neighborhood] = location.split(':');
      Object.assign(q, { city, district, neighborhood });
    }
    if (type.startsWith('c:')) q.category = type.slice(2) as PropertyCategory;
    if (type.startsWith('t:')) q.types = [type.slice(2)];
    if (rooms) q.rooms = [rooms];
    if (budget) q.maxPrice = Number(budget);
    startTransition(() => router.push(listingHref(q)));
  };

  return (
    <form
      onSubmit={submit}
      role="search"
      aria-label={t('gayrimenkulAra')}
      data-tone={tone}
      className={cn(
        'hero-search @container w-full rounded-[1.25rem] bg-surface p-2 text-foreground',
        tone === 'photo' ? 'shadow-[0_28px_60px_-28px_rgb(8_10_12/0.55)] ring-1 ring-black/5' : 'shadow-[0_18px_40px_-30px_rgb(8_10_12/0.35)] ring-1 ring-border',
      )}
    >
      <div className="hs-top flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-2 pt-1 pb-2">
        <SegmentedControl<ListingType>
          label={t('ilanTuru')}
          value={listingType}
          onValueChange={(v) => {
            setListingType(v);
            setBudget('');
          }}
          options={[
            { value: 'sale', label: tIlan('tur.sale') },
            { value: 'rent', label: tIlan('tur.rent') },
          ]}
        />
        <p className="flex min-h-11 items-center gap-3 text-[13.5px] text-muted-foreground">
          <span className="hidden @4xl:inline">{t('heroIpucu')}</span>
          <Link href="/ilanlar" className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-foreground underline-offset-4 hover:underline">
            <SlidersHorizontal className="size-4" aria-hidden /> {t('detayliArama')}
          </Link>
        </p>
      </div>
      <div className="hs-fields grid grid-cols-1 overflow-hidden rounded-[0.9rem] bg-surface-muted/60 ring-1 ring-border @xs:grid-cols-2 @4xl:grid-cols-[repeat(4,minmax(0,1fr))_auto] @4xl:divide-x @4xl:divide-border">
        <FieldShell label={t('konum')} htmlFor={`${id}-loc`} className="border-b border-border @xs:border-r @4xl:border-0">
          <select id={`${id}-loc`} value={location} onChange={(e) => setLocation(e.target.value)} className={selectClass}>
            <option value="">{t('tumBolgeler')}</option>
            {options.districts.map((d) => {
              const hoods = options.neighborhoods.filter((n) => n.districtSlug === d.slug);
              return (
                <optgroup key={`${d.citySlug}-${d.slug}`} label={d.name}>
                  <option value={`d:${d.citySlug}:${d.slug}`}>{t('ilceTumu', { ad: d.name })}</option>
                  {hoods.map((n) => (
                    <option key={n.slug} value={`n:${d.citySlug}:${d.slug}:${n.slug}`}>
                      {n.name}
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </select>
        </FieldShell>
        <FieldShell label={t('gayrimenkulTipi')} htmlFor={`${id}-type`} className="border-b border-border @4xl:border-0">
          <select id={`${id}-type`} value={type} onChange={(e) => setType(e.target.value)} className={selectClass}>
            <option value="">{t('tumu')}</option>
            {categories.map(([cat, label]) => {
              const types = options.types.filter((x) => x.category === cat);
              if (!types.length) return null;
              return (
                <optgroup key={cat} label={label}>
                  <option value={`c:${cat}`}>{t('kategoriTumu', { ad: t.locale === 'tr' ? label.toLocaleLowerCase('tr-TR') : label })}</option>
                  {types.map((tip) => (
                    <option key={tip.slug} value={`t:${tip.slug}`}>
                      {propertyTypeName(tip, tKatalog)}
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </select>
        </FieldShell>
        <FieldShell label={t('oda')} htmlFor={`${id}-rooms`} className="border-b border-border @xs:border-r @xs:border-b-0 @4xl:border-0">
          <select id={`${id}-rooms`} value={rooms} onChange={(e) => setRooms(e.target.value as '' | RoomFilter)} className={selectClass}>
            <option value="">{t('farketmez')}</option>
            {ROOM_FILTER_OPTIONS.map((r) => (
              <option key={r} value={r}>
                {formatRooms(r)}
              </option>
            ))}
          </select>
        </FieldShell>
        <FieldShell label={t('butceEnCok')} htmlFor={`${id}-budget`}>
          <select id={`${id}-budget`} value={budget} onChange={(e) => setBudget(e.target.value)} className={selectClass}>
            <option value="">{t('farketmez')}</option>
            {budgets.map((b) => (
              <option key={b} value={b}>
                {t(listingType === 'rent' ? 'butceAylik' : 'butce', { tutar: formatCompact(b) })}
              </option>
            ))}
          </select>
        </FieldShell>
        <div className="p-2 @xs:col-span-2 @4xl:col-span-1">
          <Button type="submit" size="lg" loading={pending} className="h-full min-h-12 w-full rounded-[0.7rem] px-8">
            {!pending && <Search />} {t('ara')}
          </Button>
        </div>
      </div>
    </form>
  );
}
