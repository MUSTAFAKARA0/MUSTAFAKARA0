import { useT } from '#i18n';
import { NotFoundView } from '@/components/common/error-view';
import { LISTE } from '@/i18n/tr/site/liste';

/**
 * Silinmiş / yayından kalkmış ilan. Statik kalmalıdır: not-found bileşenleri
 * her ilan sayfasının ağacında önceden render edilir; burada istek başlığı
 * okumak ISR ilan sayfalarını 500 hatasına düşürür (bkz. app/not-found.tsx).
 */
export default function PropertyNotFound() {
  const t = useT(LISTE);
  return (
    <NotFoundView
      title={t('ilanYokBaslik')}
      description={t('ilanYokAciklama')}
    />
  );
}
