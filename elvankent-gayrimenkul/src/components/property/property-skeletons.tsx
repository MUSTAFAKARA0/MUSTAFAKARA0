import { useT } from '#i18n';
import { PropertyCardSkeleton as CardSkeleton, SkeletonGrid } from '@/components/property/skeletons/card-skeleton';
import { KARSILASTIR } from '@/i18n/tr/site/karsilastir';

/** Geriye uyumlu dışa aktarımlar; iskelet artık kart düzenine (cardLayout) uyar. */
export function PropertyCardSkeleton() {
  return <CardSkeleton />;
}

export function PropertyGridSkeleton({ count = 6 }: { count?: number }) {
  const t = useT(KARSILASTIR);
  return (
    <div role="status" aria-label={t('ilanlarYukleniyor')}>
      <SkeletonGrid count={count} />
      <span className="sr-only">{t('yukleniyorNokta')}</span>
    </div>
  );
}
