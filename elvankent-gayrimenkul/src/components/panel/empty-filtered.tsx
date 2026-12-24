import { useT } from '#i18n';
import { PANEL_ORTAK } from '@/i18n/tr/panel/ortak';
import Link from '@/components/common/intent-link';
import { SearchX } from 'lucide-react';
import { EmptyPanel } from '@/components/panel/ui';
import { Button } from '@/components/ui/button';

/** Filtre/arama sonucu boş: temizleme bağlantısı sunar (liste hiç boş değilse bu durum kullanılır) */
export function EmptyFiltered({ clearHref, title, description }: { clearHref: string; title?: string; description?: string }) {
  const t = useT(PANEL_ORTAK);
  return (
    <EmptyPanel
      icon={SearchX}
      title={title ?? t('suzgecBos')}
      description={description ?? t('suzgecBosAciklama')}
      action={
        <Button asChild variant="outline" size="sm">
          <Link href={clearHref}>{t('suzgecTemizle')}</Link>
        </Button>
      }
    />
  );
}
