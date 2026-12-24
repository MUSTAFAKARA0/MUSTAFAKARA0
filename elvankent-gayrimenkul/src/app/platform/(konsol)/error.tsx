'use client';

import { useT } from '#i18n';
import { PanelError } from '@/components/common/panel-error';
import { KONSOL_KABUK } from '@/i18n/tr/konsol/kabuk';

export default function PlatformError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useT(KONSOL_KABUK);
  return <PanelError error={error} reset={reset} homeHref="/platform" homeLabel={t('geneleDon')} />;
}
