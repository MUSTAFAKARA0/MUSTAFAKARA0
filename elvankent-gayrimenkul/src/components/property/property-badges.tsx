import { ArrowDownRight, Sparkles, Star } from 'lucide-react';
import { useT } from '#i18n';
import { Badge } from '@/components/ui/badge';
import { ILAN_KARTI } from '@/i18n/tr/site/ilan-karti';
import { ILAN } from '@/i18n/tr/taksonomi/ilan';
import type { PropertyCard } from '@/modules/properties/types';

/** İlan rozetleri: durum, yeni, fiyat düştü, öne çıkan, demo (en fazla 3) */
export function PropertyBadges({ property, className }: { property: PropertyCard; className?: string }) {
  const t = useT(ILAN_KARTI);
  const tIlan = useT(ILAN);
  const badges: React.ReactNode[] = [];
  if (property.status === 'sold') badges.push(<Badge key="sold" variant="inverse">{tIlan('durum.sold')}</Badge>);
  if (property.status === 'rented') badges.push(<Badge key="rented" variant="inverse">{tIlan('durum.rented')}</Badge>);
  if (property.hasPriceDrop)
    badges.push(
      <Badge key="drop" variant="success" className="bg-surface/95 shadow-xs">
        <ArrowDownRight aria-hidden /> {t('fiyatDustu')}
      </Badge>,
    );
  if (property.isNew)
    badges.push(
      <Badge key="new" variant="glass">
        <Sparkles aria-hidden className="text-accent-ink" /> {t('yeni')}
      </Badge>,
    );
  if (property.isFeatured && property.status === 'published')
    badges.push(
      <Badge key="featured" variant="glass">
        <Star aria-hidden className="fill-accent text-accent" /> {t('oneCikan')}
      </Badge>,
    );
  if (property.isDemo) badges.push(<Badge key="demo" variant="inverse" className="tracking-wider">DEMO</Badge>);
  if (!badges.length) return null;
  return <div className={className}>{badges.slice(0, 3)}</div>;
}
