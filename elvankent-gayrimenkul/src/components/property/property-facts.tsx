import { BedDouble, Building2, CalendarClock, Layers, Maximize, Ruler, Flame } from 'lucide-react';
import { useT } from '#i18n';
import { useIlanEtiket } from '@/components/property/use-ilan-etiket';
import { useFormat } from '@/hooks/use-format';
import { ILAN_ALANLARI } from '@/i18n/tr/site/ilan-alanlari';
import { cn } from '@/lib/utils';
import type { PropertyDetail } from '@/modules/properties/types';

/** 5 saniyede taranabilen temel bilgiler: m², oda, kat, yaş, ısıtma */
export function KeyFacts({ p }: { p: PropertyDetail }) {
  const t = useT(ILAN_ALANLARI);
  const etiket = useIlanEtiket();
  const { formatArea, formatRooms } = useFormat();
  const land = p.category === 'arsa';
  const facts = [
    p.grossM2 ? { icon: Maximize, label: land ? t('alan') : t('brutAlan'), value: formatArea(p.grossM2) } : null,
    !land && p.netM2 ? { icon: Ruler, label: t('netAlan'), value: formatArea(p.netM2) } : null,
    !land && p.roomsLabel ? { icon: BedDouble, label: t('oda'), value: formatRooms(p.roomsLabel) } : null,
    !land && p.floor ? { icon: Layers, label: t('kat'), value: etiket.kat(p.floor, p.totalFloors) } : null,
    !land && p.buildingAge !== null ? { icon: CalendarClock, label: t('binaYasi'), value: p.buildingAge === 0 ? t('sifir') : String(p.buildingAge) } : null,
    !land && p.heating ? { icon: Flame, label: t('isitma'), value: etiket.kod('isitma', p.heating) } : null,
    land && p.zoningStatus ? { icon: Building2, label: t('imar'), value: etiket.kod('imar', p.zoningStatus) } : null,
  ].filter((f): f is { icon: typeof Maximize; label: string; value: string } => Boolean(f?.value));
  if (!facts.length) return null;
  return (
    // 2027: tek parça künye şeridi (hücreler arası ince çizgi), etiket cümle düzeninde, simge ofis renginde
    <dl className="key-facts grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-border ring-1 ring-border sm:grid-cols-3">
      {facts.slice(0, 6).map(({ icon: Icon, label, value }) => (
        <div key={label} className="min-w-0 bg-surface px-4 py-4">
          <dt className="flex items-center gap-2 text-[13px] font-medium text-muted-foreground">
            <Icon className="size-4 shrink-0 text-primary-ink" aria-hidden />
            {label}
          </dt>
          {/* İngilizce etiketler uzundur ("Floor 3 · 5-storey building"): kesilmez, alt satıra iner */}
          <dd className={cn('numeric mt-1.5', t.locale === 'tr' ? 'truncate' : 'leading-snug [overflow-wrap:anywhere]', 'text-[18px] font-semibold text-foreground')}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

type Row = [string, string | null | undefined];

function Group({ title, rows }: { title: string; rows: Row[] }) {
  const visible = rows.filter((r): r is [string, string] => Boolean(r[1]));
  if (!visible.length) return null;
  return (
    <div>
      <h3 className="text-[13px] font-bold tracking-wide text-muted-foreground uppercase">{title}</h3>
      <dl className="su-zebra mt-3 divide-y divide-border border-y border-border">
        {visible.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-4 py-3 text-[15px]">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="numeric text-right font-semibold text-foreground">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function DetailsTable({ p }: { p: PropertyDetail }) {
  const t = useT(ILAN_ALANLARI);
  const etiket = useIlanEtiket();
  const { formatArea, formatListingPrice, formatNumber, formatRooms, yesNo } = useFormat();
  const land = p.category === 'arsa';
  const listFrom = (values: string[], grup: 'cephe' | 'manzara') => values.map((v) => etiket.kod(grup, v)).join(', ') || null;
  return (
    <div className="grid gap-8 md:grid-cols-2">
      <Group
        title={t('genel')}
        rows={[
          [t('ilanNo'), p.referenceNo],
          [t('ilanTuru'), etiket.tur(p.listingType)],
          [t('kategori'), etiket.kategori(p.category)],
          [t('gayrimenkulTipi'), etiket.tip(p)],
          [t('fiyat'), formatListingPrice(p.price, p.currency, p.listingType)],
          [t('pazarlik'), p.priceNegotiable ? t('pazarlikVar') : null],
          [t('aidat'), p.dues ? t('aylikTutar', { tutar: formatNumber(p.dues) }) : null],
          [t('depozito'), p.deposit ? t('tutar', { tutar: formatNumber(p.deposit) }) : null],
          [t('takas'), p.swapAvailable === null ? null : p.swapAvailable ? t('takasOlur') : t('yok')],
        ]}
      />
      {!land ? (
        <Group
          title={t('yapi')}
          rows={[
            [t('brutAlan'), formatArea(p.grossM2)],
            [t('netAlan'), formatArea(p.netM2)],
            [t('odaSayisi'), formatRooms(p.roomsLabel, 'tam')],
            [t('banyo'), p.bathroomCount ? String(p.bathroomCount) : null],
            [t('balkon'), p.balconyCount ? String(p.balconyCount) : p.balconyCount === 0 ? t('balkonYok') : null],
            [t('bulunduguKat'), etiket.kat(p.floor)],
            [t('katSayisi'), p.totalFloors ? String(p.totalFloors) : null],
            [t('binaYasi'), p.buildingAge === null ? null : p.buildingAge === 0 ? t('sifirBina') : String(p.buildingAge)],
            [t('isitma'), p.heating ? etiket.kod('isitma', p.heating) : null],
            [t('asansor'), yesNo(p.hasElevator)],
            [t('otopark'), p.parking ? etiket.kod('otopark', p.parking) : null],
            [t('esyali'), yesNo(p.isFurnished)],
            [t('klima'), yesNo(p.hasAirConditioning)],
            [t('siteIcinde'), p.inComplex && p.complexName ? t('siteAdiyla', { ad: p.complexName }) : yesNo(p.inComplex)],
            [t('cephe'), listFrom(p.facades, 'cephe')],
            [t('manzara'), listFrom(p.views, 'manzara')],
          ]}
        />
      ) : (
        <Group
          title={t('arsa')}
          rows={[
            [t('alan'), formatArea(p.grossM2)],
            [t('imarDurumu'), p.zoningStatus ? etiket.kod('imar', p.zoningStatus) : null],
            [t('emsal'), p.floorAreaRatio !== null ? String(p.floorAreaRatio) : null],
            [t('gabari'), p.heightLimit],
          ]}
        />
      )}
      <Group
        title={t('tapuVeKullanim')}
        rows={[
          [t('tapuDurumu'), p.deedStatus ? etiket.kod('tapu', p.deedStatus) : null],
          [t('kullanimDurumu'), p.usageStatus ? etiket.kod('kullanim', p.usageStatus) : null],
          [t('krediyeUygun'), p.listingType === 'sale' ? yesNo(p.creditEligible) : null],
          [t('yatirimaUygun'), p.investmentSuitable ? yesNo(true) : null],
        ]}
      />
    </div>
  );
}

export function FeatureList({ p }: { p: PropertyDetail }) {
  const etiket = useIlanEtiket();
  if (!p.features.length) return null;
  const groups = new Map<string, string[]>();
  for (const f of p.features) groups.set(f.feature_group, [...(groups.get(f.feature_group) ?? []), etiket.ozellik(f)]);
  return (
    <div className="grid gap-8 sm:grid-cols-2">
      {[...groups.entries()].map(([group, labels]) => (
        <div key={group}>
          <h3 className="text-[13px] font-bold tracking-wide text-muted-foreground uppercase">{etiket.kod('ozellikGrubu', group)}</h3>
          <ul className="mt-3 grid gap-2">
            {labels.map((l) => (
              <li key={l} className="flex items-center gap-2.5 text-[15px] text-foreground">
                <span className="size-1.5 shrink-0 rounded-full bg-accent" aria-hidden /> {l}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
