import { EyeOff } from 'lucide-react';
import { EmptyPanel } from '@/components/panel/ui';
import { SITE_ONLY_COUNTER_MESSAGE, SITE_ONLY_COUNTER_TITLE } from '@/platform/features/site-only';

/** "Yalnız site ve ilan" kipi: sayaç yazılmadığı için boş grafik ya da 0 yerine duran açıklama */
export function SiteOnlyCounterNote() {
  return (
    <div data-testid="site-only-counter">
      <EmptyPanel icon={EyeOff} title={SITE_ONLY_COUNTER_TITLE} description={SITE_ONLY_COUNTER_MESSAGE} />
    </div>
  );
}
