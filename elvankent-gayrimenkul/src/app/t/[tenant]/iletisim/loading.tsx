import { useT } from '#i18n';
import { SimplePageSkeleton } from '@/components/property/skeletons/page-skeletons';
import { ILETISIM_SAYFASI } from '@/i18n/tr/site/iletisim-sayfasi';

export default function Loading() {
  return <SimplePageSkeleton label={useT(ILETISIM_SAYFASI)('yukleniyor')} />;
}
