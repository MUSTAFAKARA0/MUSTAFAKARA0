import Image from 'next/image';
import Link from '@/components/common/site-link';
import { ArrowUpRight, MapPin, type LucideIcon } from 'lucide-react';
import { getT } from '#i18n';
import { OfisMetni } from '@/components/content/ofis-metni';
import { MediaImage } from '@/components/common/media-image';
import { propertyLocation } from '@/components/property/property-card';
import { HeroSearch } from '@/components/search/hero-search';
import { getFormat } from '@/hooks/use-format';
import { ANASAYFA } from '@/i18n/tr/site/anasayfa';
import { ILAN } from '@/i18n/tr/taksonomi/ilan';
import { KATALOG } from '@/i18n/tr/taksonomi/katalog';
import { sayidanSonra } from '@/lib/sayi-metni';
import { cn } from '@/lib/utils';
import type { SearchOptions } from '@/modules/properties/search-types';
import { propertyTypeName } from '@/modules/properties/taxonomy-labels';
import type { PropertyCard } from '@/modules/properties/types';

/**
 * Premium hero düzenleri (Site Factory › Hero kataloğu). Hepsi aynı veriyi (HeroContent)
 * farklı görsel hiyerarşiyle çizer; veri modeli ortaktır, tasarım farklıdır. Yalnızca sitenin
 * manifestinde seçilen düzen sunucuda çizilir — seçilmeyenlerin işaretlemesi ve kodu
 * tarayıcıya gitmez (sunucu bileşeni; istemci kodu yalnızca ortak HeroSearch).
 *
 * Hareket: yalnızca transform/opacity (Theme Engine › hareket dili); güven satırı ve
 * sayılar yalnızca gerçek veridir (ilan sayısı, ofis konumu, çalışma saatleri).
 */
export interface HeroContent {
  eyebrow: string | null;
  /** `eyebrow` ofisin adıysa İngilizce sayfada 'tr' */
  eyebrowDili?: 'tr';
  title: string;
  subtitle: string;
  /** "Ankara · Çankaya" gibi konum etiketi (ofis adresinden) */
  locationLabel: string | null;
  trust: { icon: LucideIcon; text: string }[];
  options: SearchOptions;
  spotlight: PropertyCard | null;
  heroImage: string | null;
  /** Ofisin yayındaki ilan sayısı (gerçek veri; 0 ise gösterilmez) */
  publishedCount: number;
}

function HeroImage({ c, sizes, className }: { c: HeroContent; sizes: string; className?: string }) {
  if (c.heroImage) return <Image src={c.heroImage} alt="" fill preload sizes={sizes} className={cn('object-cover', className)} />;
  if (c.spotlight?.cover)
    return <MediaImage media={c.spotlight.cover} alt="" fill loading="eager" fetchPriority="high" sizes={sizes} className={cn('object-cover', className)} />;
  return null;
}

function TrustStrip({ items, tone }: { items: HeroContent['trust']; tone: 'light' | 'dark' }) {
  if (!items.length) return null;
  return (
    <ul
      className={cn(
        'grid grid-cols-1 gap-px overflow-hidden rounded-2xl',
        items.length >= 3 ? 'sm:grid-cols-3' : items.length === 2 ? 'sm:grid-cols-2' : '',
        tone === 'light' ? 'bg-white/15 ring-1 ring-white/15' : 'bg-border ring-1 ring-border',
      )}
    >
      {items.map(({ icon: Icon, text }) => (
        <li
          key={text}
          className={cn('flex items-center gap-3 px-4 py-3 text-[13.5px] font-medium', tone === 'light' ? 'bg-black/25 text-white/90 backdrop-blur-sm' : 'bg-surface text-foreground/80')}
        >
          <Icon className={cn('size-4 shrink-0', tone === 'light' ? 'text-white/60' : 'text-primary-ink')} aria-hidden />
          <span className="numeric">{text}</span>
        </li>
      ))}
    </ul>
  );
}

/** Eyebrow: küçük hap etiket (konum ikonu ile) */
function LocationPill({ text, tone }: { text: string; tone: 'light' | 'dark' }) {
  return (
    <p
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-[11.5px] font-semibold tracking-[0.16em] uppercase',
        tone === 'light' ? 'bg-white/12 text-white/90 ring-1 ring-white/25 backdrop-blur-sm' : 'bg-surface-muted text-muted-foreground ring-1 ring-border',
      )}
    >
      <MapPin className="size-3.5 shrink-0" aria-hidden />
      <span className="truncate"><OfisMetni>{text}</OfisMetni></span>
    </p>
  );
}

/**
 * Sinematik: kenardan kenara fotoğraf, büyük tipografi, yüzen arama paneli ve gerçek veri
 * şeridi. Telefonda: fotoğraf + başlık üstte, arama paneli fotoğrafın altına hafifçe binerek
 * ayrı bir blok olur (fotoğraf üzerinde form sıkışmaz).
 */
export function CinematicHero({ c }: { c: HeroContent }) {
  return (
    <section aria-labelledby="hero-baslik" className="relative">
      <div className="hero-media relative isolate flex min-h-[34rem] items-end overflow-hidden bg-primary sm:min-h-[40rem] lg:min-h-[min(88svh,52rem)]">
        <HeroImage c={c} sizes="100vw" className="-z-10" />
        <div className="absolute inset-0 -z-10 bg-[linear-gradient(to_top,rgb(8_10_12/0.86),rgb(8_10_12/0.35)_48%,rgb(8_10_12/0.15))]" aria-hidden />
        <div className="absolute inset-y-0 left-0 -z-10 w-2/3 bg-[linear-gradient(to_right,rgb(8_10_12/0.45),transparent)]" aria-hidden />
        <div className="container-page w-full pt-28 pb-24 sm:pb-28 lg:pb-36">
          <div className="max-w-4xl">
            {c.locationLabel && <LocationPill text={c.locationLabel} tone="light" />}
            <h1 id="hero-baslik" className="mt-5 font-display text-[clamp(2.4rem,7vw,5.6rem)] leading-[0.98] tracking-[-0.02em] text-balance text-white">
              {c.title}
            </h1>
            <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-white/85 sm:text-lg">{c.subtitle}</p>
          </div>
        </div>
      </div>
      <div className="container-page relative z-10 -mt-14 sm:-mt-16 lg:-mt-24">
        <div className="rounded-[1.75rem] bg-surface p-3 shadow-[0_30px_60px_-30px_rgb(10_14_13/0.45)] ring-1 ring-black/5 sm:p-4">
          <HeroSearch options={c.options} tone="surface" />
        </div>
        {c.trust.length > 0 && (
          <div className="mt-4">
            <TrustStrip items={c.trust} tone="dark" />
          </div>
        )}
      </div>
    </section>
  );
}

/**
 * Editoryal (Yalın Galeri, Editoryal Lüks; 2027 "galeri duvarı"): önce kenardan kenara büyük başlık, altında ince
 * çizgiyle ayrılmış açıklama + gerçek ilan sayısı, ardından geniş panoramik görsel ve görselin altında künye satırı
 * (galeri etiketi gibi), en sonda arama. Telefonda aynı sıra; görsel 4:3.
 */
export function EditorialHero({ c }: { c: HeroContent }) {
  const t = getT(ANASAYFA);
  const s = c.spotlight;
  return (
    <section aria-labelledby="hero-baslik" className="hero-editorial container-page pt-10 pb-4 sm:pt-14 lg:pt-20">
      {(c.eyebrow || c.locationLabel) && <p className="eyebrow eyebrow-line" lang={c.eyebrowDili}>{[c.eyebrow, c.locationLabel].filter(Boolean).join(' · ')}</p>}
      <h1 id="hero-baslik" className="mt-5 max-w-[16ch] font-display text-[clamp(2.6rem,8vw,6.75rem)] leading-[0.98] tracking-[-0.035em] text-balance text-foreground">
        {c.title}
      </h1>
      <div className="mt-8 grid gap-6 border-t border-border pt-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end lg:mt-12">
        <p className="max-w-xl text-[17px] leading-relaxed text-pretty text-muted-foreground sm:text-lg">{c.subtitle}</p>
        {c.publishedCount > 0 && (
          <p className="flex items-baseline gap-3">
            <span className="numeric font-display text-[clamp(2.4rem,4vw,3.4rem)] leading-none text-foreground">{c.publishedCount}</span>
            <span className="text-[14px] font-medium text-muted-foreground">{sayidanSonra(t('yayindaIlan', { n: c.publishedCount }), c.publishedCount).trim()}</span>
          </p>
        )}
      </div>
      <figure className="mt-10 lg:mt-14">
        <div className="hero-media site-media relative aspect-[4/3] overflow-hidden rounded-[1.25rem] bg-surface-muted sm:aspect-[16/9] lg:aspect-[21/9]">
          <HeroImage c={c} sizes="(min-width: 1312px) 1248px, 100vw" />
        </div>
        {s && !c.heroImage && (
          <figcaption className="mt-3 flex items-center justify-between gap-4 text-[14px]">
            <span className="min-w-0 truncate text-muted-foreground">
              {t('gorseldekiIlan', { baslik: '' })}<span className="font-semibold text-foreground"><OfisMetni ceviri={s.ceviri}>{s.title}</OfisMetni></span>
            </span>
            <Link href={`/ilan/${s.slug}`} className="group inline-flex min-h-11 shrink-0 items-center gap-1.5 font-semibold text-foreground underline-offset-4 hover:underline">
              {t('incele')} <ArrowUpRight className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
            </Link>
          </figcaption>
        )}
      </figure>
      <div className="mt-8 lg:mt-10">
        <HeroSearch options={c.options} tone="surface" />
      </div>
    </section>
  );
}

/**
 * İlan öncelikli vitrin (Kurumsal Portföy; 2027 "portföy masası"): solda başlık, açıklama ve arama paneli dikey bir
 * çalışma sütunu; sağda vitrin ilanının uzun görseli ve görselin altına binen künye paneli (fiyat, konum, temel
 * bilgiler). Sayılar yalnız gerçek veridir. Vitrin ilanı yoksa sinematik düzene döner. Telefonda: başlık → görsel →
 * künye → arama (üst üste binme yok, dokunma alanları çakışmaz).
 */
export function ShowcaseHero({ c }: { c: HeroContent }) {
  const p = c.spotlight;
  if (!p) return <CinematicHero c={c} />;
  const t = getT(ANASAYFA);
  const { formatArea, formatListingPrice, formatRooms } = getFormat();
  const facts = [
    p.roomsLabel ? { label: t('oda'), value: formatRooms(p.roomsLabel) } : null,
    p.grossM2 ? { label: t('brutAlan'), value: formatArea(p.grossM2) } : null,
    { label: getT(ILAN)(`tur.${p.listingType}`), value: propertyTypeName({ slug: p.typeSlug, name: p.typeName }, getT(KATALOG)) },
  ].filter((x): x is { label: string; value: string } => Boolean(x?.value));
  return (
    <section aria-labelledby="hero-baslik" className="hero-showcase container-page pt-8 pb-4 sm:pt-12">
      <div className="grid gap-8 lg:grid-cols-12 lg:grid-rows-[auto_1fr] lg:gap-x-10">
        <div className="flex min-w-0 flex-col lg:col-span-5 lg:row-start-1 lg:pt-4">
          {c.locationLabel && <LocationPill text={c.locationLabel} tone="dark" />}
          <h1 id="hero-baslik" className="mt-5 font-display text-[clamp(2.3rem,4.6vw,4rem)] leading-[1.02] tracking-[-0.025em] text-balance text-foreground">
            {c.title}
          </h1>
          <p className="mt-5 max-w-lg text-[17px] leading-relaxed text-pretty text-muted-foreground">{c.subtitle}</p>
          {c.publishedCount > 0 && (
            <p className="mt-6 inline-flex items-baseline gap-2 text-[14px] font-medium text-muted-foreground">
              <span className="numeric font-display text-[2rem] leading-none text-foreground">{c.publishedCount}</span>
              {sayidanSonra(t('yayindaIlan', { n: c.publishedCount }), c.publishedCount)}
            </p>
          )}
        </div>
        <div className="relative min-w-0 lg:col-span-7 lg:col-start-6 lg:row-span-2 lg:row-start-1">
          <div className="hero-media site-media relative aspect-[4/3] overflow-hidden rounded-[1.5rem] bg-surface-muted lg:aspect-auto lg:h-full lg:min-h-[36rem]">
            {p.cover && <MediaImage media={p.cover} alt={p.cover.alt_text ?? p.title} fill loading="eager" fetchPriority="high" sizes="(min-width: 1024px) 720px, 100vw" className="object-cover" />}
          </div>
          <article className="showcase-panel relative z-10 mx-3 -mt-10 rounded-[1.25rem] bg-surface p-5 shadow-[0_30px_60px_-30px_rgb(10_14_13/0.45)] ring-1 ring-black/5 sm:mx-6 sm:p-6 lg:absolute lg:bottom-6 lg:left-6 lg:mx-0 lg:mt-0 lg:w-[23rem]">
            <p className="text-[13px] font-semibold text-muted-foreground">{t('vitrindekiIlan')}</p>
            <h2 className="mt-1.5 line-clamp-2 text-[17px] leading-snug font-semibold text-foreground"><OfisMetni ceviri={p.ceviri}>{p.title}</OfisMetni></h2>
            <p className="mt-1.5 flex items-center gap-1 text-[13.5px] text-muted-foreground">
              <MapPin className="size-3.5 shrink-0" aria-hidden />
              <span className="line-clamp-1">{propertyLocation(p)}</span>
            </p>
            {facts.length > 0 && (
              <dl className="mt-4 grid grid-cols-3 gap-px overflow-hidden rounded-lg bg-border ring-1 ring-border">
                {facts.map((f) => (
                  <div key={f.label} className="min-w-0 bg-surface px-2.5 py-2">
                    <dt className="truncate text-[12px] text-muted-foreground">{f.label}</dt>
                    {/* İngilizce emlak tipi uzundur: kesilmez, alt satıra iner */}
                    <dd className={cn('numeric mt-0.5', t.locale === 'tr' ? 'truncate' : 'leading-snug [overflow-wrap:anywhere]', 'text-[14px] font-semibold text-foreground')}>{f.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="numeric text-[1.5rem] leading-tight font-bold tracking-tight text-primary-ink">{formatListingPrice(p.price, p.currency, p.listingType)}</p>
              <Link
                href={`/ilan/${p.slug}`}
                aria-label={t('ilaniInceleyinAdli', { baslik: p.title })}
                className="btn group inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-primary py-1.5 pr-1.5 pl-4 text-[14px] font-semibold text-primary-fg transition active:scale-[0.98]"
              >
                {t('ilaniInceleyin')}
                <span className="flex size-8 items-center justify-center rounded-full bg-white/15 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                  <ArrowUpRight className="size-4" aria-hidden />
                </span>
              </Link>
            </div>
          </article>
        </div>
        <div className="min-w-0 lg:col-span-5 lg:row-start-2 lg:self-end">
          <HeroSearch options={c.options} tone="surface" />
        </div>
      </div>
    </section>
  );
}
