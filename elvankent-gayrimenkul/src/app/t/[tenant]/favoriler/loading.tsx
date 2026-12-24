import { useT } from '#i18n';
import { SimplePageSkeleton } from '@/components/property/skeletons/page-skeletons';
import { LISTE } from '@/i18n/tr/site/liste';

export default function Loading() {
  const t = useT(LISTE);
  return <SimplePageSkeleton label={t('favorilerYukleniyor')} />;
}
