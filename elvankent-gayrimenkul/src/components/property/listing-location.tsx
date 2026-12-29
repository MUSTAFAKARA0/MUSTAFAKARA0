import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Building2,
  BusFront,
  CircleDashed,
  Dumbbell,
  Hospital,
  Landmark,
  type LucideIcon,
  MapPin,
  Milestone,
  Mountain,
  MoonStar,
  Pill,
  Route,
  School,
  ShoppingBag,
  Store,
  TrainFront,
  TramFront,
  Trees,
  Waves,
} from 'lucide-react';
import { MapSurface } from '@/components/patterns/map/surface';
import type { PatternView } from '@/components/patterns/resolver';
import { cn } from '@/lib/utils';
import { publicMapConfig } from '@/modules/maps/providers';
import { VIEW_LABELS } from '@/modules/properties/constants';
import { extraRows } from '@/modules/properties/listing-extras';
import { externalMapLink, placeDisplay, placeTitle } from '@/modules/properties/location-display';
import { regionListingPath } from '@/modules/properties/routes';
import type { ListingSurroundings } from '@/modules/properties/surroundings';
import type { PropertyDetail } from '@/modules/properties/types';

/** Çevre bilgisi: yalnız ilan sayfası verir (önizlemede yoktur) */
export interface ListingAround extends ListingSurroundings {
  /** Ofisin bu mahalle ya da ilçe için yazdığı bölge sayfası */
  regionPage: { href: string; name: string } | null;
}

/** Konum bölümü, haritada bir yeri ya da çözülmüş ili ve ilçesi olan her ilanda çıkar */
export const hasLocation = (p: PropertyDetail): boolean => p.place !== null || Boolean(p.citySlug && p.districtSlug);

const FEATURE_ICONS: Record<string, LucideIcon> = {
  banliyo: TrainFront, metro: TramFront, yht: TrainFront, otobus: BusFront, ana_cadde: Route, cevre_yolu: Milestone,
  avm: ShoppingBag, market: Store, okul: School, hastane: Hospital, park: Trees, cami: MoonStar, eczane: Pill, spor_salonu: Dumbbell,
};
const VIEW_ICONS: Record<string, LucideIcon> = { sehir: Building2, doga: Trees, park: Trees, gol: Waves, dag: Mountain, deniz: Waves, cadde: Route };

interface Chip {
  key: string;
  label: string;
  Icon: LucideIcon;
}

/** İlanda işaretlenmiş ulaşım, çevre ve manzara bilgileri; boş grup hiç yoktur */
function chipGroups(p: PropertyDetail): { title: string; chips: Chip[] }[] {
  const from = (group: string, fallback: LucideIcon) => p.features.filter((f) => f.feature_group === group).map((f) => ({ key: f.key, label: f.label, Icon: FEATURE_ICONS[f.key] ?? fallback }));
  return [
    { title: 'Ulaşım', chips: from('ulasim', Route) },
    { title: 'Çevre', chips: from('muhit', Landmark) },
    { title: 'Manzara', chips: p.views.map((v) => ({ key: v, label: VIEW_LABELS[v] ?? v, Icon: VIEW_ICONS[v] ?? Landmark })) },
  ].filter((g) => g.chips.length > 0);
}

const locationText = (p: PropertyDetail) => [p.neighborhoodName, p.districtName, p.cityName].filter(Boolean).join(', ');

export function ListingMap({ p, around, view, preview, className, area }: { p: PropertyDetail; around?: ListingAround | null; view?: PatternView | null; preview?: boolean; className?: string; area?: boolean }) {
  if (!p.place) return null;
  const map = publicMapConfig();
  const display = placeDisplay(p.place.level);
  const path = p.citySlug && p.districtSlug ? regionListingPath(p.citySlug, p.districtSlug, p.neighborhoodSlug) : null;
  return (
    <MapSurface
      view={view}
      center={{ lat: p.place.lat, lng: p.place.lng }}
      mode={display.mode}
      radiusMeters={display.radiusMeters}
      zoom={display.zoom}
      label={placeTitle(p)}
      nearby={around?.nearby}
      expand={{ title: locationText(p) || 'Konum', note: `${display.badge}. ${display.explain}` }}
      attribution={map.attribution}
      maxZoom={map.maxZoom}
      ariaLabel={`${p.title} konumu`}
      className={className}
      area={area ? { label: locationText(p), href: preview ? null : path } : null}
    />
  );
}

const LINK = 'group/l inline-flex min-h-11 items-center gap-2 text-[14.5px] font-semibold text-foreground underline-offset-4 hover:text-primary-ink hover:underline';

interface PanelProps {
  p: PropertyDetail;
  around?: ListingAround | null;
  /** Yönetim önizlemesi: site içi bağlantılar kapalı */
  preview?: boolean;
}

/** Yerin adı ve haritanın neyi gösterdiği */
function PlaceIdentity({ p, preview }: PanelProps) {
  const display = p.place && placeDisplay(p.place.level);
  const parents = [
    p.cityName && { name: p.cityName, href: p.citySlug ? regionListingPath(p.citySlug) : null },
    p.neighborhoodName && p.districtName && { name: p.districtName, href: p.citySlug && p.districtSlug ? regionListingPath(p.citySlug, p.districtSlug) : null },
  ].filter((x): x is { name: string; href: string | null } => Boolean(x));
  return (
    <div>
      <h3 className="text-[13px] font-semibold text-muted-foreground">Bu konum hakkında</h3>
      <ol aria-label="İl, ilçe ve mahalle" className="mt-1 flex flex-wrap items-center gap-x-1.5">
        {parents.map((x, i) => (
          <li key={x.name} className="flex min-h-11 items-center gap-x-1.5 text-[14px] text-muted-foreground">
            {i > 0 && <span aria-hidden>›</span>}
            {x.href && !preview ? (
              <Link href={x.href} className="inline-flex min-h-11 min-w-11 items-center underline-offset-4 hover:text-foreground hover:underline">
                {x.name}
              </Link>
            ) : (
              x.name
            )}
          </li>
        ))}
        <li className="-mt-1.5 w-full font-display text-[1.6rem] leading-tight [overflow-wrap:anywhere]">{p.neighborhoodName ?? (p.districtName || p.cityName)}</li>
      </ol>
      {display ? (
        <>
          <p className="mt-3.5 inline-flex items-center gap-1.5 rounded-md bg-primary-soft px-2.5 py-1 text-[13px] font-semibold text-primary-ink">
            {display.mode === 'pin' ? <MapPin className="size-3.5" aria-hidden /> : <CircleDashed className="size-3.5" aria-hidden />}
            {display.badge}
          </p>
          <p className="mt-2 max-w-md text-[14px] leading-relaxed text-muted-foreground">{display.explain}</p>
        </>
      ) : (
        <p className="mt-3 text-[14px] leading-relaxed text-muted-foreground">Bu bölgenin harita noktası henüz tanımlı değil.</p>
      )}
    </div>
  );
}

/** Durağa mesafe ve ilanda işaretlenmiş ulaşım, çevre, manzara; hiçbiri yoksa null */
function PlaceDetails({ p, className }: { p: PropertyDetail; className?: string }) {
  const [[transitLabel, transit]] = extraRows(p).place;
  const groups = chipGroups(p);
  if (!transit && !groups.length) return null;
  return (
    <div className={cn('flex flex-wrap gap-x-10 gap-y-5', className)}>
      {transit && (
        <div>
          <h4 className="text-[12.5px] font-semibold text-muted-foreground">{transitLabel}</h4>
          <p className="numeric mt-2 flex items-center gap-2 py-1 text-[15px] font-semibold">
            <BusFront className="size-[18px] shrink-0 text-primary-ink" aria-hidden />
            {transit}
          </p>
        </div>
      )}
      {groups.map((g) => (
        <div key={g.title}>
          <h4 className="text-[12.5px] font-semibold text-muted-foreground">{g.title}</h4>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {g.chips.map(({ key, label, Icon }) => (
              <li key={key} className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-[13px] leading-tight">
                <Icon className="size-3.5 shrink-0 text-primary-ink" aria-hidden />
                {label}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function PlaceLinks({ p, around, preview, className }: PanelProps & { className?: string }) {
  const external = externalMapLink(p);
  const districtHref = p.citySlug && p.districtSlug ? regionListingPath(p.citySlug, p.districtSlug) : null;
  // Bu ilanın kendisi de sayılır: başka ilan yoksa bağlantı anlamsızdır
  const others = around && around.districtCount > (p.status === 'published' ? 1 : 0) ? around.districtCount : 0;
  return (
    <ul className={className}>
      {others > 0 && districtHref && !preview && (
        <li>
          <Link href={districtHref} className={LINK}>
            <Building2 className="size-4 shrink-0 text-primary-ink" aria-hidden />
            Bu ilçedeki {others} ilan
            <ArrowRight className="size-4 shrink-0 transition-transform group-hover/l:translate-x-0.5" aria-hidden />
          </Link>
        </li>
      )}
      {around?.regionPage && !preview && (
        <li>
          <Link href={around.regionPage.href} className={LINK}>
            <BookOpen className="size-4 shrink-0 text-primary-ink" aria-hidden />
            {around.regionPage.name} bölge sayfası
          </Link>
        </li>
      )}
      {external && (
        <li>
          <a href={external.href} target="_blank" rel="noopener noreferrer" className={LINK}>
            <ArrowUpRight className="size-4 shrink-0 text-primary-ink" aria-hidden />
            {external.label}
            <span className="sr-only">(yeni sekmede açılır)</span>
          </a>
        </li>
      )}
    </ul>
  );
}

/** Map First: harita galerinin yanındadır, künye altta yatay şerittir */
export function LocationBand({ className, ...props }: PanelProps & { className?: string }) {
  return (
    <div className={cn('@container text-foreground', className)}>
      <div className="flex flex-col gap-5 @3xl:flex-row @3xl:gap-10">
        <div className="@3xl:w-72 @3xl:shrink-0">
          <PlaceIdentity {...props} />
        </div>
        <PlaceDetails p={props.p} className="min-w-0 flex-1 content-start border-t border-border pt-5 @3xl:border-t-0 @3xl:pt-0" />
        <PlaceLinks {...props} className="border-t border-border pt-2 @3xl:ml-auto @3xl:shrink-0 @3xl:border-t-0 @3xl:pt-0" />
      </div>
    </div>
  );
}

/** Konum künyesi: harita ve yazılı bilgi tek kart (sütun genişse yan yana, darsa üst üste); çevre bilgisi altta tam genişlik */
export function ListingLocation({ view, ...props }: PanelProps & { view?: PatternView | null }) {
  const { p, around, preview } = props;
  return (
    <div className="@container text-foreground">
      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        <div className={cn(p.place && '@2xl:grid @2xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]')}>
          <ListingMap p={p} around={around} view={view} preview={preview} className="h-[364px] @2xl:h-full @2xl:min-h-[440px]" />
          <div className={cn('flex flex-col gap-4 p-5 @2xl:p-6', p.place ? 'border-t border-border @2xl:border-t-0 @2xl:border-l' : '@2xl:flex-row @2xl:justify-between')}>
            <PlaceIdentity {...props} />
            <PlaceLinks {...props} className={cn('border-t border-border pt-2', p.place ? 'mt-auto @2xl:-mb-2' : '@2xl:border-t-0 @2xl:pt-0')} />
          </div>
        </div>
        <PlaceDetails p={p} className="border-t border-border p-5 @2xl:px-6" />
      </div>
    </div>
  );
}
