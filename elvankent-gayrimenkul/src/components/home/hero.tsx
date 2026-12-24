import Image from 'next/image';
import Link from '@/components/common/site-link';
import { ArrowUpRight, Clock, MapPin, Home } from 'lucide-react';
import { getT } from '#i18n';
import { CumledeOfisMetni } from '@/components/content/ofis-metni';
import { MediaImage } from '@/components/common/media-image';
import { HeroSearch } from '@/components/search/hero-search';
import { ANASAYFA } from '@/i18n/tr/site/anasayfa';
import type { SearchOptions } from '@/modules/properties/search-types';
import { formatOpeningHours, parseOpeningHours } from '@/modules/content/hours';
import { brandingUrl } from '@/modules/media/variants';
import type { PropertyCard } from '@/modules/properties/types';
import type { Tenant } from '@/platform/tenant/tenant';
import type { SectionOverride } from '@/components/home/sections';
import { CinematicHero, EditorialHero, ShowcaseHero, type HeroContent } from '@/components/home/hero-variants';
import type { HeroLayout } from '@/theme-engine/ids';
import { cn } from '@/lib/utils';

/**
 * Ana sayfa kahraman alanı. Görsel: şirket ayarlarındaki hero görseli; yoksa
 * vitrindeki ilanın kapak fotoğrafı (gerçek veri); o da yoksa marka rengi.
 * Güven satırı yalnızca gerçek verilerden oluşur (ilan sayısı, ofis, saatler).
 */
export function Hero({
  tenant,
  options,
  spotlight,
  publishedCount,
  variant = 'overlay',
  o,
}: {
  tenant: Tenant;
  options: SearchOptions;
  spotlight: PropertyCard | null;
  publishedCount: number;
  /** Hero düzeni (sitenin tasarım manifesti): overlay · centered · split · cinematic · editorial · showcase */
  variant?: HeroLayout;
  o?: SectionOverride;
}) {
  const t = getT(ANASAYFA);
  const s = tenant.settings;
  const heroImage = brandingUrl(s.hero_image_url);
  const hours = formatOpeningHours(parseOpeningHours(s.opening_hours));
  const officeArea = [s.address_district, s.address_city].filter(Boolean).join(', ');
  // Ofis adı Türkçe özel addır: büyük harf CSS'i İngilizce sayfada da i → İ yapsın
  const adDili = t.locale === 'tr' || o?.eyebrow ? undefined : 'tr';
  const title = o?.title ?? s.hero_title ?? t('heroBaslik');
  const subtitle =
    o?.description ?? s.hero_subtitle ?? (s.service_area ? t('heroAciklamaBolge', { bolge: s.service_area }) : t('heroAciklama'));

  const trust = [
    publishedCount > 0 ? { icon: Home, text: t('yayindaIlan', { n: publishedCount }) } : null,
    officeArea ? { icon: MapPin, text: t('ofisKonumu', { konum: officeArea }) } : null,
    hours[0] ? { icon: Clock, text: hours[0] } : null,
  ].filter((x): x is { icon: typeof Home; text: string } => x !== null);

  // Premium düzenler (Site Factory): aynı veri, farklı görsel hiyerarşi
  if (variant === 'cinematic' || variant === 'editorial' || variant === 'showcase') {
    const content: HeroContent = {
      eyebrow: s.service_area ? (o?.eyebrow ?? s.display_name) : null,
      eyebrowDili: adDili,
      title,
      subtitle,
      locationLabel: officeArea || s.service_area || null,
      trust,
      options,
      spotlight,
      heroImage,
      publishedCount,
    };
    if (variant === 'cinematic') return <CinematicHero c={content} />;
    if (variant === 'editorial') return <EditorialHero c={content} />;
    return <ShowcaseHero c={content} />;
  }

  const image = heroImage ? (
    <Image src={heroImage} alt="" fill preload sizes="(min-width: 1024px) 50vw, 100vw" className="object-cover" />
  ) : spotlight?.cover ? (
    <MediaImage media={spotlight.cover} alt="" fill loading="eager" fetchPriority="high" sizes="(min-width: 1024px) 50vw, 100vw" className="object-cover" />
  ) : null;

  if (variant === 'split') {
    // Atlas: metin + arama solda, görsel sağda (telefonda görsel üstte)
    return (
      <section aria-labelledby="hero-baslik" className="container-page pt-3 sm:pt-5">
        <div className="site-media grid overflow-hidden rounded-[1.75rem] border border-border bg-surface lg:grid-cols-[1.05fr_1fr]">
          <div className="relative order-first min-h-[260px] bg-primary sm:min-h-[340px] lg:order-last lg:min-h-[560px]">{image}</div>
          <div className="flex flex-col justify-center px-5 py-8 sm:px-10 sm:py-12 lg:px-12">
            {s.service_area && <p className="eyebrow eyebrow-line" lang={adDili}>{o?.eyebrow ?? s.display_name}</p>}
            <h1 id="hero-baslik" className="mt-3 font-display text-display-xl text-foreground">
              {title}
            </h1>
            <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-muted-foreground">{subtitle}</p>
            <div className="mt-8">
              {/* Panel fotoğraf üstünde değil, bg-surface kartın içinde: ton "surface" (yalın çizgi formu burada da uygulanır) */}
              <HeroSearch options={options} tone="surface" />
            </div>
            {trust.length > 0 && (
              <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-[13.5px] font-medium text-muted-foreground">
                {trust.map(({ icon: Icon, text }) => (
                  <li key={text} className="flex items-center gap-2">
                    <Icon className="size-4 text-primary-ink" aria-hidden /> <span className="numeric">{text}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    );
  }

  // Fotoğraf üstü (Klasik ve türevleri; 2027 yenilemesi): başlık fotoğrafın üzerinde, arama paneli fotoğrafın alt
  // kenarına binen ayrı bir yüzey. Fotoğraf üzerinde form sıkışmaz; telefonda panel fotoğrafın hemen altındadır.
  const centered = variant === 'centered';
  return (
    <section aria-labelledby="hero-baslik" className="hero-overlay container-page pt-3 sm:pt-5">
      <div className="site-media hero-media relative isolate flex min-h-[27rem] items-end overflow-hidden rounded-[1.75rem] bg-primary sm:min-h-[33rem] lg:min-h-[38rem]">
        {heroImage ? (
          <Image src={heroImage} alt="" fill preload sizes="(min-width: 1312px) 1248px, 100vw" className="-z-10 object-cover" />
        ) : spotlight?.cover ? (
          <MediaImage
            media={spotlight.cover}
            alt=""
            fill
            loading="eager"
            fetchPriority="high"
            sizes="(min-width: 1312px) 1248px, 100vw"
            className="-z-10 object-cover"
          />
        ) : null}
        <div className="absolute inset-0 -z-10 scrim-hero" aria-hidden />
        <div className="absolute inset-y-0 left-0 -z-10 w-full bg-[linear-gradient(90deg,rgb(8_10_12/0.5),rgb(8_10_12/0.12)_70%,transparent)]" aria-hidden />

        <div
          className={cn(
            'grid w-full gap-8 px-5 pt-24 pb-24 sm:px-10 sm:pb-28 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-end lg:px-14 lg:pb-32',
            centered && 'lg:grid-cols-1',
          )}
        >
          <div className={cn('max-w-3xl', centered && 'mx-auto text-center')}>
            {s.service_area && <p className="eyebrow text-white/85" lang={adDili}>{o?.eyebrow ?? s.display_name}</p>}
            <h1 id="hero-baslik" className="mt-4 font-display text-display-2xl text-balance text-white">
              {title}
            </h1>
            <p className={cn('mt-5 max-w-xl text-[17px] leading-relaxed text-pretty text-white/88 sm:text-lg', centered && 'mx-auto')}>{subtitle}</p>
          </div>
          {trust.length > 0 && (
            <ul
              className={cn(
                'flex flex-wrap gap-2 text-[13.5px] font-medium text-white lg:flex-col lg:items-end lg:gap-2.5',
                centered && 'justify-center lg:flex-row lg:items-center',
              )}
            >
              {trust.map(({ icon: Icon, text }) => (
                <li key={text} className="inline-flex items-center gap-2 rounded-full bg-black/30 py-1.5 pr-3.5 pl-3 ring-1 ring-white/20 backdrop-blur-sm">
                  <Icon className="size-4 text-white/75" aria-hidden /> <span className="numeric">{text}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {!heroImage && spotlight && (
          <Link
            href={`/ilan/${spotlight.slug}`}
            className="absolute top-4 right-4 hidden min-h-11 max-w-xs items-center gap-2 rounded-full bg-white/92 py-1.5 pr-3 pl-4 text-[12.5px] font-semibold text-foreground shadow-sm backdrop-blur transition hover:bg-white md:inline-flex"
          >
            <span className="line-clamp-1"><CumledeOfisMetni cumle={t('gorseldekiIlan', { baslik: spotlight.title })} metin={spotlight.title} ceviri={spotlight.ceviri} /></span>
            <ArrowUpRight className="size-4 shrink-0" aria-hidden />
          </Link>
        )}
      </div>
      <div className={cn('relative z-10 mx-2 -mt-16 sm:mx-6 sm:-mt-20 lg:mx-10', centered && 'lg:mx-auto lg:max-w-[64rem]')}>
        <HeroSearch options={options} />
      </div>
    </section>
  );
}
