import { OfisMetni } from '@/components/content/ofis-metni';
import { useT } from '#i18n';
import Link from '@/components/common/site-link';
import { Pagination } from '@/components/common/pagination';
import { MediaImage } from '@/components/common/media-image';
import type { ListingResultsPatternProps } from '@/components/patterns/contracts';
import { PropertyBadges } from '@/components/property/property-badges';
import { FavoriteButton } from '@/components/property/property-actions';
import { propertyLocation } from '@/components/property/property-card';
import { useIlanMetniDili } from '@/components/property/use-ilan-metni-dili';
import { useIlanEtiket } from '@/components/property/use-ilan-etiket';
import { useFormat } from '@/hooks/use-format';
import { ILAN_KARTI } from '@/i18n/tr/site/ilan-karti';

/**
 * İlan listesi deseni · gallery-wide (Luxury): iki sütunlu, görsel baskın seçki. Kartta kutu,
 * gölge veya etiket yığını yok: büyük fotoğraf, editoryal başlık, sakin fiyat. Daha az ilan
 * görünür ama her ilan daha değerli sunulur. Bütün kart tıklanabilir; favori düğmesi üstte kalır.
 */
export function GalleryWideListing({ items, page, pageCount, hrefFor, priorityCount = 2 }: ListingResultsPatternProps) {
  const t = useT(ILAN_KARTI);
  const etiket = useIlanEtiket();
  const { formatArea, formatListingPrice, formatRooms } = useFormat();
  const metinDili = useIlanMetniDili();
  return (
    <div data-pattern="karay-pattern:listing/gallery-wide">
      <ul className="kp-wide-grid grid grid-cols-[minmax(0,1fr)] md:grid-cols-2">
        {items.map((p, i) => {
          const specs = [formatRooms(p.roomsLabel), formatArea(p.netM2 ?? p.grossM2)].filter(Boolean).join(' · ');
          return (
            <li key={p.id}>
              <article className="group relative">
                <div className="kp-wide-media site-media relative overflow-hidden bg-surface-muted">
                  {p.cover ? (
                    <MediaImage
                      media={p.cover}
                      alt={p.cover.alt_text ?? p.title}
                      fill
                      sizes="(min-width: 1312px) 620px, (min-width: 768px) 50vw, 100vw"
                      loading={i < priorityCount ? 'eager' : 'lazy'}
                      fetchPriority={i < priorityCount ? 'high' : undefined}
                      className="object-cover transition-transform duration-700 ease-premium group-hover:scale-[1.03] motion-reduce:group-hover:scale-100"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-muted-foreground">{t('fotografYok')}</div>
                  )}
                  <PropertyBadges property={p} className="absolute top-4 left-4 flex max-w-[calc(100%-4.5rem)] flex-wrap gap-1.5" />
                  <FavoriteButton propertyId={p.id} title={p.title} className="kp-over absolute top-4 right-4" />
                </div>
                <div className="mt-5 flex items-start justify-between gap-6">
                  <div className="min-w-0">
                    <p className="kp-kicker text-muted-foreground">
                      {etiket.tur(p.listingType)} · {etiket.tip(p)} · <OfisMetni>{propertyLocation(p)}</OfisMetni>
                    </p>
                    <h3 className="mt-2 font-display text-[1.6rem] leading-tight text-foreground wrap-anywhere">
                      <Link href={`/ilan/${p.slug}`} className="after:absolute after:inset-0 after:z-[1] after:content-['']" lang={metinDili(p)}>
                        {p.title}
                      </Link>
                    </h3>
                    {specs && <p className="numeric mt-2 text-[14px] text-muted-foreground">{specs}</p>}
                  </div>
                  <p className="kp-wide-price numeric shrink-0 text-[1.05rem] font-medium whitespace-nowrap text-foreground">{formatListingPrice(p.price, p.currency, p.listingType)}</p>
                </div>
              </article>
            </li>
          );
        })}
      </ul>
      <Pagination page={page} pageCount={pageCount} hrefFor={hrefFor} />
    </div>
  );
}
